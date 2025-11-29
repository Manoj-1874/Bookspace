const mongoose = require('mongoose');

const loanSchema = new mongoose.Schema({
    book: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Book', 
        required: true 
    },
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    loanDate: { 
        type: Date, 
        default: Date.now 
    },
    dueDate: { 
        type: Date, 
        required: true 
    },
    returnDate: { 
        type: Date 
    },
    status: { 
        type: String, 
        enum: ['active', 'returned', 'overdue'], 
        default: 'active' 
    },
    fine: { 
        type: Number, 
        default: 0 
    }
});

module.exports = mongoose.model('Loan', loanSchema);