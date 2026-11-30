const fs = require('fs');
const os = require('os');
const path = require('path');
const { withBlockMarker } = require('../services/scraper/blockMarker');
const { BlockedError } = require('../services/scraper/fbCollect');
const { parseArgs } = require('../scripts/scrape-lectures');

describe('parseArgs', () => {
  const NOW = new Date('2026-11-30T12:00:00Z');

  test('podrazumijeva 10 objava i zadnjih 14 dana', () => {
    expect(parseArgs([], NOW)).toEqual({ limit: 10, since: new Date('2026-11-16T12:00:00Z') });
  });

  test('prima --since i --limit', () => {
    expect(parseArgs(['--since=7 days', '--limit=3'], NOW)).toEqual({ limit: 3, since: new Date('2026-11-23T12:00:00Z') });
    expect(parseArgs(['--since=1 day'], NOW).since).toEqual(new Date('2026-11-29T12:00:00Z'));
  });

  test.each(['--since=2 weeks', '--since=0 days', '--since=', '--source=fb', '--limit=0'])('odbija %s', (arg) => {
    expect(() => parseArgs([arg], NOW)).toThrow('Nepoznata ili neispravna opcija');
  });

  test('--no-ai ne ide uz --confirm', () => {
    expect(() => parseArgs(['--no-ai', '--confirm'], NOW)).toThrow('--no-ai');
  });
});

describe('withBlockMarker', () => {
  let dir;
  beforeEach(() => { dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scrape-state-')), 'state'); });
  afterEach(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));

  test('uspješan rad vraća rezultat i ne pravi oznaku', async () => {
    await expect(withBlockMarker(dir, async () => 'ok')).resolves.toBe('ok');
    expect(fs.existsSync(path.join(dir, 'BLOCKED'))).toBe(false);
  });

  test('BlockedError ostavlja oznaku, a sljedeće pokretanje se odbija bez dohvata', async () => {
    await expect(withBlockMarker(dir, async () => { throw new BlockedError('HTTP 429'); })).rejects.toThrow(BlockedError);
    expect(fs.readFileSync(path.join(dir, 'BLOCKED'), 'utf8')).toContain('HTTP 429');

    const next = jest.fn();
    await expect(withBlockMarker(dir, next)).rejects.toThrow('BLOCKED');
    expect(next).not.toHaveBeenCalled();
  });

  test('obična greška ne ostavlja oznaku', async () => {
    await expect(withBlockMarker(dir, async () => { throw new Error('mreža'); })).rejects.toThrow('mreža');
    expect(fs.existsSync(path.join(dir, 'BLOCKED'))).toBe(false);
  });
});
