const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('./config');
const User = require('./models/User');
const Message = require('./models/Message');
const Chat = require('./models/Chat');
const { sendPushToUser } = require('./utils/push');

let io;

/**
 * Initialise the Socket.IO server and wire up event handlers.
 */
function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    transports: ['websocket', 'polling'],
  });

  // ── Auth middleware ────────────────────────────────────
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const payload = jwt.verify(token, config.jwt.secret);
      const user = await User.findById(payload.sub);
      if (!user) return next(new Error('User not found'));
      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  // ── Connection handler ────────────────────────────────
  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    console.log(`Socket connected: ${userId}`);

    // Auto-join a personal room so we can push events to a specific user
    socket.join(`user:${userId}`);

    // Broadcast online status
    socket.broadcast.emit('user_online', { user_id: userId });

    // ── join_chat ───────────────────────────────────────
    socket.on('join_chat', async (data) => {
      const chatId = data?.chat_id;
      if (chatId) {
        socket.join(`chat:${chatId}`);
        console.log(`User ${userId} joined chat:${chatId}`);

        // Mark undelivered messages from the other user as 'delivered'
        try {
          const result = await Message.updateMany(
            {
              chat_id: chatId,
              sender_id: { $ne: socket.user._id },
              status: 'sent',
            },
            { $set: { status: 'delivered' } }
          );
          if (result.modifiedCount > 0) {
            // Notify the sender that their messages were delivered
            socket.to(`chat:${chatId}`).emit('message_delivered', {
              chat_id: chatId,
              delivered_to: userId,
            });
          }
        } catch (err) {
          console.error('join_chat deliver marking failed', err);
        }
      }
    });

    // ── leave_chat ──────────────────────────────────────
    socket.on('leave_chat', (data) => {
      const chatId = data?.chat_id;
      if (chatId) {
        socket.leave(`chat:${chatId}`);
      }
    });

    // ── typing / stop_typing ────────────────────────────
    socket.on('typing', (data) => {
      const chatId = data?.chat_id;
      if (chatId) {
        socket.to(`chat:${chatId}`).emit('typing', {
          chat_id: chatId,
          user_id: userId,
        });
      }
    });

    socket.on('stop_typing', (data) => {
      const chatId = data?.chat_id;
      if (chatId) {
        socket.to(`chat:${chatId}`).emit('stop_typing', {
          chat_id: chatId,
          user_id: userId,
        });
      }
    });

    // ── message_seen ────────────────────────────────────
    socket.on('message_seen', async (data) => {
      const { chat_id: chatId } = data || {};
      if (!chatId) return;

      // Mark all unseen messages from the other user as 'seen'
      const result = await Message.updateMany(
        {
          chat_id: chatId,
          sender_id: { $ne: socket.user._id },
          status: { $in: ['sent', 'delivered'] },
        },
        { $set: { status: 'seen' } }
      );

      if (result.modifiedCount > 0) {
        socket.to(`chat:${chatId}`).emit('message_seen', {
          chat_id: chatId,
          seen_by: userId,
        });
      }
    });

    // ── send_message (realtime) ────────────────────────
    // Payload: { chat_id, content, type? }
    socket.on('send_message', async (data) => {
      try {
        const chatId = data?.chat_id;
        const content = data?.content;
        const type = data?.type || 'text';

        if (!chatId || !content) return;

        const chat = await Chat.findById(chatId);
        if (!chat || !chat.participant_ids.some((p) => p.equals(socket.user._id))) {
          return;
        }

        // Check if recipient is currently in the chat room
        const recipientIdObj = chat.participant_ids.find(
          (p) => p.toString() !== socket.user._id.toString()
        );
        const recipientIdStr = recipientIdObj?.toString();
        const chatRoom = io.sockets.adapter.rooms.get(`chat:${chatId}`);
        const recipientInRoom = recipientIdStr && chatRoom && 
          [...chatRoom].some(sid => {
            const s = io.sockets.sockets.get(sid);
            return s?.user?._id?.toString() === recipientIdStr;
          });

        const initialStatus = recipientInRoom ? 'delivered' : 'sent';

        const message = await Message.create({
          chat_id: chatId,
          sender_id: socket.user._id,
          type,
          text: content,
          status: initialStatus,
        });

        chat.last_message = message._id;
        await chat.save();

        const payload = {
          id: message._id.toString(),
          chat_id: chatId,
          sender_id: socket.user._id.toString(),
          type,
          text: content,
          transaction: null,
          status: initialStatus,
          created_at: new Date(message.created_at).toISOString(),
        };

        // Keep compatibility with existing clients and requested event names.
        io.to(`chat:${chatId}`).emit('receive_message', payload);
        io.to(`chat:${chatId}`).emit('new_message', payload);

        // Send push notification to the other participant
        const recipientId = chat.participant_ids.find(
          (p) => p.toString() !== socket.user._id.toString()
        );
        if (recipientId) {
          const senderName = socket.user.name || 'Someone';
          sendPushToUser(
            recipientId.toString(),
            {
              title: senderName,
              body: content.length > 100 ? content.substring(0, 100) + '…' : content,
            },
            {
              type: 'new_message',
              chat_id: chatId,
              message_id: message._id.toString(),
            }
          );
        }
      } catch (err) {
        console.error('send_message failed', err);
      }
    });

    // ── disconnect ──────────────────────────────────────
    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${userId}`);
      socket.broadcast.emit('user_offline', { user_id: userId });
    });
  });

  return io;
}

function getIO() {
  if (!io) throw new Error('Socket.IO not initialised');
  return io;
}

module.exports = { initSocket, getIO };
