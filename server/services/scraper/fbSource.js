// Dohvat objava sa FB stranica organizacija u zajednički oblik za processItem.
const { planPages, normalizeSourceUrl } = require('./facebookUrl');
const { parseFeed } = require('./fbParseFeed');
const { BlockedError } = require('./fbCollect');

const PAUSE_MS = 5000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const toItem = (post, org) => ({
  source: 'fb_post',
  sourceUrl: post.url && normalizeSourceUrl(post.url),
  postId: post.postId,
  text: post.text,
  imageUrl: post.imageUrl,
  postedAt: new Date(post.postedAt * 1000),
  org
});

// collect(url) vraća { payloads }; BlockedError iz njega prekida sve stranice.
async function fetchPages({ orgs, collect, since, limit, pauseMs = PAUSE_MS }) {
  const { targets, unusable } = planPages(orgs);
  const items = [];
  const failed = [];
  const warnings = [];
  let rawCount = 0;

  for (const [index, { org, url }] of targets.entries()) {
    if (index && pauseMs) await sleep(pauseMs);
    try {
      const { posts } = parseFeed((await collect(url)).payloads);
      // Prazan feed znači da dohvat nije uspio, a ne da nema novosti
      if (!posts.length) throw new Error('0 objava');
      rawCount += posts.length;

      // Bez teksta i slike (npr. gola podijeljena objava) nema šta slati Claudeu
      const recent = posts.map((post) => toItem(post, org))
        .filter((item) => item.postedAt >= since && (item.text || item.imageUrl));
      recent.filter((item) => !item.sourceUrl)
        .forEach((item) => warnings.push(`Objava bez linka (${org.name?.trim()}, postId ${item.postId})`));
      items.push(...recent.filter((item) => item.sourceUrl)
        .sort((a, b) => b.postedAt - a.postedAt)
        .slice(0, limit));
    } catch (error) {
      if (error instanceof BlockedError) throw error;
      failed.push({ org, url, error: error.message });
    }
  }

  return { items, unusable, failed, warnings, rawCount };
}

module.exports = { fetchPages };
