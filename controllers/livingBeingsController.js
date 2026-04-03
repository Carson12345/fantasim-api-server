const { v4: uuidv4 } = require('uuid');
const { chatCompletion } = require('../utils/llm');
const { generateImage, editImage } = require('../utils/fal');
const { uploadBuffer, saveToS3, CLOUDFRONT_DOMAIN } = require('../utils/s3');
const { resizeForVision } = require('../utils/image');
const { getUserId } = require('../utils/auth-helpers');
const { deductCredits } = require('../utils/credits');

const S3_PREFIX = 'files_output/living-beings';

const CHARACTER_SYSTEM_PROMPT = [
  'You are a whimsical character designer who specialises in bringing everyday objects to life.',
  'You will be shown a photo. Identify the main object or subject, then imagine it as a cute, expressive digital character.',
  'Always respond with valid JSON only — no markdown fences, no extra text.',
].join(' ');

const PLACEMENT_SYSTEM_PROMPT = [
  'You are an AR scene compositor who places illustrated characters into real-world photos.',
  'You will receive two images: first the environment photo, then the character illustration.',
  'Identify flat surfaces in the environment and craft an image-editing prompt that places the character naturally in the scene.',
  'Always respond with valid JSON only — no markdown fences, no extra text.',
].join(' ');

function extractLLMContent(llmResponse) {
  if (llmResponse.error) {
    throw new Error(`OpenRouter error: ${JSON.stringify(llmResponse.error)}`);
  }

  const choice = llmResponse.choices?.[0];
  if (!choice) {
    console.error('LLM full response:', JSON.stringify(llmResponse, null, 2));
    throw new Error('LLM returned no choices');
  }

  if (choice.message?.refusal) {
    throw new Error(`LLM refused: ${choice.message.refusal}`);
  }

  const raw = choice.message?.content?.trim();
  if (!raw) {
    console.error('LLM choice object:', JSON.stringify(choice, null, 2));
    throw new Error('LLM returned empty content');
  }

  return JSON.parse(raw);
}

/**
 * POST /api/experiments/generate-character
 * Accepts an image upload, analyses it with a vision LLM, then generates a character design via fal.
 * Persists the character image to S3.
 */
exports.generateCharacter = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const userId = getUserId(req.user);
    // Deduct 10 credits for Character Generation
    await deductCredits(userId, 10, 'Generate Character', { feature: 'living_beings' });

    const vision = await resizeForVision(req.file.buffer);
    const base64 = vision.buffer.toString('base64');
    const dataUrl = `data:${vision.mimeType};base64,${base64}`;

    const messages = [
      { role: 'system', content: CHARACTER_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: [
              'Look at this photo carefully and identify the main object or subject.',
              '',
              'Now imagine: if this object came to life as a cute, friendly digital character, what would it look like?',
              '',
              'Provide:',
              '1. What the main object/subject is',
              '2. A creative name for the character',
              "3. The character's personality traits and quirks (inspired by the object's form and function)",
              '4. A detailed image-generation prompt for a clean character illustration — a cute anthropomorphic version of the object as a cartoon character with expressive features, simple design, full body, centered, on a clean white background',
              '',
              'Respond ONLY with valid JSON:',
              '{ "mainObject": "...", "characterName": "...", "personality": "...", "imagePrompt": "..." }',
            ].join('\n'),
          },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ];

    const llmResponse = await chatCompletion(messages, 'openai/gpt-4o', {
      response_format: { type: 'json_object' },
    });
    const analysis = extractLLMContent(llmResponse);

    const falResult = await generateImage(analysis.imagePrompt, { image_size: 'square_hd' });
    const tempUrl = falResult.images?.[0]?.url;
    if (!tempUrl) throw new Error('Image generation returned no images');

    const key = `${S3_PREFIX}/characters/${uuidv4()}.png`;
    const characterImageUrl = await saveToS3(tempUrl, key);

    res.json({
      mainObject: analysis.mainObject,
      characterName: analysis.characterName,
      personality: analysis.personality,
      imagePrompt: analysis.imagePrompt,
      characterImageUrl,
    });
  } catch (error) {
    console.error('Generate character error:', error);
    if (error.message === 'Insufficient credits') {
      return res.status(402).json({ error: 'Insufficient credits' });
    }
    res.status(500).json({ error: 'Character generation failed', message: error.message });
  }
};

/**
 * POST /api/experiments/place-character
 * Accepts environment photo + character info, sends both images to LLM to craft
 * an edit prompt, then uses fal flux-2-pro/edit to composite the character.
 */
exports.placeCharacter = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No environment image provided' });
    }

    const { characterDescription, characterImageUrl } = req.body;
    if (!characterDescription) {
      return res.status(400).json({ error: 'characterDescription is required' });
    }

    const userId = getUserId(req.user);
    // Deduct 10 credits for Placing Character
    await deductCredits(userId, 10, 'Place Character', { feature: 'living_beings' });

    const envVision = await resizeForVision(req.file.buffer);
    const envBase64 = envVision.buffer.toString('base64');
    const envDataUrl = `data:${envVision.mimeType};base64,${envBase64}`;

    const imageContent = [
      { type: 'image_url', image_url: { url: envDataUrl } },
    ];
    if (characterImageUrl) {
      imageContent.push({ type: 'image_url', image_url: { url: characterImageUrl } });
    }

    const messages = [
      { role: 'system', content: PLACEMENT_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: [
              'Image 1 is the environment photo.' + (characterImageUrl ? ' Image 2 is the character illustration.' : ''),
              `Character description: ${characterDescription}`,
              '',
              'Please:',
              '1. List all flat surfaces visible in the environment where a small character could stand or sit',
              '2. Choose the single best surface for placing the character',
              '3. Describe a fun, natural action the character would be doing on that surface',
              '4. Write a detailed image-editing prompt that instructs an AI image editor to place the character on the chosen surface doing the described action. Describe the character\'s full visual appearance in the prompt. The prompt should preserve the original photo and only add the character.',
              '',
              'Respond ONLY with valid JSON:',
              '{ "surfaces": ["..."], "chosenSurface": "...", "characterAction": "...", "editPrompt": "..." }',
            ].join('\n'),
          },
          ...imageContent,
        ],
      },
    ];

    const llmResponse = await chatCompletion(messages, 'openai/gpt-4o', {
      response_format: { type: 'json_object' },
    });
    const analysis = extractLLMContent(llmResponse);

    // Upload environment image to S3 so fal can access it
    const id = uuidv4();
    const envKey = `${S3_PREFIX}/environments/${id}.jpg`;
    await uploadBuffer(req.file.buffer, envKey, req.file.mimetype);
    const envUrl = `https://${CLOUDFRONT_DOMAIN}/${envKey}`;

    // Build reference image list: environment is primary, character image as second reference
    const editImageUrls = [envUrl];
    if (characterImageUrl) {
      editImageUrls.push(characterImageUrl);
    }

    const falResult = await editImage(editImageUrls, analysis.editPrompt);
    const tempUrl = falResult.images?.[0]?.url;
    if (!tempUrl) throw new Error('Image editing returned no images');

    const compositeKey = `${S3_PREFIX}/composites/${id}.png`;
    const editedImageUrl = await saveToS3(tempUrl, compositeKey);

    res.json({
      surfaces: analysis.surfaces,
      chosenSurface: analysis.chosenSurface,
      characterAction: analysis.characterAction,
      editPrompt: analysis.editPrompt,
      editedImageUrl,
    });
  } catch (error) {
    console.error('Place character error:', error);
    if (error.message === 'Insufficient credits') {
      return res.status(402).json({ error: 'Insufficient credits' });
    }
    res.status(500).json({ error: 'Character placement failed', message: error.message });
  }
};
