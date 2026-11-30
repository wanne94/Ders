// Izvještaj probnog testa prema ručnoj referenci. Pragovi su iz dizajna.
const { normalizeSourceUrl } = require('../scraper/apifySource');
const { comparePosts } = require('./compare');

// Ručno upisano vrijeme ima tačnost do minute
const REFERENCE_TOLERANCE_SEC = 120;

const normalize = (url) => (url ? normalizeSourceUrl(url, 'facebook')?.toLowerCase() || null : null);
const ratio = (part, total) => (total ? part / total : 0);

// Termini iz crona, po lokalnom vremenu; 14 dana po 2 termina
const SLOT_HOURS = [8, 20];
const SLOT_GRACE_MIN = 15;
const TEST_DAYS = 14;
const PAGE_COUNT = 3;

// Prvi run svakog termina unutar testa. Ručna pokretanja i ponavljanja se ne računaju.
function scheduledRuns(runs, start) {
  const [year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start || '')?.slice(1).map(Number) || [];
  if (!year) throw new Error('Izvještaj: start mora biti datum početka testa (YYYY-MM-DD)');
  const slots = new Map();
  for (const run of [...runs].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))) {
    const at = new Date(run.startedAt);
    // UTC aritmetika nad lokalnim datumom, da pomjeranje sata ne smeta
    const index = (Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) - Date.UTC(year, month - 1, day)) / 86400000;
    if (!(index >= 0 && index < TEST_DAYS) || !SLOT_HOURS.includes(at.getHours()) || at.getMinutes() >= SLOT_GRACE_MIN) continue;
    const key = `${index}-${at.getHours()}`;
    if (!slots.has(key)) slots.set(key, run);
  }
  return [...slots.values()];
}

const pageSet = (run) => run.pages.map((p) => p.page.toLowerCase()).sort().join(' ');

// Najčešći skup stranica među terminima; mora imati tačno 3 stranice
function expectedPageSet(runs) {
  const counts = new Map();
  for (const run of runs) counts.set(pageSet(run), (counts.get(pageSet(run)) || 0) + 1);
  const [set] = [...counts].sort((a, b) => b[1] - a[1])[0] || [''];
  return new Set(set.split(' ')).size === PAGE_COUNT ? set : null;
}

// Sve različite objave jedne stranice kroz sva pokretanja
function collectPosts(runs) {
  const pages = new Map();
  for (const result of runs.flatMap((run) => run.pages)) {
    const key = result.page.toLowerCase();
    if (!pages.has(key)) pages.set(key, []);
    const known = pages.get(key);
    // Browser prvo (ima link), pa objave Plugina koje mu ne odgovaraju
    const inRun = [...result.browserPosts, ...comparePosts(result.pluginPosts, result.browserPosts).pluginOnly];
    for (const post of inRun) {
      const fromBrowser = result.browserPosts.includes(post);
      const url = normalize(post.url);
      const same = known.find((k) => (url && k.urls.has(url)) || k.postedAt === post.postedAt);
      const entry = same || { postedAt: post.postedAt, urls: new Set(), browserWithLink: false };
      if (!same) known.push(entry);
      if (url) entry.urls.add(url);
      if (fromBrowser && url) entry.browserWithLink = true;
    }
  }
  return pages;
}

// Prvo po linku, zatim po najbližem vremenu; svaka objava pokriva najviše jednu referencu
function matchReference(pages, reference) {
  const used = new Set();
  const matches = new Map();
  const take = (item, post) => { matches.set(item, post); used.add(post); };
  const postsOf = (item) => pages.get(normalize(item.page)) || [];

  for (const item of reference) {
    const url = normalize(item.url);
    const post = url && postsOf(item).find((p) => !used.has(p) && p.urls.has(url));
    if (post) take(item, post);
  }

  const candidates = reference.filter((item) => !matches.has(item)).flatMap((item) => postsOf(item)
    .map((post) => ({ item, post, diff: Math.abs(post.postedAt - item.postedAt) }))
    .filter((c) => c.diff <= REFERENCE_TOLERANCE_SEC));
  for (const { item, post } of candidates.sort((a, b) => a.diff - b.diff)) {
    if (!matches.has(item) && !used.has(post)) take(item, post);
  }
  return matches;
}

const succeeded = (run, expected) => Boolean(run.finishedAt) && !run.blocked
  && pageSet(run) === expected && run.pages.every((p) => p.ok && !p.noControl);

function buildReport(allRuns, reference, { start } = {}) {
  const runs = scheduledRuns(allRuns, start);
  const expected = expectedPageSet(runs);
  const pages = collectPosts(runs);
  const matches = matchReference(pages, reference);

  const coverage = ratio(matches.size, reference.length);
  const browserWithLink = ratio([...matches.values()].filter((p) => p.browserWithLink).length, reference.length);
  const executed = runs.length;
  const successRate = ratio(runs.filter((run) => succeeded(run, expected)).length, executed);
  // Blokada se broji i kad je nastala u ručnom pokretanju
  const blocked = allRuns.filter((run) => run.blocked).length;
  const unwarned = runs.flatMap((run) => run.pages)
    .filter((p) => p.comparison.pluginOnly.length && !p.warnings.some((w) => w.startsWith('samo-plugin'))).length;
  const changedLinks = [...pages].flatMap(([page, posts]) => posts
    .filter((p) => p.urls.size > 1)
    .map((p) => ({ page, postedAt: p.postedAt, urls: [...p.urls] })));

  return {
    coverage,
    browserWithLink,
    successRate,
    executed,
    missed: TEST_DAYS * SLOT_HOURS.length - executed,
    ignored: allRuns.length - executed,
    blocked,
    unwarned,
    changedLinks,
    missing: reference.filter((item) => !matches.has(item)),
    passed: reference.length > 0 && coverage === 1 && browserWithLink >= 0.8 && successRate >= 0.9
      && executed >= 20 && blocked === 0 && unwarned === 0
  };
}

function parseReference(csv) {
  const [header, ...rows] = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (header !== 'page,postedAt,url') throw new Error('Referenca: zaglavlje mora biti "page,postedAt,url"');
  return rows.map((row) => {
    const [page, time, ...url] = row.split(',').map((v) => v.trim());
    const ms = Date.parse(time);
    if (!/(Z|[+-]\d{2}:?\d{2})$/.test(time || '') || Number.isNaN(ms)) throw new Error(`Referenca: vrijeme mora biti ISO 8601 sa zonom: "${row}"`);
    if (!normalizeSourceUrl(page, 'facebook')) throw new Error(`Referenca: neispravna stranica: "${row}"`);
    return { page, postedAt: ms / 1000, url: url.join(',') };
  });
}

module.exports = { buildReport, parseReference };
