const mongoose = require('mongoose');

const collectionSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },
    books: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Book'
    }],
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    displayOrder: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

// Add indexes
collectionSchema.index({ title: 1 });
collectionSchema.index({ createdBy: 1 });
collectionSchema.index({ isActive: 1, displayOrder: 1 });

// Method to add a book to collection
collectionSchema.methods.addBook = function(bookId) {
    if (!this.books.includes(bookId)) {
        this.books.push(bookId);
        return this.save();
    }
    return Promise.resolve(this);
};

// Method to remove a book from collection
collectionSchema.methods.removeBook = function(bookId) {
    this.books = this.books.filter(id => !id.equals(bookId));
    return this.save();
};

module.exports = mongoose.model('Collection', collectionSchema);