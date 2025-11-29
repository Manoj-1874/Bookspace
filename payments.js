const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');

// Try to load PaymentRequest model, create basic fallback if not available
let PaymentRequest;
let Notification;

try {
    PaymentRequest = require('../models/PaymentRequest');
    Notification = require('../models/Notification');
    console.log('PaymentRequest and Notification models loaded successfully');
} catch (error) {
    console.error('PaymentRequest or Notification model not found:', error);
    
    // Create a basic in-memory store as fallback
    const paymentRequests = new Map();
    
    // Create a constructor function for PaymentRequest
    function PaymentRequestFallback(data) {
        this._id = data._id || `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        this.user = data.user;
        this.code = data.code;
        this.planType = data.planType || 'standard';
        this.amount = data.amount || 180;
        this.tokensRequested = data.tokensRequested || 40;
        this.status = data.status || 'pending';
        this.createdAt = data.createdAt || new Date();
        
        // Mock populate method
        this.populate = async (field, select) => {
            if (field === 'user') {
                // Get user data from User model if available
                try {
                    const userDoc = await User.findById(this.user);
                    this.user = {
                        _id: this.user,
                        name: userDoc?.name || 'Test User',
                        email: userDoc?.email || 'test@example.com'
                    };
                } catch (err) {
                    this.user = { 
                        _id: this.user,
                        name: 'Test User', 
                        email: 'test@example.com' 
                    };
                }
            }
            return this;
        };
        
        // Mock save method
        this.save = async () => {
            paymentRequests.set(this._id, {
                _id: this._id,
                user: this.user,
                code: this.code,
                planType: this.planType,
                amount: this.amount,
                tokensRequested: this.tokensRequested,
                status: this.status,
                createdAt: this.createdAt
            });
            console.log('Payment request saved to fallback storage:', this._id);
            return this;
        };
    }
    
    // Create the main PaymentRequest constructor
    PaymentRequest = function(data) {
        return new PaymentRequestFallback(data);
    };
    
    // Add static methods to PaymentRequest
    PaymentRequest.findOne = async (query) => {
        for (let [id, req] of paymentRequests) {
            let matches = true;
            
            if (query.user && req.user.toString() !== query.user.toString()) {
                matches = false;
            }
            if (query.status && req.status !== query.status) {
                matches = false;
            }
            if (query.code && req.code !== query.code) {
                matches = false;
            }
            
            if (matches) {
                const result = new PaymentRequestFallback(req);
                return result;
            }
        }
        return null;
    };
    
    PaymentRequest.find = async (query) => {
        const results = [];
        for (let [id, req] of paymentRequests) {
            let matches = true;
            
            if (query.status && req.status !== query.status) {
                matches = false;
            }
            
            if (matches) {
                const result = new PaymentRequestFallback(req);
                results.push(result);
            }
        }
        return results;
    };
    
    Notification = {
        create: async (data) => {
            console.log('Notification (fallback):', data);
            return { _id: Date.now().toString(), ...data };
        }
    };
}

// Generate unique payment code for user
router.post('/generate-code', auth, async (req, res) => {
    try {
        console.log('Generating payment code for user:', req.user);
        
        // Validate user data
        if (!req.user || !req.user.id) {
            return res.status(400).json({ 
                success: false, 
                message: 'Invalid user authentication data' 
            });
        }
        
        // Get plan details from request body
        const { planType = 'standard', amount = 180, tokensRequested = 40 } = req.body;
        
        // Validate plan data
        const validPlans = {
            basic: { amount: 50, tokens: 10 },
            standard: { amount: 180, tokens: 40 },
            premium: { amount: 400, tokens: 100 }
        };
        
        if (!validPlans[planType]) {
            return res.status(400).json({
                success: false,
                message: 'Invalid plan type selected'
            });
        }
        
        // Verify amounts match the plan
        const expectedPlan = validPlans[planType];
        if (amount !== expectedPlan.amount || tokensRequested !== expectedPlan.tokens) {
            return res.status(400).json({
                success: false,
                message: 'Plan amount and tokens do not match the selected plan type'
            });
        }
        
        // Generate a unique payment code
        const code = `BKS${Date.now()}${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
        
        // Check if user already has a pending payment request
        try {
            const existingRequest = await PaymentRequest.findOne({ 
                user: req.user.id, 
                status: 'pending' 
            });
            
            if (existingRequest) {
                return res.json({ 
                    success: false, 
                    message: 'You already have a pending payment request. Please wait for approval or contact the librarian.' 
                });
            }
        } catch (findError) {
            console.warn('Error checking existing requests:', findError);
        }
        
        // Get user details for better logging
        let userDetails = { name: 'Unknown User', email: 'unknown@example.com' };
        try {
            const currentUser = await User.findById(req.user.id).select('name email');
            if (currentUser) {
                userDetails = {
                    name: currentUser.name || 'Unknown User',
                    email: currentUser.email || 'unknown@example.com'
                };
            }
        } catch (userErr) {
            console.warn('Could not fetch user details:', userErr);
        }
        
        // Create payment request data
        const paymentRequestData = {
            user: req.user.id,
            code,
            planType,
            amount,
            tokensRequested,
            status: 'pending',
            createdAt: new Date()
        };
        
        console.log('Creating payment request with data:', paymentRequestData);
        
        let paymentRequest;
        
        try {
            // Create new payment request instance
            paymentRequest = new PaymentRequest(paymentRequestData);
            
            // Save the payment request
            const savedRequest = await paymentRequest.save();
            console.log('Payment request saved:', savedRequest._id);
            
            // Populate user data for notifications
            try {
                await paymentRequest.populate('user', 'name email');
            } catch (populateErr) {
                console.warn('Could not populate user data:', populateErr);
                // Set user data manually if populate fails
                paymentRequest.user = userDetails;
            }
            
            // Create notification for all librarians
            try {
                const librarians = await User.find({ role: 'librarian' });
                if (librarians.length > 0) {
                    const planNames = {
                        basic: 'Basic Plan',
                        standard: 'Standard Plan',
                        premium: 'Premium Plan'
                    };
                    
                    const notificationPromises = librarians.map(librarian => 
                        Notification.create({
                            user: librarian._id,
                            type: 'payment',
                            title: 'New Payment Request',
                            message: `${userDetails.name} generated payment code ${code} for ${planNames[planType]} (${tokensRequested} tokens, ₹${amount})`
                        })
                    );
                    
                    await Promise.all(notificationPromises);
                    console.log(`Created notifications for ${librarians.length} librarians`);
                } else {
                    console.log('No librarians found to notify');
                }
            } catch (notifErr) {
                console.error('Error creating notifications:', notifErr);
                // Don't fail the request if notifications fail
            }
            
        } catch (saveError) {
            console.error('Error saving payment request:', saveError);
            return res.status(500).json({ 
                success: false, 
                message: 'Failed to save payment request: ' + saveError.message 
            });
        }
        
        res.json({ 
            success: true, 
            code,
            planType,
            amount,
            tokensRequested,
            message: `Payment code generated successfully for ${planType} plan. Librarians have been notified.` 
        });
        
    } catch (error) {
        console.error('Error generating payment code:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Server error while generating payment code: ' + error.message 
        });
    }
});

// Update payment request details (optional)
router.post('/request', auth, async (req, res) => {
    try {
        const { code, planType = 'standard', amount = 180, tokensRequested = 40 } = req.body;
        
        if (!code) {
            return res.status(400).json({ success: false, message: 'Payment code is required' });
        }
        
        // Find and update the payment request
        const paymentRequest = await PaymentRequest.findOneAndUpdate(
            { code, user: req.user.id, status: 'pending' },
            { planType, amount, tokensRequested },
            { new: true }
        ).populate('user', 'name email');
        
        if (!paymentRequest) {
            return res.status(404).json({ success: false, message: 'Payment request not found' });
        }
        
        res.json({ 
            success: true, 
            paymentRequest,
            message: 'Payment request updated successfully' 
        });
        
    } catch (error) {
        console.error('Error updating payment request:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Get pending payment requests (librarian only)
router.get('/pending', auth, async (req, res) => {
    try {
        console.log('Checking payment access for user:', req.user);
        
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({ 
                success: false, 
                message: 'Access denied. Librarian role required.' 
            });
        }
        
        try {
            const payments = await PaymentRequest.find({ status: 'pending' });
            console.log(`Found ${payments.length} pending payments`);
            
            // Populate user data for each payment
            const populatedPayments = [];
            for (const payment of payments) {
                try {
                    if (payment.populate) {
                        await payment.populate('user', 'name email');
                    } else {
                        // Manually populate if method doesn't exist
                        if (payment.user && typeof payment.user === 'string') {
                            const user = await User.findById(payment.user).select('name email');
                            payment.user = user || { name: 'Unknown User', email: 'unknown@example.com' };
                        }
                    }
                    populatedPayments.push(payment);
                } catch (populateErr) {
                    console.warn('Error populating payment user data:', populateErr);
                    // Add payment with default user data
                    payment.user = { name: 'Unknown User', email: 'unknown@example.com' };
                    populatedPayments.push(payment);
                }
            }
            
            res.json({ success: true, payments: populatedPayments });
        } catch (findError) {
            console.error('Error fetching payments:', findError);
            res.json({ success: true, payments: [] });
        }
        
    } catch (error) {
        console.error('Error in pending payments:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Get recent payment requests (librarian only)
router.get('/recent', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({ success: false, message: 'Access denied. Librarian role required.' });
        }
        
        try {
            const payments = await PaymentRequest.find({ 
                status: { $in: ['approved', 'rejected'] } 
            }) || [];
            
            // Populate user data for each payment
            const populatedPayments = [];
            for (const payment of payments) {
                try {
                    if (payment.populate) {
                        await payment.populate('user', 'name email');
                        await payment.populate('processedBy', 'name');
                    }
                    populatedPayments.push(payment);
                } catch (populateErr) {
                    console.warn('Error populating recent payment data:', populateErr);
                    populatedPayments.push(payment);
                }
            }
            
            res.json({ success: true, payments: populatedPayments });
        } catch (findError) {
            console.error('Error fetching recent payments:', findError);
            res.json({ success: true, payments: [] });
        }
        
    } catch (error) {
        console.error('Error fetching recent payments:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Approve payment request (librarian only)
router.post('/approve', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({ success: false, message: 'Access denied. Librarian role required.' });
        }
        
        const { code, tokens, paymentId } = req.body;
        
        if (!tokens) {
            return res.status(400).json({ success: false, message: 'Tokens amount is required' });
        }
        
        const tokensNum = parseInt(tokens);
        if (tokensNum < 1 || tokensNum > 1000) {
            return res.status(400).json({ success: false, message: 'Tokens must be between 1 and 1000' });
        }
        
        try {
            // Find the payment request
            const query = paymentId ? { _id: paymentId } : { code };
            const paymentRequest = await PaymentRequest.findOne({
                ...query,
                status: 'pending' 
            });
            
            if (!paymentRequest) {
                return res.status(404).json({ success: false, message: 'Payment request not found or already processed' });
            }
            
            // Get user and update tokens
            const user = await User.findById(paymentRequest.user);
            if (!user) {
                return res.status(404).json({ success: false, message: 'User not found' });
            }
            
            const newBalance = (user.tokens || 0) + tokensNum;
            user.tokens = newBalance;
            await user.save();
            
            // Update payment request status if it has the required fields
            if (typeof paymentRequest === 'object' && paymentRequest._id) {
                try {
                    // Try to update using Mongoose if available
                    if (PaymentRequest.findByIdAndUpdate) {
                        await PaymentRequest.findByIdAndUpdate(paymentRequest._id, {
                            status: 'approved',
                            tokensGranted: tokensNum,
                            processedBy: req.user.id,
                            processedAt: new Date()
                        });
                    } else {
                        // Fallback update
                        paymentRequest.status = 'approved';
                        paymentRequest.tokensGranted = tokensNum;
                        paymentRequest.processedBy = req.user.id;
                        paymentRequest.processedAt = new Date();
                        if (paymentRequest.save) {
                            await paymentRequest.save();
                        }
                    }
                } catch (updateErr) {
                    console.warn('Could not update payment request status:', updateErr);
                }
            }
            
            // Create notification for user
            try {
                await Notification.create({
                    user: user._id,
                    type: 'payment',
                    title: 'Payment Approved! 🎉',
                    message: `Your payment has been approved! ${tokensNum} tokens have been added to your account. New balance: ${newBalance} tokens.`
                });
            } catch (notifErr) {
                console.warn('Could not create approval notification:', notifErr);
            }
            
            res.json({ 
                success: true, 
                message: 'Payment approved successfully',
                user: {
                    name: user.name,
                    newBalance: newBalance
                }
            });
            
        } catch (processErr) {
            console.error('Error processing payment approval:', processErr);
            res.status(500).json({ success: false, message: 'Failed to process payment approval' });
        }
        
    } catch (error) {
        console.error('Error approving payment:', error);
        res.status(500).json({ success: false, message: 'Server error while approving payment' });
    }
});

// Reject payment request (librarian only)
router.post('/reject', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({ success: false, message: 'Access denied. Librarian role required.' });
        }
        
        const { code, reason, paymentId } = req.body;
        
        try {
            // Find the payment request
            const query = paymentId ? { _id: paymentId } : { code };
            const paymentRequest = await PaymentRequest.findOne({
                ...query,
                status: 'pending' 
            });
            
            if (!paymentRequest) {
                return res.status(404).json({ success: false, message: 'Payment request not found or already processed' });
            }
            
            // Get user for notification
            const user = await User.findById(paymentRequest.user);
            
            // Update payment request status if possible
            if (typeof paymentRequest === 'object' && paymentRequest._id) {
                try {
                    if (PaymentRequest.findByIdAndUpdate) {
                        await PaymentRequest.findByIdAndUpdate(paymentRequest._id, {
                            status: 'rejected',
                            rejectionReason: reason || 'Payment verification failed',
                            processedBy: req.user.id,
                            processedAt: new Date()
                        });
                    } else {
                        // Fallback update
                        paymentRequest.status = 'rejected';
                        paymentRequest.rejectionReason = reason || 'Payment verification failed';
                        paymentRequest.processedBy = req.user.id;
                        paymentRequest.processedAt = new Date();
                        if (paymentRequest.save) {
                            await paymentRequest.save();
                        }
                    }
                } catch (updateErr) {
                    console.warn('Could not update payment request status:', updateErr);
                }
            }
            
            // Create notification for user
            if (user) {
                try {
                    await Notification.create({
                        user: user._id,
                        type: 'payment',
                        title: 'Payment Request Rejected',
                        message: `Your payment request (${paymentRequest.code || code}) has been rejected. Reason: ${reason || 'Payment verification failed'}. Please contact support if you need assistance.`
                    });
                } catch (notifErr) {
                    console.warn('Could not create rejection notification:', notifErr);
                }
            }
            
            res.json({ 
                success: true, 
                message: 'Payment rejected successfully'
            });
            
        } catch (processErr) {
            console.error('Error processing payment rejection:', processErr);
            res.status(500).json({ success: false, message: 'Failed to process payment rejection' });
        }
        
    } catch (error) {
        console.error('Error rejecting payment:', error);
        res.status(500).json({ success: false, message: 'Server error while rejecting payment' });
    }
});

module.exports = router;