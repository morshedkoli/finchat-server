const mongoose = require('mongoose');
const { Schema } = mongoose;

const ledgerSchema = new Schema(
  {
    chat_id: { type: Schema.Types.ObjectId, ref: 'Chat', required: true, unique: true },
    // balance is from user_id perspective: positive = receivable, negative = payable
    balance: { type: Number, default: 0 },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    other_user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.chat_id = ret.chat_id?.toString?.() ?? ret.chat_id;
        ret.user_id = ret.user_id?.toString?.() ?? ret.user_id;
        ret.other_user_id = ret.other_user_id?.toString?.() ?? ret.other_user_id;
        ret.userA = ret.user_id;
        ret.userB = ret.other_user_id;
        ret.updatedAt = ret.updated_at;
        delete ret._id;
        delete ret.__v;
        delete ret.created_at;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('Ledger', ledgerSchema);
