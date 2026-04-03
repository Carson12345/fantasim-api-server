const mongoose = require('mongoose');

const characterSnapshotSchema = new mongoose.Schema({
  character_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Character',
    required: true,
    index: true
  },
  description: {
    type: String,
    required: true
  },
  rationale: {
    type: String,
    default: null
  },
  image_prompt: {
    type: String,
    required: true
  },
  image_url: {
    type: String,
    default: null
  },
  snapshot_time: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

characterSnapshotSchema.index({ character_id: 1, snapshot_time: -1 });

module.exports = mongoose.model('CharacterSnapshot', characterSnapshotSchema);
