const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  contestant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Contestant',
    required: true
  },
  paystackReference: {
    type: String,
    required: true,
    unique: true
  },
  paystackTransactionId: {
    type: String,
    unique: true
  },
  amount: {
    type: Number,
    required: true,
    min: [100, 'Minimum amount is 100 kobo (₦1)']
  },
  currency: {
    type: String,
    default: 'NGN'
  },
  voteCount: {
    type: Number,
    required: true,
    min: [1, 'Vote count must be at least 1']
  },
  status: {
    type: String,
    enum: ['pending', 'successful', 'failed', 'abandoned', 'refunded'],
    default: 'pending'
  },
  paymentMethod: {
    type: String,
    enum: ['card', 'bank', 'ussd', 'qr', 'mobile_money', 'bank_transfer'],
    default: 'card'
  },
  channel: {
    type: String,
    enum: ['web', 'mobile', 'api'],
    default: 'web'
  },
  gateway_response: {
    type: String,
    default: ''
  },
  customer: {
    email: String,
    phone: String,
    name: String
  },
  metadata: {
    custom_fields: [{
      display_name: String,
      variable_name: String,
      value: String
    }],
    referrer: String,
    source: String,
    campaign: String
  },
  fees: {
    type: Number,
    default: 0
  },
  paid_at: Date,
  ip_address: String,
  user_agent: String,
  location: {
    country: String,
    city: String,
    region: String
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  verificationData: {
    type: mongoose.Schema.Types.Mixed
  },
  refundReason: String,
  refundedAt: Date,
  webhookData: {
    type: mongoose.Schema.Types.Mixed
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Indexes for better query performance
paymentSchema.index({ paystackReference: 1 });
paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ contestant: 1, createdAt: -1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ createdAt: -1 });

// Method to check if payment is successful
paymentSchema.methods.isSuccessful = function() {
  return this.status === 'successful';
};

// Method to get payment summary
paymentSchema.methods.getSummary = function() {
  return {
    reference: this.paystackReference,
    amount: this.amount,
    currency: this.currency,
    voteCount: this.voteCount,
    status: this.status,
    paymentMethod: this.paymentMethod,
    createdAt: this.createdAt
  };
};

// Static method to get payment statistics
paymentSchema.statics.getPaymentStats = async function(timeRange = null) {
  const match = {};
  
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
        totalPayments: { $sum: 1 },
        successfulPayments: { 
          $sum: { $cond: [{ $eq: ['$status', 'successful'] }, 1, 0] } 
        },
        failedPayments: { 
          $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } 
        },
        totalAmount: { 
          $sum: { $cond: [{ $eq: ['$status', 'successful'] }, '$amount', 0] } 
        },
        totalVotes: { 
          $sum: { $cond: [{ $eq: ['$status', 'successful'] }, '$voteCount', 0] } 
        }
      }
    }
  ]);
};

// Static method to get recent successful payments
paymentSchema.statics.getRecentPayments = async function(limit = 10) {
  return await this.find({ status: 'successful' })
    .populate('user', 'name email')
    .populate('contestant', 'name photograph')
    .sort({ createdAt: -1 })
    .limit(limit);
};

module.exports = mongoose.model('Payment', paymentSchema);