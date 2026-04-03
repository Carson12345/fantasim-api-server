const Game = require('../models/game');
const { generateImage, imageToVideo } = require('../utils/fal');
const { saveToS3 } = require('../utils/s3');
const { chatCompletion } = require('../utils/llm');
const { v4: uuidv4 } = require('uuid');
const { getUserId } = require('../utils/auth-helpers');
const { deductCredits } = require('../utils/credits');

exports.createDraft = async (req, res) => {
  try {
    const game = await Game.create({
      creator_user_id: getUserId(req.user),
      status: 'draft',
      title: req.body.title || 'Untitled Game',
      description: req.body.description || '',
    });
    res.status(201).json(game);
  } catch (err) {
    console.error('createDraft error:', err);
    res.status(500).json({ error: 'Failed to create game' });
  }
};

exports.listMyGames = async (req, res) => {
  try {
    const filter = { creator_user_id: getUserId(req.user) };
    if (req.query.status) filter.status = req.query.status;
    const games = await Game.find(filter).populate('categories', 'name slug icon').sort({ updated_at: -1 }).lean();
    res.json(games);
  } catch (err) {
    console.error('listMyGames error:', err);
    res.status(500).json({ error: 'Failed to list games' });
  }
};

exports.getGame = async (req, res) => {
  try {
    const game = await Game.findOne({ _id: req.params.id, creator_user_id: getUserId(req.user) })
      .populate('categories', 'name slug icon')
      .lean();
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('getGame error:', err);
    res.status(500).json({ error: 'Failed to get game' });
  }
};

exports.updateGame = async (req, res) => {
  try {
    const existing = await Game.findOne({ _id: req.params.id, creator_user_id: getUserId(req.user) }).lean();
    if (!existing) return res.status(404).json({ error: 'Game not found' });

    const newImageUrl = req.body.initial_scene?.image_url;
    const oldImageUrl = existing.initial_scene?.image_url;
    const sceneImageChanged = newImageUrl && newImageUrl !== oldImageUrl;

    if (sceneImageChanged) {
      req.body.initial_scene = { ...req.body.initial_scene, video_url: undefined };
    }

    const game = await Game.findOneAndUpdate(
      { _id: req.params.id, creator_user_id: getUserId(req.user) },
      { $set: req.body },
      { new: true, runValidators: true }
    ).populate('categories', 'name slug icon');

    if (sceneImageChanged) {
      generateSceneVideoInBackground(game._id, newImageUrl, getUserId(req.user));
    }

    res.json(game);
  } catch (err) {
    console.error('updateGame error:', err);
    res.status(500).json({ error: 'Failed to update game' });
  }
};

exports.publishGame = async (req, res) => {
  try {
    const update = { status: 'published', published_at: new Date() };
    if (req.body.visibility) update.visibility = req.body.visibility;
    const game = await Game.findOneAndUpdate(
      { _id: req.params.id, creator_user_id: getUserId(req.user) },
      { $set: update },
      { new: true }
    );
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('publishGame error:', err);
    res.status(500).json({ error: 'Failed to publish game' });
  }
};

exports.unpublishGame = async (req, res) => {
  try {
    const game = await Game.findOneAndUpdate(
      { _id: req.params.id, creator_user_id: getUserId(req.user) },
      { $set: { status: 'draft', published_at: null } },
      { new: true }
    );
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('unpublishGame error:', err);
    res.status(500).json({ error: 'Failed to unpublish game' });
  }
};

exports.archiveGame = async (req, res) => {
  try {
    const game = await Game.findOneAndUpdate(
      { _id: req.params.id, creator_user_id: getUserId(req.user) },
      { $set: { status: 'archived' } },
      { new: true }
    );
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('archiveGame error:', err);
    res.status(500).json({ error: 'Failed to archive game' });
  }
};

exports.duplicateGame = async (req, res) => {
  try {
    const original = await Game.findOne({ _id: req.params.id, creator_user_id: getUserId(req.user) }).lean();
    if (!original) return res.status(404).json({ error: 'Game not found' });

    const { _id, created_at, updated_at, published_at, ...fields } = original;
    const copy = await Game.create({
      ...fields,
      title: `${original.title} (Copy)`,
      status: 'draft',
      published_at: null,
    });
    res.status(201).json(copy);
  } catch (err) {
    console.error('duplicateGame error:', err);
    res.status(500).json({ error: 'Failed to duplicate game' });
  }
};

exports.uploadImage = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const ext = req.file.originalname.split('.').pop() || 'png';
    const key = `files_output/games/${req.params.id}/${uuidv4()}.${ext}`;
    const { uploadBuffer } = require('../utils/s3');
    await uploadBuffer(req.file.buffer, key, req.file.mimetype);

    const CLOUDFRONT_DOMAIN = process.env.CLOUDFRONT_DOMAIN || 'cdn.docentta.ai';
    const url = `https://${CLOUDFRONT_DOMAIN}/${key}`;

    res.json({ url, key });
  } catch (err) {
    console.error('uploadImage error:', err);
    res.status(500).json({ error: 'Failed to upload image' });
  }
};

exports.generateCoverImage = async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

    const userId = getUserId(req.user);
    await deductCredits(userId, 1, 'Generate Cover Image', { game_id: req.params.id, feature: 'image_gen' });

    const result = await generateImage(prompt);
    const imageUrl = result.images?.[0]?.url;
    if (!imageUrl) return res.status(500).json({ error: 'Image generation returned no image' });

    const key = `files_output/games/${req.params.id}/${uuidv4()}.png`;
    const cdnUrl = await saveToS3(imageUrl, key);

    res.json({ url: cdnUrl, key });
  } catch (err) {
    console.error('generateCoverImage error:', err);
    res.status(500).json({ error: 'Failed to generate image' });
  }
};

exports.suggestField = async (req, res) => {
  try {
    const { field, context } = req.body;
    if (!field) return res.status(400).json({ error: 'Field is required' });

    const userId = getUserId(req.user);
    // Deduct 1 credit for LLM generation
    await deductCredits(userId, 1, 'AI Suggestion', { feature: 'chat' });

    const { title, description, main_context, goals, constraints } = context || {};
    const gameInfo = [
      title ? `Game title: "${title}"` : '',
      description ? `Description: "${description}"` : '',
      main_context ? `Context: "${main_context}"` : '',
    ].filter(Boolean).join('\n');

    if (!gameInfo) return res.status(400).json({ error: 'Provide at least some game context' });

    const promptByField = {
      description: [
        'Generate a description for an interactive simulation game.',
        '', gameInfo, '',
        'Write a concise, engaging description (2-3 sentences) that summarizes the game\'s premise, setting, and what the player will do.',
        'This will be shown on the game\'s directory card to attract players.',
        'Respond with ONLY the description text — no quotes, no explanation, no JSON.',
      ],
      cover_prompt: [
        'Generate a single, detailed image generation prompt for a game cover image.',
        '', gameInfo, '',
        'Write a vivid, detailed prompt (40-80 words) that would produce a compelling cover image.',
        'Focus on composition, atmosphere, key visual elements, lighting, and style.',
        'Do NOT include any text, titles, or UI elements in the prompt.',
        'Respond with ONLY the prompt text — no quotes, no explanation, no JSON.',
      ],
      main_context: [
        'Generate a main context and system prompt for an interactive simulation game.',
        '', gameInfo, '',
        'Write a rich, detailed context (150-300 words) that describes:',
        '- The world, setting, and atmosphere',
        '- Key backstory and stakes',
        '- How the game world works and responds to player actions',
        '- The player\'s role and what they can do',
        '- Instructions for the AI narrator on tone and behavior',
        '',
        'Make it immersive and specific. Respond with ONLY the context text — no JSON, no headers, no quotes.',
      ],
      goals: [
        'Generate 2-3 goals for an interactive simulation game.',
        '', gameInfo, '',
        (goals || []).filter(g => g.title).length
          ? `Existing goals (do NOT repeat these): ${goals.filter(g => g.title).map(g => g.title).join(', ')}`
          : '',
        '',
        'Respond with ONLY valid JSON — an array of goal objects:',
        '[{ "title": "...", "judging_criteria": "..." }]',
        '',
        '- Each goal should be specific, measurable, and relevant to the game.',
        '- Include clear judging criteria explaining when the goal is considered met.',
      ],
      goal_guidance: [
        'Generate a goal guidance prompt for an interactive simulation game narrator.',
        '', gameInfo, '',
        (goals || []).filter(g => g.title).length
          ? `Game goals: ${goals.filter(g => g.title).map(g => `${g.title} (${g.type}${g.critical ? ', critical' : ''})`).join(', ')}`
          : '',
        '',
        'Write guidance (80-150 words) instructing the AI narrator on HOW to guide players toward these goals. Include:',
        '- How to introduce hints and opportunities naturally through the narrative',
        '- When to escalate urgency or provide nudges if progress stalls',
        '- How to balance challenge with guidance so the player feels accomplished',
        '- Specific narrative techniques (e.g. NPC dialogue, environmental clues, consequences)',
        '',
        'Do NOT list the goals themselves. Focus on the narrator\'s approach and strategy.',
        'Respond with ONLY the guidance text — no JSON, no headers, no quotes.',
      ],
      scene_image_prompt: [
        'Generate a detailed image generation prompt for the opening scene of an interactive simulation game.',
        '', gameInfo, '',
        'Write a vivid prompt (40-80 words) describing the visual composition of the very first scene players see.',
        'Include environment, lighting, atmosphere, perspective, and key visual elements.',
        'This should set the mood and immediately immerse the player in the world.',
        'Do NOT include any text, UI elements, or characters performing actions.',
        'Respond with ONLY the prompt text — no quotes, no explanation, no JSON.',
      ],
      scene_description: [
        'Generate a brief scene description for the opening of an interactive simulation game.',
        '', gameInfo, '',
        'Write 1-2 sentences describing the initial scene setting — where the player is, what they see and sense.',
        'Be atmospheric and concise. This is a short label shown alongside the scene image.',
        'Respond with ONLY the description text — no quotes, no explanation, no JSON.',
      ],
      scene_message: [
        'Generate an opening message for an interactive simulation game. This is the first thing the player reads when the game starts.',
        '', gameInfo, '',
        'Write an engaging opening (strictly maximum 3 sentences) that:',
        '- Sets the scene and draws the player into the world',
        '- Establishes who they are and what\'s at stake',
        '- Ends with questions with suggestions for the player to act',
        '',
        'Use second person ("you"). Be vivid and punchy — no preamble.',
        'CRITICAL: The entire message should be very short, like less than 35 words.',
        'Respond with ONLY the message text — no quotes, no explanation, no JSON.',
      ],
      constraints: [
        'Generate 2-3 gameplay constraints/rules for an interactive simulation game.',
        '', gameInfo, '',
        (constraints || []).length
          ? `Existing constraints (do NOT repeat these): ${constraints.join('; ')}`
          : '',
        '',
        'Respond with ONLY valid JSON — an array of constraint strings:',
        '["constraint 1", "constraint 2"]',
        '',
        'Each constraint should be a clear rule the game world enforces on player actions.',
        'Focus on preventing unrealistic shortcuts, maintaining immersion, or game balance.',
      ],
    };

    const parts = promptByField[field];
    if (!parts) return res.status(400).json({ error: `Unknown field: ${field}` });

    const response = await chatCompletion(
      [{ role: 'user', content: parts.filter(Boolean).join('\n') }],
      'google/gemini-3-flash-preview',
    );

    let result = response.choices?.[0]?.message?.content?.trim() || '';
    if (field === 'goals' || field === 'constraints') {
      result = result.replace(/^```json\s*/, '').replace(/```\s*$/, '');
      result = JSON.parse(result);
    }

    res.json({ result });
  } catch (err) {
    console.error('suggestField error:', err);
    res.status(500).json({ error: 'Failed to generate suggestion' });
  }
};

async function generateSceneVideoInBackground(gameId, imageUrl, userId) {
  try {
    // Check and deduct credits first
    try {
      await deductCredits(userId, 1, 'Generate Scene Video', { game_id: gameId, feature: 'video_gen' });
    } catch (err) {
      console.warn(`[video-gen] Skipping video generation for game ${gameId} due to insufficient credits/error:`, err.message);
      return;
    }

    console.log(`[video-gen] Starting scene video generation for game ${gameId}`);

    const analyzeMessages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look at this image carefully. Describe what you see in detail (subjects, setting, lighting, mood). Then write a short animation prompt (2-3 sentences) that would bring this scene to life as a looping ambient video. Focus on subtle, natural motions like wind, water, light shifts, breathing, or atmospheric effects. Do NOT describe drastic action or story events. Respond with ONLY valid JSON: { "description": "...", "animation_prompt": "..." }' },
          { type: 'image_url', image_url: { url: imageUrl } }
        ]
      }
    ];

    const analyzeResponse = await chatCompletion(analyzeMessages, 'openai/gpt-4o');
    const analyzeText = analyzeResponse.choices?.[0]?.message?.content?.trim() || '';
    const cleaned = analyzeText.replace(/^```json\s*/, '').replace(/```\s*$/, '');
    const { animation_prompt } = JSON.parse(cleaned);

    console.log(`[video-gen] Animation prompt for game ${gameId}: ${animation_prompt}`);

    const videoResult = await imageToVideo(imageUrl, animation_prompt);
    const videoUrl = videoResult.video?.url;
    if (!videoUrl) throw new Error('No video returned from fal');

    const key = `files_output/games/${gameId}/scene-video-${Date.now()}.mp4`;
    const cdnUrl = await saveToS3(videoUrl, key);

    await Game.findByIdAndUpdate(gameId, {
      $set: { 'initial_scene.video_url': cdnUrl }
    });

    console.log(`[video-gen] Scene video saved for game ${gameId}: ${cdnUrl}`);
  } catch (err) {
    console.error(`[video-gen] Failed for game ${gameId} (non-fatal):`, err.message);
  }
}
