const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const Chat = require('../models/Chat');
const Message = require('../models/Message');
const Ledger = require('../models/Ledger');
const User = require('../models/User');
const { getIO } = require('../socket');
const { findOrCreateGuestByPhone } = require('../utils/guest-users');
const { sendPushToUser } = require('../utils/push');

const router = express.Router();

// ── GET /v1/chats ───────────────────────────────────────
// Query: page, limit
router.get('/', auth, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;
    const userId = req.user._id;

    const chats = await Chat.find({ participant_ids: userId })
      .sort({ updated_at: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'last_message',
        populate: { path: 'transaction' },
      })
      .lean();

    // Attach other_user, ledger, unread_count to each chat
    const enriched = await Promise.all(
      chats.map(async (chat) => {
        const otherUserId = chat.participant_ids.find(
          (p) => p.toString() !== userId.toString()
        );
        const [otherUser, ledger, unreadCount] = await Promise.all([
          otherUserId ? User.findById(otherUserId).lean() : null,
          Ledger.findOne({ chat_id: chat._id }).lean(),
          Message.countDocuments({
            chat_id: chat._id,
            sender_id: { $ne: userId },
            status: { $ne: 'seen' },
          }),
        ]);

        const chatJson = formatChat(chat);
        chatJson.other_user = otherUser ? formatUser(otherUser) : null;
        chatJson.ledger = ledger ? formatLedger(ledger, userId) : null;
        chatJson.unread_count = unreadCount;
        if (chat.last_message) {
          chatJson.last_message = formatMessage(chat.last_message);
        }
        return chatJson;
      })
    );

    res.json({ data: enriched, page, limit });
  } catch (err) {
    next(err);
  }
});

// ── POST /v1/chats and /v1/chats/start ─────────────────
// Body: { phone, name? }  — find-or-create a 1:1 chat with registered or guest user.
async function startChatWithPhone(req, res, next) {
  try {
    const { user: otherUser, isGuest } = await findOrCreateGuestByPhone(
      req.body.phone,
      req.body.name
    );

    if (otherUser._id.equals(req.user._id)) {
      return res.status(400).json({ message: 'Cannot create a chat with yourself' });
    }

    // Check for existing chat between the two users.
    let chat = await Chat.findOne({
      participant_ids: { $all: [req.user._id, otherUser._id], $size: 2 },
    });

    if (!chat) {
      chat = await Chat.create({
        participant_ids: [req.user._id, otherUser._id],
        is_guest_chat: isGuest,
      });

      // Initialise ledger for this chat.
      await Ledger.create({
        chat_id: chat._id,
        balance: 0,
        user_id: req.user._id,
        other_user_id: otherUser._id,
      });
    } else if (chat.is_guest_chat !== isGuest) {
      // Keep chat metadata in sync if guest converts to registered later.
      chat.is_guest_chat = isGuest;
      await chat.save();
    }

    const chatJson = formatChat(chat.toJSON ? chat.toJSON() : chat);
    chatJson.other_user = formatUser(otherUser.toJSON ? otherUser.toJSON() : otherUser);

    res.status(201).json(chatJson);
  } catch (err) {
    next(err);
  }
}

router.post(
  '/',
  auth,
  validate({
    phone: { required: true, type: 'string' },
    name: { required: false, type: 'string' },
  }),
  startChatWithPhone
);
router.post(
  '/start',
  auth,
  validate({
    phone: { required: true, type: 'string' },
    name: { required: false, type: 'string' },
  }),
  startChatWithPhone
);

// ── GET /v1/chats/:chatId/messages ──────────────────────
router.get('/:chatId/messages', auth, async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return res.status(400).json({ message: 'Invalid chat ID' });
    }

    // Verify user is a participant
    const chat = await Chat.findById(chatId);
    if (!chat || !chat.participant_ids.some((p) => p.equals(req.user._id))) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const messages = await Message.find({ chat_id: chatId })
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .populate('transaction')
      .lean();

    res.json({ data: messages.map(formatMessage), page, limit });
  } catch (err) {
    next(err);
  }
});

// ── POST /v1/chats/:chatId/messages ─────────────────────
// Body: { text, type }
router.post(
  '/:chatId/messages',
  auth,
  validate({ text: { required: true, type: 'string' } }),
  async (req, res, next) => {
    try {
      const { chatId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(chatId)) {
        return res.status(400).json({ message: 'Invalid chat ID' });
      }

      const chat = await Chat.findById(chatId);
      if (!chat || !chat.participant_ids.some((p) => p.equals(req.user._id))) {
        return res.status(404).json({ message: 'Chat not found' });
      }

      // Check if recipient is in the chat room
      let recipientInRoom = false;
      try {
        const io = getIO();
        const recipientIdObj = chat.participant_ids.find(
          (p) => p.toString() !== req.user._id.toString()
        );
        const recipientIdStr = recipientIdObj?.toString();
        const chatRoom = io.sockets.adapter.rooms.get(`chat:${chatId}`);
        if (recipientIdStr && chatRoom) {
          recipientInRoom = [...chatRoom].some(sid => {
            const s = io.sockets.sockets.get(sid);
            return s?.user?._id?.toString() === recipientIdStr;
          });
        }
      } catch {
        // Socket may not be initialised
      }

      const initialStatus = recipientInRoom ? 'delivered' : 'sent';

      const message = await Message.create({
        chat_id: chatId,
        sender_id: req.user._id,
        type: req.body.type || 'text',
        text: req.body.text,
        status: initialStatus,
      });

      // Update chat's last_message
      chat.last_message = message._id;
      await chat.save();

      const messageJson = formatMessage(message.toJSON ? message.toJSON() : message);

      // Broadcast via Socket.IO to the chat room
      try {
        const io = getIO();
        io.to(`chat:${chatId}`).emit('new_message', messageJson);
      } catch {
        // Socket may not be initialised in tests
      }

      // Send push notification to the other participant
      const recipientId = chat.participant_ids.find(
        (p) => p.toString() !== req.user._id.toString()
      );
      if (recipientId) {
        const sender = await User.findById(req.user._id).lean();
        const senderName = sender?.name || 'Someone';
        sendPushToUser(
          recipientId.toString(),
          {
            title: senderName,
            body: req.body.text.length > 100
              ? req.body.text.substring(0, 100) + '…'
              : req.body.text,
          },
          {
            type: 'new_message',
            chat_id: chatId,
            message_id: messageJson.id,
          }
        );
      }

      res.status(201).json(messageJson);
    } catch (err) {
      next(err);
    }
  }
);

// ── GET /v1/chats/:chatId/ledger ────────────────────────
router.get('/:chatId/ledger', auth, async (req, res, next) => {
  try {
    const { chatId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(chatId)) {
      return res.status(400).json({ message: 'Invalid chat ID' });
    }

    const chat = await Chat.findById(chatId);
    if (!chat || !chat.participant_ids.some((p) => p.equals(req.user._id))) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    let ledger = await Ledger.findOne({ chat_id: chatId }).lean();
    if (!ledger) {
      // Auto-create if missing
      const otherUserId = chat.participant_ids.find(
        (p) => p.toString() !== req.user._id.toString()
      );
      ledger = await Ledger.create({
        chat_id: chatId,
        balance: 0,
        user_id: req.user._id,
        other_user_id: otherUserId,
      });
      ledger = ledger.toJSON();
    }

    res.json(formatLedger(ledger, req.user._id));
  } catch (err) {
    next(err);
  }
});

// ── Helpers ─────────────────────────────────────────────

function formatUser(u) {
  return {
    id: (u.id || u._id).toString(),
    name: u.name || null,
    email: u.email || null,
    phone: u.phone || null,
    type: u.type || (u.is_guest ? 'guest' : 'registered'),
    avatar_url: u.avatar_url || null,
    is_guest: u.is_guest || false,
    is_phone_verified: u.is_phone_verified || false,
    created_at: (u.created_at || u.createdAt || new Date()).toISOString
      ? (u.created_at || u.createdAt || new Date()).toISOString()
      : u.created_at,
  };
}

function formatChat(c) {
  return {
    id: (c.id || c._id).toString(),
    participant_ids: (c.participant_ids || []).map((p) => p.toString()),
    is_guest_chat: c.is_guest_chat || false,
    last_message: null,
    other_user: null,
    ledger: null,
    unread_count: 0,
    created_at: (c.created_at || c.createdAt || new Date()).toISOString
      ? new Date(c.created_at || c.createdAt).toISOString()
      : c.created_at,
    updated_at: (c.updated_at || c.updatedAt || new Date()).toISOString
      ? new Date(c.updated_at || c.updatedAt).toISOString()
      : c.updated_at,
  };
}

function formatMessage(m) {
  const hasPopulatedTransaction =
    m.transaction && typeof m.transaction === 'object' && (m.transaction._id || m.transaction.id);

  const obj = {
    id: (m.id || m._id).toString(),
    chat_id: (m.chat_id || '').toString(),
    sender_id: (m.sender_id || '').toString(),
    type: m.type || 'text',
    text: m.text || null,
    transaction: hasPopulatedTransaction ? formatTransaction(m.transaction) : null,
    status: m.status || 'sent',
    created_at: m.created_at
      ? new Date(m.created_at).toISOString()
      : new Date().toISOString(),
  };
  return obj;
}

function formatTransaction(t) {
  return {
    id: (t.id || t._id).toString(),
    chat_id: (t.chat_id || '').toString(),
    creator_id: (t.creator_id || '').toString(),
    receiver_id: (t.receiver_id || '').toString(),
    type: t.type,
    amount: t.amount,
    note: t.note || null,
    transaction_date: t.transaction_date
      ? new Date(t.transaction_date).toISOString()
      : new Date().toISOString(),
    status: t.status || 'pending',
    created_at: t.created_at
      ? new Date(t.created_at).toISOString()
      : new Date().toISOString(),
    updated_at: t.updated_at
      ? new Date(t.updated_at).toISOString()
      : new Date().toISOString(),
  };
}

function formatLedger(l, requestingUserId) {
  const isOwner = l.user_id.toString() === requestingUserId.toString();
  return {
    id: (l.id || l._id).toString(),
    chat_id: (l.chat_id || '').toString(),
    balance: isOwner ? l.balance : -l.balance,
    user_id: requestingUserId.toString(),
    other_user_id: isOwner
      ? (l.other_user_id || '').toString()
      : (l.user_id || '').toString(),
    updated_at: l.updated_at
      ? new Date(l.updated_at).toISOString()
      : new Date().toISOString(),
  };
}

module.exports = router;
