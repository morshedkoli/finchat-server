const mongoose = require('mongoose');
const { Schema } = mongoose;

const transactionSchema = new Schema(
  {
    chat_id: { type: Schema.Types.ObjectId, ref: 'Chat', required: true, index: true },
    creator_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    receiver_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['send', 'receive'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    note: { type: String, default: null },
    transaction_date: { type: Date, required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending',
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.chat_id = ret.chat_id?.toString?.() ?? ret.chat_id;
        ret.creator_id = ret.creator_id?.toString?.() ?? ret.creator_id;
        ret.receiver_id = ret.receiver_id?.toString?.() ?? ret.receiver_id;
        ret.chatId = ret.chat_id;
        ret.senderId = ret.creator_id;
        ret.receiverId = ret.receiver_id;
        ret.createdAt = ret.created_at;
        ret.transaction_date = ret.transaction_date?.toISOString?.() ?? ret.transaction_date;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('Transaction', transactionSchema);
