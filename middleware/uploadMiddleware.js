const path = require('path');
const fs = require('fs');
const multer = require('multer');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const reportsDir = path.join(__dirname, '../uploads/reports');
if (!fs.existsSync(reportsDir)) {
  fs.mkdirSync(reportsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, reportsDir);
  },
  filename: (req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase() || '.pdf';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `report-${req.user?._id || 'anon'}-${uniqueSuffix}${safeExt}`);
  },
});

const pdfFileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === 'application/pdf';
  const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';
  if (isPdfMime && isPdfExt) {
    return cb(null, true);
  }
  return cb(new AppError('Only PDF files (.pdf) are allowed for medical report uploads.', 400), false);
};

const uploadReportPdf = multer({
  storage,
  fileFilter: pdfFileFilter,
  limits: {
    fileSize: env.maxFileSizeBytes,
  },
});

module.exports = { uploadReportPdf };
