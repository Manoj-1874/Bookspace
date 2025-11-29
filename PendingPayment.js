const mongoose = require('mongoose');

const pendingPaymentSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    planType: { type: String, enum: ['monthly', 'yearly'], required: true },
    tokensToGrant: { type: Number, required: true },
    status: { type: String, enum: ['pending', 'completed'], default: 'pending' }
}, { timestamps: true });

module.exports = mongoose.model('PendingPayment', pendingPaymentSchema);