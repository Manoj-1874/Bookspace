const express = require('express');
const Book = require('../models/Book');
const Loan = require('../models/Loan');
const { authenticateToken } = require('../middleware/authMiddleware');
const router = express.Router();

// GET /api/dashboard/stats - Get dashboard statistics for librarian
router.get('/stats', authenticateToken, async (req, res) => {
    try {
        // Get all books and calculate totals
        const allBooks = await Book.find();
        const totalCopies = allBooks.reduce((sum, book) => sum + book.totalCopies, 0);
        const availableCopies = allBooks.reduce((sum, book) => sum + book.availableCopies, 0);

        // Get recent loans
        const recentLoans = await Loan.find()
            .populate('book', 'title')
            .populate('user', 'name')
            .sort({ loanDate: -1 })
            .limit(10);

        // Get recent books
        const recentBooks = await Book.find()
            .sort({ createdAt: -1 })
            .limit(5);

        const stats = {
            totalCopies,
            availableCopies,
            recentLoans,
            recentBooks
        };

        res.json({ success: true, stats });
    } catch (error) {
        console.error('Error fetching dashboard stats:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch dashboard statistics' });
    }
});

// GET /api/dashboard/recent-activity - Get recent activity for librarian dashboard
router.get('/recent-activity', authenticateToken, async (req, res) => {
    try {
        // Check if user is librarian
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }

        // Get recent downloads
        let recentDownloads = [];
        try {
            const Download = require('../models/Download');
            recentDownloads = await Download.find()
                .populate('user', 'name email')
                .populate('book', 'title author tokenCost')
                .sort({ downloadDate: -1 })
                .limit(10);
        } catch (downloadErr) {
            console.warn('Download model not available:', downloadErr.message);
        }

        // Get recent book additions
        const recentBooks = await Book.find()
            .sort({ createdAt: -1 })
            .limit(5)
            .select('title author coverImage createdAt');

        // Get recent user registrations
        const User = require('../models/User');
        const recentUsers = await User.find()
            .sort({ createdAt: -1 })
            .limit(5)
            .select('name email tokens role createdAt');

        // Calculate download statistics
        const totalDownloads = recentDownloads.length > 0 ? 
            await require('../models/Download').countDocuments() : 0;

        const activity = {
            recentDownloads: recentDownloads.slice(0, 5), // Show only 5 most recent
            recentBooks,
            recentUsers,
            totalDownloads,
            lastUpdated: new Date()
        };

        res.json({ 
            success: true, 
            activity 
        });
    } catch (error) {
        console.error('Error fetching recent activity:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to fetch recent activity' 
        });
    }
});

module.exports = router;