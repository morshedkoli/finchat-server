const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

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

// ── Health check ────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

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
