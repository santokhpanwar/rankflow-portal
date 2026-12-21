const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const UPLOAD_ROOT = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
const MAX_FILE_BYTES = 45 * 1024 * 1024;

const ALLOWED_TYPES = {
  '.jpg': { folder: 'images', mimes: ['image/jpeg'] },
  '.jpeg': { folder: 'images', mimes: ['image/jpeg'] },
  '.png': { folder: 'images', mimes: ['image/png'] },
  '.webp': { folder: 'images', mimes: ['image/webp'] },
  '.gif': { folder: 'images', mimes: ['image/gif'] },
  '.pdf': { folder: 'pdfs', mimes: ['application/pdf'] },
  '.ppt': { folder: 'ppts', mimes: ['application/vnd.ms-powerpoint', 'application/octet-stream'] },
  '.pptx': { folder: 'ppts', mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/octet-stream', 'application/zip'] }
};

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const spec = ALLOWED_TYPES[ext];
    if (!spec) return cb(new Error('Unsupported file type.'));
    const targetDir = path.join(UPLOAD_ROOT, spec.folder);
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const baseName = path.basename(file.originalname || 'asset', ext).toLowerCase().replace(/[^a-z0-9-_]+/g, '-').slice(0, 40) || 'asset';
    const token = crypto.randomBytes(6).toString('hex');
    cb(null, `${Date.now()}-${baseName}-${token}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const spec = ALLOWED_TYPES[ext];
    if (!spec) return cb(new Error('Unsupported file extension.'));
    if (!spec.mimes.includes(file.mimetype)) return cb(new Error(`MIME mismatch for ${ext}.`));
    cb(null, true);
  },
  limits: { fileSize: MAX_FILE_BYTES }
});

router.post('/', requireAuth, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large. Max size is 45 MB.' });
    }
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const folder = ALLOWED_TYPES[ext]?.folder || 'misc';
    const relativePath = `/uploads/${folder}/${req.file.filename}`;
    const publicBase = (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');

    res.status(201).json({
      asset_type: folder.slice(0, -1),
      filename: req.file.filename,
      original_name: req.file.originalname,
      size_bytes: req.file.size,
      path: relativePath,
      url: publicBase ? `${publicBase}${relativePath}` : relativePath
    });
  });
});

module.exports = router;
