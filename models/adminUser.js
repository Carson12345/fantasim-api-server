const mongoose = require('mongoose');

const adminUserSchema = new mongoose.Schema({
  user_id: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  role: {
    type: String,
    enum: ['super_admin', 'admin'],
    default: 'admin'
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
      required: true, // Must have email for admin
      lowercase: true,
      trim: true,
      validate: {
        validator: function(v) {
          return /@docentta\.ai$/.test(v);
        },
        message: props => `${props.value} is not a valid docentta.ai email address!`
      }
    },
    email_verified: Boolean,
    providers: [String],
    photo_url: String,
    last_login_at: Date
  },
  permissions: [{
    type: String
  }]
}, {
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for searching
adminUserSchema.index({ 'auth_info.email': 1 });
adminUserSchema.index({ 'auth_info.firebase_uid': 1 });

module.exports = mongoose.model('AdminUser', adminUserSchema);
