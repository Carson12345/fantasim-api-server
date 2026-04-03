const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  user_id: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  role: {
    type: String,
    enum: ['creator', 'user', 'admin'],
    default: 'user'
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
    auth_info: {
    firebase_uid: {
      type: String,
      required: true,
      unique: true
    },
    email: {
      type: String,
      required: false,
      lowercase: true,
      trim: true
    },
    email_verified: Boolean,
    providers: [String],
    photo_url: String,
    last_login_at: Date
  },
  signup_merchant_id: {
    type: String,
    default: null
  },
  credits: {
    type: Number,
    default: 50,
    min: 0,
    index: true // Helpful for analytics/filtering
  }
}, {
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for searching
userSchema.index({ 'auth_info.email': 1 });
userSchema.index({ 'auth_info.firebase_uid': 1 });

module.exports = mongoose.model('User', userSchema);
