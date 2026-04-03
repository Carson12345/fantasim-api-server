const mongoose = require('mongoose');

const featureWishSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000
  },
  submitted_by: {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    display_name: {
      type: String,
      required: true
    }
  },
  vote_count: {
    type: Number,
    default: 0
  },
  voters: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }]
}, {
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
});

featureWishSchema.index({ created_at: -1 });
featureWishSchema.index({ vote_count: -1 });

module.exports = mongoose.model('FeatureWish', featureWishSchema);
