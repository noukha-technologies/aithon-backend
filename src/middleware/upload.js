'use strict';

const multer = require('multer');
const config = require('../config/env');
const httpError = require('../utils/httpError');

const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const BY_EXTENSION = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.heic': 'image/heic', '.heif': 'image/heif', '.pdf': 'application/pdf',
};

// Mobile pickers often send "image/jpg" or "application/octet-stream": trust the extension then.
function normalizeMime(file) {
  const mime = (file.mimetype || '').toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED.test(mime)) return mime;
  const ext = (file.originalname || '').toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
  return BY_EXTENSION[ext] || mime;
}

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    file.mimetype = normalizeMime(file);
    if (ALLOWED.test(file.mimetype)) return cb(null, true);
    return cb(httpError(415, 'Only JPEG, PNG, WEBP, HEIC images or PDF files are accepted'));
  },
}).single('file');

// One file in the multipart field "file". Turns multer errors into clean HTTP errors.
function uploadSingle(req, res, next) {
  parser(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(httpError(413, `File is larger than ${config.maxUploadMb} MB`));
    if (err instanceof multer.MulterError) return next(httpError(400, err.message));
    return next(err);
  });
}

module.exports = uploadSingle;
