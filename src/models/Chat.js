const mongoose = require('mongoose');
const { Schema } = mongoose;

const chatSchema = new Schema(
  {
    participant_ids: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    is_guest_chat: { type: Boolean, default: false },
    last_message: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        // Convert ObjectId array to string array
        if (ret.participant_ids) {
          ret.participant_ids = ret.participant_ids.map((p) =>
            typeof p === 'object' && p._id ? p._id.toString() : p.toString()
          );
        }
        ret.members = ret.participant_ids || [];
        return ret;
      },
    },
  }
);

chatSchema.index({ participant_ids: 1 });
chatSchema.index({ updated_at: -1 });

module.exports = mongoose.model('Chat', chatSchema);
