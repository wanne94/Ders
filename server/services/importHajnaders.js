// Uvoz daija i udruženja sa hajnaders.ba. Pravilo: popunjavaju se samo prazna polja.
const fs = require('fs');
const { matchDaija } = require('./scraper/matchDaija');
const Daija = require('../models/Daija');
const Organization = require('../models/Organization');

const MODELS = { daija: Daija, organization: Organization };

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

// Sve riječi jednog imena nalaze se u drugom
function wordsContained(a, b) {
  const [short, long] = [a, b].map((s) => nameKey(s).split(' ')).sort((x, y) => x.length - y.length);
  return Boolean(short[0]) && short.every((word) => long.includes(word));
}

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
    // Jedan po jedan: matchDaija vraća null kad je pogodaka više
    similar: (name, ours) => ours.find((o) => matchDaija(name, [o])),
    updateWarnings: () => [],
    createWarnings: () => []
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
    similar: () => null,
    updateWarnings: (t, our) => (clean(t.grad) && clean(our.city) && nameKey(t.grad) !== nameKey(our.city)
      ? [`grad: kod nas "${clean(our.city)}", kod njih "${clean(t.grad)}"`] : []),
    createWarnings: (name, ours) => ours.filter((o) => wordsContained(name, o.name))
      .map((o) => `slično ime kod nas: "${clean(o.name)}"`)
  }
};

const withWarnings = (item, warnings) => (warnings.length ? { ...item, warnings } : item);

function planKind(kind, theirs, ours, plan) {
  const spec = KINDS[kind];
  const seen = new Set();
  for (const t of theirs) {
    const name = clean(t[spec.nameField]);
    const skip = (reason) => plan.skipped.push({ kind, name, reason });
    if (!nameKey(name)) { skip('prazno ime'); continue; }

    const ownKey = nameKey(name);
    const key = aliasByKey.get(ownKey) || ownKey;
    if (seen.has(key)) { skip('isto ime se kod njih ponavlja'); continue; }
    seen.add(key);

    const rejected = spec.rejectSource(t);
    if (rejected) { skip(rejected); continue; }

    const hits = ours.filter((o) => [key, ownKey].includes(nameKey(o.name)));
    if (hits.length > 1) { skip('kod nas više zapisa s istim imenom'); continue; }
    const imageKey = clean(t[spec.imageField]) || null;

    if (hits.length === 1) {
      const [our] = hits;
      const data = Object.fromEntries(Object.entries(spec.fill(t)).filter(([f]) => isEmpty(our[f])));
      const newImage = isEmpty(our.image) ? imageKey : null;
      if (Object.keys(data).length || newImage) {
        const item = { kind, id: String(our._id), name: clean(our.name), data, imageKey: newImage };
        plan.update.push(withWarnings(item, spec.updateWarnings(t, our)));
      }
      continue;
    }

    const similar = spec.similar(name, ours);
    if (similar) { skip(`slično postojećem "${clean(similar.name)}", pregledati ručno`); continue; }

    const { data, reason } = spec.create(t, name);
    if (reason) { skip(reason); continue; }
    plan.create.push(withWarnings({ kind, name, data, imageKey }, spec.createWarnings(name, ours)));
  }
}

function buildPlan(theirs, ours) {
  const plan = { create: [], update: [], skipped: [] };
  planKind('daija', theirs.daije, ours.daije, plan);
  planKind('organization', theirs.organizations, ours.organizations, plan);
  return plan;
}

// Stanje se čita neposredno prije upisa: plan je mogao zastarjeti od dry-runa
async function applyItem(item, isNew, fetchImage, result) {
  const Model = MODELS[item.kind];
  const report = (message) => result.errors.push({ kind: item.kind, name: item.name, message });
  let current = null;
  if (isNew) {
    const existing = await Model.find({}, 'name').lean();
    if (existing.some((o) => nameKey(o.name) === nameKey(item.name))) return;
  } else {
    current = await Model.findById(item.id).lean();
    if (!current) return report('zapis više ne postoji u bazi');
  }

  const fields = isNew ? { ...item.data }
    : Object.fromEntries(Object.entries(item.data).filter(([f]) => isEmpty(current[f])));
  let image = null;
  if (item.imageKey && (isNew || isEmpty(current.image))) {
    try {
      image = await fetchImage(item.imageKey);
    } catch (error) {
      report(`slika: ${error.message}`);
    }
  }
  if (image) fields.image = image.path;
  if (!isNew && !Object.keys(fields).length) return;

  try {
    if (isNew) {
      const doc = await Model.create({ image: '', ...fields });
      result.created.push({ kind: item.kind, id: String(doc._id), name: item.name, image: doc.image });
    } else {
      // Upis prolazi samo ako se ta polja nisu promijenila od čitanja (skidanje slike traje)
      const unchanged = Object.fromEntries(Object.keys(fields).map((f) => [f, current[f] ?? null]));
      const { matchedCount } = await Model.updateOne(
        { _id: item.id, ...unchanged }, { $set: { ...fields, updatedAt: new Date() } }, { runValidators: true });
      if (!matchedCount) throw new Error('zapis je promijenjen tokom uvoza, ponoviti dry-run');
      result.updated.push({ kind: item.kind, id: item.id, name: item.name, fields });
    }
  } catch (error) {
    // Briše se samo fajl koji je ova stavka upravo napravila
    if (image) fs.rmSync(image.filePath, { force: true });
    throw error;
  }
}

async function applyPlan(plan, { fetchImage, onProgress = () => {} }) {
  const result = { created: [], updated: [], errors: [] };
  const items = [...plan.create.map((i) => [i, true]), ...plan.update.map((i) => [i, false])];
  for (const [item, isNew] of items) {
    try {
      await applyItem(item, isNew, fetchImage, result);
    } catch (error) {
      result.errors.push({ kind: item.kind, name: item.name, message: error.message });
    }
    onProgress(result);
  }
  return result;
}

module.exports = { nameKey, isEmpty, buildPlan, applyPlan };
