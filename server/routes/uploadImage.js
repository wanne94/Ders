const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { validateImageMagicBytes, saveOptimizedImage } = require('../services/imageService');
const { authMiddleware } = require('../utils/jwt');
const { isModeratorOrHigher } = require('../middleware/auth');

// Helper function for cleaning up temp files with retry logic (Windows fix)
const cleanupTempFile = async (filePath, maxRetries = 5, delay = 100) => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        console.log('🗑️ Temp file deleted:', filePath);
        return;
      }
      return; // File doesn't exist, nothing to clean up
    } catch (error) {
      if (error.code === 'EBUSY' && i < maxRetries - 1) {
        console.log(`⏳ File busy, retrying in ${delay}ms... (attempt ${i + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2; // Exponential backoff
      } else {
        console.error('❌ Error cleaning up temp file:', error);
        return; // Give up after all retries
      }
    }
  }
};

// In development, we don't store files locally - everything goes to production server
// In production, define upload directory
const isDevelopment = process.env.NODE_ENV === 'development';
const uploadsDir = isDevelopment ? null : path.join(__dirname, '../uploads/images');

console.log('📁 Upload configuration:', {
  environment: process.env.NODE_ENV,
  uploadsDir: uploadsDir,
  localStorageEnabled: !isDevelopment
});

// Only create uploads directory in production
if (!isDevelopment) {
  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
      console.log('✅ Created uploads directory:', uploadsDir);
    }
  } catch (error) {
    console.error('❌ Error creating directories:', error);
  }
}

// Configure multer for handling file uploads
const storage = multer.memoryStorage(); // Use memory storage for processing with Sharp

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Test endpoint
router.get('/test', (req, res) => {
  res.json({
    message: 'Upload endpoint is working',
    environment: process.env.NODE_ENV,
    uploadsDir: uploadsDir,
    uploadsExists: fs.existsSync(uploadsDir),
    timestamp: new Date().toISOString()
  });
});

// Upload endpoint with Sharp optimization
// Protected: requires authentication + moderator/admin role
router.post('/', authMiddleware, isModeratorOrHigher, upload.single('image'), async (req, res) => {
  console.log('🔄 Upload endpoint hit');
  console.log('👤 User:', req.user ? { id: req.user.id, role: req.user.role } : 'No user');
  console.log('📁 Request details:', {
    method: req.method,
    url: req.url,
    environment: process.env.NODE_ENV,
    uploadsDir: uploadsDir,
    headers: {
      'content-type': req.headers['content-type'],
      'content-length': req.headers['content-length']
    },
    file: req.file ? {
      fieldname: req.file.fieldname,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    } : 'No file'
  });

  if (!req.file) {
    console.log('❌ No file uploaded');
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  // Validate magic bytes - ensure file content matches an image format
  const magicValidation = validateImageMagicBytes(req.file.buffer);
  if (!magicValidation.valid) {
    console.log('❌ Invalid file magic bytes - not a valid image');
    return res.status(400).json({
      success: false,
      message: 'Fajl nije validna slika. Molimo uploadajte JPG, PNG, GIF ili WebP.',
      error: 'INVALID_FILE_TYPE'
    });
  }
  console.log('✅ Magic bytes validation passed:', magicValidation.format);

  // In development mode, reject local uploads and inform to use production server
  if (isDevelopment) {
    console.log('⚠️ Development mode: Local uploads disabled. Use production server.');
    return res.status(400).json({
      success: false,
      message: 'Development mode: Please upload images directly to production server (https://ders.ba)',
      suggestion: 'Use the uploadService.js utility which automatically uploads to production'
    });
  }

  try {
    const originalSize = req.file.size;

    console.log('🔄 Starting Sharp optimization...');

    // Get metadata from buffer
    const metadata = await sharp(req.file.buffer).metadata();
    
    console.log('📊 Original image metadata:', {
      width: metadata.width,
      height: metadata.height,
      format: metadata.format,
      size: originalSize
    });

    const saved = await saveOptimizedImage(req.file.buffer);
    const finalFileName = saved.filename;
    const finalSize = saved.size;
    const finalMetadata = { width: saved.width, height: saved.height };

    // Calculate compression ratio
    const compressionRatio = ((originalSize - finalSize) / originalSize * 100).toFixed(2);

    console.log('✅ Image optimization completed:', {
      originalSize: originalSize,
      finalSize: finalSize,
      compressionRatio: `${compressionRatio}%`,
      finalDimensions: {
        width: finalMetadata.width,
        height: finalMetadata.height
      },
      savedTo: saved.filePath
    });

    // Return path in format expected by frontend
    // This will be served by Express server in both environments
    const returnPath = saved.path; // Unified path for both environments
    console.log('🔗 Returning path:', returnPath);

    // Return optimized info
    res.json({
      success: true,
      path: returnPath, // Frontend expects this format
      filename: finalFileName,
      originalSize: originalSize,
      finalSize: finalSize,
      compressionRatio: `${compressionRatio}%`,
      dimensions: {
        width: finalMetadata.width,
        height: finalMetadata.height
      }
    });

  } catch (error) {
    console.error('❌ Sharp optimization error:', error);
    
    res.status(500).json({
      success: false,
      message: 'Greška pri obradi slike',
      error: 'PROCESSING_ERROR',
      details: error.message
    });
  }
});

// Error handling middleware
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'Slika je prevelika. Maksimalna veličina je 5MB.',
        error: 'FILE_TOO_LARGE'
      });
    }
    return res.status(400).json({
      success: false,
      message: `Upload error: ${error.message}`,
      error: 'UPLOAD_ERROR'
    });
  }

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
      error: 'GENERAL_ERROR'
    });
  }

  next();
});

module.exports = router;