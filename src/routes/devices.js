const express = require('express');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const Device = require('../models/Device');

const router = express.Router();

// ── POST /v1/devices/register ───────────────────────────
// Body: { fcm_token, platform }
router.post(
  '/register',
  auth,
  validate({
    fcm_token: { required: true, type: 'string' },
    platform: { required: true, type: 'string', enum: ['android', 'ios', 'web'] },
  }),
  async (req, res, next) => {
    try {
      const { fcm_token, platform } = req.body;

      // Upsert: per user+token pair
      const device = await Device.findOneAndUpdate(
        { user_id: req.user._id, fcm_token },
        { user_id: req.user._id, fcm_token, platform },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      res.json(device.toJSON());
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
