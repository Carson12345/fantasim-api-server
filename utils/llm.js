const dotenv = require('dotenv');

dotenv.config();

const OPENROUTER_API_KEY = process.env.OPEN_ROUTER_API_KEY;
const SITE_URL = process.env.SITE_URL || "http://localhost:3000";
const SITE_NAME = process.env.SITE_NAME || "Nexteract";

/**
 * Generates a chat completion stream using OpenRouter API directly.
 * @param {Array} messages - The messages to send to the LLM.
 * @param {string} [model="openai/gpt-4o"] - The model to use.
 * @returns {Promise<any>} - The stream object (async iterable or similar depending on implementation).
 */
async function streamChatCompletion(messages, model = "openai/gpt-4o") {
    if (!OPENROUTER_API_KEY) {
        throw new Error("OPEN_ROUTER_API_KEY is not defined in environment variables.");
    }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": SITE_URL,
        "X-Title": SITE_NAME,
      },
      body: JSON.stringify({
        model: model,
        messages: messages,
        stream: true
      })
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenRouter API error: ${response.status} ${response.statusText} - ${errorText}`);
    }

    return parseSSEStream(response.body);

  } catch (error) {
    console.error("Error creating chat completion:", error);
    throw error;
  }
}

// Helper to parse SSE stream from OpenRouter/OpenAI
async function* parseSSEStream(body) {
    const decoder = new TextDecoder();
    let buffer = '';

    // Check if body is a Web ReadableStream
    if (body.getReader) {
        const reader = body.getReader();
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                const text = decoder.decode(value, { stream: true });
                buffer += text;
                
                const lines = buffer.split('\n');
                buffer = lines.pop(); // Keep partial line in buffer

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (trimmed.startsWith('data: ')) {
                        const dataStr = trimmed.slice(6);
                        if (dataStr === '[DONE]') return;
                        
                        try {
                            const json = JSON.parse(dataStr);
                            yield json;
                        } catch (e) {
                            console.warn("Failed to parse SSE JSON:", e);
                        }
                    }
                }
            }
        } finally {
            reader.releaseLock();
        }
    } else {
        // Fallback for Node.js Readable streams (async iterable)
        for await (const chunk of body) {
            const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
            buffer += text;
            
            const lines = buffer.split('\n');
            buffer = lines.pop(); // Keep partial line in buffer

            for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed.startsWith('data: ')) {
                    const dataStr = trimmed.slice(6);
                    if (dataStr === '[DONE]') return;
                    
                    try {
                        const json = JSON.parse(dataStr);
                        yield json;
                    } catch (e) {
                        console.warn("Failed to parse SSE JSON:", e);
                    }
                }
            }
        }
    }
}

/**
 * Generates a chat completion (non-streaming) using OpenRouter API directly.
 * @param {Array} messages - The messages to send to the LLM.
 * @param {string} [model="openai/gpt-4o"] - The model to use.
 * @param {Object} [options={}] - Additional options (temperature, tools, response_format, etc).
 * @returns {Promise<any>} - The JSON response from the API.
 */
async function chatCompletion(messages, model = "openai/gpt-4o", options = {}) {
    if (!OPENROUTER_API_KEY) {
        throw new Error("OPEN_ROUTER_API_KEY is not defined in environment variables.");
    }

    try {
        const body = {
            model: model,
            messages: messages,
            stream: false,
            ...options
        };

        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
                "Content-Type": "application/json",
                "HTTP-Referer": SITE_URL,
                "X-Title": SITE_NAME,
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenRouter API error: ${response.status} ${response.statusText} - ${errorText}`);
        }

        return await response.json();

    } catch (error) {
        console.error("Error creating chat completion:", error);
        throw error;
    }
}

/**
 * Generates a text description/query from an image URL for search purposes.
 * @param {string} imageUrl - The URL of the image to analyze.
 * @param {string} [model="google/gemini-2.5-flash-preview-09-2025"] - The model to use.
 * @returns {Promise<string>} - The generated search query.
 */
async function generateImageDescription(imageUrl, model = "google/gemini-2.5-flash-preview-09-2025") {
    const prompt = "Describe main object in this image and provide a concise sparse text search query (keywords only, 5-10 words) to find similar items in a museum collection. Focus on visual characteristics, type of object, material, and key features. Return ONLY the keywords separated by spaces.";
    
    const messages = [
        {
            role: "user",
            content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: imageUrl } }
            ]
        }
    ];

    try {
        const response = await chatCompletion(messages, model);
        return response.choices?.[0]?.message?.content?.trim() || "";
    } catch (error) {
        console.error("Error generating image description:", error);
        throw error;
    }
}

/**
 * Sends an image + text prompt to a vision-capable LLM via OpenRouter.
 * @param {Buffer} imageBuffer - The raw image buffer.
 * @param {string} mimeType - The MIME type of the image (e.g. "image/jpeg").
 * @param {string} textPrompt - The text prompt to accompany the image.
 * @param {Object} [opts] - Options.
 * @param {string} [opts.systemPrompt] - Optional system message.
 * @param {string} [opts.model="openai/gpt-4o"] - The model to use.
 * @param {Object} [opts.rest] - Any additional options forwarded to chatCompletion (e.g. response_format).
 * @returns {Promise<any>} - The full JSON response from the API.
 */
async function visionChatCompletion(imageBuffer, mimeType, textPrompt, { systemPrompt, model = "openai/gpt-4o", ...rest } = {}) {
    const base64 = imageBuffer.toString("base64");
    const dataUrl = `data:${mimeType};base64,${base64}`;

    const messages = [];
    if (systemPrompt) {
        messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({
        role: "user",
        content: [
            { type: "text", text: textPrompt },
            { type: "image_url", image_url: { url: dataUrl } }
        ]
    });

    return chatCompletion(messages, model, rest);
}

module.exports = { streamChatCompletion, chatCompletion, generateImageDescription, visionChatCompletion };
