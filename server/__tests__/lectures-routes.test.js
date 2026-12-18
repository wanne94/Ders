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
    expect(ok.status).toBe(200);
    expect(String((await Lecture.findById(lec._id).lean()).organizationId)).toBe(id);

    const bad = await request(app).put(`/api/lectures/${lec._id}`).set('Authorization', adminToken())
      .send({ organizationId: 'smeće' });
    expect(bad.body.lecture.organizationId).toBeNull();
  });

  test('bez tokena → 401', async () => {
    const res = await request(app).post('/api/lectures').send({ date: future() });
    expect(res.status).toBe(401);
  });
});

describe('POST validacija datuma', () => {
  const post = (body) => request(app).post('/api/lectures').set('Authorization', adminToken()).send({ image: '/x.webp', ...body });

  test('bez datuma → 400 s porukom', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Datum je obavezan.' });
  });

  test('prošli datum je dozvoljen', async () => {
    const res = await post({ title: 'Prošlo', date: '2000-01-01' });
    expect(res.status).toBe(201);
    expect(res.body.lecture.date.slice(0, 10)).toBe('2000-01-01');
  });
});

describe('PUT i vrijeme namaza', () => {
  const noted = () => mkLecture({ city: 'Tuzla', timeNote: 'Poslije jacije', prayer: 'jacija', prayerTime: '17:40' });
  const put = (id, body) => request(app).put(`/api/lectures/${id}`).set('Authorization', adminToken()).send(body);
  let spy;
  beforeEach(() => {
    require('../services/prayerTimes').resetCache();
    spy = jest.spyOn(global, 'fetch').mockImplementation(async (url) => ({
      ok: true,
      json: async () => (String(url).endsWith('/lokacije') ? ['Zenica'] : { lokacija: 'Zenica', vakat: ['5:00', '6:30', '11:40', '14:00', '16:10', '19:15'] })
    }));
  });
  afterEach(() => spy.mockRestore());

  test('promjena grada ili datuma osvježava vrijeme namaza', async () => {
    const { _id } = await noted();
    const res = await put(_id, { city: 'Zenica', date: '2999-03-15' });
    expect(res.status).toBe(200);
    expect(res.body.lecture.prayerTime).toBe('19:15');
  });

  test('nepoznat novi grad briše staro vrijeme umjesto da ga zadrži', async () => {
    const { _id } = await noted();
    const res = await put(_id, { city: 'Beč' });
    expect(res.body.lecture.prayerTime).toBe('');
    expect(res.body.lecture.timeNote).toBe('Poslije jacije');
  });

  test('izmjena drugih polja ne zove vaktiju', async () => {
    const { _id } = await noted();
    await put(_id, { title: 'Novi naslov' });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('predavač bez profila (daijaName)', () => {
  const future = () => new Date(Date.now() + 7 * 864e5).toISOString();
  const post = (body) => request(app).post('/api/lectures').set('Authorization', adminToken())
    .send({ title: 't', image: '/x.webp', date: future(), ...body });
  const put = (id, body) => request(app).put(`/api/lectures/${id}`).set('Authorization', adminToken()).send(body);

  test('POST sprema daijaName i vraćaju ga /:id i /public', async () => {
    const { body } = await post({ daijaName: ' Jakub Alagić ' });
    expect((await request(app).get(`/api/lectures/${body.lecture._id}`)).body.daijaName).toBe('Jakub Alagić');
    expect((await request(app).get('/api/lectures/public')).body[0].daijaName).toBe('Jakub Alagić');
  });

  test('POST i PUT prihvataju speaker kao alias', async () => {
    const { body } = await post({ speaker: 'Jakub Alagić' });
    expect(body.lecture.daijaName).toBe('Jakub Alagić');
    expect((await put(body.lecture._id, { speaker: 'Drugi' })).body.lecture.daijaName).toBe('Drugi');
  });

  test('PUT: prazan speaker iz forme ne briše ime, prazan daijaName briše', async () => {
    const { _id } = await mkLecture({ daijaName: 'Jakub Alagić' });
    expect((await put(_id, { speaker: '', title: 'x' })).body.lecture.daijaName).toBe('Jakub Alagić');
    expect((await put(_id, { daijaName: '' })).body.lecture.daijaName).toBe('');
  });

  test('PUT s popunjenim objektima (izmjena iz mobilne aplikacije) čuva veze', async () => {
    const d = await mkDaija('Prvi');
    const org = await Organization.create({ name: 'Udruženje A' });
    const { _id } = await mkLecture({ daija: d._id, organizationId: org._id });
    const full = (await request(app).get(`/api/lectures/${_id}`)).body;

    expect((await put(_id, full)).status).toBe(200);
    const saved = await Lecture.findById(_id).lean();
    expect(String(saved.daija)).toBe(String(d._id));
    expect(String(saved.organizationId)).toBe(String(org._id));
  });
});

describe('GET rute vraćaju organizaciju za link', () => {
  test('organizationId je popunjen s name i slug na svim GET rutama', async () => {
    const d = await mkDaija('Prvi');
    const org = await Organization.create({ name: 'Udruženje A' });
    const { _id } = await mkLecture({ daija: d._id, organizationId: org._id });

    for (const url of ['/public', '/latest', `/daija/${d._id}`, `/organization/${org._id}`, `/${_id}`]) {
      const { body } = await request(app).get(`/api/lectures${url}`);
      const lecture = Array.isArray(body) ? body[0] : body;
      expect({ url, org: lecture.organizationId }).toMatchObject({ url, org: { _id: String(org._id), name: 'Udruženje A' } });
    }
  });
});

describe('odgovor na PUT', () => {
  test('vraća popunjene veze, da prikaz nakon izmjene ne izgubi predavača', async () => {
    const d = await mkDaija('Prvi');
    const org = await Organization.create({ name: 'Udruženje A' });
    const { _id } = await mkLecture({ daija: d._id, organizationId: org._id });

    const res = await request(app).put(`/api/lectures/${_id}`).set('Authorization', adminToken()).send({ title: 'novi' });
    expect(res.body.lecture.daija).toMatchObject({ name: 'Prvi', title: 'dr' });
    expect(res.body.lecture.organizationId).toMatchObject({ name: 'Udruženje A' });
  });
});

describe('blokiran predavač', () => {
  const future = () => new Date(Date.now() + 7 * 864e5).toISOString();
  const titles = async (url) => (await request(app).get(url)).body.map((l) => l.title).sort();
  let blocked;
  let org;
  let hidden;
  beforeEach(async () => {
    blocked = await Daija.create({ name: 'Nurudin Bektaš', title: 'dr', status: 'approved', blocked: true });
    const other = await mkDaija('Drugi');
    org = await Organization.create({ name: 'Udruženje A' });
    hidden = await mkLecture({ title: 'skriveno', daija: blocked._id, organizationId: org._id });
    await mkLecture({ title: 'vidljivo', daija: other._id, organizationId: org._id });
    await mkLecture({ title: 'bez-predavača', organizationId: org._id });
  });

  test('njegovih predavanja nema ni na jednoj javnoj listi', async () => {
    const visible = ['bez-predavača', 'vidljivo'];
    expect(await titles('/api/lectures/public')).toEqual(visible);
    expect(await titles('/api/lectures/latest')).toEqual(visible);
    expect(await titles(`/api/lectures/organization/${org._id}`)).toEqual(visible);
    expect(await titles(`/api/lectures/daija/${blocked._id}`)).toEqual([]);
  });

  test('/:id vraća 404, a nakon skidanja blokade sve se vraća', async () => {
    expect((await request(app).get(`/api/lectures/${hidden._id}`)).status).toBe(404);
    await Daija.updateOne({ _id: blocked._id }, { blocked: false });
    expect((await request(app).get(`/api/lectures/${hidden._id}`)).status).toBe(200);
    expect(await titles('/api/lectures/public')).toHaveLength(3);
  });

  test('POST i PUT odbijaju blokiranog po ID-u i po imenu', async () => {
    const post = (body) => request(app).post('/api/lectures').set('Authorization', adminToken())
      .send({ title: 't', image: '/x.webp', date: future(), ...body });
    for (const body of [{ daija: String(blocked._id) }, { daijaName: 'dr. Nurudin Bektas' }, { speaker: 'Nurudin Bektaš' }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ success: false, message: 'Predavač je blokiran' });
    }
    expect(await Lecture.countDocuments()).toBe(3);

    const free = await mkLecture({ title: 'slobodno' });
    const put = (body) => request(app).put(`/api/lectures/${free._id}`).set('Authorization', adminToken()).send(body);
    expect((await put({ daija: String(blocked._id) })).status).toBe(400);
    expect((await put({ daijaName: 'Nurudin Bektaš' })).status).toBe(400);
    expect((await Lecture.findById(free._id).lean()).daija).toBeUndefined();
    expect((await put({ title: 'novo' })).status).toBe(200);
  });
});

describe('više predavača', () => {
  const put = (id, body) => request(app).put(`/api/lectures/${id}`).set('Authorization', adminToken()).send(body);
  const future = () => new Date(Date.now() + 7 * 864e5).toISOString();
  const post = (body) => request(app).post('/api/lectures').set('Authorization', adminToken())
    .send({ title: 't', image: '/x.webp', date: future(), ...body });

  test('POST: prvi iz daijaIds je glavni, gosti bez profila se čuvaju', async () => {
    const [a, b] = [await mkDaija('Prvi'), await mkDaija('Drugi')];
    const res = await post({ daijaIds: [String(a._id), String(b._id), String(a._id)], customSpeakers: ['Armin Jahić', ' '] });
    expect(res.status).toBe(201);
    const saved = await Lecture.findById(res.body.lecture._id).lean();
    expect(String(saved.daija)).toBe(String(a._id));
    expect(saved.daijaIds.map(String)).toEqual([String(a._id), String(b._id)]);
    expect(saved.customSpeakers).toEqual(['Armin Jahić']);
  });

  test('predavanje se vidi kod svakog predavača i vraća popunjene profile', async () => {
    const [a, b] = [await mkDaija('Prvi'), await mkDaija('Drugi')];
    await mkLecture({ title: 'zajedničko', daija: a._id, daijaIds: [a._id, b._id] });
    const { body } = await request(app).get(`/api/lectures/daija/${b._id}`);
    expect(body.map((l) => l.title)).toEqual(['zajedničko']);
    expect(body[0].daijaIds.map((d) => d.name)).toEqual(['Prvi', 'Drugi']);
  });

  test('PUT: nova lista mijenja glavnog; prazna lista uz daija ga ne briše', async () => {
    const [a, b] = [await mkDaija('Prvi'), await mkDaija('Drugi')];
    const { _id } = await mkLecture({ daija: a._id });
    await put(_id, { daijaIds: [String(b._id), String(a._id)] });
    expect(String((await Lecture.findById(_id).lean()).daija)).toBe(String(b._id));
    await put(_id, { daija: { _id: String(b._id) }, daijaIds: [] });
    expect((await Lecture.findById(_id).lean()).daijaIds.map(String)).toEqual([String(b._id)]);
  });

  test('blokiran gost u daijaIds skriva predavanje i odbija unos', async () => {
    const a = await mkDaija('Prvi');
    const blocked = await Daija.create({ name: 'Nurudin Bektaš', title: 'dr', status: 'approved', blocked: true });
    await mkLecture({ title: 'skriveno', daija: a._id, daijaIds: [a._id, blocked._id] });
    expect((await request(app).get('/api/lectures/public')).body).toEqual([]);
    expect((await post({ daijaIds: [String(a._id), String(blocked._id)] })).status).toBe(400);
  });
});
