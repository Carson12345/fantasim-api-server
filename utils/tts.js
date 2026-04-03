const { generateMinimaxAudio } = require('./minimax');
const { generateAudioBuffer, generateAudioStream } = require('./elevenlabs');

/**
 * Generates audio buffer using Minimax TTS.
 * @param {string} text - The text to convert to speech.
 * @param {string} gender - The gender to use for voice selection.
 * @param {string} locale - The locale to use for language boost.
 * @returns {Promise<Buffer>} - The audio buffer.
 */
const generateSmartAudioBuffer = async (text, gender, locale) => {
    const { buffer } = await generateMinimaxAudio(text, gender, locale);
    return buffer;
};

module.exports = {
    generateSmartAudioBuffer,
    generateAudioStream,
    generateMinimaxAudio,
};
