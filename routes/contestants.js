const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Contestant = require('../models/Contestant');
const { protect, authorize, isAdmin } = require('../middleware/auth');
const { upload, processImage, cleanupUploads } = require('../middleware/upload');
const router = express.Router();

// @desc    Register contestant
// @route   POST /api/contestants/register
// @access  Public
router.post('/register', [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be between 2 and 100 characters'),
  body('email').isEmail().normalizeEmail().withMessage('Please provide a valid email'),
  body('phone').matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
  body('bio').optional().isLength({ max: 500 }).withMessage('Bio cannot exceed 500 characters'),
  body('category').optional().trim().isLength({ max: 50 }).withMessage('Category cannot exceed 50 characters'),
  body('tags').optional().isArray().withMessage('Tags must be an array'),
  body('socialMedia.instagram').optional().isURL().withMessage('Invalid Instagram URL'),
  body('socialMedia.facebook').optional().isURL().withMessage('Invalid Facebook URL'),
  body('socialMedia.twitter').optional().isURL().withMessage('Invalid Twitter URL')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { name, email, phone, bio, category, tags, socialMedia } = req.body;

    // Check if contestant already exists
    const existingContestant = await Contestant.findOne({ 
      $or: [{ email }, { phone }] 
    });

    if (existingContestant) {
      return res.status(400).json({
        success: false,
        message: existingContestant.email === email ? 'Email already registered' : 'Phone number already registered'
      });
    }

    // Create contestant
    const contestant = await Contestant.create({
      name,
      email,
      phone,
      bio,
      category,
      tags,
      socialMedia,
      isApproved: false, // Requires admin approval
      status: 'pending'
    });

    res.status(201).json({
      success: true,
      message: 'Contestant registration submitted successfully. Awaiting approval.',
      data: {
        contestant: {
          id: contestant._id,
          name: contestant.name,
          email: contestant.email,
          phone: contestant.phone,
          bio: contestant.bio,
          category: contestant.category,
          status: contestant.status,
          isApproved: contestant.isApproved
        }
      }
    });
  } catch (error) {
    console.error('Contestant registration error:', error);
    res.status(500).json({
      success: false,
      message: 'Error registering contestant',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Upload contestant photograph
// @route   POST /api/contestants/:id/photo
// @access  Private (Contestant or Admin)
router.post('/:id/photo', 
  protect, 
  authorize('contestant', 'admin'),
  upload.single('photograph'),
  processImage,
  cleanupUploads,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Please upload a photograph'
        });
      }

      const contestant = await Contestant.findById(req.params.id);
      
      if (!contestant) {
        return res.status(404).json({
          success: false,
          message: 'Contestant not found'
        });
      }

      // Check if user is authorized to update this contestant
      if (req.user.role === 'contestant' && contestant.email !== req.user.email) {
        return res.status(403).json({
          success: false,
          message: 'Not authorized to update this contestant'
        });
      }

      // Update photograph
      contestant.photograph = `/uploads/contestants/${req.file.filename}`;
      await contestant.save();

      res.json({
        success: true,
        message: 'Photograph uploaded successfully',
        data: {
          photograph: contestant.photograph
        }
      });
    } catch (error) {
      console.error('Photo upload error:', error);
      res.status(500).json({
        success: false,
        message: 'Error uploading photograph',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
      });
    }
  }
);

// @desc    Get all approved contestants
// @route   GET /api/contestants
// @access  Public
router.get('/', [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('category').optional().trim().isLength({ max: 50 }),
  query('search').optional().trim().isLength({ max: 100 }),
  query('sort').optional().isIn(['name', 'totalVotes', 'createdAt']).withMessage('Invalid sort field')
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
    const filter = { isActive: true, isApproved: true };
    
    if (req.query.category) {
      filter.category = req.query.category;
    }
    
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { bio: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    // Build sort
    let sort = { totalVotes: -1 }; // Default sort by votes
    if (req.query.sort) {
      sort = { [req.query.sort]: req.query.sort === 'name' ? 1 : -1 };
    }

    const contestants = await Contestant.find(filter)
      .select('name photograph bio category totalVotes tags')
      .sort(sort)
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
    console.error('Get contestants error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching contestants',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get contestant by ID
// @route   GET /api/contestants/:id
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const contestant = await Contestant.findById(req.params.id)
      .select('name photograph bio category totalVotes tags socialMedia achievements registrationDate');

    if (!contestant || !contestant.isActive || !contestant.isApproved) {
      return res.status(404).json({
        success: false,
        message: 'Contestant not found'
      });
    }

    res.json({
      success: true,
      data: { contestant }
    });
  } catch (error) {
    console.error('Get contestant error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching contestant',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Update contestant profile
// @route   PUT /api/contestants/:id
// @access  Private (Contestant or Admin)
router.put('/:id', 
  protect, 
  authorize('contestant', 'admin'),
  [
    body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Name must be between 2 and 100 characters'),
    body('bio').optional().isLength({ max: 500 }).withMessage('Bio cannot exceed 500 characters'),
    body('category').optional().trim().isLength({ max: 50 }).withMessage('Category cannot exceed 50 characters'),
    body('tags').optional().isArray().withMessage('Tags must be an array'),
    body('socialMedia.instagram').optional().isURL().withMessage('Invalid Instagram URL'),
    body('socialMedia.facebook').optional().isURL().withMessage('Invalid Facebook URL'),
    body('socialMedia.twitter').optional().isURL().withMessage('Invalid Twitter URL')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          errors: errors.array()
        });
      }

      const contestant = await Contestant.findById(req.params.id);
      
      if (!contestant) {
        return res.status(404).json({
          success: false,
          message: 'Contestant not found'
        });
      }

      // Check if user is authorized to update this contestant
      if (req.user.role === 'contestant' && contestant.email !== req.user.email) {
        return res.status(403).json({
          success: false,
          message: 'Not authorized to update this contestant'
        });
      }

      const updateFields = {};
      const { name, bio, category, tags, socialMedia } = req.body;

      if (name) updateFields.name = name;
      if (bio !== undefined) updateFields.bio = bio;
      if (category) updateFields.category = category;
      if (tags) updateFields.tags = tags;
      if (socialMedia) updateFields.socialMedia = socialMedia;

      const updatedContestant = await Contestant.findByIdAndUpdate(
        req.params.id,
        updateFields,
        { new: true, runValidators: true }
      );

      res.json({
        success: true,
        message: 'Contestant profile updated successfully',
        data: { contestant: updatedContestant }
      });
    } catch (error) {
      console.error('Update contestant error:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating contestant profile',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
      });
    }
  }
);

// @desc    Get contestant statistics
// @route   GET /api/contestants/:id/stats
// @access  Public
router.get('/:id/stats', async (req, res) => {
  try {
    const contestant = await Contestant.findById(req.params.id)
      .select('totalVotes paidVotes freeVotes lastVoteReceived');

    if (!contestant || !contestant.isActive || !contestant.isApproved) {
      return res.status(404).json({
        success: false,
        message: 'Contestant not found'
      });
    }

    res.json({
      success: true,
      data: {
        stats: contestant.getStats()
      }
    });
  } catch (error) {
    console.error('Get contestant stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching contestant statistics',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get contestant categories
// @route   GET /api/contestants/categories
// @access  Public
router.get('/categories', async (req, res) => {
  try {
    const categories = await Contestant.distinct('category', { 
      isActive: true, 
      isApproved: true 
    });

    res.json({
      success: true,
      data: { categories }
    });
  } catch (error) {
    console.error('Get categories error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching categories',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

module.exports = router;