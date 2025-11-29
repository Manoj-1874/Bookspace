const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const PaymentRequest = require('../models/PaymentRequest');
const Notification = require('../models/Notification');

// Generate payment code and create request
router.post('/generate-code', auth, async (req, res) => {
    try {
        // Generate unique payment code
        const code = `BKS${Date.now()}${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
        
        // Check if user already has pending request
        const existingRequest = await PaymentRequest.findOne({
            user: req.user.id,
            status: 'pending'
        });
        
        if (existingRequest) {
            return res.json({
                success: false,
                message: 'You already have a pending payment request. Please wait for approval.'
            });
        }
        
        // Create payment request
        const paymentRequest = new PaymentRequest({
            user: req.user.id,
            code,
            planType: 'standard',
            amount: 180,
            tokensRequested: 40
        });
        
        await paymentRequest.save();
        
        // Populate user data for notifications
        await paymentRequest.populate('user', 'name email');
        
        // Notify all librarians
        const librarians = await User.find({ role: 'librarian' });
        const notificationPromises = librarians.map(librarian => 
            Notification.create({
                user: librarian._id,
                type: 'payment',
                title: 'New Payment Request',
                message: `${paymentRequest.user.name} generated payment code ${code} for Standard Plan (40 tokens)`
            })
        );
        
        await Promise.all(notificationPromises);
        
        res.json({
            success: true,
            code,
            message: 'Payment code generated successfully. Librarians have been notified.'
        });
        
    } catch (error) {
        console.error('Generate payment code error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to generate payment code. Please try again.'
        });
    }
});

// Get pending payment requests (librarian only)
router.get('/pending', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian access required.'
            });
        }
        
        const payments = await PaymentRequest.find({ status: 'pending' })
            .populate('user', 'name email')
            .sort({ createdAt: -1 });
        
        res.json({
            success: true,
            payments
        });
        
    } catch (error) {
        console.error('Get pending payments error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch pending payments'
        });
    }
});

// Get recent payments (librarian only)
router.get('/recent', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian access required.'
            });
        }
        
        const payments = await PaymentRequest.find({
            status: { $in: ['approved', 'rejected'] }
        })
        .populate('user', 'name email')
        .populate('processedBy', 'name')
        .sort({ processedAt: -1 })
        .limit(20);
        
        res.json({
            success: true,
            payments
        });
        
    } catch (error) {
        console.error('Get recent payments error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch recent payments'
        });
    }
});

// Approve payment (librarian only)
router.post('/approve', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian access required.'
            });
        }
        
        const { code, tokens, paymentId } = req.body;
        
        if (!tokens || tokens < 1 || tokens > 1000) {
            return res.status(400).json({
                success: false,
                message: 'Invalid token amount. Must be between 1 and 1000.'
            });
        }
        
        // Find payment request
        const query = paymentId ? { _id: paymentId } : { code };
        const paymentRequest = await PaymentRequest.findOne({
            ...query,
            status: 'pending'
        }).populate('user', 'name email tokens');
        
        if (!paymentRequest) {
            return res.status(404).json({
                success: false,
                message: 'Payment request not found or already processed.'
            });
        }
        
        // Update user tokens
        const user = await User.findById(paymentRequest.user._id);
        const newBalance = (user.tokens || 0) + parseInt(tokens);
        user.tokens = newBalance;
        await user.save();
        
        // Update payment request
        paymentRequest.status = 'approved';
        paymentRequest.tokensGranted = parseInt(tokens);
        paymentRequest.processedBy = req.user.id;
        paymentRequest.processedAt = new Date();
        await paymentRequest.save();
        
        // Notify user
        await Notification.create({
            user: paymentRequest.user._id,
            type: 'payment',
            title: 'Payment Approved! 🎉',
            message: `Your payment has been approved! ${tokens} tokens have been added to your account. New balance: ${newBalance} tokens.`
        });
        
        res.json({
            success: true,
            message: 'Payment approved successfully',
            user: {
                name: user.name,
                newBalance
            }
        });
        
    } catch (error) {
        console.error('Approve payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to approve payment. Please try again.'
        });
    }
});

// Reject payment (librarian only)
router.post('/reject', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian access required.'
            });
        }
        
        const { code, reason, paymentId } = req.body;
        
        // Find payment request
        const query = paymentId ? { _id: paymentId } : { code };
        const paymentRequest = await PaymentRequest.findOne({
            ...query,
            status: 'pending'
        }).populate('user', 'name email');
        
        if (!paymentRequest) {
            return res.status(404).json({
                success: false,
                message: 'Payment request not found or already processed.'
            });
        }
        
        // Update payment request
        paymentRequest.status = 'rejected';
        paymentRequest.rejectionReason = reason || 'Payment verification failed';
        paymentRequest.processedBy = req.user.id;
        paymentRequest.processedAt = new Date();
        await paymentRequest.save();
        
        // Notify user
        await Notification.create({
            user: paymentRequest.user._id,
            type: 'payment',
            title: 'Payment Request Rejected',
            message: `Your payment request (${code}) has been rejected. Reason: ${reason || 'Payment verification failed'}. Please contact support if you believe this is an error.`
        });
        
        res.json({
            success: true,
            message: 'Payment rejected successfully'
        });
        
    } catch (error) {
        console.error('Reject payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to reject payment. Please try again.'
        });
    }
});

module.exports = router;
