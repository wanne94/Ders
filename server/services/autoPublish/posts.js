// Objave iz run fajlova FB i TG dohvata u zajednički oblik.
const { parsePosts } = require('../tgPoc');
const flatten = ({ fb, tg }) => [
  ...(fb?.pages || []).flatMap((page) => (page.posts || []).map((p) => ({
    key: `fb:${p.postId || p.url}`, sourceUrl: p.url, pageUrl: page.page, handle: page.page,
    text: p.text || '', imageUrl: p.imageUrl || null, postedAt: p.postedAt
  }))),
  ...(tg?.channels || []).flatMap((channel) => (channel.posts || []).map((p) => ({
    key: `tg:${p.id}`, sourceUrl: p.url, pageUrl: null, handle: channel.channel,
    text: p.text || '', imageUrl: p.image || null, postedAt: p.postedAt
  })))
];

const postKeys = (runs) => flatten(runs).map((p) => p.key);

// Neviđene, svježe, s linkom i sadržajem; ista objava iz više runova ulazi jednom
function newPosts({ fb, tg, seen, now, maxAgeHours }) {
  const since = now / 1000 - maxAgeHours * 3600;
  const unique = new Map(flatten({ fb, tg })
    .filter((p) => !seen.has(p.key) && p.postedAt >= since && p.sourceUrl && (p.text || p.imageUrl))
    .map((p) => [p.key, p]));
  return [...unique.values()].sort((a, b) => a.postedAt - b.postedAt);
}

// Telegram linkovi slika isteknu, pa se tada uzima svježi sa stranice kanala
async function downloadImageFor(post, { download, fetchFn = fetch }) {
  try {
    return await download(post.imageUrl);
  } catch (error) {
    if (!post.key.startsWith('tg:')) throw error;
    const response = await fetchFn(`https://t.me/s/${post.handle}`, { signal: AbortSignal.timeout(30000) });
    const fresh = response.status === 200
      && parsePosts(await response.text()).find((p) => `tg:${p.id}` === post.key)?.image;
    if (!fresh) throw error;
    return download(fresh);
  }
}

module.exports = { newPosts, postKeys, downloadImageFor };
