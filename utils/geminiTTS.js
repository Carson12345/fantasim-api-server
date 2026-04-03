const { GoogleGenAI } = require('@google/genai');
require("dotenv").config();

const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({ apiKey });

/**
 * Generates audio from text using Gemini TTS and returns a Buffer (WAV format).
 * @param {string} text - The text to convert to speech.
 * @param {string} voiceName - The voice name (e.g., 'Zephyr', 'Achird').
 * @returns {Promise<{buffer: Buffer, contentType: string}>} - The audio buffer and content type.
 */
async function generateGeminiAudio(text, voiceName = 'Zephyr') {
  try {
    const config = {
      temperature: 1,
      responseModalities: ['audio'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voiceName,
          }
        }
      },
    };

    const model = 'gemini-2.5-pro-preview-tts';
    const contents = [
      {
        role: 'user',
        parts: [{ text: `Read aloud in a warm and friendly tone: \n${text}` }],
      },
    ];

    const response = await ai.models.generateContentStream({
      model,
      config,
      contents,
    });

    const chunks = [];
    let mimeType = '';

    for await (const chunk of response) {
      if (chunk.candidates && chunk.candidates[0] && chunk.candidates[0].content && chunk.candidates[0].content.parts) {
        const part = chunk.candidates[0].content.parts[0];
        if (part.inlineData) {
          mimeType = part.inlineData.mimeType || mimeType;
          const buffer = Buffer.from(part.inlineData.data || '', 'base64');
          chunks.push(buffer);
        }
      }
    }

    if (chunks.length === 0) {
      throw new Error('No audio generated');
    }

    const totalBuffer = Buffer.concat(chunks);
    let finalBuffer = totalBuffer;
    let contentType = mimeType || 'audio/wav';

    // Convert raw PCM to WAV if needed
    if (!mimeType || mimeType.includes('pcm') || mimeType.includes('wav')) {
      // Default to 24kHz for Gemini TTS if not specified
      const options = parseMimeType(mimeType || 'audio/pcm; rate=24000');
      const wavHeader = createWavHeader(totalBuffer.length, options);
      finalBuffer = Buffer.concat([wavHeader, totalBuffer]);
      contentType = 'audio/wav';
    }

    return { buffer: finalBuffer, contentType };

  } catch (error) {
    console.error('Gemini TTS error:', error);
    throw error;
  }
}

function parseMimeType(mimeType) {
  const [fileType, ...params] = mimeType.split(';').map(s => s.trim());
  const [_, format] = fileType.split('/');

  const options = {
    numChannels: 1,
    sampleRate: 24000,
    bitsPerSample: 16
  };

  if (format && format.startsWith('L')) {
    const bits = parseInt(format.slice(1), 10);
    if (!isNaN(bits)) {
      options.bitsPerSample = bits;
    }
  }

  for (const param of params) {
    const [key, value] = param.split('=').map(s => s.trim());
    if (key === 'rate') {
      options.sampleRate = parseInt(value, 10);
    }
  }

  return options;
}

function createWavHeader(dataLength, options) {
  const {
    numChannels,
    sampleRate,
    bitsPerSample,
  } = options;

  const byteRate = sampleRate * numChannels * bitsPerSample / 8;
  const blockAlign = numChannels * bitsPerSample / 8;
  const buffer = Buffer.alloc(44);

  buffer.write('RIFF', 0);                      // ChunkID
  buffer.writeUInt32LE(36 + dataLength, 4);     // ChunkSize
  buffer.write('WAVE', 8);                      // Format
  buffer.write('fmt ', 12);                     // Subchunk1ID
  buffer.writeUInt32LE(16, 16);                 // Subchunk1Size (PCM)
  buffer.writeUInt16LE(1, 20);                  // AudioFormat (1 = PCM)
  buffer.writeUInt16LE(numChannels, 22);        // NumChannels
  buffer.writeUInt32LE(sampleRate, 24);         // SampleRate
  buffer.writeUInt32LE(byteRate, 28);           // ByteRate
  buffer.writeUInt16LE(blockAlign, 32);         // BlockAlign
  buffer.writeUInt16LE(bitsPerSample, 34);      // BitsPerSample
  buffer.write('data', 36);                     // Subchunk2ID
  buffer.writeUInt32LE(dataLength, 40);         // Subchunk2Size

  return buffer;
}

module.exports = {
  generateGeminiAudio
};
