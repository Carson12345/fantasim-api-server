const { fal } = require("@fal-ai/client");
const dotenv = require("dotenv");

dotenv.config();

fal.config({ credentials: process.env.FAL_KEY });

/**
 * Generate an image from a text prompt using fal.
 * @param {string} prompt - The image generation prompt.
 * @param {Object} [options] - Additional options.
 * @param {string} [options.model="fal-ai/flux-2"] - The fal model to use.
 * @returns {Promise<{images: Array<{url: string, width: number, height: number}>}>}
 */
async function generateImage(prompt, { model = "fal-ai/gpt-image-1.5", ...rest } = {}) {
  let result = null;
  try {
    result = await fal.subscribe(model, {
      input: { quality: "low", image_size: "1536x1024",  prompt, ...rest },
      logs: true,
      onQueueUpdate: (update) => {
        if (update.status === "IN_PROGRESS") {
          update.logs?.map((log) => log.message).forEach(console.log);
        }
      },
    });
  } catch (errorFirstTime) {
    console.error("error with first model", errorFirstTime);
    result = await fal.subscribe("fal-ai/qwen-image", {
      input: { prompt, ...rest },
      logs: true,
      onQueueUpdate: (update) => {
        if (update.status === "IN_PROGRESS") {
          update.logs?.map((log) => log.message).forEach(console.log);
        }
      },
    });
  }
  return result.data;
}

/**
 * Transform an existing image using image-to-image with a text prompt.
 * @param {string} imageUrl - URL of the source image (must be publicly accessible or fal storage URL).
 * @param {string} prompt - The editing/transformation prompt.
 * @param {Object} [options] - Additional options.
 * @param {string} [options.model="fal-ai/flux/dev/image-to-image"] - The fal model to use.
 * @param {number} [options.strength=0.65] - How much to deviate from the source (0.0–1.0).
 * @param {number} [options.num_images=1] - Number of images to generate.
 * @returns {Promise<{images: Array<{url: string, width: number, height: number}>}>}
 */
async function imageToImage(imageUrl, prompt, { model = "fal-ai/flux/dev/image-to-image", strength = 0.65, num_images = 1, ...rest } = {}) {
  const result = await fal.subscribe(model, {
    input: { image_url: imageUrl, prompt, strength, num_images, ...rest },
  });
  return result.data;
}

/**
 * Upload a buffer to fal's temporary storage and return a public URL.
 * @param {Buffer} buffer - The file buffer to upload.
 * @param {string} [contentType="image/png"] - MIME type of the file.
 * @returns {Promise<string>} - The public fal storage URL.
 */
async function uploadToFalStorage(buffer, contentType = "image/png") {
  const blob = new Blob([buffer], { type: contentType });
  const url = await fal.storage.upload(blob);
  return url;
}

/**
 * Edit an image using one or more reference images and a text prompt.
 * The model interprets the prompt and applies edits to the provided image(s).
 *
 * @param {string[]} imageUrls - Public URLs of the reference/source image(s).
 * @param {string} prompt      - What to change or add in the image.
 * @param {Object} [options]   - Additional options.
 * @param {string} [options.model="fal-ai/flux-2-pro/edit"] - The fal edit model.
 * @returns {Promise<{images: Array<{url: string, width: number, height: number}>}>}
 */
async function editImage(imageUrls, prompt, { model = "fal-ai/flux-2-pro/edit", ...rest } = {}) {
  const result = await fal.subscribe(model, {
    input: { image_urls: imageUrls, prompt, ...rest },
    logs: true,
    onQueueUpdate: (update) => {
      if (update.status === "IN_PROGRESS") {
        update.logs?.map((log) => log.message).forEach(console.log);
      }
    },
  });
  return result.data;
}

/**
 * Generate a video from an image using Kling image-to-video.
 * @param {string} imageUrl - Public URL of the source image.
 * @param {string} prompt - Animation prompt describing the desired motion.
 * @param {Object} [options] - Additional options.
 * @param {string} [options.model="fal-ai/kling-video/v2.5-turbo/pro/image-to-video"] - The fal model.
 * @returns {Promise<{video: {url: string}}>}
 */
async function imageToVideo(imageUrl, prompt, { model = "fal-ai/kling-video/v2.5-turbo/pro/image-to-video", ...rest } = {}) {
  const result = await fal.subscribe(model, {
    input: { image_url: imageUrl, prompt, ...rest },
    logs: true,
    onQueueUpdate: (update) => {
      if (update.status === "IN_PROGRESS") {
        update.logs?.map((log) => log.message).forEach(console.log);
      }
    },
  });
  return result.data;
}

module.exports = { generateImage, imageToImage, editImage, uploadToFalStorage, imageToVideo };
