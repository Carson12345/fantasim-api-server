const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  user_id: { type: String, required: true, index: true },
  amount: { type: Number, required: true }, // Positive for buy, Negative for use
  type: { 
    type: String, 
    enum: ['purchase', 'usage', 'bonus', 'refund', 'adjustment'], 
    required: true 
  },
  currency: String, // e.g. "usd" - primarily for purchases
  description: String, // e.g. "Cover Image Generation", "Stripe Pack #1"
  metadata: {
    game_id: String,       // ID of game where credits were used
    provider_id: { type: String, index: { unique: true, sparse: true } },   // Stripe PaymentIntent ID or RevenueCat Transaction ID
    platform: String,      // 'web', 'ios', 'android'
    feature: String        // 'image_gen', 'video_gen', 'chat'
  }
}, { timestamps: true });

module.exports = mongoose.model('Transaction', transactionSchema);
