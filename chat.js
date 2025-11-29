const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const ChatSession = require('../models/ChatSession');

// In-memory queue for real-time tracking (complement to database)
const librarianQueue = new Set();
const activeChats = new Map(); // librarian_id -> chat_session_id

// Automatic responses for common questions
const automaticResponses = {
    greeting: [
        "Hello! Welcome to Bookspace! How can I help you today?",
        "Hi there! I'm here to assist you with your library needs. What can I do for you?",
        "Welcome! Feel free to ask me anything about books, downloads, or your account."
    ],
    
    tokens: [
        "🪙 **About Tokens:**\n\nTokens are used to download books. Each book costs 1 token by default. You can:\n\n• Check your balance in the top-right corner\n• Buy more tokens in the 'Get Tokens' section\n• Get 20 free tokens when you register\n\nWould you like to know how to purchase more tokens?"
    ],
    
    download: [
        "📚 **How to Download Books:**\n\n1. Browse books in the library\n2. Click on a book to see details\n3. Click 'Download' button (costs 1 token)\n4. The PDF will download to your device\n5. You can re-download for free from 'My Downloads'\n\nNeed help finding a specific book?"
    ],
    
    payment: [
        "💳 **Payment Process:**\n\n1. Go to 'Get Tokens' section\n2. Choose your plan (Basic/Standard/Premium)\n3. Click 'Generate Payment Code'\n4. Pay via UPI using the QR code\n5. Include your payment code in the transaction note\n6. Librarian will verify and add tokens (2-24 hours)\n\nNeed help with a specific payment?"
    ],
    
    account: [
        "👤 **Account Help:**\n\n• **Forgot Password:** Use the reset option on login page\n• **Update Profile:** Contact librarian support\n• **Token Balance:** Check top-right corner of dashboard\n• **Download History:** Go to 'My Downloads' section\n\nWhat specific account issue can I help with?"
    ],
    
    books: [
        "📖 **Finding Books:**\n\n• Use the search bar to find books by title or author\n• Browse collections for curated book lists\n• Check 'New Arrivals' for latest additions\n• Filter by genre using the search\n• Preview books before downloading\n\nLooking for a particular book or genre?"
    ],
    
    support: [
        "🆘 **Getting Support:**\n\n• I can answer common questions automatically\n• For complex issues, click 'Talk to Librarian' button\n• Librarians are available during business hours\n• You can also email support if needed\n\nWhat issue do you need help with?"
    ],
    
    error: [
        "❌ **Common Issues:**\n\n• **Can't download:** Check token balance\n• **PDF won't open:** Try downloading again\n• **Payment not processed:** Wait 24hrs or contact librarian\n• **Login problems:** Try password reset\n\nDescribe your specific issue for better help!"
    ]
};

// Keywords to response mapping
const responseKeywords = {
    greeting: ['hello', 'hi', 'hey', 'start', 'help'],
    tokens: ['token', 'tokens', 'balance', 'cost', 'price', 'buy', 'purchase', 'credit'],
    download: ['download', 'pdf', 'read', 'file', 'get book', 'access'],
    payment: ['pay', 'payment', 'upi', 'qr', 'code', 'money', 'rupees', 'purchase'],
    account: ['account', 'profile', 'password', 'login', 'register', 'forgot', 'username'],
    books: ['find', 'search', 'book', 'author', 'title', 'genre', 'collection', 'looking for'],
    support: ['librarian', 'human', 'staff', 'contact', 'speak', 'talk', 'help me'],
    error: ['error', 'problem', 'issue', 'bug', 'broken', 'not working', 'cant', 'won\'t']
};

// Get automatic response based on message
function getAutomaticResponse(message) {
    const lowerMessage = message.toLowerCase();
    
    // Check for keywords with priority scoring
    const scores = {};
    
    for (const [category, keywords] of Object.entries(responseKeywords)) {
        scores[category] = 0;
        for (const keyword of keywords) {
            if (lowerMessage.includes(keyword)) {
                const matchScore = keyword.length * 2;
                scores[category] += matchScore;
            }
        }
    }
    
    // Find the category with the highest score
    let bestCategory = null;
    let highestScore = 0;
    
    for (const [category, score] of Object.entries(scores)) {
        if (score > highestScore) {
            highestScore = score;
            bestCategory = category;
        }
    }
    
    // Return response for best matching category
    if (bestCategory && highestScore > 0) {
        const responses = automaticResponses[bestCategory];
        return responses[Math.floor(Math.random() * responses.length)];
    }
    
    // Default response for unrecognized messages
    return "I'm not sure I understand that. Here are some things I can help with:\n\n🪙 **Tokens & Payments**\n📚 **Downloading Books**\n👤 **Account Issues**\n🔍 **Finding Books**\n\nOr click '👨‍💼 Talk to Librarian' to connect with human support!";
}

// Initialize chat session
router.post('/start', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        
        // Check if user has an active session
        let existingSession = await ChatSession.findOne({
            userId,
            status: { $in: ['active', 'waiting_for_librarian', 'with_librarian'] }
        });
        
        if (existingSession) {
            // Return existing session
            return res.json({
                success: true,
                session: {
                    id: existingSession.sessionId,
                    messages: existingSession.messages,
                    status: existingSession.status,
                    librarianName: existingSession.librarianName
                }
            });
        }
        
        // Create new session
        const sessionId = `chat_${userId}_${Date.now()}`;
        
        const session = new ChatSession({
            sessionId,
            userId,
            userName: req.user.name || 'User',
            status: 'active',
            messages: [{
                id: `msg_${Date.now()}`,
                type: 'bot',
                message: automaticResponses.greeting[0],
                timestamp: new Date()
            }]
        });
        
        await session.save();
        
        res.json({
            success: true,
            session: {
                id: session.sessionId,
                messages: session.messages,
                status: session.status
            }
        });
    } catch (error) {
        console.error('Error starting chat:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to start chat session'
        });
    }
});

// Send message (user or bot)
router.post('/message', auth, async (req, res) => {
    try {
        const { sessionId, message, requestLibrarian } = req.body;
        const userId = req.user.id;
        
        console.log('Message received:', { sessionId, message: message.substring(0, 50), userId, requestLibrarian });
        
        const session = await ChatSession.findOne({ 
            sessionId, 
            userId 
        });
        
        if (!session) {
            console.error('Session not found:', sessionId);
            return res.status(404).json({
                success: false,
                message: 'Chat session not found. Please refresh and try again.'
            });
        }
        
        // Add user message
        const userMessage = {
            id: `msg_${Date.now()}`,
            type: 'user',
            message: message.trim(),
            timestamp: new Date()
        };
        
        await session.addMessage(userMessage);
        console.log('User message added to session');
        
        let botResponse = null;
        
        // Check if user wants librarian support
        const lowerMessage = message.toLowerCase();
        const requestsLibrarian = requestLibrarian || 
                                 lowerMessage.includes('librarian') || 
                                 lowerMessage.includes('human') || 
                                 lowerMessage.includes('support agent') ||
                                 lowerMessage.includes('talk to') ||
                                 lowerMessage.includes('speak to');
        
        if (requestsLibrarian && session.status === 'active') {
            session.status = 'waiting_for_librarian';
            await session.save();
            
            librarianQueue.add(sessionId);
            
            botResponse = {
                id: `msg_${Date.now() + 1}`,
                type: 'bot',
                message: "🔄 **Connecting you to a librarian...**\n\nI'm finding an available librarian to help with your request. This usually takes 1-3 minutes during business hours.\n\n⏰ **Business Hours:** Monday-Friday 9 AM - 6 PM IST\n\nPlease wait a moment while I connect you!",
                timestamp: new Date()
            };
            
            console.log('Connecting user to librarian');
        } else if (session.status === 'active') {
            // Automatic response
            const autoResponse = getAutomaticResponse(message);
            botResponse = {
                id: `msg_${Date.now() + 1}`,
                type: 'bot',
                message: autoResponse,
                timestamp: new Date()
            };
            
            console.log('Sending automatic response for category');
        } else if (session.status === 'with_librarian') {
            console.log('Message sent while with librarian - no bot response');
        }
        
        if (botResponse) {
            await session.addMessage(botResponse);
        }
        
        res.json({
            success: true,
            message: userMessage,
            response: botResponse,
            status: session.status
        });
        
    } catch (error) {
        console.error('Error sending message:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send message. Please try again.'
        });
    }
});

// Get chat session
router.get('/session/:sessionId', auth, async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = req.user.id;
        
        const session = await ChatSession.findOne({ 
            sessionId, 
            userId 
        });
        
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found'
            });
        }
        
        res.json({
            success: true,
            session: {
                id: session.sessionId,
                messages: session.messages,
                status: session.status,
                librarianName: session.librarianName
            }
        });
    } catch (error) {
        console.error('Error getting chat session:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get chat session'
        });
    }
});

// Get user's chat history
router.get('/history', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const sessions = await ChatSession.getUserSessions(userId, 10);
        
        res.json({
            success: true,
            sessions: sessions.map(session => ({
                id: session.sessionId,
                status: session.status,
                startTime: session.startTime,
                endTime: session.endTime,
                lastActivity: session.lastActivity,
                librarianName: session.librarianName,
                messageCount: session.messages.length,
                lastMessage: session.messages[session.messages.length - 1]?.message?.substring(0, 100) || ''
            }))
        });
    } catch (error) {
        console.error('Error getting chat history:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get chat history'
        });
    }
});

// Librarian endpoints
router.get('/librarian/queue', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        // Get waiting sessions from database
        const waitingSessions = await ChatSession.find({
            status: 'waiting_for_librarian'
        }).populate('userId', 'name email').sort({ startTime: 1 });
        
        const queueData = waitingSessions.map(session => ({
            sessionId: session.sessionId,
            userName: session.userName,
            userEmail: session.userId?.email,
            waitTime: new Date() - session.startTime,
            lastMessage: session.messages[session.messages.length - 1]?.message || '',
            messageCount: session.messages.length,
            startTime: session.startTime
        }));
        
        // Get active chats
        const activeChatsData = await ChatSession.find({
            status: 'with_librarian'
        }).populate('librarianId', 'name');
        
        res.json({
            success: true,
            queue: queueData,
            activeChats: activeChatsData.map(session => ({
                sessionId: session.sessionId,
                userName: session.userName,
                librarianId: session.librarianId?._id,
                librarianName: session.librarianName
            }))
        });
    } catch (error) {
        console.error('Error getting librarian queue:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get queue'
        });
    }
});

// Accept chat (librarian)
router.post('/librarian/accept/:sessionId', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const { sessionId } = req.params;
        const librarianId = req.user.id;
        const librarianName = req.user.name;
        
        const session = await ChatSession.findOne({ sessionId });
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found'
            });
        }
        
        // Update session
        session.status = 'with_librarian';
        session.librarianId = librarianId;
        session.librarianName = librarianName;
        
        // Add connection message
        await session.addMessage({
            type: 'system',
            message: `✅ **${librarianName}** has joined the chat. How can I help you today?`
        });
        
        // Update in-memory tracking
        librarianQueue.delete(sessionId);
        activeChats.set(librarianId, sessionId);
        
        res.json({
            success: true,
            session: {
                id: session.sessionId,
                userName: session.userName,
                messages: session.messages,
                status: session.status
            }
        });
    } catch (error) {
        console.error('Error accepting chat:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to accept chat'
        });
    }
});

// Send librarian message
router.post('/librarian/message', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const { sessionId, message } = req.body;
        const librarianId = req.user.id;
        
        const session = await ChatSession.findOne({ 
            sessionId,
            librarianId 
        });
        
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found or not assigned to you'
            });
        }
        
        const librarianMessage = {
            type: 'librarian',
            message: message.trim(),
            senderName: req.user.name
        };
        
        await session.addMessage(librarianMessage);
        
        res.json({
            success: true,
            message: librarianMessage
        });
    } catch (error) {
        console.error('Error sending librarian message:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send message'
        });
    }
});

// Resolve chat (librarian)
router.post('/librarian/resolve/:sessionId', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const { sessionId } = req.params;
        const librarianId = req.user.id;
        
        const session = await ChatSession.findOne({
            sessionId,
            librarianId
        });
        
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found or not assigned to you'
            });
        }
        
        // Update session status
        session.status = 'resolved';
        session.endTime = new Date();
        
        // Add resolution message
        await session.addMessage({
            type: 'system',
            message: `✅ **Chat Resolved**\n\n${session.librarianName} has marked this issue as resolved. Thank you for using Bookspace support!\n\n*This chat session has ended. You can start a new chat anytime from the help menu.*`
        });
        
        // Remove from active chats
        activeChats.delete(librarianId);
        
        res.json({
            success: true,
            message: 'Chat session resolved successfully'
        });
    } catch (error) {
        console.error('Error resolving chat:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to resolve chat'
        });
    }
});

// Get librarian's current chat
router.get('/librarian/current', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const librarianId = req.user.id;
        
        const session = await ChatSession.findOne({
            librarianId,
            status: 'with_librarian'
        });
        
        if (!session) {
            return res.json({
                success: true,
                currentChat: null
            });
        }
        
        res.json({
            success: true,
            currentChat: {
                id: session.sessionId,
                userName: session.userName,
                messages: session.messages,
                status: session.status,
                startTime: session.startTime
            }
        });
    } catch (error) {
        console.error('Error getting current chat:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get current chat'
        });
    }
});

module.exports = router;
