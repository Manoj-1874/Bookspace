const mongoose = require('mongoose');

const paymentCodeSchema = new mongoose.Schema({
    code: { 
        type: String, 
        required: true, 
        unique: true,
        index: true
    },
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    status: { 
        type: String, 
        enum: ['pending', 'completed', 'expired'], 
        default: 'pending' 
    },
    tokensGranted: { 
        type: Number, 
        default: 0 
    },
    approvedBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User' 
    },
    completedAt: { 
        type: Date 
    },
    createdAt: { 
        type: Date, 
        default: Date.now 
    }
});

// Add index for efficient queries
paymentCodeSchema.index({ status: 1, createdAt: -1 });
paymentCodeSchema.index({ code: 1, status: 1 });

module.exports = mongoose.model('PaymentCode', paymentCodeSchema);