const mongoose = require('mongoose');

const playerSchema = new mongoose.Schema({
  user_id: { type: String, required: true },
  display_name: { type: String, default: 'Player' },
  avatar_url: String,
  role: String,
  status: { type: String, enum: ['joined', 'ready', 'active', 'disconnected', 'left'], default: 'joined' },
  joined_at: { type: Date, default: Date.now }
}, { _id: false });

const runResourceSchema = new mongoose.Schema({
  resource_id: { type: String, required: true },
  label: { type: String, required: true },
  value: { type: Number, default: 0 },
  unit: String
}, { _id: false });

const goalStatusSchema = new mongoose.Schema({
  goal_id: { type: String, required: true },
  title: String,
  type: { type: String, enum: ['boolean', 'extent', 'enum'], default: 'boolean' },
  value: mongoose.Schema.Types.Mixed,
  critical: { type: Boolean, default: false }
}, { _id: false });

const gameRunSchema = new mongoose.Schema({
  game_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
  status: { type: String, enum: ['waiting', 'active', 'completed', 'abandoned'], default: 'waiting' },
  invite_code: { type: String, unique: true, sparse: true },
  host_user_id: { type: String, required: true, index: true },
  players: [playerSchema],
  run_number: { type: Number, default: 1 },
  phase: { type: String, enum: ['setup', 'playing', 'wrap_up'], default: 'setup' },
  current_turn: { type: Number, default: 0 },
  resources: [runResourceSchema],
  goal_status: [goalStatusSchema],
  scores: { type: mongoose.Schema.Types.Mixed, default: {} },
  outcome: { type: String, enum: ['success', 'partial', 'failed', null], default: null },
  ended_early: { type: Boolean, default: false },
  ended_at_turn: Number,
  end_reason: { type: String, enum: ['completed', 'critical_failure', 'player_quit', 'abandoned', null], default: null },
  latest_summary: String,
  model: { type: String, default: 'gpt-4o' },
  ai_character_states: { type: mongoose.Schema.Types.Mixed, default: {} },
  time_limit_minutes: Number,
  started_at: Date,
  ended_at: Date,
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

module.exports = mongoose.model('GameRun', gameRunSchema);
