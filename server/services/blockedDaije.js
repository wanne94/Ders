// Blokiran predavač (Daija.blocked): profil i predavanja se ne prikazuju javno, nova se ne objavljuju.
// Ništa se ne briše; gašenjem oznake sve se vraća.
const Daija = require('../models/Daija');
const Lecture = require('../models/Lecture');
const ScrapedLecture = require('../models/ScrapedLecture');
const { personKey, matchDaija } = require('./scraper/matchDaija');

const blockedDaije = () => Daija.find({ blocked: true }).select('name').lean();
const blockedDaijaIds = async () => (await blockedDaije()).map((d) => d._id);

// Filter predavanja bez blokiranih; `ids` se prosljeđuje kad se isti spisak koristi više puta
const excludeDaije = (filter, ids) => (ids.length ? { $and: [filter, { daija: { $nin: ids } }, { daijaIds: { $nin: ids } }] } : filter);
const withoutBlocked = async (filter = {}) => excludeDaije(filter, await blockedDaijaIds());

// Po ID-u profila ili po imenu (isto poređenje kao pri prepoznavanju predavača iz objave)
async function isBlockedLecturer({ daija, daijaIds = [], daijaName } = {}) {
  const blocked = await blockedDaije();
  const ids = [daija, ...daijaIds].filter(Boolean).map((d) => String(d._id || d));
  if (blocked.some((d) => ids.includes(String(d._id)))) return true;
  // Jedan po jedan: dvostruki zapis istog imena ne smije poništiti pogodak
  return blocked.some((d) => matchDaija(daijaName, [d]));
}

async function findDaija(nameOrId) {
  if (/^[0-9a-f]{24}$/i.test(nameOrId)) {
    const daija = await Daija.findById(nameOrId).select('name status blocked').lean();
    if (!daija) throw new Error(`Profil s ID-om ${nameOrId} nije pronađen.`);
    return daija;
  }
  const all = await Daija.find().select('name status blocked').lean();
  const same = all.filter((d) => personKey(d.name) === personKey(nameOrId));
  if (same.length > 1) {
    throw new Error(`Više profila s istim imenom, pokreni s ID-om:\n${same.map((d) => `  ${d._id}  ${d.name} (${d.status})`).join('\n')}`);
  }
  const daija = same[0] || matchDaija(nameOrId, all);
  if (!daija) throw new Error(`Predavač "${nameOrId}" nije pronađen ili je pogodak dvosmislen.`);
  return daija;
}

// Bez `confirm` samo izvještava. S `confirm` postavlja oznaku, a predavanjima koja imaju
// samo njegovo ime upisuje ID profila, jer ih filter inače ne bi sakrio.
async function blockDaija(nameOrId, { confirm = false, unblock = false } = {}) {
  const daija = await findDaija(String(nameOrId || '').trim());
  const named = await Lecture.find({ daija: null, daijaName: { $nin: [null, ''] } }).select('title date daijaName').lean();
  const nameOnly = named.filter((l) => matchDaija(l.daijaName, [daija]));
  const waiting = await ScrapedLecture.find({ status: 'pending' }).select('matchedDaijaId extracted.daijaName').lean();
  const report = {
    daija,
    lectures: await Lecture.countDocuments({ $or: [{ daija: daija._id }, { daijaIds: daija._id }] }),
    nameOnly,
    pending: waiting.filter((s) => String(s.matchedDaijaId) === String(daija._id) || matchDaija(s.extracted?.daijaName, [daija])).length,
    applied: false
  };
  if (!confirm) return report;

  await Daija.updateOne({ _id: daija._id }, { blocked: !unblock });
  if (!unblock && nameOnly.length) {
    await Lecture.updateMany({ _id: { $in: nameOnly.map((l) => l._id) }, daija: null }, { daija: daija._id }, { timestamps: false });
  }
  return { ...report, applied: true };
}

module.exports = { blockedDaijaIds, excludeDaije, withoutBlocked, isBlockedLecturer, blockDaija };
