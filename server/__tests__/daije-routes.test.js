const express = require('express');
const request = require('supertest');
const db = require('../test-utils/testDb');
const Daija = require('../models/Daija');
const Lecture = require('../models/Lecture');

const app = express();
app.use(express.json());
app.use('/api/daije', require('../routes/daijeRoutes'));

const DAY = 864e5;
let daija;

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

beforeEach(async () => {
  daija = await Daija.create({ name: 'Test Daija', title: 'dr', status: 'approved' });
  const base = { daija: daija._id, image: '/x.webp' };
  const future = new Date(Date.now() + 10 * DAY);
  const past = new Date(Date.now() - 10 * DAY);
  // Mimo strict šeme (Lecture nema status/isCancelled) — kao stvarni podaci iz wayback importa
  await Lecture.collection.insertMany([
    { ...base, title: 'approved-future', status: 'approved', date: future },
    { ...base, title: 'bez-statusa-future', date: future },
    { ...base, title: 'pending-future', status: 'pending', date: future },
    { ...base, title: 'otkazan-future', status: 'approved', isCancelled: true, date: future },
    { ...base, title: 'approved-past', status: 'approved', date: past },
  ]);
});

describe('lectureCount', () => {
  test.each(['/api/daije/public'])('%s broji approved + bez statusa, ne pending ni otkazane', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].lectureCount).toBe(3); // approved-future, bez-statusa-future, approved-past
  });
});

describe('GET /api/daije/with-active-lectures', () => {
  test('samo budući, approved ili bez statusa, ne otkazani', async () => {
    const res = await request(app).get('/api/daije/with-active-lectures');
    expect(res.status).toBe(200);
    const titles = res.body[0].lectures.map((l) => l.title).sort();
    expect(titles).toEqual(['approved-future', 'bez-statusa-future']);
  });
});

describe('blokiran predavač', () => {
  let blocked;
  beforeEach(async () => {
    blocked = await Daija.create({ name: 'Nurudin Bektaš', title: 'dr', status: 'approved', biography: 'tevhid', blocked: true });
    await Lecture.create({ daija: blocked._id, image: '/x.webp', title: 'skriveno', date: new Date(Date.now() + DAY) });
    await Daija.ensureIndexes();
  });

  test.each(['/api/daije', '/api/daije/public', '/api/daije/with-active-lectures'])('%s ga ne vraća', async (url) => {
    const res = await request(app).get(url);
    expect(res.body.map((d) => d.name)).toEqual(['Test Daija']);
  });

  test('pretraga ga ne nalazi, a /:id vraća 404 dok je blokiran', async () => {
    expect((await request(app).get('/api/daije/search?q=Bektaš')).body).toEqual([]);
    expect((await request(app).get(`/api/daije/${blocked._id}`)).status).toBe(404);
    await Daija.updateOne({ _id: blocked._id }, { blocked: false });
    expect((await request(app).get(`/api/daije/${blocked._id}`)).body.name).toBe('Nurudin Bektaš');
    expect((await request(app).get('/api/daije/search?q=Bektaš')).body).toHaveLength(1);
  });
});
