const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5
    },
    reviewText: {
        type: String,
        required: true,
        maxlength: 1000
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

const bookSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    author: {
        type: String,
        required: true
    },
    isbn: {
        type: String
    },
    genre: {
        type: String,
        required: true
    },
    description: {
        type: String
    },
    totalCopies: {
        type: Number,
        default: 1
    },
    availableCopies: {
        type: Number,
        default: 1
    },
    coverImage: {
        type: String
    },
    pdfPath: {
        type: String
    },
    tokenCost: {
        type: Number,
        default: 1
    },
    downloadCount: {
        type: Number,
        default: 0
    },
    reviews: [reviewSchema],
    ratings: [{
        type: Number,
        min: 1,
        max: 5
    }]
}, { 
    timestamps: true 
});

// Add indexes for better search performance
bookSchema.index({ title: 'text', author: 'text', genre: 'text' });
bookSchema.index({ genre: 1 });
bookSchema.index({ author: 1 });
bookSchema.index({ downloadCount: -1 });
bookSchema.index({ createdAt: -1 });

// Virtual for average rating
bookSchema.virtual('averageRating').get(function() {
    if (this.ratings && this.ratings.length > 0) {
        const sum = this.ratings.reduce((total, rating) => total + rating, 0);
        return Math.round((sum / this.ratings.length) * 10) / 10; // Round to 1 decimal place
    }
    return 0;
});

// Method to add a review
bookSchema.methods.addReview = function(userId, rating, reviewText) {
    // Remove existing review from same user
    this.reviews = this.reviews.filter(review => !review.user.equals(userId));
    
    // Add new review
    this.reviews.push({
        user: userId,
        rating: rating,
        reviewText: reviewText,
        createdAt: new Date()
    });
    
    // Update ratings array
    this.ratings = this.reviews.map(review => review.rating);
    
    return this.save();
};

// Method to increment download count
bookSchema.methods.incrementDownload = function() {
    this.downloadCount = (this.downloadCount || 0) + 1;
    return this.save();
};

// Add this method to track downloads
bookSchema.methods.incrementDownloadCount = function() {
    this.downloadCount = (this.downloadCount || 0) + 1;
    return this.save();
};

// Add this static method to get downloaded books for a user
bookSchema.statics.getDownloadedByUser = async function(userId) {
    const Download = require('./Download');
    const downloads = await Download.find({ user: userId }).populate('book');
    return downloads.map(d => d.book);
};

module.exports = mongoose.model('Book', bookSchema);
