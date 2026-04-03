const mongoose = require('mongoose');

const aiCharacterSchema = new mongoose.Schema({
  character_id: { type: String, required: true },
  display_name: { type: String, required: true },
  avatar_url: String,
  personality_prompt: { type: String, default: '' },
  turn_strategy: { type: String, enum: ['every_turn', 'triggered', 'interval'], default: 'every_turn' },
  trigger_conditions: [String],
  interval_turns: Number,
  initial_state: {
    mood: { type: String, default: 'neutral' },
    disposition: { type: Number, default: 0.5 }
  }
}, { _id: false });

const goalSchema = new mongoose.Schema({
  goal_id: { type: String, required: true },
  title: { type: String, required: true },
  type: { type: String, enum: ['boolean', 'extent', 'enum'], default: 'boolean' },
  initial_value: mongoose.Schema.Types.Mixed,
  critical: { type: Boolean, default: true },
  options: [String],
  judging_criteria: { type: String, default: '' }
}, { _id: false });

const resourceSchema = new mongoose.Schema({
  resource_id: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, default: 'number' },
  initial_value: { type: Number, default: 0 },
  unit: String
}, { _id: false });

const roleSchema = new mongoose.Schema({
  role_id: { type: String, required: true },
  label: { type: String, required: true },
  description: String
}, { _id: false });

const failTriggerSchema = new mongoose.Schema({
  trigger_id: { type: String, required: true },
  title: { type: String, required: true },
  judging_criteria: { type: String, default: '' }
}, { _id: false });

const gameSchema = new mongoose.Schema({
  creator_user_id: { type: String, index: true },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
  visibility: { type: String, enum: ['public', 'invite_only'], default: 'public' },
  title: { type: String, default: 'Untitled Game' },
  description: { type: String, default: '' },
  cover_image_url: String,
  initial_scene: {
    image_url: String,
    video_url: String,
    description: { type: String, default: '' },
    message: { type: String, default: '' }
  },
  difficulty: { type: Number, default: 3 },
  age_range: {
    min: { type: Number, default: 8 },
    max: { type: Number, default: 16 }
  },
  estimated_minutes: { type: Number, default: 15 },
  categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
  tags: [String],
  max_players: { type: Number, default: 4 },

  main_context: { type: String, default: '' },
  style_prompt: { type: String, default: '' },

  setting: String,
  player_identity: String,
  tone: String,

  constraints: { type: [String], default: [] },

  goal_guidance: { type: String, default: '' },
  goals: [goalSchema],
  fail_triggers: { type: [failTriggerSchema], default: [] },
  starting_resources: [resourceSchema],
  global_conditions: [String],
  roles: [roleSchema],

  main_goals: { type: [String], default: [] },
  main_conditions: { type: [String], default: [] },

  ai_characters: [aiCharacterSchema],
  system_prompt: { type: String, default: '' },
  safety_prompt: { type: String, default: 'Keep content appropriate for all ages. No violence, explicit content, or harmful material.' },
  scoring_prompt: String,
  prompt_version: { type: Number, default: 1 },
  voice_enabled: { type: Boolean, default: false },
  content_version: { type: Number, default: 1 },
  published_at: Date
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

module.exports = mongoose.model('Game', gameSchema);
