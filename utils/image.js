const sharp = require('sharp');

/**
 * Resize an image buffer so the longest side is at most `maxDim` pixels.
 * Returns a JPEG buffer (good balance of quality and size for LLM vision input).
 * If already small enough, re-encodes without upscaling.
 *
 * @param {Buffer} buffer - The raw image buffer.
 * @param {number} [maxDim=1024] - Maximum pixels on the longest side.
 * @returns {Promise<{ buffer: Buffer, mimeType: string }>}
 */
async function resizeForVision(buffer, maxDim = 1024) {
  const resized = await sharp(buffer)
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return { buffer: resized, mimeType: 'image/jpeg' };
}

/**
 * Generate a binary mask image from an image buffer and a region defined as 0–1 percentages.
 * Produces a PNG with a black background and a white rectangle at the specified region.
 *
 * @param {Buffer} imageBuffer - The source image buffer (used to read dimensions).
 * @param {{ x: number, y: number, width: number, height: number }} region
 *   Normalised 0–1 coordinates for the mask rectangle.
 * @returns {Promise<Buffer>} PNG buffer of the mask.
 */
async function generateMask(imageBuffer, region) {
  const { width, height } = await sharp(imageBuffer).metadata();

  const mx = Math.max(0, Math.round(width * region.x));
  const my = Math.max(0, Math.round(height * region.y));
  const mw = Math.min(width - mx, Math.round(width * region.width));
  const mh = Math.min(height - my, Math.round(height * region.height));

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="${mx}" y="${my}" width="${mw}" height="${mh}" fill="white"/>
  </svg>`;

  return sharp({
    create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite([{ input: Buffer.from(svg) }])
    .png()
    .toBuffer();
}

module.exports = { generateMask, resizeForVision };
