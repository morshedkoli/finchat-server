const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const Chat = require('../models/Chat');
const Message = require('../models/Message');
const { getIO } = require('../socket');

const router = express.Router();

// ── POST /v1/messages/send ──────────────────────────────
// Body: { chat_id, content, type? }
router.post(
  '/send',
  auth,
  validate({
    chat_id: { required: true, type: 'string' },
    content: { required: true, type: 'string' },
    type: { required: false, type: 'string', enum: ['text', 'system'] },
  }),
  async (req, res, next) => {
    try {
      const { chat_id: chatId, content, type = 'text' } = req.body;

      if (!mongoose.Types.ObjectId.isValid(chatId)) {
        return res.status(400).json({ message: 'Invalid chat ID' });
      }

      const chat = await Chat.findById(chatId);
      if (!chat || !chat.participant_ids.some((p) => p.equals(req.user._id))) {
        return res.status(404).json({ message: 'Chat not found' });
      }

      const message = await Message.create({
        chat_id: chatId,
        sender_id: req.user._id,
        type,
        text: content,
        status: 'sent',
      });

      chat.last_message = message._id;
      await chat.save();

      const messageJson = formatMessage(message);

      try {
        const io = getIO();
        io.to(`chat:${chatId}`).emit('receive_message', messageJson);
        io.to(`chat:${chatId}`).emit('new_message', messageJson);
      } catch {
        // Socket might not be initialized in tests.
      }

      res.status(201).json(messageJson);
    } catch (err) {
      next(err);
    }
  }
);

function formatMessage(m) {
  const obj = m.toJSON ? m.toJSON() : m;
  return {
    id: (obj.id || obj._id).toString(),
    chat_id: (obj.chat_id || '').toString(),
    sender_id: (obj.sender_id || '').toString(),
    type: obj.type || 'text',
    text: obj.text || null,
    transaction: obj.transaction || null,
    status: obj.status || 'sent',
    created_at: obj.created_at
      ? new Date(obj.created_at).toISOString()
      : new Date().toISOString(),
  };
}

module.exports = router;
