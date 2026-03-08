const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const Transaction = require('../models/Transaction');
const Message = require('../models/Message');
const Chat = require('../models/Chat');
const Ledger = require('../models/Ledger');
const User = require('../models/User');
const { getIO } = require('../socket');
const { sendPushToUser } = require('../utils/push');

const router = express.Router();

// ── POST /v1/transactions and /v1/transactions/create ──
// Body: { chat_id, type, amount, note?, transaction_date }
async function createTransaction(req, res, next) {
  try {
    const { chat_id: chatId, type, amount, note, transaction_date } = req.body;

    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return res.status(400).json({ message: 'Invalid chat ID' });
    }

    const chat = await Chat.findById(chatId);
    if (!chat || !chat.participant_ids.some((p) => p.equals(req.user._id))) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    const receiverId = chat.participant_ids.find(
      (p) => p.toString() !== req.user._id.toString()
    );
    const receiver = await User.findById(receiverId);
    if (!receiver) {
      return res.status(404).json({ message: 'Receiver not found' });
    }

    // Guest receivers do not need manual accept/reject.
    const autoAccepted = receiver.type === 'guest' || receiver.is_guest;

    const txn = await Transaction.create({
      chat_id: chatId,
      creator_id: req.user._id,
      receiver_id: receiverId,
      type,
      amount,
      note: note || null,
      transaction_date: new Date(transaction_date),
      status: autoAccepted ? 'accepted' : 'pending',
    });

    if (autoAccepted) {
      await updateLedger(txn);
    }

    // Create a transaction message in the chat.
    const message = await Message.create({
      chat_id: chatId,
      sender_id: req.user._id,
      type: 'transaction',
      text: null,
      transaction: txn._id,
      status: 'sent',
    });

    // Update chat last_message.
    chat.last_message = message._id;
    await chat.save();

    const populatedMsg = await Message.findById(message._id).populate('transaction').lean();
    const messageJson = formatMessage(populatedMsg);
    const txnJson = formatTxn(txn);

    // Broadcast REST-driven send as both legacy + requested event names.
    try {
      const io = getIO();
      io.to(`chat:${chatId}`).emit('new_message', messageJson);
      io.to(`chat:${chatId}`).emit('receive_message', messageJson);
      io.to(`chat:${chatId}`).emit('transaction_update', txnJson);
    } catch {
      // Socket may not be initialised
    }

    // Send push notification to the receiver about the new transaction
    const creator = await User.findById(req.user._id).lean();
    const creatorName = creator?.name || 'Someone';
    sendPushToUser(
      receiverId.toString(),
      {
        title: 'New Transaction',
        body: `${creatorName} ${type === 'send' ? 'sent' : 'requested'} ${amount} BDT${note ? ' — ' + note : ''}`,
      },
      {
        type: 'transaction_request',
        chat_id: chatId,
        transaction_id: txnJson.id,
      }
    );

    res.status(201).json({ transaction: txnJson });
  } catch (err) {
    next(err);
  }
}

router.post(
  '/',
  auth,
  validate({
    chat_id: { required: true, type: 'string' },
    type: { required: true, type: 'string', enum: ['send', 'receive'] },
    amount: { required: true, type: 'number', min: 0.01 },
    transaction_date: { required: true, type: 'string' },
  }),
  createTransaction
);

router.post(
  '/create',
  auth,
  validate({
    chat_id: { required: true, type: 'string' },
    type: { required: true, type: 'string', enum: ['send', 'receive'] },
    amount: { required: true, type: 'number', min: 0.01 },
    transaction_date: { required: true, type: 'string' },
  }),
  createTransaction
);

// ── POST /v1/transactions/:id/accept ────────────────────
router.post('/:id/accept', auth, async (req, res, next) => {
  try {
    const txn = await findAndAuthorize(req, res);
    if (!txn) return;

    txn.status = 'accepted';
    await txn.save();

    // Update ledger balance
    await updateLedger(txn);

    // Emit socket event
    emitTxnUpdate(txn);

    // Create system message
    await createSystemMessage(
      txn.chat_id,
      `Transaction of ${txn.amount} BDT was accepted`
    );

    // Notify the transaction creator that it was accepted
    sendPushToUser(
      txn.creator_id.toString(),
      {
        title: 'Transaction Accepted',
        body: `Your transaction of ${txn.amount} BDT was accepted`,
      },
      {
        type: 'transaction_accepted',
        chat_id: txn.chat_id.toString(),
        transaction_id: txn._id.toString(),
      }
    );

    res.json({ transaction: formatTxn(txn) });
  } catch (err) {
    next(err);
  }
});

// ── POST /v1/transactions/:id/reject ────────────────────
router.post('/:id/reject', auth, async (req, res, next) => {
  try {
    const txn = await findAndAuthorize(req, res);
    if (!txn) return;

    txn.status = 'rejected';
    await txn.save();

    emitTxnUpdate(txn);

    await createSystemMessage(
      txn.chat_id,
      `Transaction of ${txn.amount} BDT was rejected`
    );

    // Notify the transaction creator that it was rejected
    sendPushToUser(
      txn.creator_id.toString(),
      {
        title: 'Transaction Rejected',
        body: `Your transaction of ${txn.amount} BDT was rejected`,
      },
      {
        type: 'transaction_rejected',
        chat_id: txn.chat_id.toString(),
        transaction_id: txn._id.toString(),
      }
    );

    res.json({ transaction: formatTxn(txn) });
  } catch (err) {
    next(err);
  }
});

// ── Helpers ─────────────────────────────────────────────

/**
 * Find a pending transaction by ID and verify the requesting user is the receiver
 * (i.e. the person who should accept/reject it).
 */
async function findAndAuthorize(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ message: 'Invalid transaction ID' });
    return null;
  }
  const txn = await Transaction.findById(id);
  if (!txn) {
    res.status(404).json({ message: 'Transaction not found' });
    return null;
  }
  if (txn.status !== 'pending') {
    res.status(400).json({ message: `Transaction already ${txn.status}` });
    return null;
  }
  // Only the receiver (the other party) can accept/reject
  if (!txn.receiver_id.equals(req.user._id)) {
    res.status(403).json({ message: 'Only the receiver can accept or reject this transaction' });
    return null;
  }
  return txn;
}

/**
 * When a transaction is accepted, update the ledger balance.
 * Ledger.balance is from the perspective of ledger.user_id.
 *   - If the creator *sent* money → creator balance goes down, receiver goes up
 *   - If the creator *received* money → creator balance goes up, receiver goes down
 */
async function updateLedger(txn) {
  let ledger = await Ledger.findOne({ chat_id: txn.chat_id });
  if (!ledger) return;

  const creatorIsOwner = ledger.user_id.toString() === txn.creator_id.toString();

  if (txn.type === 'send') {
    // Creator sent money → creator's balance decreases (they gave money)
    ledger.balance += creatorIsOwner ? -txn.amount : txn.amount;
  } else {
    // Creator received money → creator's balance increases (they got money)
    ledger.balance += creatorIsOwner ? txn.amount : -txn.amount;
  }

  await ledger.save();
}

function emitTxnUpdate(txn) {
  try {
    const io = getIO();
    io.to(`chat:${txn.chat_id}`).emit('transaction_update', formatTxn(txn));
  } catch {
    // ignore
  }
}

async function createSystemMessage(chatId, text) {
  const message = await Message.create({
    chat_id: chatId,
    sender_id: chatId, // system messages use chatId as sender placeholder
    type: 'system',
    text,
    status: 'sent',
  });
  try {
    const io = getIO();
    io.to(`chat:${chatId}`).emit('new_message', formatMessage(message));
  } catch {
    // ignore
  }
}

function formatTxn(t) {
  const obj = t.toJSON ? t.toJSON() : t;
  return {
    id: (obj.id || obj._id).toString(),
    chat_id: (obj.chat_id || '').toString(),
    creator_id: (obj.creator_id || '').toString(),
    receiver_id: (obj.receiver_id || '').toString(),
    type: obj.type,
    amount: obj.amount,
    note: obj.note || null,
    transaction_date: obj.transaction_date
      ? new Date(obj.transaction_date).toISOString()
      : new Date().toISOString(),
    status: obj.status,
    created_at: obj.created_at
      ? new Date(obj.created_at).toISOString()
      : new Date().toISOString(),
    updated_at: obj.updated_at
      ? new Date(obj.updated_at).toISOString()
      : new Date().toISOString(),
  };
}

function formatMessage(m) {
  const obj = m.toJSON ? m.toJSON() : m;
  return {
    id: (obj.id || obj._id).toString(),
    chat_id: (obj.chat_id || '').toString(),
    sender_id: (obj.sender_id || '').toString(),
    type: obj.type || 'text',
    text: obj.text || null,
    transaction: obj.transaction ? formatTxn(obj.transaction) : null,
    status: obj.status || 'sent',
    created_at: obj.created_at
      ? new Date(obj.created_at).toISOString()
      : new Date().toISOString(),
  };
}

module.exports = router;
