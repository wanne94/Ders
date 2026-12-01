const db = require('../test-utils/testDb');
const Lecture = require('../models/Lecture');
const ScrapedLecture = require('../models/ScrapedLecture');
const { backfillDaijaName } = require('../scripts/backfill-daija-name');

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

const mkLecture = (o = {}) => Lecture.create({ image: '/x.webp', date: new Date('2026-01-01'), ...o });
let n = 0;
const mkScraped = (lectureId, daijaName) => ScrapedLecture.create({
  source: 'fb_post', sourceUrl: `https://f/${n++}`, status: 'approved', lectureId, extracted: { daijaName }
});

test('dopunjava samo predavanja bez daije i bez imena, i ponovno pokretanje ne mijenja ništa', async () => {
  const empty = await mkLecture();
  const linked = await mkLecture({ daija: new (require('mongoose').Types.ObjectId)() });
  const named = await mkLecture({ daijaName: 'Ručno uneseno' });
  const blankScrape = await mkLecture();
  await mkScraped(empty._id, ' Jakub Alagić ');
  await mkScraped(linked._id, 'Neko');
  await mkScraped(named._id, 'Neko');
  await mkScraped(blankScrape._id, null);
  await mkScraped(undefined, 'Bez predavanja');
  const before = (await Lecture.findById(empty._id).lean()).updatedAt;

  expect(await backfillDaijaName()).toBe(1);

  const names = await Promise.all([empty, linked, named, blankScrape].map(async (l) => (await Lecture.findById(l._id).lean()).daijaName));
  expect(names).toEqual(['Jakub Alagić', undefined, 'Ručno uneseno', undefined]);
  expect((await Lecture.findById(empty._id).lean()).updatedAt).toEqual(before);
  expect(await backfillDaijaName()).toBe(0);
});
