const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');
const db = require('../test-utils/testDb');
const Lecture = require('../models/Lecture');
const Daija = require('../models/Daija');
const Organization = require('../models/Organization');
const ScrapedLecture = require('../models/ScrapedLecture');
const { generateToken } = require('../utils/jwt');

const app = express();
app.use(express.json());
app.use('/api/scraped-lectures', require('../routes/scrapedLecturesRoutes'));

const token = (role) => `Bearer ${generateToken({ id: 'u1', role })}`;
const api = (method, url) => request(app)[method](`/api/scraped-lectures${url}`).set('Authorization', token('admin'));

let dir;
let org;
let daija;
const mk = (over = {}) => ScrapedLecture.create({
  source: 'fb_post', sourceUrl: `https://www.facebook.com/a/posts/${Math.random()}`,
  organizationId: org._id, matchedDaijaId: daija._id, image: '/uploads/images/img-x.webp', status: 'pending',
  extracted: { title: 'Sabur', date: '2999-01-01', time: '19:00', city: 'Tuzla', address: 'Adresa 1', organizationName: 'Drugi naziv' },
  ...over
});

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ders-img-'));
  process.env.IMAGES_DIR = dir;
  await db.connect();
});
beforeEach(async () => {
  org = await Organization.create({ name: 'Udruženje A ', status: 'approved' });
  daija = await Daija.create({ name: 'Amir Durmić', title: 'prof', status: 'approved' });
});
afterEach(db.clear);
afterAll(async () => { await db.close(); fs.rmSync(dir, { recursive: true, force: true }); delete process.env.IMAGES_DIR; });

test('bez tokena 401, moderator 403 na svim rutama', async () => {
  const { _id } = await mk();
  for (const [method, url] of [['get', ''], ['post', `/${_id}/approve`], ['post', `/${_id}/reject`]]) {
    expect((await request(app)[method](`/api/scraped-lectures${url}`)).status).toBe(401);
    expect((await request(app)[method](`/api/scraped-lectures${url}`).set('Authorization', token('moderator'))).status).toBe(403);
  }
  expect(await Lecture.countDocuments()).toBe(0);
});

test('GET vraća samo traženi status (default pending), s organizacijom i daijom', async () => {
  await mk();
  await mk({ status: 'skipped' });
  const res = await api('get', '');
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(1);
  expect(res.body[0].organizationId.name).toBe('Udruženje A ');
  expect(res.body[0].matchedDaijaId.name).toBe('Amir Durmić');
  expect((await api('get', '?status[$ne]=x')).status).toBe(400);
});

test('approve bez ispravki pravi Lecture iz ekstrakcije', async () => {
  const c = await mk();
  const res = await api('post', `/${c._id}/approve`).send({});
  expect(res.status).toBe(201);
  const lecture = await Lecture.findOne().lean();
  expect(lecture).toMatchObject({
    title: 'Sabur', time: '19:00', city: 'Tuzla', address: 'Adresa 1',
    organization: 'Udruženje A', image: '/uploads/images/img-x.webp'
  });
  expect(String(lecture.daija)).toBe(String(daija._id));
  expect(String(lecture.organizationId)).toBe(String(org._id));
  const saved = await ScrapedLecture.findById(c._id).lean();
  expect(saved.status).toBe('approved');
  expect(String(saved.lectureId)).toBe(String(lecture._id));
});

const vaktija = () => jest.spyOn(global, 'fetch').mockImplementation(async (url) => ({
  ok: true,
  json: async () => (String(url).endsWith('/lokacije') ? ['Tuzla'] : { lokacija: 'Tuzla', vakat: ['5:00', '6:30', '11:40', '14:00', '16:10', '17:40'] })
}));
const afterIsha = { extracted: { title: 'Sabur', date: '2999-01-01', time: '', afterPrayer: 'jacija', city: 'Tuzla' } };

test('termin vezan za namaz: Lecture čuva opis i vrijeme namaza, bez izmišljene satnice', async () => {
  const spy = vaktija();
  const c = await mk(afterIsha);
  expect((await api('post', `/${c._id}/approve`).send({})).status).toBe(201);
  expect(await Lecture.findOne().lean()).toMatchObject({ time: '', timeNote: 'Poslije jacije', prayer: 'jacija', prayerTime: '17:40' });
  spy.mockRestore();
});

test('vaktija nedostupna: odobravanje prolazi, ostaje samo opis', async () => {
  require('../services/prayerTimes').resetCache();
  const spy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
  const c = await mk(afterIsha);
  expect((await api('post', `/${c._id}/approve`).send({})).status).toBe(201);
  const lecture = await Lecture.findOne().lean();
  expect(lecture.timeNote).toBe('Poslije jacije');
  expect(lecture.prayerTime).toBeFalsy();
  spy.mockRestore();
});

test('admin upiše satnicu: opis uz namaz se ne dodaje', async () => {
  const spy = vaktija();
  const c = await mk(afterIsha);
  await api('post', `/${c._id}/approve`).send({ time: '20:00' });
  const lecture = await Lecture.findOne().lean();
  expect(lecture.time).toBe('20:00');
  expect(lecture.timeNote).toBeFalsy();
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
});

test('admin ispravke imaju prednost, prazan string briše vrijednost', async () => {
  const c = await mk();
  await api('post', `/${c._id}/approve`).send({ title: 'Novi', daija: '', organization: 'Ručno', organizationId: '', date: '2999-02-02' });
  const lecture = await Lecture.findOne().lean();
  expect(lecture.title).toBe('Novi');
  expect(lecture.organization).toBe('Ručno');
  expect(lecture.daija).toBeUndefined();
  expect(lecture.organizationId).toBeUndefined();
  expect(lecture.date.toISOString().slice(0, 10)).toBe('2999-02-02');
});

test('bez slike se pravi placeholder poster', async () => {
  const c = await mk({ image: undefined });
  expect((await api('post', `/${c._id}/approve`).send({})).status).toBe(201);
  const lecture = await Lecture.findOne().lean();
  expect(fs.existsSync(path.join(dir, path.basename(lecture.image)))).toBe(true);
});

test.each([
  [{ date: '' }, 'Datum je obavezan.'],
  [{ date: 'sutra' }, 'Neispravan datum.']
])('neispravan datum %j → 400, kandidat ostaje pending', async (body, message) => {
  const c = await mk();
  const res = await api('post', `/${c._id}/approve`).send(body);
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ success: false, message });
  expect(await Lecture.countDocuments()).toBe(0);
  expect((await ScrapedLecture.findById(c._id)).status).toBe('pending');
});

test('kandidat s prošlim datumom se može odobriti', async () => {
  const c = await mk();
  expect((await api('post', `/${c._id}/approve`).send({ date: '2000-01-01' })).status).toBe(201);
  expect((await Lecture.findOne().lean()).date.toISOString().slice(0, 10)).toBe('2000-01-01');
});

test('greška pri spremanju vraća kandidata na pending', async () => {
  const c = await mk();
  const res = await api('post', `/${c._id}/approve`).send({ title: 'x'.repeat(121) });
  expect(res.status).toBe(400);
  expect((await ScrapedLecture.findById(c._id)).status).toBe('pending');
});

test('dvostruko odobravanje pravi samo jedan Lecture', async () => {
  const c = await mk();
  const results = await Promise.all([api('post', `/${c._id}/approve`).send({}), api('post', `/${c._id}/approve`).send({})]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await Lecture.countDocuments()).toBe(1);
});

test('reject: nema Lecture-a i ne može se kasnije odobriti', async () => {
  const c = await mk();
  expect((await api('post', `/${c._id}/reject`)).status).toBe(200);
  expect((await ScrapedLecture.findById(c._id)).status).toBe('rejected');
  expect((await api('post', `/${c._id}/approve`).send({})).status).toBe(409);
  expect(await Lecture.countDocuments()).toBe(0);
});

test('neispravan ID → 400, nepostojeći → 404', async () => {
  expect((await api('post', '/xyz/approve')).status).toBe(400);
  expect((await api('post', '/64b000000000000000000009/reject')).status).toBe(404);
});

describe('ime predavača bez profila', () => {
  const unknown = () => mk({ matchedDaijaId: undefined, extracted: { title: 'Sabur', date: '2999-01-01', city: 'Tuzla', daijaName: 'Jakub Alagić' } });

  test('approve prenosi daijaName iz ekstrakcije', async () => {
    const c = await unknown();
    expect((await api('post', `/${c._id}/approve`).send({})).status).toBe(201);
    expect((await Lecture.findOne().lean()).daijaName).toBe('Jakub Alagić');
  });

  test('admin ispravka imena ima prednost', async () => {
    const c = await unknown();
    await api('post', `/${c._id}/approve`).send({ daijaName: 'Ispravljeno Ime' });
    expect((await Lecture.findOne().lean()).daijaName).toBe('Ispravljeno Ime');
  });

  test('placeholder poster dobija ime predavača bez profila', async () => {
    const c = await unknown();
    await ScrapedLecture.updateOne({ _id: c._id }, { $unset: { image: 1 } });
    const spy = jest.spyOn(Buffer, 'from');
    await api('post', `/${c._id}/approve`).send({});
    const svg = spy.mock.calls.map(([v]) => v).find((v) => typeof v === 'string' && v.startsWith('<svg'));
    spy.mockRestore();
    expect(svg).toContain('Jakub Alagić');
  });
});

test('approve za blokiranog predavača → 400, kandidat ostaje na čekanju', async () => {
  const blocked = await Daija.create({ name: 'Nurudin Bektaš', title: 'dr', status: 'approved', blocked: true });
  const byName = await mk({ matchedDaijaId: undefined, extracted: { title: 'Kitabu Tevhid', date: '2999-01-01', city: 'Tuzla', daijaName: 'Nurudin Bektas' } });
  const byId = await mk({ matchedDaijaId: blocked._id });
  for (const c of [byName, byId]) {
    const res = await api('post', `/${c._id}/approve`).send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Predavač je blokiran');
    expect((await ScrapedLecture.findById(c._id).lean()).status).toBe('pending');
  }
  expect(await Lecture.countDocuments()).toBe(0);
});
