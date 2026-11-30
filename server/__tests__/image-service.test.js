const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const { saveOptimizedImage, savePlaceholderPoster, downloadImage } = require('../services/imageService');

let dir;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ders-img-')); process.env.IMAGES_DIR = dir; });
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.IMAGES_DIR; });

test('saveOptimizedImage: webp, bez povećavanja, javna putanja', async () => {
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const out = await saveOptimizedImage(jpg);
  expect(out.path).toBe(`/uploads/images/${out.filename}`);
  const meta = await sharp(path.join(dir, out.filename)).metadata();
  expect([meta.format, meta.width, meta.height]).toEqual(['webp', 400, 300]);
});

test('saveOptimizedImage odbija sadržaj koji nije slika', async () => {
  await expect(saveOptimizedImage(Buffer.from('<html>greška</html>'))).rejects.toThrow('nije validna slika');
});

test('savePlaceholderPoster pravi poster', async () => {
  const out = await savePlaceholderPoster({ title: 'A & B <x>', daijaName: 'Neko Neko', city: 'Tuzla', date: new Date('2026-12-05') });
  const meta = await sharp(path.join(dir, out.filename)).metadata();
  expect([meta.format, meta.width]).toEqual(['webp', 764]);
});

test('downloadImage prihvata samo https', async () => {
  await expect(downloadImage('http://127.0.0.1/x.jpg')).rejects.toThrow('https');
  await expect(downloadImage('file:///etc/passwd')).rejects.toThrow('https');
});
