const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { recordEvent } = require('../services/securityMonitor');
const ApiError = require('../utils/ApiError');

const uploadDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a']);
const ALL_ALLOWED_EXTENSIONS = new Set([...ALLOWED_IMAGE_EXTENSIONS, ...ALLOWED_AUDIO_EXTENSIONS]);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/m4a',
  'audio/mp4',
  'audio/x-m4a',
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALL_ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
    // Strictly random UUID filename prevents path traversal
    cb(null, `${uuidv4()}${safeExt}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALL_ALLOWED_EXTENSIONS.has(ext)) {
    return cb(new ApiError(400, `Unsupported file type: ${ext}. Allowed: ${[...ALL_ALLOWED_EXTENSIONS].join(', ')}`), false);
  }

  // Reject dangerous SVG or executable mimetypes immediately
  if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
    return cb(new ApiError(400, `Unsupported MIME type: ${file.mimetype}`), false);
  }

  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max limit
});

/**
 * Validates file signature (magic bytes) to ensure file content actually matches extension
 */
function validateFileSignature(file, req = null) {
  if (!file || !file.path) return true;

  const ext = path.extname(file.filename || file.originalname || '').toLowerCase();
  let buffer;
  try {
    const fd = fs.openSync(file.path, 'r');
    buffer = Buffer.alloc(16);
    fs.readSync(fd, buffer, 0, 16, 0);
    fs.closeSync(fd);
  } catch (err) {
    throw new ApiError(400, 'Unable to read uploaded file for validation');
  }

  let isValid = false;

  if (ext === '.jpg' || ext === '.jpeg') {
    // JPEG magic bytes: FF D8 FF
    isValid = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  } else if (ext === '.png') {
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    isValid =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
  } else if (ext === '.webp') {
    // WEBP magic bytes: RIFF....WEBP
    const riff = buffer.toString('ascii', 0, 4);
    const webp = buffer.toString('ascii', 8, 12);
    isValid = riff === 'RIFF' && webp === 'WEBP';
  } else if (ext === '.mp3') {
    // MP3: ID3 or frame sync
    const id3 = buffer.toString('ascii', 0, 3);
    const sync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
    isValid = id3 === 'ID3' || sync;
  } else if (ext === '.wav') {
    // WAV: RIFF....WAVE
    const riff = buffer.toString('ascii', 0, 4);
    const wave = buffer.toString('ascii', 8, 12);
    isValid = riff === 'RIFF' && wave === 'WAVE';
  } else if (ext === '.ogg') {
    // OGG: OggS
    isValid = buffer.toString('ascii', 0, 4) === 'OggS';
  } else if (ext === '.m4a') {
    // M4A: ....ftyp
    isValid = buffer.toString('ascii', 4, 8) === 'ftyp';
  }

  if (!isValid) {
    // Secure cleanup of rejected file
    try {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    } catch (_unlinkErr) {}

    // Record security event in SAM
    if (req) {
      recordEvent({
        eventType: 'UNSAFE_UPLOAD',
        ipAddress: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers['user-agent'],
        userId: req.user?.id || null,
        route: req.originalUrl || req.url,
        method: req.method,
        customSeverity: 'HIGH',
        metadata: {
          reason: 'INVALID_FILE_SIGNATURE_MAGIC_BYTES_MISMATCH',
          declaredExtension: ext,
          originalName: file.originalname,
          fileSize: file.size,
        },
      }).catch(() => {});
    }

    throw new ApiError(400, `Invalid file content: file signature does not match declared ${ext} extension`);
  }

  return true;
}

module.exports = upload;
module.exports.validateFileSignature = validateFileSignature;
module.exports.ALLOWED_IMAGE_EXTENSIONS = ALLOWED_IMAGE_EXTENSIONS;
module.exports.ALLOWED_AUDIO_EXTENSIONS = ALLOWED_AUDIO_EXTENSIONS;
