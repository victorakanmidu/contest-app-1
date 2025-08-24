const express = require('express');
const { body, validationResult } = require('express-validator');
const axios = require('axios');
const Payment = require('../models/Payment');
const Vote = require('../models/Vote');
const Contestant = require('../models/Contestant');
const { protect } = require('../middleware/auth');
const router = express.Router();

// Initialize Paystack
const paystack = axios.create({
  baseURL: 'https://api.paystack.co',
  headers: {
    'Authorization': `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json'
  }
});

// @desc    Initialize payment for votes
// @route   POST /api/payments/initialize
// @access  Private
router.post('/initialize', protect, [
  body('contestantId').isMongoId().withMessage('Valid contestant ID is required'),
  body('voteCount').isInt({ min: 1, max: 1000 }).withMessage('Vote count must be between 1 and 1000'),
  body('amount').isFloat({ min: 0.01 }).withMessage('Valid amount is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { contestantId, voteCount, amount } = req.body;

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

    // Generate unique reference
    const reference = `VOTE_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Calculate amount in kobo (Paystack uses kobo for NGN)
    const amountInKobo = Math.round(amount * 100);

    // Initialize payment with Paystack
    const paystackResponse = await paystack.post('/transaction/initialize', {
      amount: amountInKobo,
      email: req.user.email,
      reference: reference,
      currency: 'NGN',
      callback_url: `${req.protocol}://${req.get('host')}/api/payments/verify`,
      metadata: {
        contestant_id: contestantId,
        contestant_name: contestant.name,
        voter_id: req.user.id,
        voter_name: req.user.name,
        vote_count: voteCount,
        custom_fields: [
          {
            display_name: 'Contestant',
            variable_name: 'contestant_name',
            value: contestant.name
          },
          {
            display_name: 'Vote Count',
            variable_name: 'vote_count',
            value: voteCount.toString()
          }
        ]
      }
    });

    if (paystackResponse.data.status) {
      // Create payment record
      const payment = await Payment.create({
        user: req.user.id,
        contestant: contestantId,
        paystackReference: reference,
        amount: amountInKobo,
        voteCount: voteCount,
        currency: 'NGN',
        customer: {
          email: req.user.email,
          phone: req.user.phone,
          name: req.user.name
        },
        ip_address: req.ip,
        user_agent: req.get('User-Agent'),
        metadata: {
          referrer: req.get('Referrer'),
          source: 'web'
        }
      });

      res.json({
        success: true,
        message: 'Payment initialized successfully',
        data: {
          authorization_url: paystackResponse.data.data.authorization_url,
          reference: reference,
          payment: {
            id: payment._id,
            amount: payment.amount,
            voteCount: payment.voteCount,
            status: payment.status
          }
        }
      });
    } else {
      throw new Error('Failed to initialize payment with Paystack');
    }
  } catch (error) {
    console.error('Payment initialization error:', error);
    
    if (error.response?.data?.message) {
      return res.status(400).json({
        success: false,
        message: error.response.data.message
      });
    }

    res.status(500).json({
      success: false,
      message: 'Error initializing payment',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Verify payment
// @route   GET /api/payments/verify/:reference
// @access  Public
router.get('/verify/:reference', async (req, res) => {
  try {
    const { reference } = req.params;

    // Find payment record
    const payment = await Payment.findOne({ paystackReference: reference })
      .populate('user', 'name email')
      .populate('contestant', 'name photograph');

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    // Verify with Paystack
    const paystackResponse = await paystack.get(`/transaction/verify/${reference}`);

    if (paystackResponse.data.status && paystackResponse.data.data.status === 'success') {
      const transactionData = paystackResponse.data.data;

      // Update payment status
      payment.status = 'successful';
      payment.paystackTransactionId = transactionData.id;
      payment.paid_at = transactionData.paid_at;
      payment.gateway_response = transactionData.gateway_response;
      payment.paymentMethod = transactionData.channel;
      payment.fees = transactionData.fees;
      payment.webhookData = transactionData;
      await payment.save();

      // Add votes to contestant
      await payment.contestant.addVotes(payment.voteCount, 'paid');

      // Create vote record
      await Vote.create({
        voter: payment.user._id,
        contestant: payment.contestant._id,
        voteCount: payment.voteCount,
        voteType: 'paid',
        paymentReference: reference,
        paymentStatus: 'successful',
        amount: payment.amount,
        currency: payment.currency,
        ipAddress: payment.ip_address,
        userAgent: payment.user_agent,
        isVerified: true
      });

      res.json({
        success: true,
        message: 'Payment verified successfully',
        data: {
          payment: payment.getSummary(),
          contestant: {
            name: payment.contestant.name,
            totalVotes: payment.contestant.totalVotes
          }
        }
      });
    } else {
      // Update payment status to failed
      payment.status = 'failed';
      payment.gateway_response = paystackResponse.data.data?.gateway_response || 'Verification failed';
      await payment.save();

      res.status(400).json({
        success: false,
        message: 'Payment verification failed',
        data: {
          status: paystackResponse.data.data?.status,
          gateway_response: paystackResponse.data.data?.gateway_response
        }
      });
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Error verifying payment',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get payment history for user
// @route   GET /api/payments/history
// @access  Private
router.get('/history', protect, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const payments = await Payment.find({ user: req.user.id })
      .populate('contestant', 'name photograph')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Payment.countDocuments({ user: req.user.id });

    res.json({
      success: true,
      data: {
        payments: payments.map(payment => payment.getSummary()),
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalPayments: total,
          hasNextPage: page < Math.ceil(total / limit),
          hasPrevPage: page > 1
        }
      }
    });
  } catch (error) {
    console.error('Get payment history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment history',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Get payment by reference
// @route   GET /api/payments/:reference
// @access  Private
router.get('/:reference', protect, async (req, res) => {
  try {
    const payment = await Payment.findOne({ 
      paystackReference: req.params.reference,
      user: req.user.id 
    }).populate('contestant', 'name photograph');

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    res.json({
      success: true,
      data: {
        payment: payment.getSummary(),
        contestant: {
          name: payment.contestant.name,
          photograph: payment.contestant.photograph
        }
      }
    });
  } catch (error) {
    console.error('Get payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @desc    Paystack webhook handler
// @route   POST /api/payments/webhook
// @access  Public
router.post('/webhook', async (req, res) => {
  try {
    const crypto = require('crypto');
    const hash = crypto
      .createHmac('sha512', process.env.PAYSTACK_WEBHOOK_SECRET)
      .update(JSON.stringify(req.body), 'utf8')
      .digest('hex');

    if (hash !== req.headers['x-paystack-signature']) {
      return res.status(400).json({ message: 'Invalid signature' });
    }

    const event = req.body;

    if (event.event === 'charge.success') {
      const transaction = event.data;
      const reference = transaction.reference;

      // Find and update payment
      const payment = await Payment.findOne({ paystackReference: reference });
      
      if (payment && payment.status === 'pending') {
        payment.status = 'successful';
        payment.paystackTransactionId = transaction.id;
        payment.paid_at = transaction.paid_at;
        payment.gateway_response = transaction.gateway_response;
        payment.paymentMethod = transaction.channel;
        payment.fees = transaction.fees;
        payment.webhookData = transaction;
        await payment.save();

        // Add votes to contestant
        await payment.contestant.addVotes(payment.voteCount, 'paid');

        // Create vote record
        await Vote.create({
          voter: payment.user,
          contestant: payment.contestant,
          voteCount: payment.voteCount,
          voteType: 'paid',
          paymentReference: reference,
          paymentStatus: 'successful',
          amount: payment.amount,
          currency: payment.currency,
          ipAddress: payment.ip_address,
          userAgent: payment.user_agent,
          isVerified: true
        });
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ received: false });
  }
});

module.exports = router;