const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Book = require('../models/Book');
const Download = require('../models/Download');

// Record a download (called after successful download)
router.post('/record', auth, async (req, res) => {
    try {
        const { bookId, tokenCost, downloadDate } = req.body;
        
        if (!bookId) {
            return res.status(400).json({
                success: false,
                message: 'Book ID is required'
            });
        }
        
        // Check if download already exists
        const existingDownload = await Download.hasUserDownloaded(req.user.id, bookId);
        if (existingDownload) {
            // Update existing download
            await existingDownload.incrementDownload();
            
            res.json({
                success: true,
                download: existingDownload,
                message: 'Download record updated'
            });
            return;
        }
        
        // Create new download record
        const downloadRecord = new Download({
            user: req.user.id,
            book: bookId,
            tokenCost: tokenCost || 1,
            downloadDate: downloadDate || new Date(),
            status: 'completed'
        });
        
        await downloadRecord.save();
        
        // Populate book details
        await downloadRecord.populate('book');
        
        console.log('New download recorded:', downloadRecord._id);
        
        res.json({
            success: true,
            download: downloadRecord,
            message: 'Download recorded successfully'
        });
        
    } catch (error) {
        console.error('Error recording download:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to record download'
        });
    }
});

// Get user's downloads with full book information
router.get('/my-downloads', auth, async (req, res) => {
    try {
        const downloads = await Download.find({ user: req.user.id })
            .populate({
                path: 'book',
                select: 'title author coverImage pdfPath genre isbn description tokenCost'
            })
            .sort({ downloadDate: -1 })
            .limit(100);
        
        // Filter out downloads where book might have been deleted
        const validDownloads = downloads.filter(d => d.book);
        
        console.log(`Found ${validDownloads.length} downloads for user ${req.user.id}`);
        
        // Calculate file sizes and format data
        const formattedDownloads = validDownloads.map(download => ({
            _id: download._id,
            book: download.book,
            downloadDate: download.downloadDate,
            tokenCost: download.tokenCost,
            fileSize: download.fileSize || '2.5 MB',
            status: download.status,
            downloadCount: download.downloadCount || 1,
            lastAccessDate: download.lastAccessDate
        }));
        
        res.json({
            success: true,
            downloads: formattedDownloads
        });
        
    } catch (error) {
        console.error('Error fetching downloads:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch downloads'
        });
    }
});

// Check if user has downloaded a specific book
router.get('/check/:bookId', auth, async (req, res) => {
    try {
        const download = await Download.hasUserDownloaded(req.user.id, req.params.bookId);
        
        res.json({
            success: true,
            hasDownloaded: !!download,
            download: download || null
        });
    } catch (error) {
        console.error('Error checking download status:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to check download status'
        });
    }
});

// Delete download record (remove from user's library)
router.delete('/:downloadId', auth, async (req, res) => {
    try {
        const download = await Download.findOne({
            _id: req.params.downloadId,
            user: req.user.id
        });
        
        if (!download) {
            return res.status(404).json({
                success: false,
                message: 'Download not found'
            });
        }
        
        await Download.findByIdAndDelete(req.params.downloadId);
        
        res.json({
            success: true,
            message: 'Download removed from your library'
        });
    } catch (error) {
        console.error('Error removing download:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to remove download'
        });
    }
});

// Get all downloads (librarian only)
router.get('/all', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const downloads = await Download.find()
            .populate('user', 'name email')
            .populate('book', 'title author')
            .sort({ downloadDate: -1 })
            .limit(200);
        
        res.json({
            success: true,
            downloads
        });
        
    } catch (error) {
        console.error('Error fetching all downloads:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch downloads'
        });
    }
});

// Get download statistics (librarian only)
router.get('/stats', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const totalDownloads = await Download.countDocuments();
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const downloadsToday = await Download.countDocuments({
            downloadDate: { $gte: today }
        });
        
        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const downloadsThisWeek = await Download.countDocuments({
            downloadDate: { $gte: weekAgo }
        });
        
        const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const downloadsThisMonth = await Download.countDocuments({
            downloadDate: { $gte: monthAgo }
        });
        
        // Top downloaded books
        const topBooks = await Download.aggregate([
            {
                $group: {
                    _id: '$book',
                    downloads: { $sum: 1 }
                }
            },
            {
                $lookup: {
                    from: 'books',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'bookInfo'
                }
            },
            { $unwind: '$bookInfo' },
            { $sort: { downloads: -1 } },
            { $limit: 5 },
            {
                $project: {
                    title: '$bookInfo.title',
                    downloads: 1
                }
            }
        ]);
        
        const stats = {
            totalDownloads,
            downloadsToday,
            downloadsThisWeek,
            downloadsThisMonth,
            topBooks
        };
        
        res.json({
            success: true,
            stats
        });
        
    } catch (error) {
        console.error('Error fetching download stats:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch download statistics'
        });
    }
});

module.exports = router;
