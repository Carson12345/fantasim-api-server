const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  game_run_id: { type: mongoose.Schema.Types.ObjectId, ref: 'GameRun', required: true, index: true },
  seq: { type: Number, required: true },
  role: { type: String, enum: ['system', 'assistant', 'user'], required: true },
  speaker_type: { type: String, enum: ['player', 'ai_character', 'narrator', 'judge', 'scene'], required: true },
  speaker_id: String,
  speaker_name: String,
  content: { type: String, default: '' },
  meta: {
    image_url: String,
    video_url: String,
    image_prompt: String,
    resources_snapshot: [{ resource_id: String, label: String, value: Number, unit: String }],
    goal_updates: [{ goal_id: String, value: mongoose.Schema.Types.Mixed }],
  },
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

messageSchema.index({ game_run_id: 1, seq: 1 }, { unique: true });

module.exports = mongoose.model('Message', messageSchema);
