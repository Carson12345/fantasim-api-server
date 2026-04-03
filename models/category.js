const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  name: {
    type: Map,
    of: String,
    required: true,
    validate: {
      validator: function (v) {
        return v && v.get('en');
      },
      message: 'English name (en) is required'
    }
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens']
  },
  description: {
    type: Map,
    of: String,
    default: {}
  },
  icon: { type: String, default: '' },
  sort_order: { type: Number, default: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

module.exports = mongoose.model('Category', categorySchema);
