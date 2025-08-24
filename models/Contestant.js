const mongoose = require('mongoose');

const contestantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please enter a valid phone number']
  },
  photograph: {
    type: String,
    required: [true, 'Photograph is required']
  },
  bio: {
    type: String,
    maxlength: [500, 'Bio cannot exceed 500 characters'],
    default: ''
  },
  socialMedia: {
    instagram: String,
    facebook: String,
    twitter: String
  },
  totalVotes: {
    type: Number,
    default: 0
  },
  paidVotes: {
    type: Number,
    default: 0
  },
  freeVotes: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isApproved: {
    type: Boolean,
    default: false
  },
  registrationDate: {
    type: Date,
    default: Date.now
  },
  lastVoteReceived: {
    type: Date,
    default: Date.now
  },
  category: {
    type: String,
    default: 'General'
  },
  tags: [String],
  achievements: [String],
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'disqualified'],
    default: 'pending'
  }
}, {
  timestamps: true
});

// Index for better query performance
contestantSchema.index({ totalVotes: -1 });
contestantSchema.index({ isActive: 1, isApproved: 1 });
contestantSchema.index({ category: 1 });

// Virtual for vote percentage (useful for analytics)
contestantSchema.virtual('votePercentage').get(function() {
  // This would be calculated based on total contestants
  return this.totalVotes;
});

// Method to add votes
contestantSchema.methods.addVotes = function(count, type = 'paid') {
  this.totalVotes += count;
  if (type === 'paid') {
    this.paidVotes += count;
  } else {
    this.freeVotes += count;
  }
  this.lastVoteReceived = new Date();
  return this.save();
};

// Method to get contestant stats
contestantSchema.methods.getStats = function() {
  return {
    totalVotes: this.totalVotes,
    paidVotes: this.paidVotes,
    freeVotes: this.freeVotes,
    lastVoteReceived: this.lastVoteReceived
  };
};

module.exports = mongoose.model('Contestant', contestantSchema);