const { GoogleGenAI } = require('@google/genai');

const apiKey = process.env.GEMINI_API_KEY;
const genAI = new GoogleGenAI({ apiKey });

/**
 * Transcribes audio buffer using Google Gemini 2.5 Flash model.
 * @param {Buffer} audioBuffer - The audio file buffer.
 * @param {string} mimeType - The MIME type of the audio file (e.g., 'audio/mp3').
 * @returns {Promise<string>} - The transcribed text.
 */
exports.transcribeAudio = async (audioBuffer, mimeType) => {
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    const result = await model.generateContent([
      {
        inlineData: {
          mimeType: mimeType,
          data: audioBuffer.toString("base64")
        }
      },
      { text: "Transcribe this audio file verbatim. Output only the transcription text. Do not add any commentary or markdown." }
    ]);

    const response = await result.response;
    return response.text();
  } catch (error) {
    console.error("Transcription error:", error);
    throw new Error(`Failed to transcribe audio: ${error.message}`);
  }
};
