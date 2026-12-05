'use strict';

const mongoose = require('mongoose');

// Files are kept in MongoDB GridFS, so no extra cloud credentials are needed.
const BUCKET = 'records';

function bucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
}

function saveFile(buffer, { filename, mime, metadata = {} }) {
  return new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(filename || 'upload', { metadata: { ...metadata, mime } });
    stream.once('error', reject);
    stream.once('finish', () => resolve(stream.id));
    stream.end(buffer);
  });
}

async function readFile(id) {
  const chunks = [];
  for await (const chunk of bucket().openDownloadStream(new mongoose.Types.ObjectId(String(id)))) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function openStream(id) {
  return bucket().openDownloadStream(new mongoose.Types.ObjectId(String(id)));
}

async function deleteFile(id) {
  try {
    await bucket().delete(new mongoose.Types.ObjectId(String(id)));
  } catch (err) {
    if (!/FileNotFound/i.test(err.message)) throw err;
  }
}

// Pipes a stored file to an HTTP response.
function sendFile(res, doc, next) {
  res.setHeader('Content-Type', doc.file.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.file.name || 'record')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  openStream(doc.file.gridfsId)
    .on('error', (err) => next(err))
    .pipe(res);
}

module.exports = { saveFile, readFile, openStream, deleteFile, sendFile };
