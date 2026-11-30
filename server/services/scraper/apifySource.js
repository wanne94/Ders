// Apify actori: pokretanje i normalizacija izlaza u zajednički oblik.
// Imena ulaznih polja razlikuju se po actoru. Provjeriti na
// https://apify.com/<actor>/input-schema prije mijenjanja.
const ACTORS = {
  fb_post: 'apify/facebook-posts-scraper',
  fb_event: 'apify/facebook-events-scraper',
  ig_post: 'apify/instagram-scraper'
};

const DOMAINS = {
  facebook: ['facebook.com', 'fb.com'],
  instagram: ['instagram.com']
};

// Query parametri koji identifikuju sadržaj; sve ostalo je tracking.
const KEEP_PARAMS = ['story_fbid', 'fbid', 'id'];

// Vraća kanonski https URL ili null ako vrijednost nije upotrebljiv link na tu platformu.
function normalizeSourceUrl(value, platform) {
  const raw = String(value || '').trim();
  if (!raw || /\s/.test(raw)) return null;
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!DOMAINS[platform].some((d) => host === d || host.endsWith(`.${d}`))) return null;

  const path = url.pathname.replace(/\/+$/, '');
  if (!path) return null;

  const params = new URLSearchParams();
  if (platform === 'facebook') {
    KEEP_PARAMS.forEach((p) => { if (url.searchParams.has(p)) params.set(p, url.searchParams.get(p)); });
  }
  const query = params.toString();
  return `https://www.${platform}.com${path}${query ? `?${query}` : ''}`;
}

// Events actor ne prihvata /PAGE/events, samo /PAGE/upcoming_hosted_events.
// Za ostale oblike linkova podrška nije dokumentovana pa ih preskačemo.
const NOT_VANITY = ['share', 'p', 'profile.php', 'pages', 'people', 'groups', 'events'];
function toEventsUrl(pageUrl) {
  const segments = new URL(pageUrl).pathname.split('/').filter(Boolean);
  if (segments.length !== 1 || NOT_VANITY.includes(segments[0])) return null;
  return `https://www.facebook.com/${segments[0]}/upcoming_hosted_events`;
}

const platformOf = (source) => (source === 'ig_post' ? 'instagram' : 'facebook');

// Koje organizacije imaju upotrebljiv link za dati izvor
function planSource(source, orgs) {
  const platform = platformOf(source);
  const targets = [];
  const unusable = [];
  for (const org of orgs) {
    const value = String(org[platform] || '').trim();
    if (!value) continue;
    let url = normalizeSourceUrl(value, platform);
    if (url && source === 'fb_event') url = toEventsUrl(url);
    if (url) targets.push({ org, url });
    else unusable.push({ org, value });
  }
  return { targets, unusable };
}

function buildInput(source, urls, { limit, since }) {
  if (source === 'fb_post') return { startUrls: urls.map((url) => ({ url })), resultsLimit: limit, onlyPostsNewerThan: since };
  if (source === 'fb_event') return { startUrls: urls, maxEvents: limit }; // events actor traži stringove, ne { url }
  return { directUrls: urls, resultsType: 'posts', resultsLimit: limit, onlyPostsNewerThan: since };
}

const toDate = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

const NORMALIZERS = {
  fb_post(item) {
    const media = item.media || [];
    const photo = media.find((m) => m.photo_image?.uri);
    const ocr = media.map((m) => m.ocrText).filter(Boolean).join('\n');
    return {
      text: [item.text, ocr && `Tekst sa slike (OCR): ${ocr}`].filter(Boolean).join('\n\n'),
      imageUrl: photo?.photo_image.uri || media.find((m) => m.thumbnail)?.thumbnail || null,
      postedAt: toDate(item.time)
    };
  },
  fb_event(item) {
    if (item.isCanceled || item.isPast) return null;
    const fields = [
      ['Naziv eventa', item.name],
      ['Opis', item.description],
      ['Vrijeme (tekst)', item.dateTimeSentence],
      ['Početak (UTC)', item.utcStartDate],
      ['Mjesto', item.location?.name],
      ['Adresa', item.address],
      ['Grad', item.location?.city],
      ['Organizator', item.organizedBy]
    ];
    return {
      text: fields.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n'),
      imageUrl: item.imageUrl || null,
      postedAt: null
    };
  },
  ig_post(item) {
    return { text: item.caption || '', imageUrl: item.displayUrl || null, postedAt: toDate(item.timestamp) };
  }
};

function normalizeItem(source, item) {
  if (!item || item.error) return null;
  const sourceUrl = normalizeSourceUrl(item.url, platformOf(source));
  const content = sourceUrl && NORMALIZERS[source](item);
  if (!content || (!content.text && !content.imageUrl)) return null;
  return { source, sourceUrl, ...content };
}

// Pokreće actor za sve organizacije odjednom i vraća normalizovane stavke s pripadajućom organizacijom.
async function fetchSource(client, source, orgs, options) {
  const { targets, unusable } = planSource(source, orgs);
  if (!targets.length) return { items: [], unusable, rawCount: 0 };

  const run = await client.actor(ACTORS[source]).call(buildInput(source, targets.map((t) => t.url), options));
  if (run.status !== 'SUCCEEDED') throw new Error(`Actor ${ACTORS[source]} završio sa statusom ${run.status}`);
  const { items: rawItems } = await client.dataset(run.defaultDatasetId).listItems();

  const platform = platformOf(source);
  const key = (value) => normalizeSourceUrl(value, platform)?.toLowerCase();
  const orgByUrl = new Map(targets.map((t) => [t.url.toLowerCase(), t.org]));

  const items = [];
  for (const raw of rawItems) {
    const item = normalizeItem(source, raw);
    if (!item) continue;
    const org = orgByUrl.get(key(raw.inputUrl || raw.facebookUrl)) || (targets.length === 1 ? targets[0].org : null);
    items.push({ ...item, org });
  }
  return { items, unusable, rawCount: rawItems.length };
}

module.exports = { ACTORS, normalizeSourceUrl, toEventsUrl, planSource, buildInput, normalizeItem, fetchSource };
