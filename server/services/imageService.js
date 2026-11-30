// Spremanje i optimizacija slika (dijele ga upload ruta, scraper i odobravanje kandidata).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const sharp = require('sharp');
const { titleTspans } = require('../scripts/lib/poster-title');

const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;

// IMAGES_DIR postoji samo da testovi ne pišu u pravi uploads folder
const imagesDir = () => process.env.IMAGES_DIR || path.join(__dirname, '../uploads/images');

// Magic bytes signatures for common image formats
const IMAGE_SIGNATURES = {
  jpeg: [
    [0xFF, 0xD8, 0xFF, 0xE0],
    [0xFF, 0xD8, 0xFF, 0xE1],
    [0xFF, 0xD8, 0xFF, 0xE2],
    [0xFF, 0xD8, 0xFF, 0xE8],
    [0xFF, 0xD8, 0xFF, 0xDB]
  ],
  png: [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]],
  gif: [[0x47, 0x49, 0x46, 0x38, 0x37, 0x61], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
  webp: [[0x52, 0x49, 0x46, 0x46]], // RIFF header (WebP starts with RIFF)
  bmp: [[0x42, 0x4D]]
};

// Validate file magic bytes
const validateImageMagicBytes = (buffer) => {
  if (buffer && buffer.length >= 8) {
    for (const [format, signatures] of Object.entries(IMAGE_SIGNATURES)) {
      if (signatures.some((signature) => signature.every((byte, i) => buffer[i] === byte))) {
        return { valid: true, format };
      }
    }
  }
  return { valid: false, format: null };
};

// Generate secure random filename
const generateSecureFilename = () => `img-${crypto.randomUUID()}.webp`;

const writeWebp = async (pipeline) => {
  const dir = imagesDir();
  fs.mkdirSync(dir, { recursive: true });
  const filename = generateSecureFilename();
  const filePath = path.join(dir, filename);
  const { size, width, height } = await pipeline.webp({ quality: 85, effort: 6 }).toFile(filePath);
  return { path: `/uploads/images/${filename}`, filename, filePath, size, width, height };
};

// Max visina 1080, bez povećavanja, webp q85
async function saveOptimizedImage(buffer) {
  if (!validateImageMagicBytes(buffer).valid) throw new Error('Fajl nije validna slika.');
  return writeWebp(sharp(buffer).resize({ height: 1080, withoutEnlargement: true }));
}

// FB/IG URL-ovi ističu, pa se slika skida odmah pri scrapeu
async function downloadImage(url) {
  if (!/^https:\/\//i.test(String(url))) throw new Error('Slika se skida samo preko https');
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 30000,
    maxContentLength: MAX_DOWNLOAD_BYTES,
    maxRedirects: 3
  });
  const buffer = Buffer.from(response.data);
  if (!validateImageMagicBytes(buffer).valid) throw new Error('Preuzeti sadržaj nije slika');
  return buffer;
}

// Placeholder poster za predavanje bez plakata
async function savePlaceholderPoster({ title, daijaName, city, date }) {
  const dateText = date.toLocaleDateString('bs-Latn-BA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const line = (text, cy, fontSize) => titleTspans(text, { cy, maxLines: 1, fontSize, minFont: 28, weight: 400 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1131">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f766e"/><stop offset="1" stop-color="#134e4a"/></linearGradient></defs>
  <rect width="800" height="1131" fill="url(#g)"/>
  <rect x="60" y="60" width="680" height="1011" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="3"/>
  <text x="400" y="200" font-family="sans-serif" font-size="36" fill="#fff" opacity="0.8" text-anchor="middle" letter-spacing="8">PREDAVANJE</text>
  ${titleTspans(title || 'Predavanje')}
  ${daijaName ? line(daijaName, 720, 44) : ''}
  ${line(dateText, 900, 40)}
  ${city ? line(city, 960, 40) : ''}
</svg>`;
  return writeWebp(sharp(Buffer.from(svg)).resize({ height: 1080 }));
}

module.exports = { imagesDir, validateImageMagicBytes, saveOptimizedImage, downloadImage, savePlaceholderPoster };
