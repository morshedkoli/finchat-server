const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const mongoose = require('mongoose');
const config = require('./config');
const { isFirebaseInitialized } = require('./utils/push');

const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chats');
const transactionRoutes = require('./routes/transactions');
const messageRoutes = require('./routes/messages');
const userRoutes = require('./routes/users');
const deviceRoutes = require('./routes/devices');

const app = express();

// ── Security & parsing ──────────────────────────────────
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// ── Rate limiting ───────────────────────────────────────
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15 min
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ── Routes (all prefixed /v1) ───────────────────────────
app.use('/v1/auth', authRoutes);
app.use('/v1/chats', chatRoutes);
app.use('/v1/messages', messageRoutes);
app.use('/v1/transactions', transactionRoutes);
app.use('/v1/users', userRoutes);
app.use('/v1/devices', deviceRoutes);

// ── Status / Health check ────────────────────────────────
app.get('/', async (_req, res) => {
  const uptime = process.uptime();
  const hours = Math.floor(uptime / 3600);
  const minutes = Math.floor((uptime % 3600) / 60);
  const seconds = Math.floor(uptime % 60);

  // MongoDB
  let mongodb = { status: 'down' };
  try {
    const state = mongoose.connection.readyState;
    // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
    if (state === 1) {
      await mongoose.connection.db.admin().ping();
      mongodb = { status: 'connected' };
    } else {
      mongodb = { status: ['disconnected', 'connected', 'connecting', 'disconnecting'][state] || 'unknown' };
    }
  } catch (err) {
    mongodb = { status: 'error', message: err.message };
  }

  // Firebase (FCM)
  const firebase = { status: isFirebaseInitialized() ? 'initialized' : 'not initialized' };

  // Resend (Email)
  const resend = { status: config.resend.apiKey ? 'configured' : 'not configured' };

  // Socket.IO
  let socketio = { status: 'not initialized' };
  try {
    const { getIO } = require('./socket');
    const io = getIO();
    const sockets = await io.fetchSockets();
    socketio = { status: 'running', activeConnections: sockets.length };
  } catch {
    socketio = { status: 'not initialized' };
  }

  // JWT
  const jwt = { status: config.jwt.secret && config.jwt.secret !== 'dev_jwt_secret' ? 'configured' : 'using defaults' };

  const allOk = mongodb.status === 'connected' &&
    firebase.status === 'initialized' &&
    resend.status === 'configured' &&
    socketio.status === 'running' &&
    jwt.status === 'configured';

  res.json({
    server: 'FinChat API',
    status: allOk ? 'all services operational' : 'degraded',
    uptime: `${hours}h ${minutes}m ${seconds}s`,
    services: {
      mongodb,
      firebase,
      resend,
      socketio,
      jwt,
    },
  });
});

// ── 404 ─────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ message: 'Not found' });
});

// ── Error handler ───────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
  });
});

module.exports = app;
