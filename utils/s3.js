const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { default: axios } = require('axios');

const CLOUDFRONT_DOMAIN = process.env.CLOUDFRONT_DOMAIN || 'cdn.docentta.ai';

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  ...((process.env.AWS_S3_ACCESS_KEY_ID && process.env.AWS_S3_ACCESS_KEY_SECRET)
    ? {
        credentials: {
          accessKeyId: process.env.AWS_S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_S3_ACCESS_KEY_SECRET,
        },
      }
    : {})
});

/**
 * Generates a presigned URL for uploading an object to S3
 * @param {string} key - The S3 key for the object
 * @param {string} contentType - The MIME type of the file
 * @param {number} expiresIn - Expiration time in seconds (default: 600)
 * @returns {Promise<{uploadUrl: string, publicUrl: string, key: string}>}
 */
async function generateUploadUrl(key, contentType, expiresIn = 600) {
  const cmd = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
    ContentType: contentType,
    ChecksumAlgorithm: undefined,
  });

  // Explicitly remove checksum headers from signing if they are being added automatically
  const uploadUrl = await getSignedUrl(s3, cmd, { 
    expiresIn,
    signableHeaders: new Set(['host', 'content-type']), // Only sign essential headers
  });
  const publicUrl = `https://${CLOUDFRONT_DOMAIN}/${key}`;

  return {
    uploadUrl,
    publicUrl,
    key,
  };
}

/**
 * Uploads a buffer to S3
 * @param {Buffer} buffer - File buffer
 * @param {string} key - The S3 key for the object
 * @param {string} contentType - The MIME type of the file
 * @returns {Promise<void>}
 */
async function uploadBuffer(buffer, key, contentType) {
  const cmd = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  });

  await s3.send(cmd);
}

/**
 * Saves a file from a URL to S3
 * @param {string} url - The URL to download the file from
 * @param {string} key - The S3 key to save the file to
 * @returns {Promise<string>} - The public URL of the saved file
 */
async function saveToS3(url, key) {
    try {
        const response = await axios.get(url, { responseType: 'arraybuffer' });
        const buffer = Buffer.from(response.data);
        const contentType = response.headers['content-type'] || 'application/octet-stream';
        await uploadBuffer(buffer, key, contentType);
        return `https://${CLOUDFRONT_DOMAIN}/${key}`;
    } catch (error) {
        console.error(`Failed to save ${url} to S3:`, error);
        throw error;
    }
}

module.exports = {
  s3,
  generateUploadUrl,
  uploadBuffer,
  saveToS3,
  CLOUDFRONT_DOMAIN
};
