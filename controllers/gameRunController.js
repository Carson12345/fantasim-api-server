const GameRun = require('../models/game_run');
const Game = require('../models/game');
const Message = require('../models/message');
const crypto = require('crypto');
const { getUserId, getUserDisplayName } = require('../utils/auth-helpers');
const { deductCredits } = require('../utils/credits');
const { generateImage } = require('../utils/fal');
const { saveToS3 } = require('../utils/s3');
const { chatCompletion } = require('../utils/llm');

function generateInviteCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

exports.create = async (req, res) => {
  try {
    const game = await Game.findById(req.body.game_id).lean();
    if (!game) return res.status(404).json({ error: 'Game not found' });

    const existingCount = await GameRun.countDocuments({ game_id: game._id });

    const uid = getUserId(req.user);

    const run = await GameRun.create({
      game_id: game._id,
      host_user_id: uid,
      invite_code: generateInviteCode(),
      run_number: existingCount + 1,
      players: [{
        user_id: uid,
        display_name: getUserDisplayName(req.user),
        status: 'joined',
        joined_at: new Date(),
      }],
      resources: (game.starting_resources || []).map(r => ({
        resource_id: r.resource_id,
        label: r.label,
        value: r.initial_value,
        unit: r.unit,
      })),
      goal_status: (game.goals || []).map(g => ({
        goal_id: g.goal_id,
        title: g.title,
        type: g.type,
        value: g.initial_value,
        critical: g.critical,
      })),
    });

    res.status(201).json(run);
  } catch (err) {
    console.error('create gameRun error:', err);
    res.status(500).json({ error: 'Failed to create game run' });
  }
};

exports.getById = async (req, res) => {
  try {
    const run = await GameRun.findById(req.params.id).lean();
    if (!run) return res.status(404).json({ error: 'Game run not found' });
    res.json(run);
  } catch (err) {
    console.error('getById gameRun error:', err);
    res.status(500).json({ error: 'Failed to get game run' });
  }
};

exports.join = async (req, res) => {
  try {
    const { invite_code } = req.body;
    if (!invite_code) return res.status(400).json({ error: 'Invite code is required' });

    const run = await GameRun.findOne({ invite_code: invite_code.toUpperCase(), status: 'waiting' });
    if (!run) return res.status(404).json({ error: 'Game run not found or already started' });

    const uid = getUserId(req.user);
    const alreadyJoined = run.players.some(p => p.user_id === uid);
    if (!alreadyJoined) {
      run.players.push({
        user_id: uid,
        display_name: getUserDisplayName(req.user),
        status: 'joined',
        joined_at: new Date(),
      });
      await run.save();
    }

    res.json(run);
  } catch (err) {
    console.error('join gameRun error:', err);
    res.status(500).json({ error: 'Failed to join game run' });
  }
};

exports.listActive = async (req, res) => {
  try {
    const uid = getUserId(req.user);

    const runs = await GameRun.find({
      $or: [
        { status: 'waiting' },
        { status: 'active', 'players.user_id': uid },
      ],
    })
      .sort({ created_at: -1 })
      .lean();

    const gameIds = [...new Set(runs.map(r => r.game_id.toString()))];
    const games = await Game.find({ _id: { $in: gameIds } }).lean();
    const gameMap = Object.fromEntries(games.map(g => [g._id.toString(), g]));

    const result = runs.map(run => ({
      ...run,
      game: gameMap[run.game_id.toString()] || null,
    }));

    res.json(result);
  } catch (err) {
    console.error('listActive gameRun error:', err);
    res.status(500).json({ error: 'Failed to list active game runs' });
  }
};

exports.joinById = async (req, res) => {
  try {
    const run = await GameRun.findOne({ _id: req.params.id, status: 'waiting' });
    if (!run) return res.status(404).json({ error: 'Game run not found or already started' });

    const game = await Game.findById(run.game_id).lean();
    if (run.players.length >= (game?.max_players || Infinity)) {
      return res.status(400).json({ error: 'Game run is full' });
    }

    const uid = getUserId(req.user);
    const alreadyJoined = run.players.some(p => p.user_id === uid);
    if (!alreadyJoined) {
      run.players.push({
        user_id: uid,
        display_name: getUserDisplayName(req.user),
        status: 'joined',
        joined_at: new Date(),
      });
      await run.save();
    }

    res.json(run);
  } catch (err) {
    console.error('joinById gameRun error:', err);
    res.status(500).json({ error: 'Failed to join game run' });
  }
};

exports.listMine = async (req, res) => {
  try {
    const runs = await GameRun.find({ 'players.user_id': getUserId(req.user) })
      .sort({ created_at: -1 })
      .lean();
    res.json(runs);
  } catch (err) {
    console.error('listMine gameRun error:', err);
    res.status(500).json({ error: 'Failed to list game runs' });
  }
};

exports.start = async (req, res) => {
  try {
    const run = await GameRun.findOne({ _id: req.params.id, host_user_id: getUserId(req.user) });
    if (!run) return res.status(404).json({ error: 'Game run not found' });
    if (run.status !== 'waiting') return res.status(400).json({ error: 'Game run already started' });

    run.status = 'active';
    run.phase = 'playing';
    run.started_at = new Date();
    run.players.forEach(p => { p.status = 'active'; });
    await run.save();

    const game = await Game.findById(run.game_id).lean();
    let nextSeq = 1;

    // Create the initial scene card if the game has one with an image
    const initialScene = game?.initial_scene;

    const introText = initialScene?.message?.trim();
    if (introText) {
      await Message.create({
        game_run_id: run._id,
        seq: nextSeq++,
        role: 'assistant',
        speaker_type: 'narrator',
        speaker_id: 'game_world',
        speaker_name: 'Game World',
        content: introText,
      });
    }

    res.json(run);
  } catch (err) {
    console.error('start gameRun error:', err);
    res.status(500).json({ error: 'Failed to start game run' });
  }
};

exports.abandon = async (req, res) => {
  try {
    const run = await GameRun.findById(req.params.id);
    if (!run) return res.status(404).json({ error: 'Game run not found' });

    run.status = 'abandoned';
    run.end_reason = 'abandoned';
    run.ended_at = new Date();
    await run.save();

    res.json(run);
  } catch (err) {
    console.error('abandon gameRun error:', err);
    res.status(500).json({ error: 'Failed to abandon game run' });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const filter = { game_run_id: req.params.id };
    if (req.query.after_seq) filter.seq = { $gt: Number(req.query.after_seq) };
    const messages = await Message.find(filter).sort({ seq: 1 }).lean();
    res.json(messages);
  } catch (err) {
    console.error('getMessages error:', err);
    res.status(500).json({ error: 'Failed to get messages' });
  }
};

function buildSceneImagePrompt(game, narratorResponse) {
  const styleInstruction = game.style_prompt
    ? `IMPORTANT — The image MUST follow this visual style: "${game.style_prompt}". Incorporate this style into the image_prompt.`
    : 'Use cinematic illustration style.';

  return [
    'You are a visual scene describer for an illustrated game. Given the game context and the latest narrator response, generate a visual image prompt.',
    '',
    `Game: "${game.title}"`,
    game.setting ? `Setting: ${game.setting}` : '',
    '',
    `Latest narrator response: "${narratorResponse}"`,
    '',
    'Respond with ONLY valid JSON:',
    '{',
    '  "image_prompt": "...",',
    '  "description": "..."',
    '}',
    '',
    `- image_prompt: A detailed visual description for AI image generation (60-120 words). Describe the current moment\'s visual — composition, lighting, colors, atmosphere, characters, and environment. ${styleInstruction} No text or UI elements. Capture what is happening RIGHT NOW.`,
    '- description: A short 1-2 sentence scene description shown to the player.',
  ].filter(Boolean).join('\n');
}

async function generateSceneAfterReply(runId, game, narratorText, userId) {
  try {
    // Deduct 1 credit for prompt generation
    try {
      await deductCredits(userId, 1, 'Scene Analysis', { game_run_id: runId, feature: 'chat' });
    } catch (err) {
      console.warn(`[scene-gen] Skipping scene generation for run ${runId} due to insufficient credits/error:`, err.message);
      return;
    }

    const prompt = buildSceneImagePrompt(game, narratorText);
    const response = await chatCompletion(
      [{ role: 'user', content: prompt }],
      'google/gemini-3-flash-preview',
    );
    const raw = response.choices?.[0]?.message?.content?.trim() || '';
    const cleaned = raw.replace(/^```json\s*/, '').replace(/```\s*$/, '');
    const result = JSON.parse(cleaned);

    if (result.image_prompt) {
      const finalPrompt = game.style_prompt
        ? `${result.image_prompt}. Style: ${game.style_prompt}`
        : result.image_prompt;
      generateSceneInBackground(runId, finalPrompt, result.description || '', userId);
    }
  } catch (err) {
    console.error('Scene image prompt generation failed (non-fatal):', err.message);
  }
}

async function evaluateGoalsInBackground(runId, game, narratorMsgId, narratorText) {
  try {
    const run = await GameRun.findById(runId);
    if (!run) return;

    const evalPrompt = buildEvaluationPrompt(game, run, narratorText);
    const evalResponse = await chatCompletion(
      [{ role: 'user', content: evalPrompt }],
      'google/gemini-3-flash-preview',
    );
    const evalText = evalResponse.choices?.[0]?.message?.content?.trim() || '';
    const cleaned = evalText.replace(/^```json\s*/, '').replace(/```\s*$/, '');
    const evalResult = JSON.parse(cleaned);

    console.log('evalResult', evalResult);

    const narratorMsg = await Message.findById(narratorMsgId);

    if (evalResult.goal_updates?.length) {
      for (const update of evalResult.goal_updates) {
        const goal = run.goal_status.find(g => g.goal_id === update.goal_id);
        if (goal) goal.value = update.value;
      }
      run.markModified('goal_status');

      if (narratorMsg) {
        narratorMsg.meta = { ...narratorMsg.meta, goal_updates: evalResult.goal_updates };
      }
    }

    if (evalResult.latest_summary) {
      run.latest_summary = evalResult.latest_summary;
    }

    if (evalResult.failed_trigger_id) {
      run.status = 'completed';
      run.phase = 'wrap_up';
      run.outcome = 'failed';
      run.end_reason = 'critical_failure';
      run.ended_at = new Date();
      run.ended_at_turn = run.current_turn;

      if (narratorMsg) {
        narratorMsg.meta = { ...narratorMsg.meta, game_completed: true, outcome: 'failed', failed_trigger_id: evalResult.failed_trigger_id };
      }
    } else if (areAllGoalsCompleted(run.goal_status)) {
      run.status = 'completed';
      run.phase = 'wrap_up';
      run.outcome = 'success';
      run.end_reason = 'completed';
      run.ended_at = new Date();
      run.ended_at_turn = run.current_turn;

      if (narratorMsg) {
        narratorMsg.meta = { ...narratorMsg.meta, game_completed: true, outcome: 'success' };
      }
    }

    await Promise.all([
      run.save(),
      narratorMsg?.save(),
    ]);

    console.log(`Goal evaluation completed for run ${runId}`);
  } catch (err) {
    console.error('Background goal evaluation failed (non-fatal):', err.message);
  }
}

async function generateSceneInBackground(runId, imagePrompt, sceneDescription, userId) {
  try {
    // Deduct 10 credits for image generation
    try {
      await deductCredits(userId, 1, 'Scene Image Generation', { game_run_id: runId, feature: 'image_gen' });
    } catch (err) {
      console.warn(`[scene-gen] Skipping image generation for run ${runId} due to insufficient credits/error:`, err.message);
      return;
    }

    const result = await generateImage(imagePrompt);
    const falUrl = result.images?.[0]?.url;
    if (!falUrl) throw new Error('No image returned from fal');

    const key = `files_output/game-runs/${runId}/scenes/${Date.now()}.png`;
    const publicUrl = await saveToS3(falUrl, key);

    const lastMsg = await Message.findOne({ game_run_id: runId }).sort({ seq: -1 }).lean();
    const seq = (lastMsg?.seq ?? 0) + 1;

    await Message.create({
      game_run_id: runId,
      seq,
      role: 'assistant',
      speaker_type: 'scene',
      speaker_id: 'game_world',
      speaker_name: 'Game World',
      content: sceneDescription,
      meta: { image_url: publicUrl, image_prompt: imagePrompt },
    });

    console.log(`Scene image generated for run ${runId}: ${publicUrl}`);
  } catch (err) {
    console.error('Background scene generation failed (non-fatal):', err.message);
  }
}

exports.submitMessage = async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const run = await GameRun.findById(req.params.id);
    if (!run) return res.status(404).json({ error: 'Game run not found' });
    if (run.status !== 'active') {
      return res.status(400).json({ error: 'Game run is not active' });
    }

    const uid = getUserId(req.user);
    const player = run.players.find(p => p.user_id === uid);
    if (!player) return res.status(403).json({ error: 'You are not a player in this run' });

    // Deduct 1 credit for Game Turn (Narrator text)
    await deductCredits(uid, 1, 'Game Turn - Narrator', { game_run_id: run._id, feature: 'chat' });

    const game = await Game.findById(run.game_id).lean();
    if (!game) return res.status(404).json({ error: 'Game not found' });

    const lastMsg = await Message.findOne({ game_run_id: run._id }).sort({ seq: -1 }).lean();
    let nextSeq = (lastMsg?.seq ?? 0) + 1;

    const start = Date.now();
    console.log(`[${run._id}] Starting submitMessage for user ${uid}`);

    const playerMsg = await Message.create({
      game_run_id: run._id,
      seq: nextSeq++,
      role: 'user',
      speaker_type: 'player',
      speaker_id: uid,
      speaker_name: player.display_name,
      content: content.trim(),
    });

    console.log(`[${run._id}] Player message saved: ${Date.now() - start}ms`);

    const history = await Message.find({ game_run_id: run._id }).sort({ seq: 1 }).lean();
    console.log(`[${run._id}] History fetched: ${Date.now() - start}ms`);

    const systemPrompt = buildNarratorSystemPrompt(game, run);
    const llmMessages = [
      { role: 'system', content: systemPrompt },
      ...history
        .filter(m => m.speaker_type !== 'scene')
        .map(m => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content,
        })),
    ];

    console.log(`[${run._id}] Sending to LLM (gemini-2.5-flash)...: ${Date.now() - start}ms`);
    console.log('llmMessages', llmMessages);
    const llmResponse = await chatCompletion(llmMessages, 'google/gemini-3-flash-preview');

    console.log(`[${run._id}] LLM response received: ${Date.now() - start}ms`);

    let narratorText = llmResponse.choices?.[0]?.message?.content?.trim() || '...';
    narratorText = narratorText.replace(/^\[?Game World\]?:\s*/i, '');

    const narratorMsg = await Message.create({
      game_run_id: run._id,
      seq: nextSeq++,
      role: 'assistant',
      speaker_type: 'narrator',
      speaker_id: 'game_world',
      speaker_name: 'Game World',
      content: narratorText,
    });

    run.current_turn += 1;
    await run.save();
    console.log(`[${run._id}] Narrator message saved & run updated: ${Date.now() - start}ms`);

    // Return immediately — everything below runs in background
    res.status(201).json([playerMsg.toObject(), narratorMsg.toObject()]);
    console.log(`[${run._id}] Response sent to client: ${Date.now() - start}ms`);

    // Fire-and-forget: scene image + goal evaluation in parallel
    generateSceneAfterReply(run._id, game, narratorText, uid);
    evaluateGoalsInBackground(run._id, game, narratorMsg._id, narratorText);
  } catch (err) {
    console.error('submitMessage error:', err);
    if (err.message === 'Insufficient credits') {
      return res.status(402).json({ error: 'Insufficient credits' });
    }
    res.status(500).json({ error: 'Failed to submit message' });
  }
};

function buildNarratorSystemPrompt(game, run) {
  const parts = [
    `You are "Game World", the narrator and game master of a simulation game called "${game.title}".`,
  ];

  if (game.main_context) {
    parts.push(`## Main Context\n${game.main_context}`);
  }

  if (game.setting) parts.push(`Setting: ${game.setting}`);
  if (game.tone) parts.push(`Tone: ${game.tone}`);
  if (game.player_identity) parts.push(`The player's identity: ${game.player_identity}`);

  if (run.goal_status?.length) {
    const goalLines = run.goal_status.map(g => {
      const status = g.type === 'boolean' ? (g.value ? 'ACHIEVED' : 'not yet') : String(g.value);
      return `- [${g.critical ? 'CRITICAL' : 'optional'}] ${g.title}: ${status}`;
    });
    parts.push(`## Current Goal Status\n${goalLines.join('\n')}`);
  }

  if (game.goal_guidance) {
    parts.push(`## Goal Guidance\nUse the following guidance to subtly steer the player toward achieving the goals. Do NOT reveal goals directly — instead, weave hints, opportunities, and narrative nudges into your responses.\n${game.goal_guidance}`);
  }

  if (game.constraints?.length) {
    parts.push(
      `## Constraints (MUST enforce)\nThe following rules MUST be enforced. If the player's action violates any constraint, redirect them realistically instead of allowing it.\n${game.constraints.map(c => `- ${c}`).join('\n')}`
    );
  }

  if (game.fail_triggers?.length) {
    const triggerLines = game.fail_triggers.map(t => `- ${t.title}`);
    parts.push(`## Fail Triggers (CRITICAL CONSEQUENCES)\nThe following actions result in immediate, catastrophic game over. If the player explicitly attempts them, vividly narrate the disastrous consequences and their absolute failure.\n${triggerLines.join('\n')}`);
  }

  if (run.latest_summary) {
    parts.push(`## Latest Situation Summary\n${run.latest_summary}`);
  }

  if (run.resources?.length) {
    const resList = run.resources.map(r => `${r.label}: ${r.value}${r.unit ? ' ' + r.unit : ''}`).join(', ');
    parts.push(`Current resources: ${resList}`);
  }

  if (game.main_goals?.length) {
    parts.push(`Main goals for the players:\n${game.main_goals.map(g => `- ${g}`).join('\n')}`);
  }

  if (game.main_conditions?.length) {
    parts.push(`Conditions / rules:\n${game.main_conditions.map(c => `- ${c}`).join('\n')}`);
  }

  if (game.global_conditions?.length) {
    parts.push(`Global constraints:\n${game.global_conditions.map(c => `- ${c}`).join('\n')}`);
  }

  if (game.system_prompt) {
    parts.push(`Additional instructions:\n${game.system_prompt}`);
  }

  if (game.safety_prompt) {
    parts.push(`Safety guidelines:\n${game.safety_prompt}`);
  }

  parts.push(
    'Reply concisely in short and easy vocabulary text (Max. 1-2 sentences) for most of the cases unless the situation requires a longer response. Be punchy and vivid — no filler, no preamble. ' +
    'Never start with your name or "[Game World]:". Address the player as "you". ' +
    'Be creative and make the game world more interesting and immersive.' +
    'Describe what happens, then end with questions with hints and suggestions that can push user towards the goals that makes the player want to act next.'
  );

  return parts.join('\n\n');
}

function buildEvaluationPrompt(game, run, narratorResponse) {
  const gameGoalMap = Object.fromEntries((game.goals || []).map(g => [g.goal_id, g]));
  const goalDefs = (run.goal_status || []).map(g => {
    const def = { goal_id: g.goal_id, title: g.title, type: g.type, current_value: g.value, critical: g.critical };
    const criteria = gameGoalMap[g.goal_id]?.judging_criteria;
    if (criteria) def.judging_criteria = criteria;
    return def;
  });

  const failTriggers = (game.fail_triggers || []).map(t => {
    return { trigger_id: t.trigger_id, title: t.title, judging_criteria: t.judging_criteria };
  });

  return [
    'You are a game state evaluator. Given the game context, the latest narrator response, and the current goal status, you must:',
    '1. Decide if any goal values should be updated based on what just happened in the narrative.',
    '2. Check if any "Fail Triggers" were explicitly triggered, causing the game to be lost.',
    '3. Write a brief summary (2-3 sentences) of the current situation.',
    '4. Optionally note if the visual scene changed significantly.',
    '',
    `Game: "${game.title}"`,
    game.setting ? `Setting: ${game.setting}` : '',
    game.main_context ? `Context: ${game.main_context}` : '',
    '',
    `Current goals: ${JSON.stringify(goalDefs)}`,
    `Fail Triggers: ${JSON.stringify(failTriggers)}`,
    '',
    `Latest narrator response: "${narratorResponse}"`,
    '',
    'Respond with ONLY valid JSON in this exact format:',
    '{',
    '  "goal_updates": [{ "goal_id": "...", "value": <new_value> }],',
    '  "failed_trigger_id": "<trigger_id_if_any_failed_trigger_occurred_otherwise_null>",',
    '  "latest_summary": "2-3 sentence summary of current situation"',
    '}',
    '',
    'Rules:',
    '- Only include goals in goal_updates if their value actually changed.',
    '- For boolean goals, value must be true or false.',
    '- For extent goals, value is a number between 0 and 1.',
    '- For enum goals, value must be one of the defined options.',
    '- Evaluate "failed_trigger_id": if the narrative explicitly confirms the player triggered one of the Fail Triggers (based on its judging_criteria), set this to its trigger_id. Otherwise null.',
    '- Be conservative — only mark a goal as achieved or a trigger as failed if the narrative clearly shows it.',
    '- If a goal or trigger has a "judging_criteria" field, you MUST follow those criteria when evaluating.',
    '- If no goals changed, return an empty goal_updates array.',
  ].filter(Boolean).join('\n');
}

function areAllGoalsCompleted(goalStatus) {
  if (!goalStatus || goalStatus.length === 0) return false;
  return goalStatus.every(g => {
    if (g.type === 'boolean') return g.value === true;
    if (g.type === 'extent') return typeof g.value === 'number' && g.value >= 1;
    return true;
  });
}
