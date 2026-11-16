const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const db = require('../test-utils/testDb');
const Lecture = require('../models/Lecture');
const Daija = require('../models/Daija');
const Organization = require('../models/Organization');
const { generateToken } = require('../utils/jwt');

const app = express();
app.use(express.json());
app.use('/api/lectures', require('../routes/lecturesRoutes'));

const adminToken = () => `Bearer ${generateToken({ id: 'a1', role: 'admin' })}`;
const mkDaija = (name) => Daija.create({ name, title: 'dr', status: 'approved' });
const mkLecture = (o) => Lecture.create({ image: '/x.webp', date: new Date('2026-01-01'), ...o });

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

describe('GET /api/lectures/daija/:id', () => {
  test('neispravan ID → 400', async () => {
    const res = await request(app).get('/api/lectures/daija/nije-id');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('vraća samo dersove tog daije, date desc, daija populated', async () => {
    const d1 = await mkDaija('Prvi');
    const d2 = await mkDaija('Drugi');
    await mkLecture({ title: 'stari', daija: d1._id, date: new Date('2025-01-01') });
    await mkLecture({ title: 'novi', daija: d1._id, date: new Date('2026-05-01') });
    await mkLecture({ title: 'tuđi', daija: d2._id });

    const res = await request(app).get(`/api/lectures/daija/${d1._id}`);
    expect(res.status).toBe(200);
    expect(res.body.map((l) => l.title)).toEqual(['novi', 'stari']);
    expect(res.body[0].daija).toMatchObject({ name: 'Prvi', title: 'dr' });
  });
});

describe('GET /api/lectures/organization/:id', () => {
  test('neispravan ID → 400', async () => {
    const res = await request(app).get('/api/lectures/organization/xyz');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('nepostojeća organizacija → []', async () => {
    const res = await request(app).get(`/api/lectures/organization/${new mongoose.Types.ObjectId()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('poklapa po organizationId ILI po nazivu (trim), ne vraća tuđe', async () => {
    const org = await Organization.create({ name: 'Udruženje A' });
    await mkLecture({ title: 'po-id', organizationId: org._id });
    await mkLecture({ title: 'po-nazivu', organization: '  Udruženje A  ' }); // trim u šemi
    await mkLecture({ title: 'tuđe', organization: 'Udruženje B' });

    const res = await request(app).get(`/api/lectures/organization/${org._id}`);
    expect(res.status).toBe(200);
    expect(res.body.map((l) => l.title).sort()).toEqual(['po-id', 'po-nazivu']);
  });

  // Dokumentuje nalaz: organizationsRoutes broji lectureCount samo po organizationId,
  // pa je broj na kartici manji od broja dersova na profilu kad ima dersova samo po nazivu.
  test('dokumentacija: ders samo po nazivu nema organizationId', async () => {
    const org = await Organization.create({ name: 'Udruženje A' });
    await mkLecture({ title: 'samo-naziv', organization: 'Udruženje A' });
    const byId = await Lecture.countDocuments({ organizationId: org._id });
    const res = await request(app).get(`/api/lectures/organization/${org._id}`);
    expect(byId).toBe(0);
    expect(res.body).toHaveLength(1);
  });
});

describe('organizationId pri POST i PUT', () => {
  const future = () => new Date(Date.now() + 7 * 864e5).toISOString();

  test('POST: validan ID se sprema, nevalidan → undefined', async () => {
    const id = new mongoose.Types.ObjectId().toString();
    const ok = await request(app).post('/api/lectures').set('Authorization', adminToken())
      .send({ title: 't', image: '/x.webp', date: future(), organizationId: id });
    expect(ok.status).toBe(201);
    expect(ok.body.lecture.organizationId).toBe(id);

    const bad = await request(app).post('/api/lectures').set('Authorization', adminToken())
      .send({ title: 't', image: '/x.webp', date: future(), organizationId: 'smeće' });
    expect(bad.status).toBe(201);
    expect(bad.body.lecture.organizationId).toBeUndefined();
  });

  test('PUT: validan ID se sprema, nevalidan → null', async () => {
    const lec = await mkLecture({ title: 'p' });
    const id = new mongoose.Types.ObjectId().toString();
    const ok = await request(app).put(`/api/lectures/${lec._id}`).set('Authorization', adminToken())
      .send({ organizationId: id });
    expect(ok.body.lecture.organizationId).toBe(id);

    const bad = await request(app).put(`/api/lectures/${lec._id}`).set('Authorization', adminToken())
      .send({ organizationId: 'smeće' });
    expect(bad.body.lecture.organizationId).toBeNull();
  });

  test('bez tokena → 401', async () => {
    const res = await request(app).post('/api/lectures').send({ date: future() });
    expect(res.status).toBe(401);
  });
});
