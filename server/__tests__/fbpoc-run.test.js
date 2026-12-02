const fs = require('fs');
const os = require('os');
const path = require('path');
const { runPage, runAll } = require('../services/fbPoc/runPage');
const { BlockedError } = require('../services/scraper/fbCollect');

const PAGE = 'https://www.facebook.com/primjer';
const feed = (...times) => ({
  type: 'graphql',
  body: times.map((time) => JSON.stringify({
    label: '$stream$timeline_list_feed_units',
    data: { node: { post_id: String(time), comet_sections: { content: { story: { wwwURL: `${PAGE}/posts/${time}?__cft__=x` } }, t: { creation_time: time } } } }
  })).join('\n')
});
const deps = (times, extra = {}) => ({
  browser: async () => ({ payloads: [feed(...times)], stoppedBecause: 'wall', captureErrors: 0, ...extra })
});
const FIVE = [100, 1000, 2000, 3000, 4000];
const boom = async () => { throw new Error('pad'); };

describe('runPage', () => {
  test('browseru se šalju poznata vremena objava', async () => {
    const browser = jest.fn(async () => ({ payloads: [feed(...FIVE)], stoppedBecause: 'known', captureErrors: 0 }));
    await runPage(PAGE, FIVE, { browser });
    expect(browser).toHaveBeenCalledWith(expect.objectContaining({ knownPostTimes: FIVE }));
  });

  test('browseru se šalje granica starosti od 96h', async () => {
    const browser = jest.fn(async () => ({ payloads: [feed(...FIVE)], stoppedBecause: 'old', captureErrors: 0 }));
    const before = Math.floor(Date.now() / 1000) - 96 * 3600;
    await runPage(PAGE, null, { browser });
    const { minPostedAt } = browser.mock.calls[0][0];
    expect(minPostedAt).toBeGreaterThanOrEqual(before);
    expect(minPostedAt).toBeLessThanOrEqual(before + 5);
  });

  test('objave dobijene: ok, bez upozorenja, linkovi očišćeni', async () => {
    const result = await runPage(PAGE, FIVE, deps(FIVE));
    expect(result).toMatchObject({ page: PAGE, ok: true, errors: [], warnings: [], stoppedBecause: 'wall' });
    expect(result.posts).toHaveLength(5);
    expect(result.posts[0].url).toBe(`${PAGE}/posts/100`);
  });

  test.each([['baca', boom], ['vrati 0 objava', deps([]).browser]])('browser %s: nije ok', async (_, browser) => {
    const result = await runPage(PAGE, null, { browser });
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(1);
  });

  test('preusmjerenje na login daje jasnu grešku umjesto "0 objava"', async () => {
    const browser = async () => ({ payloads: [], stoppedBecause: 'login' });
    const result = await runPage(PAGE, null, { browser });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(['Facebook preusmjerio na prijavu (login)']);
    expect(result.stoppedBecause).toBe('login');
  });

  test('neparsirani dijelovi i nesnimljeni odgovori daju upozorenja', async () => {
    const result = await runPage(PAGE, null, {
      browser: async () => ({ payloads: [feed(100), { type: 'graphql', body: '{loše' }], stoppedBecause: 'wall', captureErrors: 2 })
    });
    expect(result.warnings).toHaveLength(2);
  });

  test('nijedna objava iz prošlog pokretanja: upozorenje o mogućoj rupi', async () => {
    expect((await runPage(PAGE, [1, 2], deps(FIVE))).warnings).toEqual([expect.stringContaining('ispalo')]);
    expect((await runPage(PAGE, [1, 100], deps(FIVE))).warnings).toEqual([]);
    expect((await runPage(PAGE, null, deps(FIVE))).warnings).toEqual([]);
  });

  test('BlockedError prolazi dalje', async () => {
    await expect(runPage(PAGE, null, { browser: async () => { throw new BlockedError('429'); } })).rejects.toThrow(BlockedError);
  });
});

describe('runAll', () => {
  let outDir;
  beforeEach(() => { outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbpoc-')); });
  afterEach(() => fs.rmSync(outDir, { recursive: true, force: true }));

  const pages = [PAGE, `${PAGE}2`];
  const readRun = () => JSON.parse(fs.readFileSync(path.join(outDir, fs.readdirSync(outDir).find((f) => f.startsWith('run-'))), 'utf8'));
  const ok = () => deps(FIVE);

  test('upisuje run i stanje', async () => {
    const run = await runAll({ pages, outDir, depsFor: ok });
    expect(readRun()).toMatchObject({ blocked: false, finishedAt: run.finishedAt });
    expect(readRun().pages).toHaveLength(2);
    expect(JSON.parse(fs.readFileSync(path.join(outDir, 'state.json'), 'utf8'))[PAGE]).toEqual(FIVE);
  });

  test('pad usred pokretanja ostavlja run bez finishedAt s obrađenim stranicama', async () => {
    let calls = 0;
    const depsFor = () => { if (++calls === 2) throw new Error('proces pao'); return ok(); };
    await expect(runAll({ pages, outDir, depsFor })).rejects.toThrow('proces pao');
    expect(readRun().finishedAt).toBeUndefined();
    expect(readRun().pages).toHaveLength(1);
  });

  test('oštećen state.json: radi i upozorava', async () => {
    fs.writeFileSync(path.join(outDir, 'state.json'), '{nije json');
    const run = await runAll({ pages: [PAGE], outDir, depsFor: ok });
    expect(run.pages[0].ok).toBe(true);
    expect(run.pages[0].warnings.join()).toContain('state.json');
  });

  test('browser padne: staro stanje se čuva', async () => {
    await runAll({ pages: [PAGE], outDir, depsFor: ok });
    await runAll({ pages: [PAGE], outDir, depsFor: () => ({ browser: boom }) });
    expect(JSON.parse(fs.readFileSync(path.join(outDir, 'state.json'), 'utf8'))[PAGE]).toEqual(FIVE);
  });

  test('blokada prekida sve, pravi BLOCKED i sprečava naredno pokretanje', async () => {
    const depsFor = jest.fn(() => ({ browser: async () => { throw new BlockedError('HTTP 429'); } }));
    const run = await runAll({ pages, outDir, depsFor });
    expect(run.blocked).toBe(true);
    expect(depsFor).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(outDir, 'BLOCKED'), 'utf8')).toContain('429');
    await expect(runAll({ pages, outDir, depsFor })).rejects.toThrow('BLOCKED');
    expect(depsFor).toHaveBeenCalledTimes(1);
  });
});
