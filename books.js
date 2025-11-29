const express = require('express');
const multer = require('multer');
const Book = require('../models/Book');
const Loan = require('../models/Loan');
const Notification = require('../models/Notification');
const { authenticateToken, isLibrarian } = require('../middleware/authMiddleware');
const router = express.Router();
const fs = require('fs');
const path = require('path');

// Multer setup for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)
});
const upload = multer({ storage: storage });

const pdfUpload = upload.single('bookPdf');

// POST /api/books - Add a new book (Librarian only)
router.post('/', authenticateToken, isLibrarian, pdfUpload, async (req, res) => {
    try {
        const { title, author, isbn, genre, description, totalCopies, coverImage } = req.body;

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Book PDF file is required.' });
        }

        const copies = parseInt(totalCopies);

        const book = new Book({
            title, author, isbn, genre, description,
            totalCopies: copies,
            availableCopies: copies,
            coverImage: coverImage,
            pdfPath: req.file.filename,
            addedBy: req.user.userId
        });
        
        await book.save();
        res.status(201).json({ success: true, message: 'Book added successfully', book });
    } catch (error) {
        console.error("Error adding book:", error); 
        if (error.code === 11000) {
            return res.status(400).json({ success: false, message: 'Book with this ISBN already exists.' });
        }
        res.status(500).json({ success: false, message: 'Server error adding book.' });
    }
});

// GET /api/books - Get all books
router.get('/', async (req, res) => {
    try {
        const books = await Book.find().sort({ createdAt: -1 });
        res.json({ success: true, books });
    } catch (error) {
        console.error("Error fetching books:", error);
        res.status(500).json({ success: false, message: 'Server error fetching books.' });
    }
});

// GET /api/books/top-rated - Get the top 5 highest-rated books
router.get('/top-rated', async (req, res) => {
    try {
        const topBooks = await Book.aggregate([
            {
                $addFields: {
                    averageRating: { $avg: '$ratings' }
                }
            },
            { $sort: { averageRating: -1 } },
            { $limit: 5 }
        ]);
        res.json({ success: true, books: topBooks });
    } catch (error) {
        console.error("Error fetching top-rated books:", error);
        res.status(500).json({ success: false, message: 'Server error fetching top-rated books.' });
    }
});

// POST /api/books/:id/borrow - Borrow a book
router.post('/:id/borrow', authenticateToken, async (req, res) => {
    try {
        const Book = require('../models/Book');
        const Loan = require('../models/Loan');
        
        const book = await Book.findById(req.params.id);
        if (!book) {
            return res.status(404).json({ success: false, message: 'Book not found' });
        }

        if (book.availableCopies <= 0) {
            return res.status(400).json({ success: false, message: 'No copies available' });
        }

        // Check if user already has an active loan for this book
        const existingLoan = await Loan.findOne({
            user: req.user.userId,
            book: req.params.id,
            status: { $in: ['active', 'overdue'] }
        });

        if (existingLoan) {
            return res.status(400).json({ success: false, message: 'You already have this book borrowed' });
        }

        // Create new loan
        const loan = new Loan({
            user: req.user.userId,
            book: req.params.id,
            loanDate: new Date(),
            dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 2 weeks from now
            status: 'active'
        });

        await loan.save();

        // Decrease available copies
        book.availableCopies -= 1;
        await book.save();

        res.json({ success: true, message: 'Book borrowed successfully' });
    } catch (error) {
        console.error('Error borrowing book:', error);
        res.status(500).json({ success: false, message: 'Failed to borrow book' });
    }
});

// POST /api/books/:id/return - Return a book
router.post('/:id/return', authenticateToken, async (req, res) => {
    try {
        const Loan = require('../models/Loan');
        const Book = require('../models/Book');
        
        console.log(`Return request: User ${req.user.userId} returning book ${req.params.id}`);
        
        // Find the active loan for this book and user
        const loan = await Loan.findOne({
            user: req.user.userId,
            book: req.params.id,
            status: { $in: ['active', 'overdue'] }
        });

        if (!loan) {
            return res.status(404).json({ 
                success: false, 
                message: 'No active loan found for this book' 
            });
        }

        // Update loan status to returned
        loan.status = 'returned';
        loan.returnDate = new Date();
        await loan.save();
        console.log(`Loan ${loan._id} marked as returned`);

        // Increase available copies
        const book = await Book.findById(req.params.id);
        if (book) {
            book.availableCopies += 1;
            await book.save();
            console.log(`Book ${book.title} available copies increased to ${book.availableCopies}`);
        }

        res.json({ 
            success: true, 
            message: 'Book returned successfully'
        });

    } catch (error) {
        console.error('Error returning book:', error);
        res.status(500).json({ success: false, message: 'Failed to return book' });
    }
});

// POST /api/books/:id/download - Download a book using tokens
router.post('/:id/download', authenticateToken, async (req, res) => {
    try {
        const Book = require('../models/Book');
        const User = require('../models/User');
        const Download = require('../models/Download');
        
        const book = await Book.findById(req.params.id);
        if (!book) {
            return res.status(404).json({ success: false, message: 'Book not found' });
        }

        if (!book.pdfPath) {
            return res.status(400).json({ success: false, message: 'Book PDF not available' });
        }

        const user = await User.findById(req.user.userId || req.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const tokenCost = book.tokenCost || 1;
        
        // Check if user already downloaded this book
        const existingDownload = await Download.hasUserDownloaded(user._id, book._id);
        
        if (existingDownload) {
            // User already downloaded this book - allow re-download without cost
            await existingDownload.incrementDownload();
            
            res.json({ 
                success: true, 
                message: 'Re-download authorized - no additional tokens charged',
                remainingTokens: user.tokens,
                downloadUrl: `/uploads/${book.pdfPath}`,
                isRedownload: true,
                download: existingDownload
            });
            return;
        }
        
        // Check if user has enough tokens for new download
        if (user.tokens < tokenCost) {
            return res.status(400).json({ 
                success: false, 
                message: `Insufficient tokens. You need ${tokenCost} tokens but only have ${user.tokens}` 
            });
        }

        // Deduct tokens from user
        user.tokens -= tokenCost;
        user.downloadCount = (user.downloadCount || 0) + 1;
        await user.save();

        // Record the download in database
        const downloadRecord = new Download({
            user: user._id,
            book: book._id,
            tokenCost: tokenCost,
            downloadDate: new Date(),
            status: 'completed'
        });
        await downloadRecord.save();

        // Update book download count
        await book.incrementDownloadCount();

        // Create notification for successful download
        try {
            const Notification = require('../models/Notification');
            await Notification.create({
                user: user._id,
                type: 'general',
                title: '📖 Download Successful',
                message: `You have successfully downloaded "${book.title}". ${tokenCost} token(s) deducted. Remaining balance: ${user.tokens} tokens.`
            });
        } catch (notifErr) {
            console.warn('Could not create download notification:', notifErr);
        }

        console.log(`User ${user.name} downloaded book ${book.title} for ${tokenCost} tokens`);

        res.json({ 
            success: true, 
            message: 'Download authorized successfully',
            remainingTokens: user.tokens,
            downloadUrl: `/uploads/${book.pdfPath}`,
            isRedownload: false,
            download: downloadRecord
        });

    } catch (error) {
        console.error('Error processing download:', error);
        res.status(500).json({ success: false, message: 'Failed to process download' });
    }
});

// GET /api/books/downloaded - Get books downloaded by current user
router.get('/downloaded', authenticateToken, async (req, res) => {
    try {
        const Download = require('../models/Download');
        
        const downloads = await Download.find({ user: req.user.userId || req.user.id })
            .populate('book')
            .sort({ downloadDate: -1 });
        
        // Filter out downloads where book might have been deleted
        const validDownloads = downloads.filter(d => d.book);
        
        res.json({
            success: true,
            downloads: validDownloads
        });
    } catch (error) {
        console.error('Error fetching downloaded books:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch downloaded books' });
    }
});

// DELETE /api/books/:id
router.delete('/:id', authenticateToken, isLibrarian, async (req, res) => {
    try {
        const book = await Book.findById(req.params.id);
        if (!book) {
            return res.status(404).json({ success: false, message: 'Book not found.' });
        }
        const activeLoan = await Loan.findOne({ book: req.params.id, status: 'active' });
        if (activeLoan) {
            return res.status(400).json({ success: false, message: 'Cannot delete book with active loans.' });
        }
        
        await book.deleteOne();
        
        if (book.pdfPath) {
            const pdfFilePath = path.join(__dirname, '..', 'uploads', book.pdfPath);
            if (fs.existsSync(pdfFilePath)) {
                fs.unlinkSync(pdfFilePath);
            }
        }
        
        if (book.coverImage && !(book.coverImage.startsWith('http'))) {
            const imagePath = path.join(__dirname, '..', 'uploads', book.coverImage);
            if (fs.existsSync(imagePath)) {
                fs.unlinkSync(imagePath);
            }
        }
        res.json({ success: true, message: 'Book deleted successfully.' });
    } catch (error) {
        console.error("Error deleting book:", error);
        res.status(500).json({ success: false, message: 'Server error deleting book.' });
    }
});

// Add review endpoint (add this near the end of the file, before module.exports)
router.post('/review', authenticateToken, async (req, res) => {
    try {
        const { bookId, rating, reviewText } = req.body;
        
        // Validation
        if (!bookId || !rating || !reviewText) {
            return res.status(400).json({
                success: false,
                message: 'Book ID, rating, and review text are required'
            });
        }
        
        if (rating < 1 || rating > 5) {
            return res.status(400).json({
                success: false,
                message: 'Rating must be between 1 and 5'
            });
        }
        
        // Find the book
        const book = await Book.findById(bookId);
        if (!book) {
            return res.status(404).json({
                success: false,
                message: 'Book not found'
            });
        }
        
        // Check if user already reviewed this book
        const existingReviewIndex = book.reviews ? book.reviews.findIndex(
            review => review.user && review.user.toString() === req.user.id.toString()
        ) : -1;
        
        const newReview = {
            user: req.user.id,
            rating: parseInt(rating),
            reviewText: reviewText.trim(),
            createdAt: new Date()
        };
        
        if (existingReviewIndex !== -1) {
            // Update existing review
            book.reviews[existingReviewIndex] = newReview;
        } else {
            // Add new review
            if (!book.reviews) book.reviews = [];
            book.reviews.push(newReview);
        }
        
        // Update book ratings array
        if (!book.ratings) book.ratings = [];
        
        if (existingReviewIndex !== -1) {
            // Update existing rating
            book.ratings[existingReviewIndex] = parseInt(rating);
        } else {
            // Add new rating
            book.ratings.push(parseInt(rating));
        }
        
        await book.save();
        
        res.json({
            success: true,
            message: existingReviewIndex !== -1 ? 'Review updated successfully' : 'Review added successfully',
            review: newReview
        });
        
    } catch (error) {
        console.error('Error submitting review:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while submitting review'
        });
    }
});

module.exports = router;