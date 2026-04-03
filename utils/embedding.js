const dotenv = require('dotenv');

dotenv.config();

const OPENROUTER_API_KEY = process.env.OPEN_ROUTER_API_KEY;
const SITE_URL = process.env.SITE_URL || "http://localhost:3000";
const SITE_NAME = process.env.SITE_NAME || "Nexteract";

/**
 * Generates an embedding for the given text using OpenRouter API directly.
 * @param {string} text - The text to generate an embedding for.
 * @param {string} [model="qwen/qwen3-embedding-8b"] - The model to use.
 * @returns {Promise<number[]>} - The embedding vector.
 */
async function getEmbedding(text, model = "qwen/qwen3-embedding-8b") {
  if (!text) {
    throw new Error("Text is required for embedding generation.");
  }

  if (!OPENROUTER_API_KEY) {
    throw new Error("OPEN_ROUTER_API_KEY is not defined in environment variables.");
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/embeddings", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": SITE_URL,
        "X-Title": SITE_NAME,
      },
      body: JSON.stringify({
        model: model,
        input: text,
        encoding_format: "float"
      })
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenRouter API error: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const data = await response.json();

    if (data.data && data.data.length > 0) {
      return data.data[0].embedding;
    } else {
      throw new Error("No embedding data returned from OpenRouter.");
    }
  } catch (error) {
    console.error("Error generating embedding:", error);
    throw error;
  }
}

module.exports = { getEmbedding };
