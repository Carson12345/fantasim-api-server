const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { default: axios } = require('axios');
const { v4: uuidv4 } = require('uuid');
const { uploadBuffer, CLOUDFRONT_DOMAIN } = require('./s3');

/**
 * Downloads a file from a URL to a temporary path
 * @param {string} url 
 * @param {string} destPath 
 */
async function downloadFile(url, destPath) {
  const response = await axios({
    method: 'GET',
    url: url,
    responseType: 'stream'
  });

  const writer = fs.createWriteStream(destPath);
  response.data.pipe(writer);

  return new Promise((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

/**
 * Converts a video file to GIF
 * @param {string} inputPath 
 * @param {string} outputPath 
 */
async function convertToGif(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions([
        "-vf",
        "scale=320:-1:flags=lanczos,fps=10",
        "-gifflags",
        "+transdiff", // Optimize for transparency/size
        "-y"
      ])
      .on("end", () => resolve(outputPath))
      .on("error", (err) => reject(err))
      .save(outputPath);
  });
}

/**
 * Converts a cloud video URL to a cloud GIF URL
 * Downloads video -> converts to GIF -> uploads to S3 -> returns new URL
 * 
 * @param {string} videoUrl - The URL of the video
 * @param {string} [customKey] - Optional S3 key for the output. If not provided, generates one.
 * @returns {Promise<string>} - The URL of the uploaded GIF
 */
async function videoUrlToGifUrl(videoUrl, customKey) {
  const tempId = uuidv4();
  const tempDir = os.tmpdir();
  const tempVideoPath = path.join(tempDir, `${tempId}.mp4`);
  const tempGifPath = path.join(tempDir, `${tempId}.gif`);

  try {
    // 1. Download video
    console.log(`Downloading video from ${videoUrl}...`);
    await downloadFile(videoUrl, tempVideoPath);

    // 2. Convert to GIF
    console.log(`Converting video to GIF...`);
    await convertToGif(tempVideoPath, tempGifPath);

    // 3. Read GIF buffer
    const gifBuffer = await fs.promises.readFile(tempGifPath);

    // 4. Upload to S3
    const finalKey = customKey || `gifs/${tempId}.gif`;
    console.log(`Uploading GIF to S3 key: ${finalKey}...`);
    await uploadBuffer(gifBuffer, finalKey, 'image/gif');

    // 5. Construct public URL
    const publicUrl = `https://${CLOUDFRONT_DOMAIN}/${finalKey}`;
    return publicUrl;

  } catch (error) {
    console.error('Error converting video to GIF:', error);
    throw error;
  } finally {
    // 6. Cleanup
    try {
      if (fs.existsSync(tempVideoPath)) fs.unlinkSync(tempVideoPath);
      if (fs.existsSync(tempGifPath)) fs.unlinkSync(tempGifPath);
    } catch (cleanupError) {
      console.error('Error cleaning up temp files:', cleanupError);
    }
  }
}

module.exports = {
  videoUrlToGifUrl
};
