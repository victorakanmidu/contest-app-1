const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Contestant = require('../models/Contestant');
const Vote = require('../models/Vote');
const Payment = require('../models/Payment');
const User = require('../models/User');
const { protect, isAdmin } = require('../middleware/auth');
const router = express.Router();

// Apply admin middleware to all routes
router.use(protect, isAdmin);

// @desc    Get admin dashboard statistics
// @route   GET /api/admin/dashboard
// @access  Private (Admin only)
router.get('/dashboard', async (req, res) => {
  try {
    // Get overall statistics
    const totalContestants = await Contestant.countDocuments();
    const approvedContestants = await Contestant.countDocuments({ isApproved: true, isActive: true });
    const pendingContestants = await Contestant.countDocuments({ isApproved: false, status: 'pending' });
    const totalUsers = await User.countDocuments({ role: 'user' });
    const totalVotes = await Vote.countDocuments({ paymentStatus: 'successful' });

    // Get payment statistics
    const paymentStats = await Payment.getPaymentStats();
    const totalRevenue = paymentStats[0]?.totalAmount || 0;

    // Get recent activities
    const recentVotes = await Vote.getRecentVotes(5);
    const recentPayments = await Payment.getRecentPayments(5);

    // Get top contestants
    const topContestants = await Contestant.find({ isActive: true, isApproved: true })
      .select('name photograph totalVotes category')
      .sort({ totalVotes: -1 })
      .limit(5);

    // Get category distribution
    const categoryStats = await Contestant.aggregate([
      { $match: { isActive: true, isApproved: true } },
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          totalVotes: { $sum: '$totalVotes' }
        }
      },
      { $sort: { totalVotes: -1 } }
    ]);

    res.json({
      success: true,
      data: {
        overview: {
          totalContestants,
          approvedContestants,
          pendingContestants,
          totalUsers,
          totalVotes,
          totalRevenue: totalRevenue / 100 // Convert from kobo to Naira
        },
        recentActivities: {
          votes: recentVotes,
          payments: recentPayments
        },
        topContestants,
        categoryStats
      }
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard data',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get all contestants (admin view)
// @route   GET /api/admin/contestants
// @access  Private (Admin only)
router.get('/contestants', [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('status').optional().isIn(['pending', 'approved', 'rejected', 'disqualified']).withMessage('Invalid status'),
  query('category').optional().trim().isLength({ max: 50 }),
  query('search').optional().trim().isLength({ max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {};
    
    if (req.query.status) {
      filter.status = req.query.status;
    }
    
    if (req.query.category) {
      filter.category = req.query.category;
    }
    
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { email: { $regex: req.query.search, $options: 'i' } },
        { phone: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    const contestants = await Contestant.find(filter)
      .select('name email phone photograph bio category totalVotes status isApproved isActive registrationDate')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Contestant.countDocuments(filter);

    res.json({
      success: true,
      data: {
        contestants,
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalContestants: total,
          hasNextPage: page < Math.ceil(total / limit),
          hasPrevPage: page > 1
        }
      }
    });
  } catch (error) {
    console.error('Get admin contestants error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching contestants',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Approve/reject contestant
// @route   PUT /api/admin/contestants/:id/status
// @access  Private (Admin only)
router.put('/contestants/:id/status', [
  body('status').isIn(['approved', 'rejected', 'disqualified']).withMessage('Invalid status'),
  body('reason').optional().trim().isLength({ max: 500 }).withMessage('Reason cannot exceed 500 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { status, reason } = req.body;
    const contestantId = req.params.id;

    const contestant = await Contestant.findById(contestantId);
    
    if (!contestant) {
      return res.status(404).json({
        success: false,
        message: 'Contestant not found'
      });
    }

    // Update status and approval
    contestant.status = status;
    contestant.isApproved = status === 'approved';
    
    if (reason) {
      contestant.rejectionReason = reason;
    }

    // If approved, also update user role
    if (status === 'approved') {
      const user = await User.findOne({ email: contestant.email });
      if (user) {
        user.role = 'contestant';
        user.isVerified = true;
        await user.save();
      }
    }

    await contestant.save();

    res.json({
      success: true,
      message: `Contestant ${status} successfully`,
      data: {
        contestant: {
          id: contestant._id,
          name: contestant.name,
          status: contestant.status,
          isApproved: contestant.isApproved
        }
      }
    });
  } catch (error) {
    console.error('Update contestant status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating contestant status',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get voting analytics
// @route   GET /api/admin/analytics/votes
// @access  Private (Admin only)
router.get('/analytics/votes', [
  query('timeRange').optional().isIn(['24h', '7d', '30d', '90d']).withMessage('Invalid time range'),
  query('contestantId').optional().isMongoId().withMessage('Invalid contestant ID')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { timeRange, contestantId } = req.query;
    
    // Convert time range to milliseconds
    const timeRanges = {
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '90d': 90 * 24 * 60 * 60 * 1000
    };

    const timeRangeMs = timeRanges[timeRange] || null;

    let voteStats;
    if (contestantId) {
      voteStats = await Vote.getVoteStats(contestantId, timeRangeMs);
    } else {
      // Get overall vote statistics
      const match = {};
      if (timeRangeMs) {
        match.createdAt = {
          $gte: new Date(Date.now() - timeRangeMs)
        };
      }

      voteStats = await Vote.aggregate([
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
    }

    // Get vote trends over time
    const voteTrends = await Vote.aggregate([
      { $match: { paymentStatus: 'successful' } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$createdAt'
            }
          },
          votes: { $sum: '$voteCount' },
          amount: { $sum: '$amount' }
        }
      },
      { $sort: { '_id': 1 } },
      { $limit: 30 }
    ]);

    res.json({
      success: true,
      data: {
        voteStats: voteStats[0] || {},
        voteTrends,
        timeRange: timeRange || 'all'
      }
    });
  } catch (error) {
    console.error('Get vote analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching vote analytics',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get payment analytics
// @route   GET /api/admin/analytics/payments
// @access  Private (Admin only)
router.get('/analytics/payments', [
  query('timeRange').optional().isIn(['24h', '7d', '30d', '90d']).withMessage('Invalid time range')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { timeRange } = req.query;
    
    // Convert time range to milliseconds
    const timeRanges = {
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '90d': 90 * 24 * 60 * 60 * 1000
    };

    const timeRangeMs = timeRanges[timeRange] || null;

    const paymentStats = await Payment.getPaymentStats(timeRangeMs);

    // Get payment method distribution
    const paymentMethodStats = await Payment.aggregate([
      { $match: { status: 'successful' } },
      {
        $group: {
          _id: '$paymentMethod',
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' }
        }
      },
      { $sort: { totalAmount: -1 } }
    ]);

    // Get daily revenue
    const dailyRevenue = await Payment.aggregate([
      { $match: { status: 'successful' } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$createdAt'
            }
          },
          revenue: { $sum: '$amount' },
          transactions: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } },
      { $limit: 30 }
    ]);

    res.json({
      success: true,
      data: {
        paymentStats: paymentStats[0] || {},
        paymentMethodStats,
        dailyRevenue,
        timeRange: timeRange || 'all'
      }
    });
  } catch (error) {
    console.error('Get payment analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment analytics',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get winner showcase
// @route   GET /api/admin/winners
// @access  Private (Admin only)
router.get('/winners', [
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50'),
  query('category').optional().trim().isLength({ max: 50 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const limit = parseInt(req.query.limit) || 10;
    const filter = { isActive: true, isApproved: true };
    
    if (req.query.category) {
      filter.category = req.query.category;
    }

    const winners = await Contestant.find(filter)
      .select('name photograph bio category totalVotes paidVotes freeVotes')
      .sort({ totalVotes: -1 })
      .limit(limit);

    // Calculate rankings and percentages
    const totalVotes = winners.reduce((sum, winner) => sum + winner.totalVotes, 0);
    
    const winnersWithRanking = winners.map((winner, index) => ({
      ...winner.toObject(),
      rank: index + 1,
      percentage: totalVotes > 0 ? ((winner.totalVotes / totalVotes) * 100).toFixed(2) : 0
    }));

    res.json({
      success: true,
      data: {
        winners: winnersWithRanking,
        totalVotes,
        category: req.query.category || 'all'
      }
    });
  } catch (error) {
    console.error('Get winners error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching winners',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Export contest data
// @route   GET /api/admin/export/contestants
// @access  Private (Admin only)
router.get('/export/contestants', async (req, res) => {
  try {
    const contestants = await Contestant.find({})
      .select('name email phone bio category totalVotes paidVotes freeVotes status isApproved registrationDate')
      .sort({ totalVotes: -1 });

    // Set headers for CSV download
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=contestants.csv');

    // Create CSV content
    const csvHeader = 'Name,Email,Phone,Bio,Category,Total Votes,Paid Votes,Free Votes,Status,Approved,Registration Date\n';
    const csvRows = contestants.map(contestant => 
      `"${contestant.name}","${contestant.email}","${contestant.phone}","${contestant.bio || ''}","${contestant.category}","${contestant.totalVotes}","${contestant.paidVotes}","${contestant.freeVotes}","${contestant.status}","${contestant.isApproved}","${contestant.registrationDate}"`
    ).join('\n');

    res.send(csvHeader + csvRows);
  } catch (error) {
    console.error('Export contestants error:', error);
    res.status(500).json({
      success: false,
      message: 'Error exporting contestant data',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

module.exports = router;