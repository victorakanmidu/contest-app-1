const mongoose = require('mongoose');

const voteSchema = new mongoose.Schema({
  voter: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  contestant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Contestant',
    required: true
  },
  voteCount: {
    type: Number,
    required: true,
    min: [1, 'Vote count must be at least 1']
  },
  voteType: {
    type: String,
    enum: ['free', 'paid'],
    default: 'paid'
  },
  paymentReference: {
    type: String,
    required: function() { return this.voteType === 'paid'; }
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'successful', 'failed', 'refunded'],
    default: 'pending'
  },
  amount: {
    type: Number,
    required: function() { return this.voteType === 'paid'; },
    min: [0, 'Amount cannot be negative']
  },
  currency: {
    type: String,
    default: 'NGN'
  },
  ipAddress: {
    type: String,
    required: true
  },
  userAgent: String,
  location: {
    country: String,
    city: String,
    region: String
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  verificationMethod: {
    type: String,
    enum: ['email', 'phone', 'manual'],
    default: 'email'
  },
  metadata: {
    campaign: String,
    source: String,
    referrer: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Indexes for better query performance
voteSchema.index({ voter: 1, contestant: 1 });
voteSchema.index({ contestant: 1, createdAt: -1 });
voteSchema.index({ paymentStatus: 1 });
voteSchema.index({ createdAt: -1 });

// Prevent duplicate votes from same user to same contestant in short time
voteSchema.index({ voter: 1, contestant: 1, createdAt: 1 }, { 
  expireAfterSeconds: 60 // Prevents rapid duplicate voting
});

// Method to validate vote
voteSchema.methods.isValid = function() {
  return this.paymentStatus === 'successful' || this.voteType === 'free';
};

// Static method to get vote statistics
voteSchema.statics.getVoteStats = async function(contestantId, timeRange = null) {
  const match = { contestant: contestantId };
  
  if (timeRange) {
    match.createdAt = {
      $gte: new Date(Date.now() - timeRange)
    };
  }
  
  return await this.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalVotes: { $sum: '$voteCount' },
        paidVotes: { 
          $sum: { 
            $cond: [{ $eq: ['$voteType', 'paid'] }, '$voteCount', 0] 
          } 
        },
        freeVotes: { 
          $sum: { 
            $cond: [{ $eq: ['$voteType', 'free'] }, '$voteCount', 0] 
          } 
        },
        totalAmount: { 
          $sum: { 
            $cond: [{ $eq: ['$voteType', 'paid'] }, '$amount', 0] 
          } 
        }
      }
    }
  ]);
};

// Static method to get recent votes
voteSchema.statics.getRecentVotes = async function(limit = 10) {
  return await this.find({ paymentStatus: 'successful' })
    .populate('voter', 'name email')
    .populate('contestant', 'name photograph')
    .sort({ createdAt: -1 })
    .limit(limit);
};

module.exports = mongoose.model('Vote', voteSchema);