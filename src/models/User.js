const mongoose = require('mongoose');
const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, default: null },
    email: { type: String, trim: true, lowercase: true, default: undefined },
    phone: { type: String, trim: true, default: undefined },
    type: {
      type: String,
      enum: ['registered', 'guest'],
      default: 'registered',
    },
    avatar_url: { type: String, default: null },
    is_guest: { type: Boolean, default: false },
    is_phone_verified: { type: Boolean, default: false },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.createdAt = ret.created_at;
        ret.type = ret.type || (ret.is_guest ? 'guest' : 'registered');
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Optional identity fields: enforce uniqueness only for present values.
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ phone: 1 }, { unique: true, sparse: true });

// Keep legacy `is_guest` and new `type` in sync.
userSchema.pre('save', function syncGuestFlags(next) {
  // Normalize nullable unique fields so null does not hit unique indexes.
  if (this.email == null || this.email === '') this.email = undefined;
  if (this.phone == null || this.phone === '') this.phone = undefined;

  if (this.type === 'guest') {
    this.is_guest = true;
  }
  if (this.is_guest) {
    this.type = 'guest';
  } else if (!this.type) {
    this.type = 'registered';
  }
  next();
});

module.exports = mongoose.model('User', userSchema);
