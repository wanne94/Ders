const { buildReport: build, parseReference } = require('../services/fbPoc/report');

const PAGE = 'https://www.facebook.com/primjer';
const link = (id) => `${PAGE}/posts/${id}`;
const post = (postedAt, id) => ({ postedAt, url: id ? link(id) : null, text: '' });
const page = ({ posts = [], warnings = [], ok = true, url = PAGE } = {}) => ({ page: url, ok, warnings, posts });
const others = () => [page({ url: `${PAGE}-b` }), page({ url: `${PAGE}-c` }), page({ url: `${PAGE}-d` })];
const run = (pages = [page()], extra = {}) => ({ finishedAt: 'b', blocked: false, pages: [...pages, ...others()], ...extra });
const START = '2026-12-01';
// n-ti termin testa, lokalno 08:00 ili 20:00
const slot = (n, minute = 0) => new Date(2026, 11, 1 + Math.floor(n / 2), n % 2 ? 20 : 8, minute).toISOString();
const timed = (list) => list.map((r, n) => ({ startedAt: slot(n), ...r }));
const buildReport = (list, reference) => build(list.every((r) => r.startedAt) ? list : timed(list), reference, { start: START });
const runs = (n, first) => [first, ...Array.from({ length: n - 1 }, () => run())];
const ref = (postedAt, id, url = PAGE) => ({ page: url, postedAt, url: id ? link(id) : '' });

const numbered = [1, 2, 3, 4, 5].map((n) => post(n * 1000, n));
const references = [1, 2, 3, 4, 5].map((n) => ref(n * 1000, n));

describe('pragovi', () => {
  test('tačno na granicama prolazi: 100% pokriveno, 20 pokretanja', () => {
    const first = run([page({ posts: numbered })]);
    const report = buildReport(runs(20, first), references);
    expect(report).toMatchObject({ coverage: 1, withLink: 1, successRate: 1, executed: 20, blocked: 0, missing: [], passed: true });
  });

  const full = () => run([page({ posts: numbered })]);
  test('19 pokretanja pada', () => {
    expect(buildReport(runs(19, full()), references).passed).toBe(false);
  });

  test('jedna nepokrivena objava pada i navedena je', () => {
    const report = buildReport(runs(20, full()), [...references, ref(99000, 99)]);
    expect(report.missing).toEqual([ref(99000, 99)]);
    expect(report.passed).toBe(false);
  });

  test('ispod 80% s linkom pada i kad je sve pokriveno', () => {
    const posts = numbered.map((p, i) => (i < 3 ? p : { ...p, url: null }));
    expect(buildReport(runs(20, run([page({ posts })])), references)).toMatchObject({ coverage: 1, withLink: 0.6, passed: false });
  });

  test('broji upozorenja', () => {
    expect(buildReport(runs(20, run([page({ posts: numbered, warnings: ['a', 'b'] })])), references).warnings).toBe(2);
  });

  test('uspješnost: 18 od 20 prolazi, 17 pada; run bez finishedAt nije uspješan', () => {
    const broken = [run([page({ ok: false })]), run([page()], { finishedAt: undefined }), run([page({ ok: false })])];
    expect(buildReport([...runs(18, full()), ...broken.slice(0, 2)], references)).toMatchObject({ successRate: 0.9, passed: true });
    expect(buildReport([...runs(17, full()), ...broken], references)).toMatchObject({ successRate: 0.85, passed: false });
  });

  test('blokada pada', () => {
    const report = buildReport([...runs(20, full()), run([], { blocked: true })], references);
    expect(report).toMatchObject({ blocked: 1, passed: false });
  });

  test('prazna referenca ne prolazi', () => {
    expect(buildReport(runs(20, full()), []).passed).toBe(false);
  });

});

describe('uparivanje s referencom', () => {
  const one = (found, reference) => buildReport([run([page({ posts: found })])], reference);

  test('po linku i kad se vrijeme razlikuje', () => {
    expect(one([post(1000, 1)], [{ page: PAGE, postedAt: 900000, url: `${link(1)}/?ref=x` }]).coverage).toBe(1);
  });

  test('po vremenu do 120 s, ne 121 s', () => {
    expect(one([post(1000)], [ref(1120)]).coverage).toBe(1);
    expect(one([post(1000)], [ref(1121)]).coverage).toBe(0);
  });

  test('ne uparuje preko druge stranice', () => {
    expect(one([post(1000, 1)], [ref(1000, 1, `${PAGE}2`)]).coverage).toBe(0);
  });

  test('jedna objava iz izvora pokriva samo jednu iz reference', () => {
    expect(one([post(1000)], [ref(1000), ref(1060)]).coverage).toBe(0.5);
  });

  test('link ima prednost pred bližim vremenom', () => {
    const report = one([post(1000, 1)], [ref(1000), ref(1100, 1)]);
    expect(report.missing).toEqual([ref(1000)]);
  });

  test('ista objava kroz više pokretanja je jedna objava', () => {
    const same = run([page({ posts: [post(1000, 1)] })]);
    expect(buildReport([same, same], [ref(1000), ref(1030)]).coverage).toBe(0.5);
  });

  test('prijavljuje promijenjen link za isto vrijeme', () => {
    const report = buildReport([run([page({ posts: [post(1000, 'a')] })]), run([page({ posts: [post(1000, 'b')] })])], []);
    expect(report.changedLinks).toEqual([{ page: PAGE, postedAt: 1000, urls: [link('a'), link('b')] }]);
  });
});

describe('termini', () => {
  const full = () => run([page({ posts: numbered })]);
  const scheduled = (n) => timed(Array.from({ length: n }, full));
  const manual = (startedAt, extra) => ({ ...full(), startedAt, ...extra });

  test('ručna pokretanja i ponavljanja u istom terminu ne povećavaju broj', () => {
    const extra = [manual(new Date(2026, 11, 3, 12, 0).toISOString()), manual(slot(0, 5)), manual(slot(1, 10))];
    expect(buildReport([...scheduled(19), ...extra], references)).toMatchObject({ executed: 19, missed: 9, passed: false });
  });

  test('prvi run u terminu se računa, pa kasnije uspješno ponavljanje ne popravlja pad', () => {
    const failed = { ...run([page({ ok: false })]), startedAt: slot(0) };
    const list = [failed, manual(slot(0, 5)), ...scheduled(20).slice(1)];
    expect(buildReport(list, references).successRate).toBe(0.95);
  });

  test('pokretanja prije i poslije 14 dana se ne računaju, ni za pokrivenost', () => {
    const outside = [new Date(2026, 10, 30, 8), new Date(2026, 11, 15, 8)].map((d) => ({ ...run([page({ posts: [post(99000, 99)] })]), startedAt: d.toISOString() }));
    const report = buildReport([...scheduled(20), ...outside], [...references, ref(99000, 99)]);
    expect(report).toMatchObject({ executed: 20, coverage: 5 / 6 });
  });

  test('ručni run ne pokriva referencu', () => {
    const extra = { ...run([page({ posts: [post(99000, 99)] })]), startedAt: new Date(2026, 11, 3, 12).toISOString() };
    expect(buildReport([...scheduled(20), extra], [ref(99000, 99)]).coverage).toBe(0);
  });

  test('blokada u ručnom pokretanju se i dalje broji', () => {
    const extra = manual(new Date(2026, 11, 3, 12).toISOString(), { blocked: true });
    expect(buildReport([...scheduled(20), extra], references)).toMatchObject({ blocked: 1, passed: false });
  });

  test('bez datuma početka je greška', () => {
    expect(() => build([], [], {})).toThrow('start');
  });

  test('run s manje stranica ili drugom stranicom nije uspješan', () => {
    const list = scheduled(20);
    list[1] = { ...list[1], pages: list[1].pages.slice(0, 1) };
    list[2] = { ...list[2], pages: [...list[2].pages.slice(0, 3), page({ url: `${PAGE}-x` })] };
    expect(buildReport(list, references).successRate).toBe(0.9);
  });

  test('ako se redovno prate manje od 4 stranice, test ne prolazi', () => {
    const list = scheduled(20).map((r) => ({ ...r, pages: r.pages.slice(0, 3) }));
    expect(buildReport(list, references)).toMatchObject({ successRate: 0, passed: false });
  });
});

test('velika i mala slova u linku stranice u referenci nisu bitna', () => {
  const report = buildReport([run([page({ posts: [post(1000)] })])], [ref(1000, null, 'https://www.facebook.com/PRIMJER')]);
  expect(report.coverage).toBe(1);
});

describe('parseReference', () => {
  test('čita CSV s vremenskom zonom', () => {
    expect(parseReference(`page,postedAt,url\n${PAGE},2026-12-01T20:00:00+01:00,${link(1)}\n\n`))
      .toEqual([{ page: PAGE, postedAt: Date.UTC(2026, 11, 1, 19) / 1000, url: link(1) }]);
  });

  test.each([
    ['bez zone', `page,postedAt,url\n${PAGE},2026-12-01T20:00:00,x`],
    ['neispravno vrijeme', `page,postedAt,url\n${PAGE},jučer,x`],
    ['pogrešno zaglavlje', `a,b,c\n${PAGE},2026-12-01T20:00:00Z,x`],
    ['neispravna stranica', 'page,postedAt,url\nprimjer,2026-12-01T20:00:00Z,x']
  ])('odbija: %s', (_, csv) => {
    expect(() => parseReference(csv)).toThrow();
  });
});
