'use strict';

const multer = require('multer');
const config = require('../config/env');
const httpError = require('../utils/httpError');

const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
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
