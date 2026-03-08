const crypto = require('crypto');
const express = require('express');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const User = require('../models/User');
const Otp = require('../models/Otp');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../utils/jwt');
const { sendOtpEmail } = require('../utils/mailer');

const router = express.Router();

const OTP_EXPIRY_MINUTES = 5;
const MAX_OTP_ATTEMPTS = 5;

// ── POST /v1/auth/send-otp ──────────────────────────────
// Body: { email }
router.post(
  '/send-otp',
  validate({
    email: { required: true, type: 'string', isEmail: true },
  }),
  async (req, res, next) => {
    try {
      const { email } = req.body;
      const normalizedEmail = email.trim().toLowerCase();

      // Invalidate any previous unused OTPs for this email
      await Otp.updateMany(
        { email: normalizedEmail, used: false },
        { $set: { used: true } }
      );

      // Generate a 6-digit OTP
      const code = crypto.randomInt(100000, 999999).toString();

      await Otp.create({
        email: normalizedEmail,
        code,
        expires_at: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),
      });

      await sendOtpEmail(normalizedEmail, code);

      res.json({ message: 'OTP sent to your email' });
    } catch (err) {
      next(err);
    }
  }
);

// ── POST /v1/auth/verify-otp ────────────────────────────
// Body: { email, otp, name? }
router.post(
  '/verify-otp',
  validate({
    email: { required: true, type: 'string', isEmail: true },
    otp: { required: true, type: 'string' },
  }),
  async (req, res, next) => {
    try {
      const { email, otp, name } = req.body;
      const normalizedEmail = email.trim().toLowerCase();

      const otpDoc = await Otp.findOne({
        email: normalizedEmail,
        used: false,
      }).sort({ created_at: -1 });

      if (!otpDoc) {
        return res.status(400).json({ message: 'No OTP found. Please request a new one.' });
      }

      if (otpDoc.expires_at < new Date()) {
        otpDoc.used = true;
        await otpDoc.save();
        return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
      }

      if (otpDoc.attempts >= MAX_OTP_ATTEMPTS) {
        otpDoc.used = true;
        await otpDoc.save();
        return res.status(429).json({ message: 'Too many attempts. Please request a new OTP.' });
      }

      if (otpDoc.code !== otp) {
        otpDoc.attempts += 1;
        await otpDoc.save();
        return res.status(400).json({ message: 'Invalid OTP' });
      }

      // OTP is valid — mark as used
      otpDoc.used = true;
      await otpDoc.save();

      // Find or create user
      let user = await User.findOne({ email: normalizedEmail });
      let isNewUser = false;

      if (!user) {
        isNewUser = true;
        user = await User.create({
          email: normalizedEmail,
          name: name || null,
          type: 'registered',
          is_guest: false,
          is_phone_verified: false,
        });
      }

      const token = signAccessToken(user._id.toString());
      const refreshToken = signRefreshToken(user._id.toString());

      res.json({
        token,
        refresh_token: refreshToken,
        user: user.toJSON(),
        is_new_user: isNewUser,
        needs_phone: !user.is_phone_verified,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── POST /v1/auth/refresh ───────────────────────────────
// Body: { refresh_token }
router.post(
  '/refresh',
  validate({ refresh_token: { required: true, type: 'string' } }),
  async (req, res, next) => {
    try {
      const { refresh_token: rt } = req.body;
      const payload = verifyRefreshToken(rt);
      const user = await User.findById(payload.sub);
      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }
      const token = signAccessToken(user._id.toString());
      res.json({ token });
    } catch {
      return res.status(401).json({ message: 'Invalid refresh token' });
    }
  }
);

// ── PUT /v1/auth/verify-phone ───────────────────────────
// Body: { phone }
router.put(
  '/verify-phone',
  auth,
  validate({ phone: { required: true, type: 'string', isPhone: true } }),
  async (req, res, next) => {
    try {
      const { phone } = req.body;

      // Check if phone is already taken by another user
      const existing = await User.findOne({ phone, _id: { $ne: req.user._id } });
      if (existing) {
        return res.status(409).json({ message: 'Phone number already in use' });
      }

      req.user.phone = phone;
      req.user.is_phone_verified = true;
      await req.user.save();

      res.json({ user: req.user.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

// ── GET /v1/auth/profile ────────────────────────────────
router.get('/profile', auth, (req, res) => {
  res.json(req.user.toJSON());
});

// ── PUT /v1/auth/profile ────────────────────────────────
router.put('/profile', auth, async (req, res, next) => {
  try {
    const allowed = ['name', 'avatar_url'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        req.user[key] = req.body[key];
      }
    }
    await req.user.save();
    res.json(req.user.toJSON());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
