const mongoose = require('mongoose');

const downloadSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    book: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Book',
        required: true
    },
    downloadDate: {
        type: Date,
        default: Date.now,
        index: true
    },
    tokenCost: {
        type: Number,
        default: 1,
        min: 0
    },
    fileSize: {
        type: String,
        default: '2.5 MB'
    },
    status: {
        type: String,
        enum: ['completed', 'failed', 'pending'],
        default: 'completed'
    },
    downloadCount: {
        type: Number,
        default: 1
    },
    lastAccessDate: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true
});

// Compound index for efficient queries
downloadSchema.index({ user: 1, book: 1 });
downloadSchema.index({ user: 1, downloadDate: -1 });

// Method to check if user already downloaded this book
downloadSchema.statics.hasUserDownloaded = function(userId, bookId) {
    return this.findOne({ user: userId, book: bookId });
};

// Method to increment download count for re-downloads
downloadSchema.methods.incrementDownload = function() {
    this.downloadCount += 1;
    this.lastAccessDate = new Date();
    return this.save();
};

module.exports = mongoose.model('Download', downloadSchema);
