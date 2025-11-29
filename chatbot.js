const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');

// Initialize Gemini AI for chatbot responses
let genAI = null;
try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    console.log('Gemini AI initialized for chatbot');
} catch (error) {
    console.warn('Gemini AI not available for chatbot:', error.message);
}

// Try to load models
let Notification, ChatSession;
try {
    Notification = require('../models/Notification');
} catch (error) {
    console.warn('Notification model not available for chatbot');
    Notification = {
        create: async (data) => {
            console.log('Notification (fallback):', data);
            return { _id: Date.now().toString(), ...data };
        }
    };
}

try {
    ChatSession = require('../models/ChatSession');
} catch (error) {
    console.warn('ChatSession model not available, using in-memory storage');
    ChatSession = null;
}

// In-memory storage for chat sessions and librarian support
const chatSessions = new Map();
const librarianQueue = new Map();
const activeChats = new Map();

// Session management functions
const getChatSessionKey = (userId) => `chat_session_${userId}`;

const saveChatSession = async (sessionData) => {
    try {
        if (ChatSession) {
            await ChatSession.findOneAndUpdate(
                { sessionId: sessionData.id },
                {
                    sessionId: sessionData.id,
                    userId: sessionData.userId,
                    userName: sessionData.userName || 'User',
                    userEmail: sessionData.userEmail || 'unknown@email.com',
                    messages: sessionData.messages || [],
                    isLibrarianChat: sessionData.isLibrarianChat || false,
                    status: sessionData.status || 'active',
                    lastActivity: new Date()
                },
                { upsert: true, new: true }
            );
            console.log('Chat session saved to database:', sessionData.id);
        }
    } catch (error) {
        console.error('Error saving chat session:', error);
    }
    
    // Always keep in-memory storage as well
    chatSessions.set(sessionData.id, sessionData);
    
    // Also store by user ID for easy retrieval
    const userSessionKey = getChatSessionKey(sessionData.userId);
    chatSessions.set(userSessionKey, sessionData.id);
};

const loadChatSession = async (sessionId) => {
    try {
        if (ChatSession) {
            const session = await ChatSession.findOne({ sessionId }).populate('userId', 'name email');
            if (session) {
                const sessionData = {
                    id: session.sessionId,
                    userId: session.userId._id,
                    userName: session.userId.name || session.userName || 'User',
                    userEmail: session.userId.email || session.userEmail || 'unknown@email.com',
                    messages: session.messages || [],
                    isLibrarianChat: session.isLibrarianChat,
                    status: session.status,
                    createdAt: session.createdAt,
                    lastActivity: session.lastActivity
                };
                
                // Store in memory for faster access
                chatSessions.set(sessionId, sessionData);
                const userSessionKey = getChatSessionKey(sessionData.userId);
                chatSessions.set(userSessionKey, sessionData.id);
                
                return sessionData;
            }
        }
    } catch (error) {
        console.error('Error loading chat session:', error);
    }
    
    // Fallback to in-memory
    return chatSessions.get(sessionId);
};

const getUserActiveSession = async (userId) => {
    try {
        // Check if user has an active session stored by user key
        const userSessionKey = getChatSessionKey(userId);
        const activeSessionId = chatSessions.get(userSessionKey);
        
        if (activeSessionId) {
            return await loadChatSession(activeSessionId);
        }
        
        // Try to find from database
        if (ChatSession) {
            const session = await ChatSession.findOne({ 
                userId: userId, 
                status: { $in: ['active', 'waiting'] }
            }).sort({ lastActivity: -1 });
            
            if (session) {
                return await loadChatSession(session.sessionId);
            }
        }
        
    } catch (error) {
        console.error('Error getting user active session:', error);
    }
    
    return null;
};

// Generate AI response using Gemini
const generateAIResponse = async (message, session) => {
    try {
        const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
        
        // Build context from previous messages
        const context = session.messages
            .filter(msg => msg.type === 'user' || msg.type === 'bot')
            .slice(-6) // Last 6 messages for context
            .map(msg => `${msg.type === 'user' ? 'User' : 'Bot'}: ${msg.content}`)
            .join('\n');
        
        const prompt = `You are Bookspace Assistant, a helpful chatbot for the Bookspace digital library system. Your primary role is to help users with:

1. Payment process and token purchases
2. Book downloads and reading
3. Account management
4. Technical issues
5. General library questions

Current conversation context:
${context}

User's latest message: ${message}

Please provide a helpful, friendly response. If the query is about:
- Payment: Explain the UPI payment process, token plans, and how to generate payment codes
- Downloads: Help with downloading books and using tokens
- Technical issues: Provide troubleshooting steps
- Complex issues: Suggest connecting with a librarian by saying "librarian" or "support"

Keep responses concise (max 150 words) and friendly. Use emojis sparingly. If you can't help with something specific, suggest contacting a librarian.

Response:`;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        let botReply = response.text().trim();
        
        // Clean up the response
        botReply = botReply.replace(/^(Bot:|Assistant:|Bookspace Assistant:)/i, '').trim();
        
        return botReply || "I'm here to help! Could you please rephrase your question?";
        
    } catch (error) {
        console.error('AI response generation error:', error);
        return getFallbackResponse(message);
    }
};

// Fallback responses for when AI is not available
const getFallbackResponse = (message) => {
    const lowerMessage = message.toLowerCase();
    
    if (lowerMessage.includes('payment') || lowerMessage.includes('token') || lowerMessage.includes('buy')) {
        return `💳 **Payment Help**

To purchase tokens:
1. Go to Premium page
2. Select a plan (Basic ₹50/10 tokens, Standard ₹180/40 tokens, Premium ₹400/100 tokens)
3. Generate payment code
4. Pay via UPI with the code in remarks
5. Librarian will approve within 24 hours

Need more help? Say "librarian" to connect with support.`;
    }
    
    if (lowerMessage.includes('download') || lowerMessage.includes('book')) {
        return `📚 **Download Help**

To download books:
1. Browse books on the main page
2. Click on a book to see details
3. Click "Download" (costs tokens)
4. Use "Read Now" for downloaded books

Each book costs 1+ tokens. Check your token balance in the header.

Need assistance? Say "librarian" for human support.`;
    }
    
    if (lowerMessage.includes('help') || lowerMessage.includes('how')) {
        return `🤖 **Bookspace Assistant**

I can help you with:
• Payment & token purchases 💳
• Book downloads & reading 📚
• Account questions ⚙️
• Technical issues 🔧

What would you like to know about? Or say "librarian" to chat with a human.`;
    }
    
    return `Hi! I'm your Bookspace Assistant. I can help with payments, downloads, and account questions. What would you like to know? 😊

Say "librarian" if you need to speak with a human supporter.`;
};

// Enhanced connect to librarian function with better mode separation
const connectToLibrarian = async (userId, sessionId, user) => {
    try {
        let session = await loadChatSession(sessionId);
        
        if (session) {
            // Mark as librarian chat and set waiting status
            session.isLibrarianChat = true;
            session.status = 'waiting';
            session.lastActivity = new Date();
            
            // Add system message about librarian connection
            const systemMessage = {
                id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                type: 'system',
                content: '🔄 **Connecting you to librarian support...**\n\nPlease wait while we find an available librarian to assist you. Your conversation history has been preserved.',
                timestamp: new Date(),
                sender: { id: 'system', name: 'System' }
            };
            
            session.messages.push(systemMessage);
            
            // Add to librarian queue with detailed user info - USE STRING KEY
            const userIdStr = userId.toString();
            librarianQueue.set(userIdStr, {
                sessionId,
                userId: userIdStr,
                userName: user.name || 'Unknown User',
                userEmail: user.email || 'unknown@email.com',
                waitingSince: new Date(),
                status: 'waiting',
                lastMessage: session.messages.length > 1 ? 
                    session.messages[session.messages.length - 2].content.substring(0, 50) + '...' : 
                    'User requested librarian support'
            });
            
            // Save updated session
            await saveChatSession(session);
            
            console.log(`User ${user.name} (${userIdStr}) added to librarian queue. Queue size: ${librarianQueue.size}`);
        }
        
        return `👋 **You're now connected to librarian support!**

A librarian has been notified and will join this chat shortly to help with your question.

**Status:** Waiting for librarian
**Your position:** Next in queue
**Estimated wait:** 2-5 minutes

While you wait, feel free to describe your issue in detail so the librarian can provide better assistance when they arrive.

*This chat session will remain active even if you close the window.*`;
        
    } catch (error) {
        console.error('Error connecting to librarian:', error);
        return "❌ Unable to connect to librarian support right now. Please try again in a few moments or contact support directly.";
    }
};

// Notify librarians of new chat request
const notifyLibrariansOfNewChat = async (userId, sessionId, user, message) => {
    try {
        const librarians = await User.find({ role: 'librarian' });
        
        if (librarians.length > 0) {
            const notificationPromises = librarians.map(librarian => 
                Notification.create({
                    user: librarian._id,
                    type: 'general',
                    title: '💬 New Chat Support Request',
                    message: `${user.name || 'User'} (${user.email || 'No email'}) is requesting chat support: "${message.substring(0, 100)}${message.length > 100 ? '...' : ''}"`,
                })
            );
            
            await Promise.all(notificationPromises);
            console.log(`Notified ${librarians.length} librarians of new chat request from ${user.name}`);
        } else {
            console.log('No librarians found to notify');
        }
    } catch (error) {
        console.error('Error notifying librarians:', error);
    }
};

// Get AI chat response with enhanced librarian mode handling
router.post('/chat', auth, async (req, res) => {
    try {
        const { message, sessionId } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Message is required'
            });
        }
        
        const userId = req.user.id;
        let currentSessionId = sessionId;
        
        // If no session ID provided, try to find user's active session
        if (!currentSessionId) {
            const activeSession = await getUserActiveSession(userId);
            if (activeSession && activeSession.status !== 'resolved') {
                currentSessionId = activeSession.id;
                console.log('Resumed existing session for user:', userId, 'Session:', currentSessionId);
            }
        }
        
        // If still no session, create new one
        if (!currentSessionId) {
            currentSessionId = `session_${userId}_${Date.now()}`;
            console.log('Created new session for user:', userId, 'Session:', currentSessionId);
        }
        
        // Load existing session or create new one
        let session = await loadChatSession(currentSessionId) || {
            id: currentSessionId,
            userId: userId,
            userName: req.user.name || 'User',
            userEmail: req.user.email || 'unknown@email.com',
            messages: [],
            isLibrarianChat: false,
            status: 'active',
            createdAt: new Date(),
            lastActivity: new Date()
        };
        
        // Add user message to session
        const userMessage = {
            id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            type: 'user',
            content: message.trim(),
            timestamp: new Date(),
            sender: {
                id: userId,
                name: req.user.name || 'User'
            }
        };
        
        session.messages.push(userMessage);
        session.lastActivity = new Date();
        
        let botResponse;
        let shouldNotifyLibrarians = false;
        
        // Check for specific librarian support request
        const librarianKeywords = ['librarian support', 'talk to librarian', 'human support', 'need help from a librarian', 'speak with librarian', 'connect to librarian'];
        const explicitLibrarianRequest = librarianKeywords.some(keyword => 
            message.toLowerCase().includes(keyword.toLowerCase())
        );
        
        // Only connect to librarian if explicitly requested AND not already in librarian mode
        if (explicitLibrarianRequest && !session.isLibrarianChat) {
            console.log('User explicitly requested librarian support:', message);
            botResponse = await connectToLibrarian(userId, currentSessionId, req.user);
            shouldNotifyLibrarians = true;
            session.isLibrarianChat = true;
            session.status = 'waiting';
        }
        // If already in librarian chat mode
        else if (session.isLibrarianChat) {
            if (session.status === 'waiting') {
                botResponse = "📝 Your message has been recorded. A librarian will respond shortly.";
            } else if (session.status === 'active') {
                botResponse = "📝 Message sent to librarian. They will respond soon.";
            } else if (session.status === 'resolved') {
                // Session was resolved, reset to normal AI chat
                session.isLibrarianChat = false;
                session.status = 'active';
                
                // Remove from queue if still there
                const userIdStr = userId.toString();
                if (librarianQueue.has(userIdStr)) {
                    librarianQueue.delete(userIdStr);
                    console.log(`Removed resolved user ${userIdStr} from queue`);
                }
                
                // Generate AI response for the new message
                if (genAI) {
                    botResponse = await generateAIResponse(message, session);
                } else {
                    botResponse = getFallbackResponse(message);
                }
                
                // Add a system message about mode switch
                const modeChangeMessage = {
                    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                    type: 'system',
                    content: '🤖 **Switched back to AI Assistant mode**\n\nYour librarian chat has been resolved. You can now chat with the AI assistant again or request librarian support anytime by saying "I need help from a librarian".',
                    timestamp: new Date(),
                    sender: { id: 'system', name: 'System' }
                };
                
                session.messages.push(modeChangeMessage);
            }
        }
        // Normal AI chat mode
        else {
            if (genAI) {
                botResponse = await generateAIResponse(message, session);
            } else {
                botResponse = getFallbackResponse(message);
            }
        }
        
        // Add bot/system response to session
        if (botResponse) {
            const responseMessage = {
                id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                type: session.isLibrarianChat ? 'system' : 'bot',
                content: botResponse,
                timestamp: new Date(),
                sender: {
                    id: session.isLibrarianChat ? 'system' : 'bot',
                    name: session.isLibrarianChat ? 'System' : 'Bookspace Assistant'
                }
            };
            
            session.messages.push(responseMessage);
        }
        
        // Save session to database and memory
        await saveChatSession(session);
        
        // Notify librarians if user requested human support
        if (shouldNotifyLibrarians) {
            await notifyLibrariansOfNewChat(userId, currentSessionId, req.user, message);
        }
        
        // Debug logging
        console.log(`Session ${currentSessionId} - Librarian chat: ${session.isLibrarianChat}, Status: ${session.status}, Queue size: ${librarianQueue.size}`);
        
        res.json({
            success: true,
            sessionId: currentSessionId,
            response: botResponse || "Message processed",
            isLibrarianChat: session.isLibrarianChat,
            status: session.status,
            messageId: userMessage.id
        });
        
    } catch (error) {
        console.error('Chatbot error:', error);
        res.status(500).json({
            success: false,
            message: 'Sorry, I encountered an error. Please try again.'
        });
    }
});

// Get user's current active session
router.get('/my-session', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const activeSession = await getUserActiveSession(userId);
        
        if (activeSession) {
            res.json({
                success: true,
                session: {
                    id: activeSession.id,
                    messages: activeSession.messages || [],
                    isLibrarianChat: activeSession.isLibrarianChat,
                    status: activeSession.status,
                    lastActivity: activeSession.lastActivity
                }
            });
        } else {
            res.json({
                success: true,
                session: null
            });
        }
    } catch (error) {
        console.error('Error fetching user session:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch session'
        });
    }
});

// Get chat history
router.get('/history/:sessionId', auth, async (req, res) => {
    try {
        const { sessionId } = req.params;
        
        // Load session from database first
        let session = await loadChatSession(sessionId);
        
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found'
            });
        }
        
        // For librarians, allow access to any session
        // For users, only allow access to their own session
        if (req.user.role !== 'librarian' && session.userId.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Access denied'
            });
        }
        
        res.json({
            success: true,
            session: {
                id: session.id,
                userId: session.userId,
                userName: session.userName,
                userEmail: session.userEmail,
                messages: session.messages || [],
                isLibrarianChat: session.isLibrarianChat || false,
                status: session.status || 'active',
                createdAt: session.createdAt,
                lastActivity: session.lastActivity
            }
        });
        
    } catch (error) {
        console.error('Error fetching chat history:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch chat history'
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
        
        const queueArray = [];
        
        console.log(`Processing librarian queue with ${librarianQueue.size} items`);
        
        // Get all items from librarian queue
        for (const [userId, queueItem] of librarianQueue.entries()) {
            try {
                console.log(`Processing queue item for user ${userId}:`, queueItem);
                
                let session = await loadChatSession(queueItem.sessionId);
                
                // Only include sessions that are actually librarian support requests
                if (!session || !session.isLibrarianChat) {
                    console.log(`Skipping non-librarian session: ${queueItem.sessionId}`);
                    continue;
                }
                
                // Find the actual librarian help request message
                let librarianRequestMessage = 'Requested librarian support';
                let messageCount = 0;
                
                if (session && session.messages && session.messages.length > 0) {
                    messageCount = session.messages.length;
                    
                    // Find the user message that requested librarian help
                    for (let i = session.messages.length - 1; i >= 0; i--) {
                        const msg = session.messages[i];
                        if (msg.type === 'user') {
                            const content = msg.content?.toLowerCase() || '';
                            const librarianKeywords = [
                                'librarian support',
                                'talk to librarian',
                                'human support', 
                                'need help from a librarian',
                                'speak with librarian',
                                'connect to librarian',
                                'librarian',
                                'human help'
                            ];
                            
                            // Check if this message contains librarian request
                            const containsLibrarianRequest = librarianKeywords.some(keyword => 
                                content.includes(keyword)
                            );
                            
                            if (containsLibrarianRequest) {
                                librarianRequestMessage = msg.content;
                                break;
                            }
                        }
                    }
                    
                    // Truncate long messages
                    if (librarianRequestMessage.length > 80) {
                        librarianRequestMessage = librarianRequestMessage.substring(0, 80) + '...';
                    }
                }
                
                queueArray.push({
                    userId: userId,
                    sessionId: queueItem.sessionId,
                    user: {
                        name: queueItem.userName || 'Unknown User',
                        email: queueItem.userEmail || 'unknown@email.com'
                    },
                    lastMessage: librarianRequestMessage,
                    messageCount: messageCount,
                    waitingSince: queueItem.waitingSince,
                    status: queueItem.status || 'waiting'
                });
            } catch (userError) {
                console.error('Error processing queue item for user:', userId, userError);
            }
        }
        
        console.log(`Librarian queue response: ${queueArray.length} items (filtered for librarian support only)`);
        
        res.json({
            success: true,
            queue: queueArray
        });
        
    } catch (error) {
        console.error('Error fetching librarian queue:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch support queue'
        });
    }
});

// Enhanced librarian respond with proper session resolution
router.post('/librarian/respond', auth, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }
        
        const { sessionId, message, action } = req.body;
        
        if (!sessionId || !message) {
            return res.status(400).json({
                success: false,
                message: 'Session ID and message are required'
            });
        }
        
        // Load session from database
        let session = await loadChatSession(sessionId);
        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Chat session not found'
            });
        }
        
        // Ensure messages array exists
        if (!session.messages) {
            session.messages = [];
        }
        
        // Add librarian message
        const librarianMessage = {
            id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            type: 'librarian',
            content: message.trim(),
            timestamp: new Date(),
            sender: {
                id: req.user.id,
                name: req.user.name || 'Librarian'
            },
            librarianName: req.user.name || 'Librarian',
            librarianId: req.user.id
        };
        
        session.messages.push(librarianMessage);
        session.lastActivity = new Date();
        session.isLibrarianChat = true;
        session.status = 'active'; // Mark as active when librarian responds
        
        // Handle resolve action
        if (action === 'resolve') {
            // Remove from queue
            const userIdStr = session.userId.toString();
            if (librarianQueue.has(userIdStr)) {
                librarianQueue.delete(userIdStr);
                console.log(`Removed user ${userIdStr} from librarian queue (resolved)`);
            }
            
            // Mark session as resolved
            session.status = 'resolved';
            
            // Add final resolution message
            const resolutionMessage = {
                id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                type: 'system',
                content: '✅ **Chat Resolved by Librarian**\n\nThis support session has been marked as resolved. Your chatbot has been reset to AI assistant mode.\n\n🤖 **You can now:**\n• Ask questions to the AI assistant\n• Request librarian support again anytime by saying "I need help from a librarian"\n\nThank you for using Bookspace support! 😊',
                timestamp: new Date(),
                sender: { id: 'system', name: 'System' }
            };
            
            session.messages.push(resolutionMessage);
            
            // IMPORTANT: Clear the session completely to reset chatbot
            const userSessionKey = getChatSessionKey(session.userId);
            chatSessions.delete(userSessionKey);
            chatSessions.delete(session.id);
            
            // Reset librarian chat flags
            session.isLibrarianChat = false;
        }
        
        // Save session to database and memory
        await saveChatSession(session);
        
        // Notify the user of librarian response
        try {
            await Notification.create({
                user: session.userId,
                type: 'general',
                title: action === 'resolve' ? '✅ Support Chat Resolved' : '💬 Librarian Response',
                message: action === 'resolve' 
                    ? `Your support chat has been resolved and your chatbot has been reset. You can now use the AI assistant again or request librarian support anytime.`
                    : `${req.user.name || 'Librarian'} replied: "${message.substring(0, 100)}${message.length > 100 ? '...' : ''}"`
            });
            console.log(`User notified of librarian ${action === 'resolve' ? 'resolution' : 'response'}`);
        } catch (notifErr) {
            console.warn('Could not create librarian response notification:', notifErr);
        }
        
        console.log(`Librarian ${req.user.name} ${action === 'resolve' ? 'resolved' : 'responded to'} session ${sessionId}`);
        
        res.json({
            success: true,
            messageId: librarianMessage.id,
            message: action === 'resolve' ? 'Chat resolved successfully - User chatbot has been reset' : 'Response sent successfully',
            action: action
        });
        
    } catch (error) {
        console.error('Error sending librarian response:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send response'
        });
    }
});

// Get user's chat history
router.get('/my-chats', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const userChats = [];
        
        // Get all chat sessions for this user from database if available
        if (ChatSession) {
            try {
                const sessions = await ChatSession.find({ userId })
                    .sort({ lastActivity: -1 })
                    .limit(20)
                    .lean();
                
                sessions.forEach(session => {
                    userChats.push({
                        sessionId: session.sessionId,
                        lastMessage: session.messages && session.messages.length > 0 ? 
                            session.messages[session.messages.length - 1].content.substring(0, 100) : 
                            'No messages',
                        lastActivity: session.lastActivity,
                        isLibrarianChat: session.isLibrarianChat,
                        status: session.status,
                        messageCount: session.messages ? session.messages.length : 0
                    });
                });
            } catch (dbError) {
                console.error('Error fetching from database:', dbError);
            }
        }
        
        // Also check in-memory sessions
        for (const [sessionId, session] of chatSessions.entries()) {
            if (session.userId === userId && !userChats.find(c => c.sessionId === sessionId)) {
                userChats.push({
                    sessionId: session.id,
                    lastMessage: session.messages && session.messages.length > 0 ? 
                        session.messages[session.messages.length - 1].content.substring(0, 100) : 
                        'No messages',
                    lastActivity: session.lastActivity,
                    isLibrarianChat: session.isLibrarianChat,
                    status: session.status,
                    messageCount: session.messages ? session.messages.length : 0
                });
            }
        }
        
        // Sort by last activity (most recent first)
        userChats.sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
        
        res.json({
            success: true,
            chats: userChats.slice(0, 20) // Limit to 20 most recent chats
        });
        
    } catch (error) {
        console.error('Error fetching user chat history:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch chat history'
        });
    }
});

module.exports = router;
