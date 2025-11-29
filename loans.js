const express = require('express');
const router = express.Router();
const Loan = require('../models/Loan');
const Book = require('../models/Book');
const User = require('../models/User');
const Notification = require('../models/Notification');
const authenticateToken = require('../middleware/auth');

// Try to import PDFKit, but make it optional
let PDFDocument;
try {
    PDFDocument = require('pdfkit');
} catch (error) {
    console.warn('PDFKit not installed. Report generation will be disabled.');
}

// Get user's loans
router.get('/myloans', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.userId;
        const loans = await Loan.find({ user: userId }).populate('book').sort({ loanDate: -1 });
        
        res.json({
            success: true,
            loans: loans
        });
    } catch (error) {
        console.error('Error fetching user loans:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching loans'
        });
    }
});

// Return a book
router.post('/return/:bookId', authenticateToken, async (req, res) => {
    try {
        const { bookId } = req.params;
        const userId = req.user.userId;

        console.log(`Processing return for book ${bookId} by user ${userId}`);

        // Find the active loan for this book and user
        const loan = await Loan.findOne({ 
            book: bookId, 
            user: userId, 
            status: { $in: ['active', 'overdue'] }
        }).populate('book');

        if (!loan) {
            return res.status(404).json({ 
                success: false, 
                message: 'No active loan found for this book' 
            });
        }

        // Check if 24 hours have passed since loan
        const twentyFourHoursInMillis = 24 * 60 * 60 * 1000;
        const timeSinceLoan = new Date() - new Date(loan.loanDate);
        
        if (timeSinceLoan < twentyFourHoursInMillis) {
            return res.status(400).json({ 
                success: false, 
                message: 'Books can only be returned after 24 hours of borrowing' 
            });
        }

        // Update loan status
        loan.status = 'returned';
        loan.returnDate = new Date();
        await loan.save();

        // Increase available copies of the book
        const book = await Book.findById(bookId);
        if (book) {
            book.availableCopies += 1;
            await book.save();

            // Check waitlist and notify next user
            if (book.waitlist && book.waitlist.length > 0) {
                const nextUserId = book.waitlist[0];
                book.waitlist.shift(); // Remove first user from waitlist
                await book.save();

                // Create notification for next user
                await Notification.create({
                    user: nextUserId,
                    message: `"${book.title}" is now available! You were next on the waitlist.`,
                    type: 'book_available'
                });
            }
        }

        console.log(`Book ${bookId} successfully returned by user ${userId}`);

        res.json({ 
            success: true, 
            message: 'Book returned successfully' 
        });

    } catch (error) {
        console.error('Error returning book:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Server error while returning book' 
        });
    }
});

// Generate loan report (PDF)
router.get('/report', authenticateToken, async (req, res) => {
    try {
        // Check if PDFKit is available
        if (!PDFDocument) {
            return res.status(500).json({
                success: false,
                message: 'PDF generation is not available. Please install pdfkit package.'
            });
        }

        const userId = req.user.userId;
        const user = await User.findById(userId);
        const loans = await Loan.find({ user: userId }).populate('book').sort({ loanDate: -1 });

        // Create PDF document
        const doc = new PDFDocument();
        
        // Set response headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename=loan_report.pdf');
        
        // Pipe PDF to response
        doc.pipe(res);

        // Add content to PDF
        doc.fontSize(20).text('Loan Report', 50, 50);
        doc.fontSize(12).text(`User: ${user.name}`, 50, 80);
        doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 50, 100);
        
        let yPosition = 140;
        
        loans.forEach((loan, index) => {
            if (yPosition > 700) { // Start new page if needed
                doc.addPage();
                yPosition = 50;
            }
            
            const bookTitle = loan.book ? loan.book.title : '[Book Deleted]';
            const status = loan.status.charAt(0).toUpperCase() + loan.status.slice(1);
            
            doc.text(`${index + 1}. ${bookTitle}`, 50, yPosition);
            doc.text(`   Loan Date: ${new Date(loan.loanDate).toLocaleDateString()}`, 70, yPosition + 15);
            doc.text(`   Due Date: ${new Date(loan.dueDate).toLocaleDateString()}`, 70, yPosition + 30);
            doc.text(`   Status: ${status}`, 70, yPosition + 45);
            
            if (loan.returnDate) {
                doc.text(`   Return Date: ${new Date(loan.returnDate).toLocaleDateString()}`, 70, yPosition + 60);
                yPosition += 80;
            } else {
                yPosition += 65;
            }
        });

        if (loans.length === 0) {
            doc.text('No loan history found.', 50, yPosition);
        }

        // Finalize PDF
        doc.end();

    } catch (error) {
        console.error('Error generating report:', error);
        res.status(500).json({
            success: false,
            message: 'Error generating report'
        });
    }
});

module.exports = router;