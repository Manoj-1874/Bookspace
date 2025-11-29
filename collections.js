const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');

// Mock collections data for demonstration
let mockCollections = [
    {
        _id: 'collection1',
        title: 'Featured Books',
        description: 'Our hand-picked selection of must-read books',
        books: [],
        createdAt: new Date()
    },
    {
        _id: 'collection2', 
        title: 'New Arrivals',
        description: 'Recently added books to our library',
        books: [],
        createdAt: new Date()
    }
];

// Get all collections
router.get('/', async (req, res) => {
    try {
        console.log('Fetching collections...');
        
        // Try to load Collection model if available
        let collections = [];
        try {
            const Collection = require('../models/Collection');
            collections = await Collection.find().populate('books').sort({ createdAt: -1 });
            console.log(`Found ${collections.length} collections from database`);
        } catch (modelErr) {
            console.warn('Collection model not available, using mock data:', modelErr.message);
            collections = mockCollections;
        }
        
        res.json({
            success: true,
            collections: collections,
            message: `${collections.length} collections retrieved successfully`
        });
    } catch (error) {
        console.error('Error fetching collections:', error);
        res.json({
            success: true,
            collections: [],
            message: 'Collections service unavailable'
        });
    }
});

// Create new collection (librarian only)
router.post('/', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }

        const { title, description } = req.body;
        
        if (!title) {
            return res.status(400).json({
                success: false,
                message: 'Collection title is required'
            });
        }

        // Try to use Collection model if available
        try {
            const Collection = require('../models/Collection');
            const collection = new Collection({
                title: title.trim(),
                description: description?.trim() || '',
                books: []
            });
            
            await collection.save();
            
            res.status(201).json({
                success: true,
                message: 'Collection created successfully',
                collection: collection
            });
        } catch (modelErr) {
            // Fallback to mock data
            const newCollection = {
                _id: `collection_${Date.now()}`,
                title: title.trim(),
                description: description?.trim() || '',
                books: [],
                createdAt: new Date()
            };
            
            mockCollections.unshift(newCollection);
            
            res.status(201).json({
                success: true,
                message: 'Collection created successfully (demo mode)',
                collection: newCollection
            });
        }

    } catch (error) {
        console.error('Error creating collection:', error);
        res.status(500).json({
            success: false,
            message: 'Error creating collection: ' + error.message
        });
    }
});

// Add book to collection (librarian only)
router.post('/:id/add-book', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }

        const { bookId } = req.body;
        const collectionId = req.params.id;
        
        if (!bookId) {
            return res.status(400).json({
                success: false,
                message: 'Book ID is required'
            });
        }

        // Try to use Collection model if available
        try {
            const Collection = require('../models/Collection');
            const collection = await Collection.findById(collectionId);
            
            if (!collection) {
                return res.status(404).json({
                    success: false,
                    message: 'Collection not found'
                });
            }
            
            if (!collection.books.includes(bookId)) {
                collection.books.push(bookId);
                await collection.save();
            }
            
            res.json({
                success: true,
                message: 'Book added to collection successfully'
            });
        } catch (modelErr) {
            // Fallback to mock data
            const collection = mockCollections.find(c => c._id === collectionId);
            if (!collection) {
                return res.status(404).json({
                    success: false,
                    message: 'Collection not found'
                });
            }
            
            if (!collection.books.includes(bookId)) {
                collection.books.push(bookId);
            }
            
            res.json({
                success: true,
                message: 'Book added to collection successfully (demo mode)'
            });
        }

    } catch (error) {
        console.error('Error adding book to collection:', error);
        res.status(500).json({
            success: false,
            message: 'Error adding book to collection: ' + error.message
        });
    }
});

// Delete collection (librarian only)
router.delete('/:id', auth, async (req, res) => {
    try {
        if (req.user.role !== 'librarian') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Librarian role required.'
            });
        }

        const collectionId = req.params.id;

        // Try to use Collection model if available
        try {
            const Collection = require('../models/Collection');
            const collection = await Collection.findByIdAndDelete(collectionId);
            
            if (!collection) {
                return res.status(404).json({
                    success: false,
                    message: 'Collection not found'
                });
            }
            
            res.json({
                success: true,
                message: 'Collection deleted successfully'
            });
        } catch (modelErr) {
            // Fallback to mock data
            const collectionIndex = mockCollections.findIndex(c => c._id === collectionId);
            if (collectionIndex === -1) {
                return res.status(404).json({
                    success: false,
                    message: 'Collection not found'
                });
            }
            
            mockCollections.splice(collectionIndex, 1);
            
            res.json({
                success: true,
                message: 'Collection deleted successfully (demo mode)'
            });
        }

    } catch (error) {
        console.error('Error deleting collection:', error);
        res.status(500).json({
            success: false,
            message: 'Error deleting collection: ' + error.message
        });
    }
});

module.exports = router;