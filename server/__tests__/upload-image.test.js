const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const sharp = require('sharp');
const { generateToken } = require('../utils/jwt');

const app = express();
app.use('/api/upload-image', require('../routes/uploadImage'));

const auth = () => `Bearer ${generateToken({ id: 'a1', role: 'admin' })}`;
const created = [];
// Briše samo fajlove koje je test sam napravio
afterAll(() => created.forEach((f) => fs.rmSync(path.join(__dirname, '../uploads/images', f), { force: true })));

test('sliku smanjuje na visinu 1080 i sprema kao webp', async () => {
  const png = await sharp({ create: { width: 1500, height: 2160, channels: 3, background: '#123456' } }).png().toBuffer();
  const res = await request(app).post('/api/upload-image').set('Authorization', auth()).attach('image', png, 'a.png');
  expect(res.status).toBe(200);
  created.push(res.body.filename);
  expect(res.body.filename).toMatch(/^img-[0-9a-f-]{36}\.webp$/);
  expect(res.body.path).toBe(`/uploads/images/${res.body.filename}`);
  expect(res.body.dimensions).toEqual({ width: 750, height: 1080 });
  expect(res.body.originalSize).toBe(png.length);
  expect(res.body.finalSize).toBeGreaterThan(0);
});

test('lažna slika → 400 INVALID_FILE_TYPE', async () => {
  const res = await request(app).post('/api/upload-image').set('Authorization', auth())
    .attach('image', Buffer.from('nije slika, samo tekst'), { filename: 'a.png', contentType: 'image/png' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('INVALID_FILE_TYPE');
});
