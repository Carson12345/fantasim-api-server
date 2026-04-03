const axios = require('axios');
require("dotenv").config();

/**
 * Generates audio from text using Minimax TTS and returns a Buffer.
 * @param {string} text - The text to convert to speech.
 * @param {string} gender - The gender to use for voice selection ('male' or 'female').
 * @param {string} locale - The locale to use for language boost.
 * @returns {Promise<{buffer: Buffer, contentType: string}>} - The audio buffer and content type.
 */
async function generateMinimaxAudio(text, gender, locale) {
  try {
    const apiKey = process.env.MINIMAX_API_KEY;
    if (!apiKey) {
      throw new Error('MINIMAX_API_KEY is not defined');
    }

    // Determine voice ID based on gender
    let voiceId = 'Arrogant_Miss'; // Default female
    if (gender === 'male') {
        voiceId = 'Chinese (Mandarin)_Radio_Host';
    }

    // Determine language boost based on locale
    let languageBoost = "auto";
    if (locale === 'zh-TW') {
        languageBoost = "Chinese";
    } else if (locale === 'zh-HK') {
        languageBoost = "Chinese,Yue";
    }

    console.log(`Using Minimax TTS for locale: ${locale}, gender: ${gender}, voiceId: ${voiceId}, languageBoost: ${languageBoost}`);

    const response = await axios.post(
      'https://api.minimax.io/v1/t2a_v2',
      {
        model: "speech-2.6-turbo",
        text: text,
        stream: false,
        voice_setting: {
          voice_id: voiceId,
          speed: 1,
          vol: 1,
          pitch: 0
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: "mp3",
          channel: 1
        },
        language_boost: languageBoost,
        output_format: "hex" // The example says hex, but typically we want raw bytes. Let's assume hex per example.
      },
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        // responseType: 'json' // Axios defaults to JSON, which is what we expect if output_format is hex in a JSON field
      }
    );

    const data = response.data;
    
    if (data.base_resp && data.base_resp.status_code !== 0) {
      throw new Error(`Minimax API error: ${data.base_resp.status_msg}`);
    }

    if (!data.data || !data.data.audio) {
       throw new Error('No audio data received from Minimax');
    }

    // Convert hex string to buffer
    const hexString = data.data.audio;
    const buffer = Buffer.from(hexString, 'hex');

    return { buffer, contentType: 'audio/mpeg' };

  } catch (error) {
    console.error('Minimax TTS error:', error);
    // Log more details if it's an axios error
    if (error.response) {
       console.error('Minimax response data:', error.response.data);
    }
    throw error;
  }
}

module.exports = {
  generateMinimaxAudio
};
