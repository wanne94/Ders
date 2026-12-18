// Šta se objavljuje samo, a šta čeka admina. Pri svakoj sumnji: čeka admina.
const { normalizeSourceUrl } = require('../scraper/facebookUrl');
const { personKey } = require('../scraper/matchDaija');

const MIN_CONFIDENCE = 0.8;
const CANCEL_WORDS = /otkaz|odgo[dđ]|odga[dđ]|pomjer|prolong/i;
const GENERIC = new Set(['udruzenje', 'udruzenja', 'ug', 'u', 'g', 'ou', 'o', 'omladinsko', 'islamsko', 'islamski',
  'centar', 'gradana', 'za', 'i', 'uoe']);

const words = (value) => personKey(String(value || '').replace(/["„“”'’:()–—-]/g, ' ')).split(' ').filter(Boolean);
const orgKey = (name) => words(name).filter((w) => !GENERIC.has(w));
const pageKey = (url) => (normalizeSourceUrl(url) || '').toLowerCase();

// Organizacija po FB linku, inače po nazivu. Samo jedan pogodak je pogodak.
function findOrg({ pageUrl, name }, orgs) {
  const page = pageKey(pageUrl);
  const byPage = page ? orgs.filter((o) => pageKey(o.facebook) === page) : [];
  if (byPage.length === 1) return byPage[0];
  const wanted = orgKey(name);
  if (!wanted.length) return null;
  const hits = orgs.filter((o) => {
    const key = orgKey(o.name);
    if (!key.length) return false;
    const [small, big] = key.length < wanted.length ? [key, wanted] : [wanted, key];
    return small.every((w) => big.includes(w));
  });
  return hits.length === 1 ? hits[0] : null;
}

// Različit redni broj dijela znači različito predavanje
const numbers = (title) => (String(title).match(/\d+/g) || []).join(',');
function similarTitle(a, b) {
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length || numbers(a) !== numbers(b)) return false;
  const [small, big] = x.length < y.length ? [x, new Set(y)] : [y, new Set(x)];
  return small.filter((w) => big.has(w)).length / small.length >= 0.8;
}

// Naslov bez teme ("Predavanje") sam po sebi ne govori da je riječ o istoj najavi
const isGeneric = (title) => /^(predavanje|ders|seminar)$/.test(words(title).join(' '));

// Grad iz ranijih predavanja iste adrese. Samo adresa s brojem i samo jedan grad, inače ''.
const addressKey = (address) => words(String(address || '').replace(/[.,;]/g, ' ')).join(' ');
function cityFromAddress(address, places = []) {
  const key = addressKey(address);
  if (!/\d/.test(key)) return '';
  const cities = new Map(places.filter((p) => addressKey(p.address) === key && words(p.city).length)
    .map((p) => [words(p.city).join(' '), p.city.trim()]));
  return cities.size === 1 ? [...cities.values()][0] : '';
}

const same = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);
const sameText = (a, b) => orgKey(a).length > 0 && orgKey(a).join(' ') === orgKey(b).join(' ');

// Početak za poređenje: satnica ili namaz; '' kad nije poznat
const startKey = (l) => l.time || l.prayer || l.afterPrayer || '';

// Predavač bez profila poredi se po imenu
function sameLecturer(lecture, daija, name) {
  if (daija) return [lecture.daija, ...(lecture.daijaIds || [])].some((id) => same(id, daija._id));
  return same(personKey(lecture.daijaName), personKey(name));
}

// Nepotpuno ime ili više osoba u jednom polju
const unclearName = (name) => !personKey(name).includes(' ') || /[,;&/+]|\s(i|te)\s/i.test(name);

function compare({ extracted, daija, org, lectures }) {
  const organization = org?.name || extracted.organizationName;
  const city = extracted.city || org?.city;
  let related = false;
  for (const lecture of lectures.filter((l) => l.date === extracted.date)) {
    const sameOrg = same(lecture.organizationId, org?._id) || sameText(lecture.organization, organization);
    const sameCity = !city || !lecture.city || sameText(city, lecture.city);
    const sameDaija = sameLecturer(lecture, daija, extracted.daijaName);
    // Isti predavač ne može u isto vrijeme držati dva predavanja; nepoznato vrijeme nije dokaz
    const sameSlot = sameDaija && same(startKey(lecture), startKey(extracted))
      && (sameOrg || similarTitle(lecture.title, extracted.title));
    const generic = isGeneric(lecture.title) || isGeneric(extracted.title);
    const duplicate = generic
      ? words(lecture.title).join(' ') === words(extracted.title).join(' ')
        && (sameOrg || (Boolean(city && lecture.city) && sameCity && sameDaija))
      : similarTitle(lecture.title, extracted.title) && (sameOrg || sameCity);
    if (duplicate || sameSlot) return 'duplicate';
    if (sameOrg || sameDaija) related = true;
  }
  return related ? 'related' : 'none';
}

// Predavač bez profila objavljuje se samo s imenom, a halka poznate organizacije i bez predavača.
// relaxed (samo uvoz prošlih predavanja, termini prije `before`): objavljuje se i bez vremena,
// a halka i kao ponavljajući termin
function decide({ extracted, text, daija, org, hasImage, lectures, now, relaxed = false, before, rejectedDaija = false, blockedDaija = false, blockedSurname = false, prayerTime = null }) {
  const e = extracted;
  // Početak termina: satnica, a za "poslije <namaza>" vrijeme tog namaza (ako je poznato)
  const start = e.time || prayerTime;
  const halka = /halk/i.test(e.title || '');
  const cancelled = e.cancelled || CANCEL_WORDS.test(text || '');
  const skip = (reason) => ({ action: 'skip', reasons: [reason] });
  if (!e.isLecture && !e.cancelled) return skip('nije najava predavanja');
  // Tiho: preskočeno se ne upisuje, pa nema ni kandidata u adminu
  if (blockedDaija) return skip('predavač je blokiran');
  if (!e.date) return skip('nema određen datum');
  if (e.date < now.date || (e.date === now.date && start && start <= now.time)) return skip('termin je prošao');

  if (relaxed && !(e.date < before)) return skip('nije prošli termin');

  const match = compare({ extracted: e, daija, org, lectures });
  if (match === 'duplicate' && !cancelled) return { action: 'duplicate', reasons: [] };

  const reasons = [
    [cancelled, 'moguće otkazivanje ili pomjeranje termina'],
    [match !== 'none' && (cancelled || match === 'related'), 'na isti datum već postoji predavanje iste organizacije ili predavača'],
    [e.conflict, 'tekst i plakat se ne slažu'],
    [e.recurring && !(relaxed && halka), 'ponavljajući termin'],
    [!(e.confidence >= MIN_CONFIDENCE), 'mala sigurnost prepoznavanja'],
    [!daija && !e.daijaName && !(halka && org), 'nema predavača'],
    [!relaxed && !daija && e.daijaName && unclearName(e.daijaName), `ime predavača "${e.daijaName}" nije jasno`],
    [!daija && blockedSurname, `predavač "${e.daijaName}" ima isto prezime kao blokirani predavač`],
    [rejectedDaija, `predavač "${e.daijaName}" je ranije odbijen`],
    [!e.city && !org?.city, 'nema grada'],
    [!relaxed && !e.time && !e.afterPrayer, 'nema vremena'],
    [e.date === now.date && !start && now.time >= '12:00', 'današnji termin bez satnice, možda je već počeo'],
    [!org && !e.organizationName, 'nema organizatora'],
    [!hasImage, 'nema plakata'],
    [hasImage && !e.dateOnPoster, 'ni datum ni dan nisu na plakatu']
  ].filter(([bad]) => bad).map(([, reason]) => reason);

  return { action: reasons.length ? 'review' : 'publish', reasons };
}

module.exports = { decide, findOrg, cityFromAddress };
