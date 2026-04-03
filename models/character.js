const mongoose = require('mongoose');

const characterSchema = new mongoose.Schema({
  user_id: {
    type: String,
    required: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  appearance_description: {
    type: String,
    default: ''
  },
  style_preset: {
    type: String,
    enum: ['cinematic', 'anime', 'cartoon', 'pixel-art', 'watercolor'],
    default: 'cinematic'
  },
  image_url: {
    type: String,
    default: null
  },
  birthday: {
    type: Date,
    default: null
  },
  job_title: {
    type: String,
    default: ''
  },
  job_description: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  },
  current_city: {
    type: String,
    default: ''
  },
  current_country: {
    type: String,
    default: ''
  },
  timezone: {
    type: String,
    default: 'America/New_York'
  },
  simulation_enabled: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

characterSchema.index({ user_id: 1, created_at: -1 });

module.exports = mongoose.model('Character', characterSchema);
