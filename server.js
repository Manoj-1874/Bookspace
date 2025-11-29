const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
require('dotenv').config();
const cron = require('node-cron');
const Loan = require('./models/Loan');
const User = require('./models/User');
const ChatSession = require('./models/ChatSession');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware for parsing JSON and URL-encoded data
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir);
}

// Static File Serving
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

// MongoDB Connection
mongoose.connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
}).then(() => console.log('MongoDB connected successfully.'))
  .catch(err => console.error('MongoDB connection error:', err));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/books', require('./routes/books'));
app.use('/api/collections', require('./routes/collections'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/downloads', require('./routes/downloads'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/chat', require('./routes/chat')); // Add chat routes

// Automated Task for Overdue Book Check & Penalties
// This task runs every day at midnight ('0 0 * * *')
cron.schedule('0 0 * * *', async () => {
    console.log('Running daily check for overdue books and penalties...');
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const activeAndOverdueLoans = await Loan.find({ status: { $in: ['active', 'overdue'] } }).populate('user');
        
        const userOverdueCounts = {};

        for (const loan of activeAndOverdueLoans) {
            if (loan.dueDate < today) {
                // The book is overdue
                loan.status = 'overdue';
                loan.fine += 0.25; // Add a fine of $0.25 for each day it's overdue

                // Track how many overdue books this user has
                const userId = loan.user._id.toString();
                userOverdueCounts[userId] = (userOverdueCounts[userId] || 0) + 1;
            }
            await loan.save();
        }

        // Now, check if any user should be suspended
        for (const userId in userOverdueCounts) {
            if (userOverdueCounts[userId] >= 3) { // Suspend if user has 3 or more overdue books
                await User.findByIdAndUpdate(userId, { isSuspended: true });
                console.log(`User ${userId} has been suspended due to multiple overdue books.`);
            }
        }
        
        console.log('Daily penalty check complete.');
    } catch (error) {
        console.error('Error during penalty check:', error);
    }
});

// Cleanup old chat sessions daily
cron.schedule('0 2 * * *', async () => {
    try {
        const result = await ChatSession.cleanup();
        console.log(`Cleaned up ${result.deletedCount} old chat sessions`);
    } catch (error) {
        console.error('Error during chat cleanup:', error);
    }
});

// Add cleanup task for old downloads (optional)
cron.schedule('0 3 * * 0', async () => {
    try {
        const Download = require('./models/Download');
        const sixMonthsAgo = new Date(Date.now() - 6 * 30 * 24 * 60 * 60 * 1000);
        
        const result = await Download.deleteMany({
            downloadDate: { $lt: sixMonthsAgo },
            lastAccessDate: { $lt: sixMonthsAgo }
        });
        
        console.log(`Cleaned up ${result.deletedCount} old download records`);
    } catch (error) {
        console.error('Error during download cleanup:', error);
    }
});

// Frontend Route Fallback
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Server Startup
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});