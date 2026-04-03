const { ElevenLabsClient } = require("@elevenlabs/elevenlabs-js");
require("dotenv").config();

const elevenlabs = new ElevenLabsClient({
  apiKey: process.env.ELEVENLABS_API_KEY,
});

/**
 * Generates audio stream from text using ElevenLabs.
 * @param {string} text - The text to convert to speech.
 * @param {string} gender - The gender to use for voice selection ('male' or 'female').
 * @param {object} options - Optional settings override.
 * @returns {Promise<ReadableStream>} - The audio stream.
 */
const generateAudioStream = async (text, gender, options = {}) => {
  try {
    const defaultSettings = {
      stability: 0,
      similarityBoost: 0,
      useSpeakerBoost: true,
      speed: 1.0,
    };

    const voiceSettings = { ...defaultSettings, ...(options.voiceSettings || {}) };

    const voiceId = gender === 'male' ? "TX3LPaxmHKxFdv7VOQHJ" : "FGY2WhTYpPnrIDTdsKH5";

    const audioStream = await elevenlabs.textToSpeech.convert(voiceId, {
      modelId: 'eleven_multilingual_v2',
      text,
      outputFormat: 'mp3_44100_128',
      voiceSettings,
      ...options
    });

    return audioStream;
  } catch (error) {
    console.error('ElevenLabs generation error:', error);
    throw error;
  }
};

/**
 * Generates audio from text using ElevenLabs and returns a Buffer.
 * @param {string} text - The text to convert to speech.
 * @param {string} gender - The gender to use for voice selection.
 * @returns {Promise<Buffer>} - The audio buffer (MP3).
 */
const generateAudioBuffer = async (text, gender) => {
  try {
    const audioStream = await generateAudioStream(text, gender, {
       voiceSettings: {
        stability: 0.5,
        similarityBoost: 0.75,
        useSpeakerBoost: true
      }
    });

    const chunks = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (error) {
    console.error('ElevenLabs generation error:', error);
    throw error;
  }
};

/**
 * Transcribes audio buffer using ElevenLabs Scribe v2.
 * @param {Buffer} audioBuffer - The audio file buffer.
 * @param {string} mimeType - The MIME type (e.g., 'audio/webm').
 * @returns {Promise<string>} - The transcribed text.
 */
const transcribeAudioEL = async (audioBuffer, mimeType) => {
  try {
    const ext = mimeType.includes("webm") ? "webm"
      : mimeType.includes("wav") ? "wav"
      : mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a"
      : mimeType.includes("ogg") ? "ogg"
      : "mp3";

    const file = new File([audioBuffer], `audio.${ext}`, { type: mimeType });

    const result = await elevenlabs.speechToText.convert({
      file,
      modelId: "scribe_v2",
    });

    return result.text || "";
  } catch (error) {
    console.error("ElevenLabs transcription error:", error);
    throw new Error(`Failed to transcribe audio: ${error.message}`);
  }
};

module.exports = {
  elevenlabs,
  generateAudioBuffer,
  generateAudioStream,
  transcribeAudioEL,
};
