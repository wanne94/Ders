// Vrijeme namaza za grad i datum, sa api.vaktija.ba. Dokumentacija: docs/scraper/VAKTIJA.md
// Poziva se samo pri spremanju predavanja (nikad iz pregleda posjetioca).
// Svaka greška vraća null: predavanje se tada prikazuje samo s opisom, npr. "Poslije jacije".
const API = 'https://api.vaktija.ba/vaktija/v1';
const TIMEOUT_MS = 8000;

// Indeks u nizu "vakat" iz odgovora (1 je izlazak sunca) i genitiv za opis termina
const PRAYERS = {
  sabah: { index: 0, genitive: 'sabaha' },
  podne: { index: 2, genitive: 'podneva' },
  ikindija: { index: 3, genitive: 'ikindije' },
  'akšam': { index: 4, genitive: 'akšama' },
  jacija: { index: 5, genitive: 'jacije' }
};

// Naselja iz naše baze kojih nema na listi vaktija.ba (ili su drugačije napisana)
const ALIASES = {
  'ilidža': 'Sarajevo',
  'dobrinja, sarajevo': 'Sarajevo',
  'vogošća': 'Sarajevo',
  'rakovica': 'Sarajevo',
  kelesija: 'Kalesija'
};

const prayerNote = (prayer) => (PRAYERS[prayer] ? `Poslije ${PRAYERS[prayer].genitive}` : '');

// Lista lokacija se ne mijenja pa se dohvata jednom po procesu; neuspjeh se ne pamti
let locations = null;
const resetCache = () => { locations = null; };

async function getJson(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`vaktija.ba HTTP ${response.status}`);
  return response.json();
}

async function getPrayerTime({ city, date, prayer }, fetchImpl = fetch) {
  const name = String(city || '').trim().toLowerCase();
  if (!PRAYERS[prayer] || !name || !date || Number.isNaN(date.getTime())) return null;
  try {
    if (!locations) {
      const list = await getJson(`${API}/lokacije`, fetchImpl);
      if (!Array.isArray(list)) return null;
      locations = list;
    }
    const wanted = (ALIASES[name] || name).toLowerCase();
    const id = locations.findIndex((l) => l.toLowerCase() === wanted); // ID lokacije je indeks u listi
    if (id === -1) return null;
    // Datum predavanja je spremljen kao ponoć UTC
    const day = `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
    const body = await getJson(`${API}/${id}/${day}`, fetchImpl);
    if (body.lokacija !== locations[id]) return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(body.vakat?.[PRAYERS[prayer].index] || '');
    return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
  } catch (error) {
    console.error('Vrijeme namaza nije dohvaćeno:', error.message);
    return null;
  }
}

module.exports = { PRAYERS, prayerNote, getPrayerTime, resetCache };
