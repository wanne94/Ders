// Uvoz daija i udruženja sa hajnaders.ba. Pravilo: popunjavaju se samo prazna polja.
const { matchDaija } = require('./scraper/matchDaija');

// Njihovo ime -> naše ime za isti zapis (provjereno ručno)
const ALIASES = {
  'Pozitiva Cazin': 'Pozitiva',
  'Semir Vatić': 'Semir Vatrić'
};
const ORG_FILL = ['facebook', 'instagram', 'telegram', 'address'];
const LINK_FIELDS = ['facebook', 'instagram', 'telegram'];

const nameKey = (s) => String(s || '').toLowerCase().replace(/đ/g, 'd')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').sort().join(' ');

const isEmpty = (v) => ['', '.'].includes(String(v ?? '').trim());
const clean = (v) => String(v ?? '').trim();
// Vrijednosti dolaze s tuđeg sajta, a kod nas postaju linkovi
const link = (v) => (/^https:\/\//i.test(clean(v)) ? clean(v) : '');

const aliasByKey = new Map(Object.entries(ALIASES).map(([a, b]) => [nameKey(a), nameKey(b)]));

const KINDS = {
  daija: {
    nameField: 'ime',
    imageField: 'slikaKey',
    rejectSource: (t) => (t.status !== 'odobren' ? `status kod njih: ${t.status}` : null),
    fill: () => ({}),
    create(t, name) {
      const title = clean(t.titula).toLowerCase().match(/\b(prof|mr|dr)\b/)?.[1];
      if (!title) return { reason: `nepoznata titula: "${clean(t.titula)}"` };
      return {
        data: { type: 'Daija', name, title, status: 'approved', biography: clean(t.biografija), shortDescription: clean(t.kratkiOpis) }
      };
    },
    similar: (name, ours) => matchDaija(name, ours)
  },
  organization: {
    nameField: 'naziv',
    imageField: 'logoKey',
    rejectSource: () => null,
    fill(t) {
      const values = { ...t, address: t.adresa };
      const entries = ORG_FILL.map((f) => [f, LINK_FIELDS.includes(f) ? link(values[f]) : clean(values[f])]);
      return Object.fromEntries(entries.filter(([, v]) => !isEmpty(v)));
    },
    create(t, name) {
      if (t.tip !== 'udruzenje') return { reason: `tip "${clean(t.tip)}", pregledati ručno` };
      return {
        data: {
          type: 'Udruženje', name, city: clean(t.grad), address: clean(t.adresa), description: clean(t.opis),
          facebook: link(t.facebook), instagram: link(t.instagram), telegram: link(t.telegram), status: 'approved'
        }
      };
    },
    similar: () => null
  }
};

function planKind(kind, theirs, ours, plan) {
  const spec = KINDS[kind];
  const seen = new Set();
  for (const t of theirs) {
    const name = clean(t[spec.nameField]);
    const skip = (reason) => plan.skipped.push({ kind, name, reason });
    if (!nameKey(name)) { skip('prazno ime'); continue; }

    const key = aliasByKey.get(nameKey(name)) || nameKey(name);
    if (seen.has(key)) { skip('isto ime se kod njih ponavlja'); continue; }
    seen.add(key);

    const rejected = spec.rejectSource(t);
    if (rejected) { skip(rejected); continue; }

    const hits = ours.filter((o) => nameKey(o.name) === key);
    if (hits.length > 1) { skip('kod nas više zapisa s istim imenom'); continue; }
    const imageKey = clean(t[spec.imageField]) || null;

    if (hits.length === 1) {
      const [our] = hits;
      const data = Object.fromEntries(Object.entries(spec.fill(t)).filter(([f]) => isEmpty(our[f])));
      const newImage = isEmpty(our.image) ? imageKey : null;
      if (Object.keys(data).length || newImage) {
        plan.update.push({ kind, id: String(our._id), name: clean(our.name), data, imageKey: newImage });
      }
      continue;
    }

    const similar = spec.similar(name, ours);
    if (similar) { skip(`slično postojećem "${clean(similar.name)}", pregledati ručno`); continue; }

    const { data, reason } = spec.create(t, name);
    if (reason) { skip(reason); continue; }
    plan.create.push({ kind, name, data, imageKey });
  }
}

function buildPlan(theirs, ours) {
  const plan = { create: [], update: [], skipped: [] };
  planKind('daija', theirs.daije, ours.daije, plan);
  planKind('organization', theirs.organizations, ours.organizations, plan);
  return plan;
}

module.exports = { nameKey, isEmpty, buildPlan };
