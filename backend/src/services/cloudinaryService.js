// SERVICE B - external API: Cloudinary (image storage).
//
// DESIGN DECISION: "signed direct upload"
//   The browser uploads the photo STRAIGHT to Cloudinary, using a one-time
//   signature that our API creates with the secret key. The photo never passes
//   through Lambda/API Gateway. Why?
//     - API Gateway + Lambda have small request limits (a few MB) and are billed
//       per millisecond: pushing 5 photos through them is slow and expensive.
//     - Lambda's disk is temporary, so we could not keep the files anyway.
//     - The secret key never leaves the server; without a valid signature,
//       nobody can upload into our Cloudinary account.
//   After uploading, the browser sends us only { url, publicId }. We VERIFY each
//   one with Cloudinary's Admin API (exists? our folder? right format? not too big?)
//   before saving it, because the client can send anything (Lab 3 trust boundary).
const cloudinary = require('cloudinary').v2;
const { AppError, badRequest } = require('../utils/AppError');
const logger = require('../utils/logger');

const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp'];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per photo
const MAX_IMAGES = 5;

let configured = false;
function client() {
  if (!configured) {
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
      throw new AppError(500, 'IMAGE_SERVICE_NOT_CONFIGURED', 'Image uploads are not configured on the server.');
    }
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
  return cloudinary;
}

// Each user uploads into their OWN folder, so one user cannot attach another user's photos.
const folderFor = (userId) => `campus-marketplace/listings/${userId}`;

function createUploadSignature(userId) {
  const cld = client();
  const timestamp = Math.round(Date.now() / 1000); // Cloudinary rejects signatures older than 1 hour
  const paramsToSign = { timestamp, folder: folderFor(userId), allowed_formats: ALLOWED_FORMATS.join(',') };
  const signature = cld.utils.api_sign_request(paramsToSign, process.env.CLOUDINARY_API_SECRET);
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY, // the API KEY is public; the SECRET is not sent
    timestamp,
    folder: paramsToSign.folder,
    allowedFormats: paramsToSign.allowed_formats,
    signature,
    maxBytes: MAX_BYTES,
    maxImages: MAX_IMAGES,
  };
}

// Checks the list of images the client sent. Throws 400/413/415/502.
async function verifyImages(userId, images) {
  if (!Array.isArray(images) || images.length < 1 || images.length > MAX_IMAGES) {
    throw badRequest(`Add between 1 and ${MAX_IMAGES} photos.`, { images: `1 to ${MAX_IMAGES} photos required` });
  }
  const cld = client();
  const folder = `${folderFor(userId)}/`;
  const urlPrefix = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/`;

  const checked = [];
  for (const image of images) {
    if (!image || typeof image.publicId !== 'string' || typeof image.url !== 'string' ||
        !image.publicId.startsWith(folder) || !image.url.startsWith(urlPrefix)) {
      throw badRequest('One of the photos is not a valid upload from this account.', { images: 'invalid image reference' });
    }

    let resource;
    try {
      resource = await cld.api.resource(image.publicId);
    } catch (error) {
      const httpCode = error?.error?.http_code || error?.http_code;
      if (httpCode === 404) throw badRequest('One of the photos was not found. Upload it again.', { images: 'not found' });
      logger.error('CLOUDINARY_UNREACHABLE', { message: error?.error?.message || error.message });
      throw new AppError(502, 'IMAGE_SERVICE_UNAVAILABLE', 'The image service is not reachable. Try again.');
    }

    if (!ALLOWED_FORMATS.includes(resource.format)) {
      await destroyImages([image.publicId]);
      throw new AppError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Photos must be JPG, PNG or WEBP images.');
    }
    if (resource.bytes > MAX_BYTES) {
      await destroyImages([image.publicId]);
      throw new AppError(413, 'IMAGE_TOO_LARGE', 'Each photo must be 5 MB or smaller.');
    }
    checked.push({ url: resource.secure_url, publicId: resource.public_id });
  }
  return checked;
}

// Best effort: a failed delete must not break the user's action, but we log it.
async function destroyImages(publicIds) {
  if (!publicIds.length) return;
  const cld = client();
  await Promise.all(publicIds.map(async (publicId) => {
    try {
      await cld.uploader.destroy(publicId);
    } catch (error) {
      logger.warn('CLOUDINARY_DELETE_FAILED', { publicId, message: error?.error?.message || error.message });
    }
  }));
}

module.exports = { createUploadSignature, verifyImages, destroyImages, MAX_IMAGES };
