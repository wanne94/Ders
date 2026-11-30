const fs = require('fs');
const os = require('os');
const path = require('path');
const { runPage, runAll } = require('../services/fbPoc/runPage');
const { BlockedError } = require('../services/fbPoc/collect');

const PAGE = 'https://www.facebook.com/primjer';
const pluginHtml = (...times) => `"timelinePosts":${JSON.stringify(times.map((createdTime) => ({ createdTime })))}`;
const feed = (...times) => ({
  type: 'graphql',
  body: times.map((time) => JSON.stringify({
    label: '$stream$timeline_list_feed_units',
    data: { node: { post_id: String(time), comet_sections: { content: { story: { wwwURL: `${PAGE}/posts/${time}?__cft__=x` } }, t: { creation_time: time } } } }
  })).join('\n')
});
const deps = (pluginTimes, browserTimes, extra = {}) => ({
  plugin: async () => pluginHtml(...pluginTimes),
  browser: async () => ({ payloads: [feed(...browserTimes)], stoppedBecause: 'found', captureErrors: 0, ...extra })
});
const FIVE = [100, 1000, 2000, 3000, 4000];
const boom = async () => { throw new Error('pad'); };

describe('runPage', () => {
  test('sve se poklapa: ok, bez upozorenja, linkovi očišćeni', async () => {
    const result = await runPage(PAGE, FIVE, deps(FIVE, FIVE));
    expect(result).toMatchObject({ page: PAGE, ok: true, noControl: false, errors: [], warnings: [], stoppedBecause: 'found' });
    expect(result.browserPosts[0].url).toBe(`${PAGE}/posts/100`);
    expect(result.comparison.both).toHaveLength(5);
  });

  test('isDone postaje tačan kad browser ima sve iz Plugina', async () => {
    const seen = [];
    await runPage(PAGE, null, {
      plugin: async () => pluginHtml(100, 1000),
      browser: async (isDone) => {
        seen.push(isDone([feed(100)]), isDone([feed(100, 1000)]));
        return { payloads: [feed(100, 1000)], stoppedBecause: 'found', captureErrors: 0 };
      }
    });
    expect(seen).toEqual([false, true]);
  });

  test('Plugin padne: bez kontrole, browser se ipak pokreće', async () => {
    const result = await runPage(PAGE, null, { ...deps(FIVE, [100]), plugin: boom });
    expect(result).toMatchObject({ ok: false, noControl: true });
    expect(result.browserPosts).toHaveLength(1);
  });

  test.each([['baca', boom], ['vrati 0 objava', deps(FIVE, []).browser]])('browser %s: nije ok', async (_, browser) => {
    const result = await runPage(PAGE, null, { ...deps(FIVE, []), browser });
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.warnings.join()).toContain(PAGE);
  });

  test('samo-plugin daje upozorenje s linkom stranice', async () => {
    const result = await runPage(PAGE, null, deps(FIVE, [100]));
    expect(result.warnings).toEqual([expect.stringMatching(new RegExp(`samo-plugin: 4 .*${PAGE}`))]);
  });

  test('neparsirani dijelovi i nesnimljeni odgovori daju upozorenja', async () => {
    const result = await runPage(PAGE, null, {
      ...deps([100], [100]),
      browser: async () => ({ payloads: [feed(100), { type: 'graphql', body: '{loše' }], stoppedBecause: 'wall', captureErrors: 2 })
    });
    expect(result.warnings).toHaveLength(2);
  });

  test('svih 5 novih od prošlog puta upozorava, prvi put ne', async () => {
    expect((await runPage(PAGE, [1], deps(FIVE, FIVE))).warnings).toEqual([expect.stringContaining('ispalo')]);
    expect((await runPage(PAGE, null, deps(FIVE, FIVE))).warnings).toEqual([]);
  });

  test.each(['plugin', 'browser'])('BlockedError iz %s prolazi dalje', async (source) => {
    const blocked = { ...deps(FIVE, FIVE), [source]: async () => { throw new BlockedError('429'); } };
    await expect(runPage(PAGE, null, blocked)).rejects.toThrow(BlockedError);
  });
});

describe('runAll', () => {
  let outDir;
  beforeEach(() => { outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbpoc-')); });
  afterEach(() => fs.rmSync(outDir, { recursive: true, force: true }));

  const pages = [PAGE, `${PAGE}2`];
  const readRun = () => JSON.parse(fs.readFileSync(path.join(outDir, fs.readdirSync(outDir).find((f) => f.startsWith('run-'))), 'utf8'));
  const ok = () => deps(FIVE, FIVE);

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

  test('Plugin padne: staro stanje se čuva', async () => {
    await runAll({ pages: [PAGE], outDir, depsFor: ok });
    await runAll({ pages: [PAGE], outDir, depsFor: () => ({ ...ok(), plugin: boom }) });
    expect(JSON.parse(fs.readFileSync(path.join(outDir, 'state.json'), 'utf8'))[PAGE]).toEqual(FIVE);
  });

  test('blokada prekida sve, pravi BLOCKED i sprečava naredno pokretanje', async () => {
    const depsFor = jest.fn(() => ({ ...ok(), plugin: async () => { throw new BlockedError('HTTP 429'); } }));
    const run = await runAll({ pages, outDir, depsFor });
    expect(run.blocked).toBe(true);
    expect(depsFor).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(outDir, 'BLOCKED'), 'utf8')).toContain('429');
    await expect(runAll({ pages, outDir, depsFor })).rejects.toThrow('BLOCKED');
    expect(depsFor).toHaveBeenCalledTimes(1);
  });
});
