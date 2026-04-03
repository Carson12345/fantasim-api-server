const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const Transaction = require('../models/transaction');
const { getUserId } = require('../utils/auth-helpers');
const { addCredits } = require('../utils/credits');

const PACKS = {
  'starter': { amount: 499, credits: 500, title: 'Starter Pack' },
  'gamer': { amount: 999, credits: 1100, title: 'Gamer Pack' },
  'pro': { amount: 1999, credits: 2500, title: 'Pro Pack' }
};

exports.getHistory = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const limit = parseInt(req.query.limit) || 20;
    const page = parseInt(req.query.page) || 1;
    const skip = (page - 1) * limit;

    const transactions = await Transaction.find({ user_id: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Transaction.countDocuments({ user_id: userId });

    res.json({
      data: transactions,
      meta: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    console.error('getHistory error:', err);
    res.status(500).json({ error: 'Failed to get credit history' });
  }
};

exports.createPaymentIntent = async (req, res) => {
  try {
    const { packId } = req.body;
    const pack = PACKS[packId];
    
    if (!pack) {
      return res.status(400).json({ error: 'Invalid pack ID' });
    }

    const userId = getUserId(req.user);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: pack.amount,
      currency: 'usd',
      automatic_payment_methods: {
        enabled: true,
      },
      metadata: {
        userId,
        credits: pack.credits,
        packId,
        description: pack.title
      }
    });

    res.json({
      clientSecret: paymentIntent.client_secret,
      amount: pack.amount,
      credits: pack.credits
    });
  } catch (err) {
    console.error('createPaymentIntent error:', err);
    res.status(500).json({ error: 'Failed to create payment intent' });
  }
};

exports.confirmPayment = async (req, res) => {
  try {
    const { paymentIntentId } = req.body;
    const userId = getUserId(req.user);

    if (!paymentIntentId) {
      return res.status(400).json({ error: 'PaymentIntent ID is required' });
    }

    // 1. Retrieve PaymentIntent from Stripe
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status !== 'succeeded') {
      return res.status(400).json({ error: 'Payment not successful' });
    }

    // 2. Validate user match
    if (paymentIntent.metadata.userId !== userId) {
        return res.status(403).json({ error: 'User mismatch' });
    }

    // 3. Check if transaction already exists to avoid double crediting
    const existingTransaction = await Transaction.findOne({
      'metadata.provider_id': paymentIntent.id
    });

    if (existingTransaction) {
      return res.json({ success: true, message: 'Already processed', credits: existingTransaction.amount });
    }

    // 4. Add credits
    const { credits, packId, description } = paymentIntent.metadata;
    
    try {
        await addCredits(
            userId,
            parseInt(credits),
            'purchase',
            `Purchase: ${description || packId}`,
            {
                provider_id: paymentIntent.id,
                platform: 'web',
                feature: 'purchase'
            },
            paymentIntent.currency
        );
        res.json({ success: true, credits: parseInt(credits) });
    } catch (error) {
        // If error is due to duplicate key (E11000), it means it was just processed
        if (error.code === 11000 || error.message.includes('E11000')) {
            console.log(`Payment ${paymentIntent.id} already processed (race condition caught)`);
            return res.json({ success: true, message: 'Already processed', credits: parseInt(credits) });
        }
        throw error;
    }

  } catch (err) {
    console.error('confirmPayment error:', err);
    res.status(500).json({ error: 'Failed to confirm payment' });
  }
};

exports.handleStripeWebhook = async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error(`Webhook signature verification failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      console.log(`PaymentIntent for ${paymentIntent.amount} was successful!`);
      
      const { userId, credits, packId, description } = paymentIntent.metadata;
      
      if (userId && credits) {
        // Check idempotency (handled inside addCredits normally but doing explicit check here is safer for logging)
        const existingTransaction = await Transaction.findOne({
            'metadata.provider_id': paymentIntent.id
        });

        if (existingTransaction) {
            console.log(`Transaction ${paymentIntent.id} already processed`);
            break;
        }

        try {
          await addCredits(
            userId, 
            parseInt(credits), 
            'purchase', 
            `Purchase: ${description || packId}`, 
            { 
              provider_id: paymentIntent.id, 
              platform: 'web', 
              feature: 'purchase' 
            },
            paymentIntent.currency // pass currency
          );
          console.log(`Credits added for user ${userId}`);
        } catch (err) {
          // If error is due to duplicate key (E11000), it means it was just processed
          if (err.code === 11000 || err.message.includes('E11000')) {
             console.log(`Transaction ${paymentIntent.id} already processed (race condition caught)`);
          } else {
             console.error(`Failed to add credits for user ${userId}:`, err);
          }
        }
      }
      break;
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.send();
};
