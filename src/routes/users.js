const express = require('express');
const auth = require('../middleware/auth');
const User = require('../models/User');

const router = express.Router();

// ── GET /v1/users/phone/:phone ──────────────────────────
router.get('/phone/:phone', auth, async (req, res, next) => {
  try {
    const user = await User.findOne({ phone: req.params.phone });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json(user.toJSON());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
