// Facebook linkovi: kanonski oblik i izbor stranica za dohvat.
const DOMAINS = ['facebook.com', 'fb.com'];

// Query parametri koji identifikuju sadržaj; sve ostalo je tracking.
const KEEP_PARAMS = ['story_fbid', 'fbid', 'id'];

// Vraća kanonski https URL ili null ako vrijednost nije upotrebljiv FB link.
function normalizeSourceUrl(value) {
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
  if (!DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return null;

  const path = url.pathname.replace(/\/+$/, '');
  if (!path) return null;

  const params = new URLSearchParams();
  KEEP_PARAMS.forEach((p) => { if (url.searchParams.has(p)) params.set(p, url.searchParams.get(p)); });
  const query = params.toString();
  return `https://www.facebook.com${path}${query ? `?${query}` : ''}`;
}

// Koje organizacije imaju upotrebljiv FB link
function planPages(orgs) {
  const targets = [];
  const unusable = [];
  for (const org of orgs) {
    const value = String(org.facebook || '').trim();
    if (!value) continue;
    const url = normalizeSourceUrl(value);
    if (url) targets.push({ org, url });
    else unusable.push({ org, value });
  }
  return { targets, unusable };
}

module.exports = { normalizeSourceUrl, planPages };
