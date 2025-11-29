const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['bot', 'user', 'librarian', 'system'],
        required: true
    },
    message: {
        type: String,
        required: true
    },
    senderName: String,
    timestamp: {
        type: Date,
        default: Date.now
    }
});

const chatSessionSchema = new mongoose.Schema({
    sessionId: {
        type: String,
        required: true,
        unique: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    userName: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['active', 'waiting_for_librarian', 'with_librarian', 'resolved'],
        default: 'active'
    },
    messages: [messageSchema],
    librarianId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    librarianName: String,
    startTime: {
        type: Date,
        default: Date.now
    },
    endTime: Date,
    lastActivity: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true
});

// Index for better query performance
chatSessionSchema.index({ userId: 1, createdAt: -1 });
chatSessionSchema.index({ librarianId: 1, status: 1 });
chatSessionSchema.index({ status: 1 });
chatSessionSchema.index({ lastActivity: 1 });

// Method to add message to session
chatSessionSchema.methods.addMessage = function(messageData) {
    this.messages.push({
        id: messageData.id || `msg_${Date.now()}`,
        type: messageData.type,
        message: messageData.message,
        senderName: messageData.senderName,
        timestamp: messageData.timestamp || new Date()
    });
    this.lastActivity = new Date();
    return this.save();
};

// Static method to cleanup old resolved sessions
chatSessionSchema.statics.cleanup = function() {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return this.deleteMany({
        status: 'resolved',
        endTime: { $lt: sevenDaysAgo }
    });
};

// Static method to get user's recent sessions
chatSessionSchema.statics.getUserSessions = function(userId, limit = 5) {
    return this.find({ userId })
        .sort({ lastActivity: -1 })
        .limit(limit)
        .select('sessionId status messages startTime endTime lastActivity librarianName');
};

// Static method to get active librarian queue
chatSessionSchema.statics.getLibrarianQueue = function() {
    return this.find({ status: 'waiting_for_librarian' })
        .sort({ startTime: 1 })
        .populate('userId', 'name email');
};

module.exports = mongoose.model('ChatSession', chatSessionSchema);
