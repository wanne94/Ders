// Izvještaj probnog testa prema ručnoj referenci. Pragovi su iz dizajna.
const { normalizeSourceUrl } = require('../scraper/apifySource');
const { comparePosts } = require('./compare');

// Ručno upisano vrijeme ima tačnost do minute
const REFERENCE_TOLERANCE_SEC = 120;

const normalize = (url) => (url ? normalizeSourceUrl(url, 'facebook')?.toLowerCase() || null : null);
const ratio = (part, total) => (total ? part / total : 0);

// Sve različite objave jedne stranice kroz sva pokretanja
function collectPosts(runs) {
  const pages = new Map();
  for (const result of runs.flatMap((run) => run.pages)) {
    if (!pages.has(result.page)) pages.set(result.page, []);
    const known = pages.get(result.page);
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
  const postsOf = (item) => pages.get(normalizeSourceUrl(item.page, 'facebook')) || [];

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

const succeeded = (run) => Boolean(run.finishedAt) && !run.blocked && run.pages.every((p) => p.ok && !p.noControl);

function buildReport(runs, reference) {
  const pages = collectPosts(runs);
  const matches = matchReference(pages, reference);

  const coverage = ratio(matches.size, reference.length);
  const browserWithLink = ratio([...matches.values()].filter((p) => p.browserWithLink).length, reference.length);
  const executed = runs.length;
  const successRate = ratio(runs.filter(succeeded).length, executed);
  const blocked = runs.filter((run) => run.blocked).length;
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
