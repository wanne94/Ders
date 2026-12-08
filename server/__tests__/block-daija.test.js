const db = require('../test-utils/testDb');
const Lecture = require('../models/Lecture');
const Daija = require('../models/Daija');
const ScrapedLecture = require('../models/ScrapedLecture');
const { blockDaija, withoutBlocked, isBlockedLecturer } = require('../services/blockedDaije');

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

const mkLecture = (o = {}) => Lecture.create({ image: '/x.webp', date: new Date('2026-01-01'), ...o });
const visible = async () => (await Lecture.find(await withoutBlocked({})).lean()).map((l) => l.title).sort();

let daija;
beforeEach(async () => {
  daija = await Daija.create({ name: 'Nurudin Bektaš', title: 'dr', status: 'approved' });
  const other = await Daija.create({ name: 'Amir Durmić', title: 'prof', status: 'approved' });
  await mkLecture({ title: 'po-id', daija: daija._id });
  await mkLecture({ title: 'po-imenu', daijaName: 'dr. Nurudin Bektas' });
  await mkLecture({ title: 'tuđe', daija: other._id });
  await mkLecture({ title: 'tuđe-ime', daijaName: 'Nurudin Hodžić' });
  await ScrapedLecture.create({ source: 'fb_post', sourceUrl: 'https://f/1', status: 'pending', extracted: { daijaName: 'Nurudin Bektaš' } });
  await ScrapedLecture.create({ source: 'fb_post', sourceUrl: 'https://f/2', status: 'pending', extracted: { daijaName: 'Amir Durmić' } });
});

test('bez potvrde samo izvještava i ništa ne mijenja', async () => {
  const report = await blockDaija('Nurudin Bektas');
  expect(report).toMatchObject({ applied: false, lectures: 1, pending: 1 });
  expect(report.daija.name).toBe('Nurudin Bektaš');
  expect(report.nameOnly.map((l) => l.title)).toEqual(['po-imenu']);
  expect((await Daija.findById(daija._id).lean()).blocked).toBe(false);
  expect(await visible()).toHaveLength(4);
});

test('s potvrdom blokira i povezuje predavanja koja imaju samo ime; ništa se ne briše', async () => {
  const before = (await Lecture.findOne({ title: 'po-imenu' }).lean()).updatedAt;
  expect((await blockDaija(String(daija._id), { confirm: true })).applied).toBe(true);

  expect(await visible()).toEqual(['tuđe', 'tuđe-ime']);
  expect(await Lecture.countDocuments()).toBe(4);
  const linked = await Lecture.findOne({ title: 'po-imenu' }).lean();
  expect(String(linked.daija)).toBe(String(daija._id));
  expect(linked.updatedAt).toEqual(before);
  expect(await isBlockedLecturer({ daijaName: 'Nurudin Bektaš' })).toBe(true);
  expect(await isBlockedLecturer({ daija: daija._id })).toBe(true);
  expect(await isBlockedLecturer({ daijaName: 'Amir Durmić' })).toBe(false);
});

test('unblock vraća vidljivost', async () => {
  await blockDaija('Nurudin Bektaš', { confirm: true });
  await blockDaija('Nurudin Bektaš', { confirm: true, unblock: true });
  expect(await visible()).toHaveLength(4);
  expect(await isBlockedLecturer({ daijaName: 'Nurudin Bektaš' })).toBe(false);
});

test('nepoznat ili dvosmislen predavač zaustavlja skriptu', async () => {
  await expect(blockDaija('Nepostojeći Čovjek', { confirm: true })).rejects.toThrow('nije pronađen');
  await Daija.create({ name: 'Nurudin Bektas', title: 'mr', status: 'pending' });
  await expect(blockDaija('Nurudin Bektaš', { confirm: true })).rejects.toThrow('Više profila');
  expect(await Daija.countDocuments({ blocked: true })).toBe(0);
});
