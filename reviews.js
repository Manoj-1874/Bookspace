const express = require('express');
const Book = require('../models/Book');
const { authenticateToken } = require('../middleware/authMiddleware');
const router = express.Router();

// POST /api/reviews/:bookId - Add a review and/or rating to a book
router.post('/:bookId', authenticateToken, async (req, res) => {
    try {
        const { rating, text } = req.body;
        const book = await Book.findById(req.params.bookId);

        if (!book) {
            return res.status(404).json({ success: false, message: "Book not found." });
        }

        // Add the rating if provided
        if (rating && Number(rating) >= 1 && Number(rating) <= 5) {
            book.ratings.push(Number(rating));
        }

        // Add the review if text is provided
        if (text) {
            const review = {
                user: req.user.userId,
                name: req.user.name,
                text: text
            };
            book.reviews.push(review);
        }

        await book.save();
        res.status(201).json({ success: true, message: "Thank you for your feedback!" });

    } catch (error) {
        console.error("Error adding review:", error);
        res.status(500).json({ success: false, message: "Server error while adding review." });
    }
});

module.exports = router;