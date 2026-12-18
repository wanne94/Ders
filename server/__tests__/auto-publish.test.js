const path = require('path');
const fs = require('fs');
const os = require('os');
const { settings, readRuns, parseArgs, termLimit } = require('../scripts/auto-publish');
const { decide, findOrg } = require('../services/autoPublish/decide');
const { cleanExtraction } = require('../services/scraper/extractLecture');
const { newPosts, postKeys, downloadImageFor } = require('../services/autoPublish/posts');
const { run } = require('../services/autoPublish/run');

const NOW = { date: '2026-12-01', time: '08:40' };
const extracted = (over = {}) => ({
  isLecture: true, cancelled: false, conflict: false, dateOnPoster: true, confidence: 0.95, title: 'Pohod na Tebuk (3. dio)',
  daijaName: 'Mirnes Škrijelj', date: '2026-12-07', time: '19:00', afterPrayer: null, city: 'Ilidža',
  address: 'Trg 22. aprila', organizationName: 'Udruženje Krug', recurring: false, notes: '', ...over
});
const ctx = (over = {}) => ({
  extracted: extracted(), text: '', daija: { _id: 'd1', name: 'Mirnes Škrijelj' }, org: null,
  hasImage: true, lectures: [], now: NOW, ...over
});
const existing = (over = {}) => ({
  title: 'Sira: Pohod na Tebuk (3. dio)', date: '2026-12-07', city: 'Ilidža', organization: 'Udruženje Krug', daija: 'd1', ...over
});

describe('decide', () => {
  test('potpuna i jasna najava se objavljuje', () => {
    expect(decide(ctx())).toEqual({ action: 'publish', reasons: [] });
    expect(decide(ctx({ extracted: extracted({ time: '', afterPrayer: 'jacija' }) })).action).toBe('publish');
  });

  test.each([
    ['nije predavanje', { isLecture: false }],
    ['nema datuma', { date: null }],
    ['prošli datum', { date: '2026-11-30' }],
    ['danas, a već počelo', { date: '2026-12-01', time: '07:00' }]
  ])('preskače: %s', (_, over) => {
    expect(decide(ctx({ extracted: extracted(over) })).action).toBe('skip');
  });

  test.each([
    ['nema predavača', { daijaName: '' }, { daija: null }],
    ['predavač samo s imenom', { daijaName: 'hafiz Safet' }, { daija: null }],
    ['više predavača u jednom polju', { daijaName: 'Armin Jahić i Sengor Karić' }, { daija: null }],
    ['ranije odbijen predavač', {}, { daija: null, rejectedDaija: true }],
    ['prezime kao kod blokiranog', {}, { daija: null, blockedSurname: true }],
    ['nema grada', { city: '' }, {}],
    ['nema vremena', { time: '' }, {}],
    ['mala sigurnost', { confidence: 0.6 }, {}],
    ['ponavljajući termin', { recurring: true }, {}],
    ['tekst i plakat se ne slažu', { conflict: true }, {}],
    ['nema plakata', {}, { hasImage: false }],
    ['datum nije na plakatu', { dateOnPoster: false }, {}],
    ['tekst spominje otkazivanje', {}, { text: 'Predavanje se OTKAZUJE' }]
  ])('čeka admina: %s', (_, over, extra) => {
    const result = decide(ctx({ extracted: extracted(over), ...extra }));
    expect(result.action).toBe('review');
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  test('predavač koji nije u bazi objavljuje se samo s imenom', () => {
    expect(decide(ctx({ daija: null }))).toEqual({ action: 'publish', reasons: [] });
  });

  test('halka bez predavača objavljuje se samo kad je organizacija u bazi', () => {
    const org = { _id: 'o1', name: 'Udruženje Krug', city: 'Ilidža' };
    const check = (title, o) => decide(ctx({ extracted: extracted({ title, daijaName: '' }), daija: null, org: o })).action;
    expect(check("Halka Kur'ana", org)).toBe('publish');
    expect(check("Halka Kur'ana", null)).toBe('review');
    expect(check('Druženje za sestre', org)).toBe('review');
  });

  test('prag sigurnosti je 0,80', () => {
    expect(decide(ctx({ extracted: extracted({ confidence: 0.8 }) })).action).toBe('publish');
    expect(decide(ctx({ extracted: extracted({ confidence: 0.79 }) })).action).toBe('review');
  });

  test('isti predavač u isto vrijeme, uz istu organizaciju ili temu, je duplikat', () => {
    const check = (over, e = {}, extra = {}) => decide(ctx({
      extracted: extracted(e), lectures: [existing({ title: 'Druga tema', time: '19:00', ...over })], ...extra
    })).action;
    expect(check({})).toBe('duplicate');
    expect(check({ time: '', prayer: 'jacija' }, { time: '', afterPrayer: 'jacija' })).toBe('duplicate');
    expect(check({ title: 'Pohod na Tebuk (3. dio)', organization: 'Alternativa', city: 'Visoko' })).toBe('duplicate');
    expect(check({ daija: 'd9', daijaIds: ['d9', 'd1'] })).toBe('duplicate');
    // predavač bez profila poredi se po imenu
    expect(check({ daija: undefined, daijaName: 'hfz. Mirnes Skrijelj' }, {}, { daija: null })).toBe('duplicate');
    // drugo ili nepoznato vrijeme, druga organizacija i tema, drugi predavač, otkazivanje
    expect(check({ time: '09:00' })).toBe('review');
    expect(check({ time: '' })).toBe('review');
    expect(check({}, { time: '' })).toBe('review');
    expect(check({ organization: 'Alternativa' })).toBe('review');
    expect(check({ daija: 'd9' })).toBe('review');
    expect(check({}, { cancelled: true })).toBe('review');
  });

  test('blokiran predavač se preskače, i kad je najava inače potpuna ili otkazana', () => {
    expect(decide(ctx({ blockedDaija: true }))).toEqual({ action: 'skip', reasons: ['predavač je blokiran'] });
    expect(decide(ctx({ blockedDaija: true, daija: null, text: 'Predavanje se OTKAZUJE' })).action).toBe('skip');
  });

  test('najava bez teme dobija naslov "Predavanje" i objavljuje se', () => {
    const cleaned = cleanExtraction(extracted({ title: '  ' }));
    expect(cleaned.title).toBe('Predavanje');
    expect(decide(ctx({ extracted: cleaned }))).toEqual({ action: 'publish', reasons: [] });
  });

  test('današnji termin poslije namaza: objavljuje se dok namaz nije nastupio, poslije se preskače', () => {
    const today = extracted({ date: '2026-12-01', time: '', afterPrayer: 'jacija' });
    const at = (time, prayerTime) => decide(ctx({ extracted: today, now: { date: '2026-12-01', time }, prayerTime }));
    expect(at('15:40', '17:52')).toEqual({ action: 'publish', reasons: [] });
    expect(at('17:52', '17:52')).toEqual({ action: 'skip', reasons: ['termin je prošao'] });
    expect(at('23:05', '17:52')).toEqual({ action: 'skip', reasons: ['termin je prošao'] });
  });

  test('današnji termin bez satnice i bez poznatog vremena namaza: poslije podne čeka admina', () => {
    const today = extracted({ date: '2026-12-01', time: '', afterPrayer: 'jacija' });
    expect(decide(ctx({ extracted: today })).action).toBe('publish');
    expect(decide(ctx({ extracted: today, now: { date: '2026-12-01', time: '20:40' } })).action).toBe('review');
  });

  test('otkazivanje čeka admina i kad Claude kaže da nije najava', () => {
    expect(decide(ctx({ extracted: extracted({ isLecture: false, cancelled: true }) })).action).toBe('review');
  });

  test('isto predavanje koje je već na sajtu je duplikat', () => {
    expect(decide(ctx({ lectures: [existing()] })).action).toBe('duplicate');
  });

  test('isti datum i organizacija s drugom temom: čeka admina', () => {
    expect(decide(ctx({ lectures: [existing({ title: 'Olakšani fikh', daija: 'd9' })] })).action).toBe('review');
  });

  test('opšti naslov nije duplikat nevezane najave', () => {
    const generic = extracted({ title: 'Predavanje', organizationName: 'Udruženje MISK' });
    const check = (over) => decide(ctx({ extracted: generic, lectures: [existing({ title: 'Predavanje', ...over })] })).action;
    // druga organizacija i drugi predavač u istom gradu
    expect(check({ daija: 'd9' })).toBe('publish');
    // nepoznat grad i druga organizacija
    expect(check({ city: '' })).not.toBe('duplicate');
    // naslov koji samo sadrži riječ "predavanje"
    expect(check({ title: 'Predavanje za sestre', daija: 'd9' })).toBe('publish');
    // ista organizacija, ili isti grad i predavač
    expect(check({ organization: 'Udruženje MISK', daija: 'd9' })).toBe('duplicate');
    expect(check({})).toBe('duplicate');
  });

  test('drugi dio serijala na isti dan nije duplikat, a drugi datum ne smeta', () => {
    expect(decide(ctx({ lectures: [existing({ title: 'Pohod na Tebuk (2. dio)' })] })).action).toBe('review');
    expect(decide(ctx({ lectures: [existing({ date: '2026-12-14' })] })).action).toBe('publish');
  });
});

describe('findOrg', () => {
  const orgs = [
    { _id: 'a', name: 'Udruženje Fokus Zenica ', facebook: 'https://www.facebook.com/usfokus' },
    { _id: 'b', name: 'Udruženje Sebilj ', facebook: '' }
  ];
  test('po FB linku, zatim po nazivu; nepoznato je null', () => {
    expect(findOrg({ pageUrl: 'https://facebook.com/usfokus/', name: '' }, orgs)._id).toBe('a');
    expect(findOrg({ pageUrl: null, name: 'U.G. Sebilj' }, orgs)._id).toBe('b');
    expect(findOrg({ pageUrl: null, name: 'Udruženje MISK' }, orgs)).toBeNull();
    expect(findOrg({ pageUrl: null, name: 'Udruženje' }, orgs)).toBeNull();
  });
});

describe('newPosts', () => {
  const now = Date.parse('2026-12-01T08:00:00Z');
  const at = (hoursAgo) => Math.floor(now / 1000) - hoursAgo * 3600;
  const fb = { pages: [{ page: 'https://www.facebook.com/usfokus', posts: [
    { postId: '1', url: 'https://www.facebook.com/usfokus/posts/a', postedAt: at(1), text: 'x', imageUrl: 'https://i/1' },
    { postId: '2', url: 'https://www.facebook.com/usfokus/posts/b', postedAt: at(100), text: 'staro' },
    { postId: '3', url: 'https://www.facebook.com/usfokus/posts/c', postedAt: at(2), text: null, imageUrl: null }
  ] }] };
  const tg = { channels: [{ channel: 'ugkrug', posts: [
    { id: 'ugkrug/5', url: 'https://t.me/ugkrug/5', postedAt: at(3), text: null, image: 'https://i/5' }
  ] }] };

  test('uzima neviđene, svježe i neprazne, najstarije prvo', () => {
    expect(newPosts({ fb, tg, seen: new Set(), now, maxAgeHours: 72 }).map((p) => p.key)).toEqual(['tg:ugkrug/5', 'fb:1']);
  });

  test('stranica bez posts (stariji ili neuspio dohvat) ne ruši obradu', () => {
    const broken = { pages: [{ page: 'https://www.facebook.com/x', ok: false }, ...fb.pages] };
    expect(newPosts({ fb: broken, tg, seen: new Set(), now, maxAgeHours: 72 })).toHaveLength(2);
  });

  test('viđene preskače', () => {
    expect(newPosts({ fb, tg, seen: new Set(['fb:1']), now, maxAgeHours: 72 }).map((p) => p.key)).toEqual(['tg:ugkrug/5']);
  });

  test('postKeys vraća sve, za početno označavanje', () => {
    expect(postKeys({ fb, tg }).sort()).toEqual(['fb:1', 'fb:2', 'fb:3', 'tg:ugkrug/5']);
  });
});

describe('downloadImageFor', () => {
  const html = '<div class="tgme_widget_message_wrap"><div data-post="ugkrug/5"><a class="tgme_widget_message_photo_wrap" style="background-image:url(\'https://cdn/svjeze\')"></a><time datetime="2026-12-01T07:00:00+00:00" class="time">x</time></div></div>';
  const fetchFn = jest.fn(async () => ({ status: 200, text: async () => html }));
  const download = jest.fn(async (url) => {
    if (url === 'https://cdn/staro') throw new Error('404');
    return url;
  });

  test('istekao Telegram link zamjenjuje svježim', async () => {
    const post = { key: 'tg:ugkrug/5', handle: 'ugkrug', imageUrl: 'https://cdn/staro' };
    await expect(downloadImageFor(post, { download, fetchFn })).resolves.toBe('https://cdn/svjeze');
    expect(fetchFn.mock.calls[0][0]).toBe('https://t.me/s/ugkrug');
  });

  test('Facebook greška se samo prosljeđuje', async () => {
    const post = { key: 'fb:1', handle: 'x', imageUrl: 'https://cdn/staro' };
    await expect(downloadImageFor(post, { download, fetchFn })).rejects.toThrow('404');
  });
});

describe('run', () => {
  const post = (key, over = {}) => ({ key, sourceUrl: `https://t.me/x/${key}`, pageUrl: null, handle: 'x', text: 't', imageUrl: 'https://i', postedAt: 1, ...over });
  const deps = (over = {}) => ({
    download: jest.fn(async () => Buffer.from('img')),
    extract: jest.fn(async () => extracted()),
    apply: jest.fn(async () => ({ status: 'ok' })),
    ...over
  });
  const snapshot = () => ({ lectures: [], daije: [{ _id: 'd1', name: 'Mirnes Škrijelj' }], orgs: [], sourceUrls: [] });
  const go = (posts, d, extra = {}) => run({ posts, snapshot: snapshot(), deps: d, confirm: true, now: NOW, maxPublish: 10, ...extra });

  test('ista najava s dva izvora objavljuje se jednom', async () => {
    const d = deps();
    const result = await go([post('a'), post('b')], d);
    expect(d.apply).toHaveBeenCalledTimes(1);
    expect(result.items.map((i) => i.action)).toEqual(['publish', 'duplicate']);
    expect(result.done).toEqual(['a', 'b']);
  });

  test('vrijeme namaza se traži samo za današnji termin bez satnice', async () => {
    const prayerTime = jest.fn(async () => '17:52');
    const today = extracted({ date: NOW.date, time: '', afterPrayer: 'jacija' });
    const d = deps({ prayerTime, extract: jest.fn(async () => today) });
    const result = await go([post('a')], d, { now: { date: NOW.date, time: '15:40' } });
    expect(prayerTime).toHaveBeenCalledWith({ city: 'Ilidža', date: new Date('2026-12-01T00:00:00.000Z'), prayer: 'jacija' });
    expect(result.items[0].action).toBe('publish');
    expect((await go([post('b')], d, { now: { date: NOW.date, time: '23:05' } })).items[0].action).toBe('skip');

    const later = deps({ prayerTime: jest.fn() });
    await go([post('c')], later);
    expect(later.prayerTime).not.toHaveBeenCalled();
  });

  test('dry-run ništa ne upisuje i ništa ne označava', async () => {
    const d = deps();
    const result = await go([post('a')], d, { confirm: false });
    expect(d.apply).not.toHaveBeenCalled();
    expect(result.done).toEqual([]);
  });

  test('greška ekstrakcije ili upisa ostavlja objavu za idući put', async () => {
    const failing = deps({ extract: jest.fn(async () => { throw new Error('API'); }) });
    expect((await go([post('a')], failing)).done).toEqual([]);
    const noWrite = deps({ apply: jest.fn(async () => { throw new Error('ssh'); }) });
    expect((await go([post('a')], noWrite)).done).toEqual([]);
  });

  test('neuspjelo preuzimanje slike ostavlja objavu za idući put', async () => {
    const d = deps({ download: jest.fn(async () => { throw new Error('403'); }) });
    const result = await go([post('a')], d);
    expect(d.download).toHaveBeenCalledWith(expect.objectContaining({ key: 'a' }));
    expect(d.extract).not.toHaveBeenCalled();
    expect(result.done).toEqual([]);
  });

  test('istekao link Facebook slike (403) zatvara objavu, Telegram i mrežna greška ne', async () => {
    const expired = Object.assign(new Error('Request failed with status code 403'), { response: { status: 403 } });
    const d = deps({ download: jest.fn(async () => { throw expired; }) });
    const result = await go([post('fb:1'), post('tg:1')], d);
    expect(d.extract).not.toHaveBeenCalled();
    expect(result.items.map((i) => i.action)).toEqual(['skip', 'error']);
    expect(result.items[0].reasons).toEqual(['link slike je istekao']);
    expect(result.done).toEqual(['fb:1']);
    expect((await go([post('fb:1')], d, { confirm: false })).done).toEqual([]);
  });

  test('blokiran predavač: ništa se ne upisuje, objava je obrađena, a njegovo ime ide u ekstrakciju', async () => {
    const d = deps({ extract: jest.fn(async () => extracted({ daijaName: 'dr. Nurudin Bektas' })) });
    const blocked = { ...snapshot(), blockedDaije: [{ _id: 'b1', name: 'Nurudin Bektaš' }] };
    const result = await run({ posts: [post('a')], snapshot: blocked, deps: d, confirm: true, now: NOW, maxPublish: 10 });
    expect(d.apply).not.toHaveBeenCalled();
    expect(result.items[0]).toMatchObject({ action: 'skip', reasons: ['predavač je blokiran'] });
    expect(result.done).toEqual(['a']);
    expect(d.extract.mock.calls[0][0].daijaNames).toEqual(['Mirnes Škrijelj', 'Nurudin Bektaš']);
  });

  test('nepoznat predavač s prezimenom blokiranog čeka admina, ostali se objavljuju', async () => {
    const snap = { ...snapshot(), blockedDaije: [{ _id: 'b1', name: 'Nurudin Bektaš' }] };
    const action = async (daijaName) => {
      const d = deps({ extract: jest.fn(async () => extracted({ daijaName })) });
      return (await run({ posts: [post('a')], snapshot: snap, deps: d, confirm: true, now: NOW, maxPublish: 10 })).items[0].action;
    };
    expect(await action('Nuredin Bektaš')).toBe('skip');
    expect(await action('N. Bektaš')).toBe('review');
    expect(await action('Nurko Bektash')).toBe('review');
    expect(await action('Aziz Makan')).toBe('publish');
  });

  test('ista najava nepoznatog predavača s drugim naslovom objavljuje se jednom', async () => {
    const guest = (title) => extracted({ title, daijaName: 'Aziz Makan' });
    const d = deps({ extract: jest.fn().mockResolvedValueOnce(guest('Komentar sura')).mockResolvedValueOnce(guest('Gost predavač')) });
    expect((await go([post('a'), post('b')], d)).items.map((i) => i.action)).toEqual(['publish', 'duplicate']);
  });

  test('preko limita objava ide na pregled, a otkazivanje se u naslovu vidi', async () => {
    const d = deps({ extract: jest.fn()
      .mockResolvedValueOnce(extracted())
      .mockResolvedValueOnce(extracted({ date: '2026-12-09' }))
      .mockResolvedValueOnce(extracted({ date: '2026-12-11', cancelled: true })) });
    const result = await go([post('a'), post('b'), post('c')], d, { maxPublish: 1 });
    expect(result.items.map((i) => i.action)).toEqual(['publish', 'review', 'review']);
    expect(d.apply.mock.calls[2][0].extracted.title).toMatch(/^OTKAZANO: /);
  });

  test('već poznat sourceUrl se ne šalje Claudeu', async () => {
    const d = deps();
    const result = await go([post('a')], d, { snapshot: { ...snapshot(), sourceUrls: ['https://t.me/x/a'] } });
    expect(d.extract).not.toHaveBeenCalled();
    expect(result.done).toEqual(['a']);
  });
});

describe('settings', () => {
  const root = path.resolve(__dirname, '..');
  const scripts = path.join(root, 'scripts');
  const cmd = 'cd /var/www/ders/server && NODE_ENV=production node -';

  test('bez novih env varijabli: lokalni folderi, .env.development i SSH', () => {
    expect(settings({})).toEqual({
      envFile: path.join(root, '.env.development'),
      runDirs: { fb: path.join(scripts, 'fb-poc-output'), tg: path.join(scripts, 'tg-poc-output') },
      stateDir: path.join(scripts, 'auto-publish-state'),
      transport: ['ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', 'root@76.13.133.55', cmd]]
    });
  });

  test('na VPS-u: zaseban env fajl, podaci izvan repoa i upis bez SSH', () => {
    const env = { DERS_ENV_FILE: '/var/lib/x/.env', SCRAPER_DATA_DIR: '/var/lib/x', AUTO_PUBLISH_LOCAL: '1' };
    expect(settings(env)).toEqual({
      envFile: '/var/lib/x/.env',
      runDirs: { fb: '/var/lib/x/fb', tg: '/var/lib/x/tg' },
      stateDir: '/var/lib/x/state',
      transport: ['sh', ['-c', cmd]]
    });
  });
});

describe('readRuns', () => {
  test('oštećen run fajl se preskače uz upozorenje, ostali se čitaju', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ders-runs-'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      fs.writeFileSync(path.join(dir, 'run-1.json'), '{"finishedAt":"x","pages":[');
      fs.writeFileSync(path.join(dir, 'run-2.json'), JSON.stringify({ finishedAt: 'x', pages: ['a'] }));
      expect(readRuns(dir, 'pages')).toEqual({ pages: ['a'] });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('run-1.json'));
    } finally {
      warn.mockRestore();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('grad iz ranijih predavanja iste adrese', () => {
  const places = [
    { address: 'Rakovička cesta 244A', city: 'Rakovica' },
    { address: 'Rakovička cesta 244A', city: 'Rakovica ' },
    { address: 'Titova 5', city: 'Tuzla' },
    { address: 'Titova 5', city: 'Sarajevo' },
    { address: 'Omladinski dom', city: 'Zenica' }
  ];
  const runWith = async (over, { orgs = [], list = places } = {}) => {
    const { items } = await run({
      posts: [{ key: 'tg:x/1', sourceUrl: 'https://t.me/x/1', postedAt: 1, text: '', imageUrl: 'https://i/1', handle: 'x' }],
      snapshot: { lectures: [], daije: [{ _id: 'd1', name: 'Mirnes Škrijelj' }], orgs, sourceUrls: [], places: list },
      deps: { download: async () => Buffer.from('x'), extract: async () => extracted({ city: '', ...over }) },
      confirm: false, now: NOW, maxPublish: 10
    });
    return items[0];
  };

  test('popunjava grad, objavljuje i bilježi porijeklo', async () => {
    const item = await runWith({ address: 'rakovicka cesta 244a.' });
    expect(item.action).toBe('publish');
    expect(item.extracted.city).toBe('Rakovica');
    expect(item.extracted.notes).toMatch(/Grad dopunjen/);
  });

  test.each([
    ['adresa s više gradova', 'Titova 5'],
    ['adresa bez broja', 'Omladinski dom'],
    ['nepoznata adresa', 'Rakovička cesta 1'],
    ['prazna adresa', '']
  ])('ne pogađa: %s', async (_, address) => {
    const item = await runWith({ address });
    expect(item.action).toBe('review');
    expect(item.extracted.city).toBe('');
  });

  test('grad s plakata i grad organizacije imaju prednost', async () => {
    const address = 'Rakovička cesta 244A';
    expect((await runWith({ address, city: 'Ilidža' })).extracted.city).toBe('Ilidža');
    const orgs = [{ _id: 'o', name: 'Udruženje Krug', city: 'Sarajevo' }];
    expect((await runWith({ address }, { orgs })).extracted.city).toBe('');
  });
});

describe('zastoj objave', () => {
  it('najava stara sedam dana još se obrađuje', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const post = { postId: '1', url: 'https://fb/1', text: 'ders u subotu', postedAt: now / 1000 - 7 * 24 * 3600 };
    const fb = { pages: [{ page: 'https://fb', posts: [post] }] };

    expect(newPosts({ fb, seen: new Set(), now, maxAgeHours: parseArgs([]).hours })).toHaveLength(1);
  });
});

describe('prošli termini (--past-days)', () => {
  const now = new Date('2026-12-18T21:35:00Z');
  const at = (date, time, pastDays, lectures = []) => decide(ctx({ extracted: extracted({ date, time }), now: termLimit(now, pastDays), lectures })).action;

  test('default je 7 dana, 0 vraća staro ponašanje', () => {
    expect(parseArgs([]).pastDays).toBe(7);
    expect(parseArgs(['--past-days=0']).pastDays).toBe(0);
    expect(termLimit(now, 7)).toEqual({ date: '2026-12-11', time: '00:00' });
    expect(termLimit(now, 0)).toEqual({ date: '2026-12-18', time: '22:35' });
    expect(termLimit(new Date('2026-01-03T10:00:00Z'), 7).date).toBe('2025-12-27');
  });

  test('objavljuje danas počele i termine do 7 dana unazad, starije preskače', () => {
    expect(at('2026-12-18', '19:00', 7)).toBe('publish');
    expect(at('2026-12-11', '19:00', 7)).toBe('publish');
    expect(at('2026-12-10', '19:00', 7)).toBe('skip');
    expect(at('2026-12-18', '19:00', 0)).toBe('skip');
  });

  test('prošlo predavanje koje je već na sajtu je duplikat', () => {
    expect(at('2026-12-15', '19:00', 7, [existing({ date: '2026-12-15' })])).toBe('duplicate');
  });
});
