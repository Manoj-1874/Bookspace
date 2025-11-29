const express = require('express');
const Book = require('../models/Book');
const { authenticateToken } = require('../middleware/authMiddleware');
const router = express.Router();

// POST /api/waitlist/:bookId/join - Join the waitlist for a book
router.post('/:bookId/join', authenticateToken, async (req, res) => {
    try {
        const book = await Book.findById(req.params.bookId);
        if (!book) return res.status(404).json({ success: false, message: 'Book not found.' });
        
        // Prevent user from joining if already on the list
        if (book.waitlist.includes(req.user.userId)) {
            return res.status(400).json({ success: false, message: 'You are already on the waitlist for this book.' });
        }

        book.waitlist.push(req.user.userId);
        await book.save();
        res.json({ success: true, message: 'You have been added to the waitlist.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error joining waitlist.' });
    }
});

module.exports = router;