const multer = require("multer");
const path = require("path");

// Use memory storage for Buffer uploading to Cloudinary
const storage = multer.memoryStorage();

// Allowed MIME types
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo"
];

// Allowed file extensions
const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".mp4",
  ".webm",
  ".mov",
  ".avi",
]);

function hasValidMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) return true;
  // GIF: GIF87a / GIF89a
  if (buffer.subarray(0, 6).toString("ascii").startsWith("GIF8")) return true;
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) return true;
  // AVI: RIFF....AVI 
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "AVI "
  ) return true;
  // MP4 / MOV / AVIF: ....ftyp
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return true;
  // WEBM / Matroska: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) return true;
  return false;
}

function validateFileMagicBytes(req, res, next) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) files.push(...req.files);
  else if (req.files && typeof req.files === "object") {
    for (const group of Object.values(req.files)) {
      if (Array.isArray(group)) files.push(...group);
    }
  }

  for (const file of files) {
    if (!hasValidMagicBytes(file.buffer)) {
      return res.status(400).json({
        success: false,
        message: "Uploaded file content does not match an allowed image or video format.",
      });
    }
  }
  return next();
}

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (ALLOWED_MIME_TYPES.includes(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    const error = new Error(`Unsupported file type or extension: ${file.mimetype}. Allowed types: JPEG, PNG, WEBP, GIF, AVIF, MP4, WEBM, MOV.`);
    error.status = 400;
    cb(error, false);
  }
};

const maxFileSizeMB = parseInt(process.env.MAX_UPLOAD_SIZE_MB || "50", 10);

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: maxFileSizeMB * 1024 * 1024, // max limit in bytes
  },
});

module.exports = {
  upload,
  validateFileMagicBytes,
  hasValidMagicBytes,
};
