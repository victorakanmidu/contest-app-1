const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Vote = require('../models/Vote');
const Contestant = require('../models/Contestant');
const { protect, optionalAuth } = require('../middleware/auth');
const router = express.Router();

// @desc    Get vote history for user
// @route   GET /api/votes/history
// @access  Private
router.get('/history', protect, [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('contestantId').optional().isMongoId().withMessage('Invalid contestant ID'),
  query('type').optional().isIn(['paid', 'free']).withMessage('Invalid vote type')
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
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Build filter
    const filter = { voter: req.user.id };
    
    if (req.query.contestantId) {
      filter.contestant = req.query.contestantId;
    }
    
    if (req.query.type) {
      filter.voteType = req.query.type;
    }

    const votes = await Vote.find(filter)
      .populate('contestant', 'name photograph category')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Vote.countDocuments(filter);

    res.json({
      success: true,
      data: {
        votes: votes.map(vote => ({
          id: vote._id,
          contestant: vote.contestant,
          voteCount: vote.voteCount,
          voteType: vote.voteType,
          amount: vote.amount,
          currency: vote.currency,
          paymentStatus: vote.paymentStatus,
          createdAt: vote.createdAt
        })),
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalVotes: total,
          hasNextPage: page < Math.ceil(total / limit),
          hasPrevPage: page > 1
        }
      }
    });
  } catch (error) {
    console.error('Get vote history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching vote history',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get contestant vote statistics
// @route   GET /api/votes/contestant/:id
// @access  Public
router.get('/contestant/:id', async (req, res) => {
  try {
    const contestantId = req.params.id;

    // Verify contestant exists and is approved
    const contestant = await Contestant.findOne({ 
      _id: contestantId, 
      isActive: true, 
      isApproved: true 
    });

    if (!contestant) {
      return res.status(404).json({
        success: false,
        message: 'Contestant not found or not approved'
      });
    }

    // Get vote statistics
    const voteStats = await Vote.getVoteStats(contestantId);

    // Get recent votes
    const recentVotes = await Vote.find({ 
      contestant: contestantId, 
      paymentStatus: 'successful' 
    })
      .populate('voter', 'name')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      data: {
        contestant: {
          id: contestant._id,
          name: contestant.name,
          photograph: contestant.photograph,
          category: contestant.category
        },
        voteStats: voteStats[0] || {},
        recentVotes: recentVotes.map(vote => ({
          voter: vote.voter.name,
          voteCount: vote.voteCount,
          voteType: vote.voteType,
          createdAt: vote.createdAt
        }))
      }
    });
  } catch (error) {
    console.error('Get contestant votes error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching contestant votes',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get user's voting summary
// @route   GET /api/votes/summary
// @access  Private
router.get('/summary', protect, async (req, res) => {
  try {
    // Get user's voting summary
    const voteSummary = await Vote.aggregate([
      { $match: { voter: req.user._id } },
      {
        $group: {
          _id: null,
          totalVotes: { $sum: '$voteCount' },
          totalPaidVotes: { 
            $sum: { 
              $cond: [{ $eq: ['$voteType', 'paid'] }, '$voteCount', 0] 
            } 
          },
          totalFreeVotes: { 
            $sum: { 
              $cond: [{ $eq: ['$voteType', 'free'] }, '$voteCount', 0] 
            } 
          },
          totalAmount: { 
            $sum: { 
              $cond: [{ $eq: ['$voteType', 'paid'] }, '$amount', 0] 
            } 
          },
          uniqueContestants: { $addToSet: '$contestant' }
        }
      }
    ]);

    // Get top contestants voted for
    const topContestants = await Vote.aggregate([
      { $match: { voter: req.user._id } },
      {
        $group: {
          _id: '$contestant',
          totalVotes: { $sum: '$voteCount' }
        }
      },
      { $sort: { totalVotes: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'contestants',
          localField: '_id',
          foreignField: '_id',
          as: 'contestant'
        }
      },
      { $unwind: '$contestant' },
      {
        $project: {
          contestant: {
            id: '$contestant._id',
            name: '$contestant.name',
            photograph: '$contestant.photograph',
            category: '$contestant.category'
          },
          totalVotes: 1
        }
      }
    ]);

    const summary = voteSummary[0] || {
      totalVotes: 0,
      totalPaidVotes: 0,
      totalFreeVotes: 0,
      totalAmount: 0,
      uniqueContestants: []
    };

    res.json({
      success: true,
      data: {
        summary: {
          totalVotes: summary.totalVotes,
          totalPaidVotes: summary.totalPaidVotes,
          totalFreeVotes: summary.totalFreeVotes,
          totalAmount: summary.totalAmount / 100, // Convert from kobo to Naira
          uniqueContestants: summary.uniqueContestants.length
        },
        topContestants
      }
    });
  } catch (error) {
    console.error('Get vote summary error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching vote summary',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get real-time vote count for contestant
// @route   GET /api/votes/realtime/:contestantId
// @access  Public
router.get('/realtime/:contestantId', async (req, res) => {
  try {
    const contestantId = req.params.contestantId;

    // Get real-time vote count
    const contestant = await Contestant.findById(contestantId)
      .select('totalVotes paidVotes freeVotes lastVoteReceived');

    if (!contestant || !contestant.isActive || !contestant.isApproved) {
      return res.status(404).json({
        success: false,
        message: 'Contestant not found or not approved'
      });
    }

    res.json({
      success: true,
      data: {
        contestantId: contestant._id,
        totalVotes: contestant.totalVotes,
        paidVotes: contestant.paidVotes,
        freeVotes: contestant.freeVotes,
        lastVoteReceived: contestant.lastVoteReceived,
        timestamp: new Date()
      }
    });
  } catch (error) {
    console.error('Get real-time votes error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching real-time vote count',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get voting leaderboard
// @route   GET /api/votes/leaderboard
// @access  Public
router.get('/leaderboard', [
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('category').optional().trim().isLength({ max: 50 }),
  query('timeRange').optional().isIn(['24h', '7d', '30d', 'all']).withMessage('Invalid time range')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const limit = parseInt(req.query.limit) || 20;
    const { category, timeRange } = req.query;

    // Build filter
    const filter = { isActive: true, isApproved: true };
    
    if (category) {
      filter.category = category;
    }

    // Get contestants with vote counts
    let contestants;
    
    if (timeRange && timeRange !== 'all') {
      // Get votes within time range
      const timeRanges = {
        '24h': 24 * 60 * 60 * 1000,
        '7d': 7 * 24 * 60 * 60 * 1000,
        '30d': 30 * 24 * 60 * 60 * 1000
      };

      const timeRangeMs = timeRanges[timeRange];
      const startDate = new Date(Date.now() - timeRangeMs);

      // Aggregate votes within time range
      const voteStats = await Vote.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate },
            paymentStatus: 'successful'
          }
        },
        {
          $group: {
            _id: '$contestant',
            voteCount: { $sum: '$voteCount' }
          }
        },
        { $sort: { voteCount: -1 } },
        { $limit: limit }
      ]);

      // Get contestant details
      const contestantIds = voteStats.map(stat => stat._id);
      const contestantDetails = await Contestant.find({ 
        _id: { $in: contestantIds } 
      }).select('name photograph bio category');

      // Merge vote counts with contestant details
      contestants = voteStats.map(stat => {
        const contestant = contestantDetails.find(c => c._id.toString() === stat._id.toString());
        return {
          ...contestant.toObject(),
          totalVotes: stat.voteCount
        };
      });
    } else {
      // Get all contestants sorted by total votes
      contestants = await Contestant.find(filter)
        .select('name photograph bio category totalVotes')
        .sort({ totalVotes: -1 })
        .limit(limit);
    }

    // Add rankings
    const leaderboard = contestants.map((contestant, index) => ({
      ...contestant.toObject(),
      rank: index + 1
    }));

    res.json({
      success: true,
      data: {
        leaderboard,
        category: category || 'all',
        timeRange: timeRange || 'all',
        totalContestants: leaderboard.length
      }
    });
  } catch (error) {
    console.error('Get leaderboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching leaderboard',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get vote analytics for user (if authenticated)
// @route   GET /api/votes/analytics
// @access  Private
router.get('/analytics', protect, [
  query('timeRange').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid time range')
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
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '90d': 90 * 24 * 60 * 60 * 1000
    };

    const timeRangeMs = timeRanges[timeRange] || null;

    // Build match filter
    const match = { voter: req.user._id };
    if (timeRangeMs) {
      match.createdAt = {
        $gte: new Date(Date.now() - timeRangeMs)
      };
    }

    // Get voting trends over time
    const votingTrends = await Vote.aggregate([
      { $match: match },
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
      { $sort: { '_id': 1 } }
    ]);

    // Get category distribution
    const categoryDistribution = await Vote.aggregate([
      { $match: match },
      {
        $lookup: {
          from: 'contestants',
          localField: 'contestant',
          foreignField: '_id',
          as: 'contestant'
        }
      },
      { $unwind: '$contestant' },
      {
        $group: {
          _id: '$contestant.category',
          votes: { $sum: '$voteCount' },
          amount: { $sum: '$amount' }
        }
      },
      { $sort: { votes: -1 } }
    ]);

    res.json({
      success: true,
      data: {
        votingTrends,
        categoryDistribution,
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

module.exports = router;