const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    password: {
        type: String,
        required: true,
        minlength: 6
    },
    role: {
        type: String,
        enum: ['user', 'librarian'],
        default: 'user'
    },
    tokens: {
        type: Number,
        default: 20,
        min: 0
    },
    isBanned: {
        type: Boolean,
        default: false
    },
    banReason: {
        type: String
    },
    banType: {
        type: String,
        enum: ['temporary', 'permanent']
    },
    banExpiresAt: {
        type: Date
    },
    passwordResetBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    passwordResetAt: {
        type: Date
    },
    lastLoginAt: {
        type: Date
    },
    loginCount: {
        type: Number,
        default: 0
    },
    downloadCount: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

// Method to check ban status and clean up expired bans
userSchema.methods.checkBanStatus = function() {
    if (!this.isBanned) {
        return false;
    }
    
    // Check if temporary ban has expired
    if (this.banType === 'temporary' && this.banExpiresAt && new Date() > this.banExpiresAt) {
        // Ban has expired, remove it
        this.isBanned = false;
        this.banReason = undefined;
        this.banType = undefined;
        this.banExpiresAt = undefined;
        
        // Save the changes (note: this is async but we'll let it run in background)
        this.save().catch(err => console.error('Error removing expired ban:', err));
        
        return false;
    }
    
    return true;
};

// Method to compare password
userSchema.methods.comparePassword = async function(candidatePassword) {
    try {
        console.log('Comparing password using schema method');
        console.log('Candidate password length:', candidatePassword.length);
        console.log('Stored hash length:', this.password ? this.password.length : 'null');
        console.log('Stored hash starts with $2:', this.password ? this.password.startsWith('$2') : 'false');
        
        const result = await bcrypt.compare(candidatePassword, this.password);
        console.log('bcrypt.compare result:', result);
        return result;
    } catch (error) {
        console.error('Error in comparePassword method:', error);
        throw error;
    }
};

// Add indexes for better performance
userSchema.index({ email: 1 });
userSchema.index({ role: 1 });
userSchema.index({ isBanned: 1 });
userSchema.index({ createdAt: -1 });

module.exports = mongoose.model('User', userSchema);
