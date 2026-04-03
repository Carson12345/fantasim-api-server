const Character = require('../models/character');
const { generateImage } = require('../utils/fal');
const { chatCompletion } = require('../utils/llm');
const { saveToS3 } = require('../utils/s3');
const { v4: uuidv4 } = require('uuid');
const { getUserId } = require('../utils/auth-helpers');
const { deductCredits } = require('../utils/credits');

const STYLE_PROMPT_MAP = {
  cinematic: 'cinematic realistic style, detailed lighting, film quality',
  anime: 'anime style, cel-shaded, vibrant colors, clean lines',
  cartoon: 'cartoon style, bold outlines, bright colors, playful',
  'pixel-art': 'pixel art style, retro 16-bit, clean pixels',
  watercolor: 'watercolor painting style, soft edges, artistic brushstrokes',
};

function buildCharacterPrompt(name, appearanceDescription, stylePreset) {
  const styleHint = STYLE_PROMPT_MAP[stylePreset] || STYLE_PROMPT_MAP.cinematic;
  return [
    `A full-body A-posed character design sheet on a plain white background.`,
    `Character: ${name}.`,
    appearanceDescription ? `Appearance: ${appearanceDescription}.` : '',
    `Style: ${styleHint}.`,
    `The character is standing in a neutral A-pose with arms slightly away from the body, facing forward. Clean, well-lit, no shadows on background.`,
  ].filter(Boolean).join(' ');
}

exports.create = async (req, res) => {
  try {
    const { name, appearance_description, style_preset, image_url } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    const userId = getUserId(req.user);
    let cdnUrl = image_url;

    if (!cdnUrl) {
      await deductCredits(userId, 1, 'Generate Character Image', { feature: 'character_gen' });

      const prompt = buildCharacterPrompt(name, appearance_description, style_preset || 'cinematic');
      const result = await generateImage(prompt);
      const imageUrl = result.images?.[0]?.url;
      if (!imageUrl) return res.status(500).json({ error: 'Image generation returned no image' });

      const key = `files_output/characters/${userId}/${uuidv4()}.png`;
      cdnUrl = await saveToS3(imageUrl, key);
    }

    const character = await Character.create({
      user_id: userId,
      name,
      appearance_description: appearance_description || '',
      style_preset: style_preset || 'cinematic',
      image_url: cdnUrl,
    });

    res.status(201).json(character);
  } catch (err) {
    if (err.message === 'Insufficient credits') {
      return res.status(402).json({ error: 'Insufficient credits' });
    }
    console.error('character create error:', err);
    res.status(500).json({ error: 'Failed to create character' });
  }
};

exports.listMine = async (req, res) => {
  try {
    const characters = await Character.find({ user_id: getUserId(req.user) })
      .sort({ created_at: -1 })
      .lean();
    res.json(characters);
  } catch (err) {
    console.error('character listMine error:', err);
    res.status(500).json({ error: 'Failed to list characters' });
  }
};

exports.getOne = async (req, res) => {
  try {
    const character = await Character.findOne({
      _id: req.params.id,
      user_id: getUserId(req.user),
    }).lean();
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json(character);
  } catch (err) {
    console.error('character getOne error:', err);
    res.status(500).json({ error: 'Failed to get character' });
  }
};

exports.update = async (req, res) => {
  try {
    const allowedFields = ['name', 'birthday', 'job_title', 'job_description', 'description', 'current_city', 'current_country', 'appearance_description', 'style_preset', 'timezone', 'simulation_enabled', 'image_url'];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    const character = await Character.findOneAndUpdate(
      { _id: req.params.id, user_id: getUserId(req.user) },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json(character);
  } catch (err) {
    console.error('character update error:', err);
    res.status(500).json({ error: 'Failed to update character' });
  }
};

exports.remove = async (req, res) => {
  try {
    const character = await Character.findOneAndDelete({
      _id: req.params.id,
      user_id: getUserId(req.user),
    });
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('character delete error:', err);
    res.status(500).json({ error: 'Failed to delete character' });
  }
};

exports.regenerateImage = async (req, res) => {
  try {
    const character = await Character.findOne({
      _id: req.params.id,
      user_id: getUserId(req.user),
    });
    if (!character) return res.status(404).json({ error: 'Character not found' });

    const userId = getUserId(req.user);
    await deductCredits(userId, 1, 'Regenerate Character Image', { character_id: req.params.id, feature: 'character_gen' });

    const prompt = req.body.prompt || buildCharacterPrompt(character.name, "", character.style_preset);
    const result = await generateImage(prompt);
    const imageUrl = result.images?.[0]?.url;
    if (!imageUrl) return res.status(500).json({ error: 'Image generation returned no image' });

    const key = `files_output/characters/${userId}/${uuidv4()}.png`;
    const cdnUrl = await saveToS3(imageUrl, key);

    if (req.body.preview) {
      return res.json({ preview_url: cdnUrl });
    }

    character.image_url = cdnUrl;
    await character.save();

    res.json(character);
  } catch (err) {
    if (err.message === 'Insufficient credits') {
      return res.status(402).json({ error: 'Insufficient credits' });
    }
    console.error('character regenerateImage error:', err);
    res.status(500).json({ error: 'Failed to regenerate image' });
  }
};

exports.suggestImagePrompt = async (req, res) => {
  try {
    const {
      name, description, appearance_description, style_preset,
      job_title, job_description, current_city, current_country, birthday,
    } = req.body;

    if (!name) return res.status(400).json({ error: 'Name is required' });

    const styleHint = STYLE_PROMPT_MAP[style_preset] || STYLE_PROMPT_MAP.cinematic;
    const location = [current_city, current_country].filter(Boolean).join(', ');

    let age = null;
    if (birthday) {
      const today = new Date();
      const birth = new Date(birthday);
      age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    }

    const contextParts = [
      `Name: ${name}`,
      age !== null ? `Age: ${age}` : null,
      description ? `Personality / backstory: ${description}` : null,
      appearance_description ? `Physical appearance: ${appearance_description}` : null,
      job_title ? `Job: ${job_title}` : null,
      job_description ? `Job details: ${job_description}` : null,
      location ? `Lives in: ${location}` : null,
      `Art style: ${styleHint}`,
    ].filter(Boolean).join('\n');

    const messages = [
      {
        role: 'system',
        content: `You are an expert image prompt engineer for AI image generators. Given a character profile, write a single, vivid image generation prompt (2–4 sentences) that would produce a full-body character design reference sheet ready for animation rigging.

Rules:
- The character MUST be in a neutral A-pose (standing upright, arms extended slightly away from the body at roughly 45 degrees, palms facing forward, fingers spread, legs shoulder-width apart)
- The background MUST be plain white / solid white with no scenery or props
- Show the full body from head to toe, centered in frame, with clear separation between limbs and torso
- Use flat, even, studio lighting with no dramatic shadows so all details are clearly visible
- Use a straight-on front-facing camera angle at eye level
- Include the character's physical appearance, clothing, hairstyle, and accessories in detail
- Match the specified art style exactly
- Reflect the character's personality or occupation through clothing and accessory choices rather than pose or background
- Do NOT include any meta-instructions like "generate an image of" — just describe the character directly
- Output ONLY the prompt text, nothing else`
      },
      {
        role: 'user',
        content: contextParts,
      }
    ];

    const response = await chatCompletion(messages, 'google/gemini-3-flash-preview');
    const prompt = response.choices?.[0]?.message?.content?.trim();
    if (!prompt) return res.status(500).json({ error: 'LLM returned no content' });

    res.json({ prompt });
  } catch (err) {
    console.error('character suggestImagePrompt error:', err);
    res.status(500).json({ error: 'Failed to suggest prompt' });
  }
};

exports.uploadImage = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const userId = getUserId(req.user);

    const ext = req.file.originalname.split('.').pop() || 'png';
    const key = `files_output/characters/${userId}/${uuidv4()}.${ext}`;
    const { uploadBuffer, CLOUDFRONT_DOMAIN } = require('../utils/s3');
    await uploadBuffer(req.file.buffer, key, req.file.mimetype);

    const url = `https://${CLOUDFRONT_DOMAIN}/${key}`;
    res.json({ url });
  } catch (err) {
    console.error('character uploadImage error:', err);
    res.status(500).json({ error: 'Failed to upload image' });
  }
};

exports.acceptPreviewImage = async (req, res) => {
  try {
    const { image_url } = req.body;
    if (!image_url) return res.status(400).json({ error: 'image_url is required' });

    const character = await Character.findOneAndUpdate(
      { _id: req.params.id, user_id: getUserId(req.user) },
      { $set: { image_url } },
      { new: true }
    );
    if (!character) return res.status(404).json({ error: 'Character not found' });

    res.json(character);
  } catch (err) {
    console.error('character acceptPreviewImage error:', err);
    res.status(500).json({ error: 'Failed to accept image' });
  }
};
