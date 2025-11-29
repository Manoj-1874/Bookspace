const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');

// Try to load Notification model
let Notification;
try {
    Notification = require('../models/Notification');
} catch (error) {
    console.warn('Notification model not available');
    
    // Fallback in-memory notification system
    const notifications = new Map();
    let notificationIdCounter = 1;
    
    Notification = {
        create: async (data) => {
            const id = `notif_${notificationIdCounter++}`;
            const notification = {
                _id: id,
                user: data.user,
                title: data.title,
                message: data.message,
                type: data.type || 'general',
                read: false,
                createdAt: new Date()
            };
            
            // Store by user ID
            const userId = data.user.toString();
            if (!notifications.has(userId)) {
                notifications.set(userId, []);
            }
            notifications.get(userId).unshift(notification);
            
            // Keep only last 50 notifications per user
            if (notifications.get(userId).length > 50) {
                notifications.get(userId).splice(50);
            }
            
            console.log('Notification created:', notification.title, 'for user:', userId);
            return notification;
        },
        
        find: async (query) => {
            const userId = query.user?.toString();
            if (!userId || !notifications.has(userId)) {
                return [];
            }
            
            let userNotifications = notifications.get(userId) || [];
            
            // Apply sorting if specified
            if (query.sort && query.sort.createdAt === -1) {
                userNotifications = [...userNotifications].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            }
            
            return userNotifications;
        },
        
        findByIdAndUpdate: async (id, update) => {
            // Find notification across all users
            for (const [userId, userNotifs] of notifications.entries()) {
                const notifIndex = userNotifs.findIndex(n => n._id === id);
                if (notifIndex !== -1) {
                    Object.assign(userNotifs[notifIndex], update);
                    return userNotifs[notifIndex];
                }
            }
            return null;
        }
    };
}

// Get user notifications
router.get('/', auth, async (req, res) => {
    try {
        const notifications = await Notification.find({ 
            user: req.user.id 
        }).sort({ createdAt: -1 }).limit(20);
        
        res.json({
            success: true,
            notifications: notifications || []
        });
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch notifications'
        });
    }
});

// Mark notification as read
router.post('/:id/read', auth, async (req, res) => {
    try {
        const notification = await Notification.findByIdAndUpdate(
            req.params.id,
            { read: true },
            { new: true }
        );
        
        if (!notification) {
            return res.status(404).json({
                success: false,
                message: 'Notification not found'
            });
        }
        
        res.json({
            success: true,
            notification
        });
    } catch (error) {
        console.error('Error marking notification as read:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to mark notification as read'
        });
    }
});

// Create notification (for testing)
router.post('/', auth, async (req, res) => {
    try {
        const { title, message, type } = req.body;
        
        const notification = await Notification.create({
            user: req.user.id,
            title,
            message,
            type: type || 'general'
        });
        
        res.json({
            success: true,
            notification
        });
    } catch (error) {
        console.error('Error creating notification:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create notification'
        });
    }
});

module.exports = router;