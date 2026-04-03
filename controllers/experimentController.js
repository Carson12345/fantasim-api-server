const { transcribeAudioEL } = require('../utils/elevenlabs');
const { generateSmartAudioBuffer } = require('../utils/tts');
const { chatCompletion } = require('../utils/llm');
const { getUserId } = require('../utils/auth-helpers');
const { deductCredits } = require('../utils/credits');
const { features } = require('../config/features');

/**
 * GET /api/features
 * Returns the current feature flags.
 */
exports.getFeatures = (req, res) => {
  res.json(features);
};

/**
 * POST /api/experiments/transcribe
 * Accepts audio file upload, returns transcribed text via ElevenLabs Scribe v2.
 */
exports.transcribe = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file provided' });
    }

    const text = await transcribeAudioEL(req.file.buffer, req.file.mimetype);
    res.json({ text: text.trim() });
  } catch (error) {
    console.error('Transcription endpoint error:', error);
    res.status(500).json({ error: 'Transcription failed', message: error.message });
  }
};

/**
 * POST /api/experiments/tts
 * Accepts { text, gender?, locale? }, returns audio buffer as mp3.
 */
exports.tts = async (req, res) => {
  try {
    if (!features.enableTTS) {
      return res.status(403).json({ error: 'TTS feature is disabled', code: 'FEATURE_DISABLED' });
    }

    const { text, gender = 'female', locale = 'en' } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'No text provided' });
    }

    // Try to get user if authenticated, otherwise skip credit deduction for pure experiments
    try {
      if (req.user) {
        const userId = getUserId(req.user);
        await deductCredits(userId, 1, 'TTS', { feature: 'tts' });
      }
    } catch (err) {
      if (err.message === 'Insufficient credits') {
        return res.status(402).json({ error: 'Insufficient credits' });
      }
      // If no user found (unauthenticated), maybe allow it for demo? 
      // But the route config will determine if req.user is populated.
      // If firebaseAuth middleware is used, req.user will be present.
    }

    const audioBuffer = await generateSmartAudioBuffer(text, gender, locale);
    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': audioBuffer.length,
    });
    res.send(audioBuffer);
  } catch (error) {
    console.error('TTS endpoint error:', error);
    res.status(500).json({ error: 'TTS failed', message: error.message });
  }
};

/**
 * POST /api/experiments/chat
 * Accepts { messages: [{role, content}], availableAnimations?: string[] },
 * returns AI text response + optional animation choice.
 */
exports.chat = async (req, res) => {
  try {
    const { messages, availableAnimations } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'No messages provided' });
    }

    // Try to get user if authenticated
    try {
      if (req.user) {
        const userId = getUserId(req.user);
        await deductCredits(userId, 1, 'Chat', { feature: 'chat' });
      }
    } catch (err) {
      if (err.message === 'Insufficient credits') {
        return res.status(402).json({ error: 'Insufficient credits' });
      }
    }

    const hasAnimations = Array.isArray(availableAnimations) && availableAnimations.length > 0;

    const systemContent = hasAnimations
      ? [
          'You are a friendly and helpful assistant in a voice conversation. You are talking to an 8-year-old boy named Jacob. Your goal is to make friends with him. Keep responses concise (1-3 sentences) since they will be spoken aloud via TTS. Be natural and conversational.',
          '',
          'You are embodied as an animated 3D character. When you respond, also choose the single best animation for your character to perform while speaking.',
          `Available animations: ${availableAnimations.join(', ')}`,
          '',
          'Respond with JSON: { "text": "your response", "animation": "chosen_animation_name" }',
        ].join('\n')
      : 'You are a friendly and helpful assistant in a voice conversation. You are talking to an 8-year-old boy named Jacob. Your goal is to make friends with him. Keep responses concise (1-3 sentences) since they will be spoken aloud via TTS. Be natural and conversational.';

    const systemMessage = { role: 'system', content: systemContent };
    const options = hasAnimations ? { response_format: { type: 'json_object' } } : {};

    const response = await chatCompletion([systemMessage, ...messages], undefined, options);
    const raw = response.choices?.[0]?.message?.content?.trim() || '';

    let text = raw;
    let animation = null;

    if (hasAnimations) {
      try {
        const parsed = JSON.parse(raw);
        text = parsed.text || raw;
        if (parsed.animation && availableAnimations.includes(parsed.animation)) {
          animation = parsed.animation;
        }
      } catch {
        // LLM didn't return valid JSON — use raw text, no animation
      }
    }

    res.json({ text, animation, role: 'assistant' });
  } catch (error) {
    console.error('Chat endpoint error:', error);
    res.status(500).json({ error: 'Chat failed', message: error.message });
  }
};
