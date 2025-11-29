const mongoose = require('mongoose');

const paymentRequestSchema = new mongoose.Schema({
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    code: { 
        type: String, 
        required: true, 
        unique: true 
    },
    planType: { 
        type: String, 
        enum: ['basic', 'standard', 'premium'], 
        required: true,
        default: 'standard'
    },
    amount: { 
        type: Number, 
        required: true,
        default: 180
    },
    tokensRequested: { 
        type: Number, 
        required: true,
        default: 40
    },
    tokensGranted: {
        type: Number,
        default: 0
    },
    status: { 
        type: String, 
        enum: ['pending', 'approved', 'rejected'], 
        default: 'pending' 
    },
    processedBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User' 
    },
    processedAt: { 
        type: Date 
    },
    rejectionReason: { 
        type: String 
    }
}, { 
    timestamps: true 
});

// Add indexes for efficient queries
paymentRequestSchema.index({ status: 1, createdAt: -1 });
paymentRequestSchema.index({ user: 1, status: 1 });
paymentRequestSchema.index({ code: 1 });

module.exports = mongoose.model('PaymentRequest', paymentRequestSchema);
