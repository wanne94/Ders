const db = require('../test-utils/testDb');
const ScrapedLecture = require('../models/ScrapedLecture');
const { processItem } = require('../services/scraper/processItem');

const daije = [{ _id: '64b000000000000000000001', name: 'Amir Durmić' }];
const extracted = {
  isLecture: true, confidence: 0.9, title: 'Sabur', daijaName: 'dr. Amir Durmic', date: '2999-01-01', time: '19:00',
  city: 'Tuzla', address: '', organizationName: '', recurring: false, notes: ''
};
const item = {
  source: 'fb_post', sourceUrl: 'https://www.facebook.com/a/posts/1', text: 'tekst',
  imageUrl: 'https://cdn/x.jpg', postedAt: new Date('2026-11-28'), org: { _id: '64b000000000000000000002', name: 'A ' }
};
const mkDeps = (over = {}) => ({
  download: jest.fn(async () => Buffer.from('img')),
  extract: jest.fn(async () => extracted),
  saveImage: jest.fn(async () => ({ path: '/uploads/images/img-x.webp' })),
  ...over
});
const run = (deps, confirm = true, it = item) => processItem(it, { daije, confirm, deps });

beforeAll(async () => { await db.connect(); await ScrapedLecture.init(); });
afterEach(db.clear);
afterAll(db.close);

test('dry-run: ekstrahuje i mapira daiju, ali ne piše ni sliku ni dokument', async () => {
  const deps = mkDeps();
  const out = await run(deps, false);
  expect(out.status).toBe('pending');
  expect(out.daija.name).toBe('Amir Durmić');
  expect(deps.saveImage).not.toHaveBeenCalled();
  expect(await ScrapedLecture.countDocuments()).toBe(0);
});

test('confirm: sprema pending sa slikom i mapiranim daijom', async () => {
  await run(mkDeps());
  const doc = await ScrapedLecture.findOne().lean();
  expect(doc).toMatchObject({
    source: 'fb_post', sourceUrl: item.sourceUrl, status: 'pending', rawText: 'tekst',
    rawImageUrl: item.imageUrl, image: '/uploads/images/img-x.webp'
  });
  expect(String(doc.matchedDaijaId)).toBe(daije[0]._id);
  expect(String(doc.organizationId)).toBe(item.org._id);
  expect(doc.extracted.title).toBe('Sabur');
});

test('ponovno pokretanje: duplikat se preskače bez novog poziva Claude-u', async () => {
  await run(mkDeps());
  const deps = mkDeps();
  expect((await run(deps)).status).toBe('duplicate');
  expect(deps.extract).not.toHaveBeenCalled();
  expect(deps.download).not.toHaveBeenCalled();
  expect(await ScrapedLecture.countDocuments()).toBe(1);
});

test('skipped se pamti radi dedupa, bez spremanja slike', async () => {
  const deps = mkDeps({ extract: jest.fn(async () => ({ ...extracted, isLecture: false })) });
  await run(deps);
  expect((await ScrapedLecture.findOne().lean()).status).toBe('skipped');
  expect(deps.saveImage).not.toHaveBeenCalled();
});

test('greška Claude-a ne sprema ništa (pokušat će se opet)', async () => {
  await expect(run(mkDeps({ extract: jest.fn(async () => { throw new Error('api'); }) }))).rejects.toThrow('api');
  expect(await ScrapedLecture.countDocuments()).toBe(0);
});

test('neuspjelo skidanje slike: pending se sprema s greškom', async () => {
  const deps = mkDeps({ download: jest.fn(async () => { throw new Error('403'); }) });
  await run(deps);
  const doc = await ScrapedLecture.findOne().lean();
  expect(doc.status).toBe('pending');
  expect(doc.error).toContain('403');
  expect(deps.saveImage).not.toHaveBeenCalled();
});

test('neuspjelo skidanje slike + skipped: ne pamti se, jer procjena bez plakata nije pouzdana', async () => {
  const out = await run(mkDeps({
    download: jest.fn(async () => { throw new Error('403'); }),
    extract: jest.fn(async () => ({ ...extracted, isLecture: false }))
  }));
  expect(out.status).toBe('skipped');
  expect(await ScrapedLecture.countDocuments()).toBe(0);
});

describe('dedup po postId', () => {
  const withId = { ...item, postId: '777' };
  const moved = { ...withId, sourceUrl: 'https://www.facebook.com/a/posts/drugi-link' };

  test('ista objava s promijenjenim linkom je duplikat, bez novog poziva Claude-u', async () => {
    await run(mkDeps(), true, withId);
    expect((await ScrapedLecture.findOne().lean()).postId).toBe('777');

    const deps = mkDeps();
    expect((await run(deps, true, moved)).status).toBe('duplicate');
    expect(deps.extract).not.toHaveBeenCalled();
    expect(await ScrapedLecture.countDocuments()).toBe(1);
  });

  test('stari zapis bez postId se i dalje prepoznaje po linku', async () => {
    await run(mkDeps());
    expect((await run(mkDeps(), true, withId)).status).toBe('duplicate');
  });

  test('objave bez postId se ne sudaraju ni međusobno ni s drugima', async () => {
    await run(mkDeps());
    expect((await run(mkDeps(), true, { ...item, sourceUrl: 'https://www.facebook.com/a/posts/2' })).status).toBe('pending');
    expect((await run(mkDeps(), true, moved)).status).toBe('pending');
    const docs = await ScrapedLecture.find().lean();
    expect(docs).toHaveLength(3);
    expect(docs.filter((d) => 'postId' in d)).toHaveLength(1);
  });

  test('baza odbija dva zapisa s istim postId', async () => {
    const doc = (url) => ({ source: 'fb_post', sourceUrl: url, postId: '5', status: 'pending' });
    await ScrapedLecture.create(doc('https://www.facebook.com/a/posts/a'));
    await expect(ScrapedLecture.create(doc('https://www.facebook.com/a/posts/b'))).rejects.toMatchObject({ code: 11000 });
  });
});

test('novi zapis može biti samo fb_post', () => {
  const invalid = (source) => new ScrapedLecture({ source, sourceUrl: 'x', status: 'pending' }).validateSync()?.errors.source;
  expect(invalid('fb_post')).toBeUndefined();
  expect(invalid('ig_post')).toBeDefined();
  expect(invalid('fb_event')).toBeDefined();
});
