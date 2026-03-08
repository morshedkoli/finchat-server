const mongoose = require('mongoose');
const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    chat_id: { type: Schema.Types.ObjectId, ref: 'Chat', required: true, index: true },
    sender_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['text', 'transaction', 'system'], default: 'text' },
    text: { type: String, default: null },
    transaction: { type: Schema.Types.ObjectId, ref: 'Transaction', default: null },
    status: {
      type: String,
      enum: ['sending', 'sent', 'delivered', 'seen', 'failed'],
      default: 'sent',
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.chat_id = ret.chat_id?.toString?.() ?? ret.chat_id;
        ret.sender_id = ret.sender_id?.toString?.() ?? ret.sender_id;
        ret.chatId = ret.chat_id;
        ret.senderId = ret.sender_id;
        ret.content = ret.text || null;
        ret.transactionId = ret.transaction?.toString?.() ?? ret.transaction ?? null;
        ret.createdAt = ret.created_at;
        delete ret._id;
        delete ret.__v;
        delete ret.updated_at;
        return ret;
      },
    },
  }
);

messageSchema.index({ chat_id: 1, created_at: -1 });

module.exports = mongoose.model('Message', messageSchema);
