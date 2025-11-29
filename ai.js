const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Book = require('../models/Book');
const User = require('../models/User');

// Initialize Gemini AI (using Google Generative AI)
let genAI = null;
try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    console.log('Gemini AI initialized successfully');
} catch (error) {
    console.warn('Gemini AI not available:', error.message);
}

// Get AI-powered book recommendations
router.get('/recommendations', auth, async (req, res) => {
    try {
        if (!genAI) {
            return res.status(503).json({
                success: false,
                message: 'AI recommendation service is not available'
            });
        }

        // Get user's reading history/downloads
        const userId = req.user.id;
        let userPreferences = [];
        
        try {
            // Try to get user's download history from your downloads API
            const userDownloads = await getUserDownloadHistory(userId);
            userPreferences = userDownloads.map(download => ({
                title: download.book?.title || download.bookTitle,
                author: download.book?.author || download.bookAuthor,
                genre: download.book?.genre || download.genre
            })).filter(book => book.title);
        } catch (downloadErr) {
            console.warn('Could not fetch user download history:', downloadErr);
        }

        // Get all available books from your database
        const availableBooks = await Book.find({ isActive: { $ne: false } })
            .select('title author genre description isbn')
            .lean();

        if (availableBooks.length === 0) {
            return res.json({
                success: true,
                recommendations: [],
                message: 'No books available in the library yet'
            });
        }

        // Prepare the prompt for Gemini AI
        const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
        
        const availableBooksText = availableBooks.map(book => 
            `"${book.title}" by ${book.author} (Genre: ${book.genre})`
        ).join('\n');

        const userPreferencesText = userPreferences.length > 0 
            ? `User's reading history:\n${userPreferences.map(book => 
                `- "${book.title}" by ${book.author} (${book.genre})`
              ).join('\n')}\n\n`
            : 'User is new and has no reading history yet.\n\n';

        const prompt = `You are a book recommendation expert. Based on the user's reading preferences and the available books in our digital library, suggest the top 5 most suitable books.

${userPreferencesText}Available books in our library:
${availableBooksText}

Please recommend exactly 5 books from the available library that would best match the user's interests. ${userPreferences.length > 0 
    ? 'Consider their reading history and suggest books that complement their preferences or explore similar genres.' 
    : 'For a new user, suggest a diverse mix of popular and highly-rated books across different genres.'}

Respond in this exact JSON format:
{
  "recommendations": [
    {
      "title": "Book Title",
      "author": "Author Name",
      "reason": "Brief explanation why this book is recommended (max 100 characters)"
    }
  ]
}

Important: Only recommend books that exist in the available library list above. Do not recommend books that are not in our collection.`;

        console.log('Sending request to Gemini AI for user:', req.user.email);
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        console.log('Raw Gemini response:', text);

        // Parse the AI response
        let aiRecommendations;
        try {
            // Clean the response text (remove any markdown formatting)
            const cleanText = text.replace(/```json\n?|\n?```/g, '').trim();
            aiRecommendations = JSON.parse(cleanText);
        } catch (parseErr) {
            console.error('Error parsing AI response:', parseErr);
            return res.status(500).json({
                success: false,
                message: 'Error processing AI recommendations'
            });
        }

        // Validate the AI recommendations structure
        if (!Array.isArray(aiRecommendations.recommendations) || aiRecommendations.recommendations.length !== 5) {
            console.error('Invalid AI recommendations format:', aiRecommendations);
            return res.status(500).json({
                success: false,
                message: 'Invalid AI recommendations format'
            });
        }

        // Log the final recommendations
        console.log('AI Recommendations:', aiRecommendations.recommendations);

        res.json({
            success: true,
            recommendations: aiRecommendations.recommendations
        });

    } catch (error) {
        console.error("Error getting AI recommendations:", error);
        res.status(500).json({ success: false, message: "Sorry, I couldn't get recommendations at this time." });
    }
});

module.exports = router;