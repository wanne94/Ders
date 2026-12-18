// Mapiranje imena iz objave na postojeće daije. Namjerno konzervativno:
// pogrešno spojen daija je gori od praznog polja (admin ga bira ručno).
const TITLES = /\b(prof|profesor|mr|magistar|dr|doktor|doc|sc|hfz|hafiz|ef|efendija)\b\.?/g;

const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

// Ime bez titula, interpunkcije i dijakritika
const personKey = (s) => strip(s).toLowerCase()
  .replace(TITLES, ' ')
  .replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();

const sortedKey = (key) => key.split(' ').sort().join(' ');

// Tačno jedna zamjena, umetanje ili brisanje znaka
function isOneEdit(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restA = a.slice(i + (a.length >= b.length ? 1 : 0));
  const restB = b.slice(i + (b.length >= a.length ? 1 : 0));
  return restA === restB;
}

function matchDaija(name, daije) {
  const key = personKey(name);
  if (!key.includes(' ')) return null; // samo ime ili samo prezime nije dovoljno

  const rules = [
    (k) => k === key,
    (k) => sortedKey(k) === sortedKey(key),
    (k) => k.length >= 8 && k[0] === key[0] && isOneEdit(k, key)
  ];

  for (const rule of rules) {
    const hits = daije.filter((d) => rule(personKey(d.name)));
    if (hits.length) return hits.length === 1 ? hits[0] : null;
  }
  return null;
}

// Isto prezime, uz dozvoljeno jedno pogrešno slovo kod dužih prezimena
function sameSurname(a, b) {
  const [x, y] = [a, b].map((name) => personKey(name).split(' ').pop());
  return Boolean(x) && (x === y || (Math.min(x.length, y.length) >= 5 && isOneEdit(x, y)));
}

module.exports = { personKey, matchDaija, sameSurname };
