const mongoose = require('mongoose');
const { Schema } = mongoose;

const deviceSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fcm_token: { type: String, required: true },
    platform: { type: String, enum: ['android', 'ios', 'web'], required: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

deviceSchema.index({ user_id: 1, fcm_token: 1 }, { unique: true });

module.exports = mongoose.model('Device', deviceSchema);
