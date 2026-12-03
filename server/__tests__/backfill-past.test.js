const fs = require('fs');
const os = require('os');
const path = require('path');
const { fetchHistory } = require('../services/tgPoc');
const { parseArgs, backfill } = require('../scripts/backfill-past');

const msg = (id, iso, body = 'Tekst') => `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="kanal/${id}">
<div class="tgme_widget_message_text js-message_text" dir="auto">${body}</div>
<a class="tgme_widget_message_date"><time datetime="${iso}" class="time">x</time></a></div></div>`;
const page = (...m) => `<html>${m.join('')}</html>`;
const reply = (status, body = '') => ({ status, text: async () => body });
const sec = (iso) => Date.parse(iso) / 1000;

describe('fetchHistory', () => {
  test('ide unazad po stranicama i staje na objavi starijoj od granice', async () => {
    const urls = [];
    const pages = {
      'https://t.me/s/kanal': page(msg(8, '2026-11-20T10:00:00+00:00'), msg(9, '2026-11-21T10:00:00+00:00')),
      'https://t.me/s/kanal?before=8': page(msg(6, '2026-10-05T10:00:00+00:00'), msg(7, '2026-10-06T10:00:00+00:00')),
      'https://t.me/s/kanal?before=6': page(msg(4, '2026-09-20T10:00:00+00:00'), msg(5, '2026-10-01T10:00:00+00:00'))
    };
    const fetchFn = async (url) => { urls.push(url); return reply(200, pages[url]); };
    const out = await fetchHistory('kanal', sec('2026-10-01T00:00:00Z'), { fetchFn, pauseMs: 0 });
    expect(urls).toHaveLength(3);
    expect(out.posts.map((p) => p.id).sort()).toEqual(['kanal/5', 'kanal/6', 'kanal/7', 'kanal/8', 'kanal/9']);
    expect(out.error).toBeNull();
  });

  test('429 prekida dohvat i vraća ono što je stiglo', async () => {
    let calls = 0;
    const fetchFn = async () => (++calls === 1
      ? reply(200, page(msg(8, '2026-11-20T10:00:00+00:00')))
      : reply(429));
    const out = await fetchHistory('kanal', sec('2026-10-01T00:00:00Z'), { fetchFn, pauseMs: 0 });
    expect(out).toMatchObject({ blocked: true, error: 'HTTP 429' });
    expect(out.posts).toHaveLength(1);
  });

  test('prazna stranica završava petlju', async () => {
    const out = await fetchHistory('kanal', 0, { fetchFn: async () => reply(200, page()), pauseMs: 0 });
    expect(out.posts).toEqual([]);
  });
});

describe('backfill', () => {
  const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'backfill-'));
  const tgPost = { id: 'kanal/5', url: 'https://t.me/kanal/5', postedAt: sec('2026-10-10T10:00:00Z'), text: 'Predavanje', image: null };

  test('parseArgs traži --from i prihvata kanale', () => {
    expect(() => parseArgs([])).toThrow('--from');
    expect(parseArgs(['--from=2026-10-01', '--limit=5', 'kanal'])).toMatchObject({ from: '2026-10-01', limit: 5, max: 300, channels: ['kanal'] });
  });

  test('prošli termin u periodu se obrađuje, a state.json ostaje netaknut', async () => {
    const stateDir = dir();
    const live = JSON.stringify({ seen: ['tg:stari'] });
    fs.writeFileSync(path.join(stateDir, 'state.json'), live);
    const applied = [];
    const payloads = [];
    const out = await backfill({
      options: { from: '2026-10-01', confirm: true, max: 300, channels: ['kanal'] },
      runDirs: { fb: dir(), tg: dir() }, stateDir, transport: null, log: () => {},
      nowMs: Date.parse('2026-12-01T08:00:00Z'),
      deps: {
        fetchHistory: async () => ({ channel: 'kanal', posts: [tgPost], blocked: false, error: null }),
        remote: async (_, payload) => {
          payloads.push(payload.op);
          if (payload.op === 'snapshot') return { lectures: [], sourceUrls: [], orgs: [], daije: [] };
          applied.push(payload.action);
          return { status: 'created', id: 'x' };
        },
        extract: async () => ({
          isLecture: true, cancelled: false, conflict: false, dateOnPoster: true, confidence: 0.95, title: 'Tema', daijaName: null,
          date: '2026-10-12', time: '19:00', afterPrayer: null, city: 'Sarajevo', organizationName: null, recurring: false, notes: ''
        })
      }
    });
    expect(out.count.skip).toBeUndefined();
    expect(applied).toEqual(['review']);
    expect(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8')).toBe(live);
    expect(JSON.parse(fs.readFileSync(path.join(stateDir, 'backfill-state.json'), 'utf8')).seen).toContain('tg:kanal/5');
  });

  test('ime odbijenog predavača ide na pregled i kad je zapisan dvaput', async () => {
    const out = await backfill({
      options: { from: '2026-10-01', max: 300, channels: ['kanal'] },
      runDirs: { fb: dir(), tg: dir() }, stateDir: dir(), transport: null, log: () => {},
      nowMs: Date.parse('2026-12-01T08:00:00Z'),
      deps: {
        fetchHistory: async () => ({ channel: 'kanal', posts: [tgPost], blocked: false, error: null }),
        remote: async () => ({
          lectures: [], sourceUrls: [], orgs: [], daije: [],
          rejectedDaije: [{ name: 'Odbijeni Predavač' }, { name: 'Odbijeni Predavač' }]
        }),
        extract: async () => ({
          isLecture: true, cancelled: false, conflict: false, dateOnPoster: true, confidence: 0.95, title: 'Tema',
          daijaName: 'Odbijeni Predavač', date: '2026-10-12', time: '19:00', city: 'Sarajevo', recurring: false
        })
      }
    });
    expect(out.items[0].reasons).toContain('predavač "Odbijeni Predavač" je ranije odbijen');
  });

  test('termin prije --from se preskače', async () => {
    const out = await backfill({
      options: { from: '2026-10-01', max: 300, channels: ['kanal'] },
      runDirs: { fb: dir(), tg: dir() }, stateDir: dir(), transport: null, log: () => {},
      nowMs: Date.parse('2026-12-01T08:00:00Z'),
      deps: {
        fetchHistory: async () => ({ channel: 'kanal', posts: [tgPost], blocked: false, error: null }),
        remote: async () => ({ lectures: [], sourceUrls: [], orgs: [], daije: [] }),
        extract: async () => ({ isLecture: true, date: '2026-09-20', time: '19:00', confidence: 1, title: 'T', city: 'S' })
      }
    });
    expect(out.count).toEqual({ skip: 1 });
  });

  test('STOP fajl zaustavlja upis', async () => {
    const stateDir = dir();
    fs.writeFileSync(path.join(stateDir, 'STOP'), '');
    await expect(backfill({
      options: { from: '2026-10-01', confirm: true, max: 300, channels: [] }, runDirs: { fb: dir(), tg: dir() }, stateDir, log: () => {}
    })).rejects.toThrow('STOP');
  });
});

describe('decide relaxed (samo backfill)', () => {
  const { decide } = require('../services/autoPublish/decide');
  const base = {
    extracted: { isLecture: true, cancelled: false, conflict: false, dateOnPoster: true, confidence: 0.95, title: 'Tema', daijaName: 'Nepoznat Predavač',
      date: '2026-10-12', time: '19:00', afterPrayer: null, city: 'Sarajevo', organizationName: 'Org', recurring: false },
    text: '', daija: null, org: null, hasImage: true, lectures: [], now: { date: '2026-10-01', time: '00:00' }, before: '2026-12-01'
  };
  const withE = (over) => ({ ...base, extracted: { ...base.extracted, ...over } });

  test('redovna pravila ostaju: nepoznat predavač, bez teme i vremena idu na pregled', () => {
    expect(decide(base).action).toBe('review');
    expect(decide(withE({ title: '', daijaName: null })).action).toBe('review');
    expect(decide({ ...withE({ time: '' }), daija: { _id: 'd' } }).action).toBe('review');
  });

  test('relaxed objavljuje: predavač nije u bazi, bez teme, bez vremena', () => {
    expect(decide({ ...base, relaxed: true }).action).toBe('publish');
    expect(decide({ ...withE({ title: '', time: '' }), relaxed: true }).action).toBe('publish');
  });

  test('relaxed: Halka Kur\'ana bez predavača i ponavljajuća se objavljuje, ostalo bez predavača ne', () => {
    const halka = withE({ title: 'Halka Kur\'ana', daijaName: null, recurring: true });
    expect(decide({ ...halka, org: { _id: 'o', name: 'Org' }, relaxed: true }).action).toBe('publish');
    expect(decide({ ...halka, relaxed: true }).action).toBe('review');
    expect(decide(halka).action).toBe('review');
    expect(decide({ ...withE({ daijaName: null }), relaxed: true }).action).toBe('review');
    expect(decide({ ...withE({ recurring: true }), relaxed: true }).action).toBe('review');
  });

  test.each(['2026-12-01', '2026-12-20'])('relaxed ne dira današnje i buduće termine: %s', (date) => {
    expect(decide({ ...withE({ date }), relaxed: true }).action).toBe('skip');
  });

  test('relaxed bez granice ne objavljuje ništa', () => {
    expect(decide({ ...base, before: undefined, relaxed: true }).action).toBe('skip');
  });

  test('odbijen predavač uvijek ide na pregled', () => {
    expect(decide({ ...base, rejectedDaija: true, relaxed: true }).action).toBe('review');
  });

  test('relaxed ne ublažava otkazivanje, grad, sigurnost ni plakat', () => {
    expect(decide({ ...withE({ confidence: 0.5 }), relaxed: true }).action).toBe('review');
    expect(decide({ ...withE({ city: '' }), relaxed: true }).action).toBe('review');
    expect(decide({ ...base, hasImage: false, relaxed: true }).action).toBe('review');
    expect(decide({ ...base, text: 'predavanje se otkazuje', relaxed: true }).action).toBe('review');
  });
});
