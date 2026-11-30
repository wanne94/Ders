const { getPrayerTime, prayerNote, resetCache } = require('../services/prayerTimes');

const LOCATIONS = ['Sarajevo', 'Visoko', 'Sanski Most', 'Kalesija'];
const DAY = ['5:17', '6:53', '11:36', '13:51', '16:17', '17:42'];
const ok = (body) => ({ ok: true, json: async () => body });
const fakeApi = (override = {}) => jest.fn(async (url) => {
  if (url.endsWith('/lokacije')) return ok(LOCATIONS);
  const id = Number(url.split('/v1/')[1].split('/')[0]);
  return ok({ lokacija: LOCATIONS[id], vakat: DAY, ...override });
});
const date = new Date('2026-11-30');

beforeEach(resetCache);

test('jacija za grad i datum, format HH:mm', async () => {
  const fetch = fakeApi();
  expect(await getPrayerTime({ city: 'Visoko', date, prayer: 'jacija' }, fetch)).toBe('17:42');
  expect(fetch.mock.calls[1][0]).toBe('https://api.vaktija.ba/vaktija/v1/1/2026/11/30');
  expect(await getPrayerTime({ city: 'Visoko', date, prayer: 'sabah' }, fetch)).toBe('05:17');
});

test('naselja kojih nema na listi i različito pisanje', async () => {
  for (const city of ['Ilidža', 'Dobrinja, Sarajevo ', 'sanski most', 'Kelesija']) {
    expect(await getPrayerTime({ city, date, prayer: 'akšam' }, fakeApi())).toBe('16:17');
  }
});

test('nepoznat grad, namaz ili datum → null', async () => {
  expect(await getPrayerTime({ city: 'Beč', date, prayer: 'jacija' }, fakeApi())).toBeNull();
  expect(await getPrayerTime({ city: '', date, prayer: 'jacija' }, fakeApi())).toBeNull();
  expect(await getPrayerTime({ city: 'Visoko', date, prayer: 'teravija' }, fakeApi())).toBeNull();
  expect(await getPrayerTime({ city: 'Visoko', date: new Date('x'), prayer: 'jacija' }, fakeApi())).toBeNull();
});

test('API nedostupan ili neočekivan odgovor → null, bez bacanja greške', async () => {
  const down = jest.fn(async () => { throw new Error('ENOTFOUND'); });
  const limited = jest.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
  const args = { city: 'Visoko', date, prayer: 'jacija' };
  expect(await getPrayerTime(args, down)).toBeNull();
  expect(await getPrayerTime(args, limited)).toBeNull();
  expect(await getPrayerTime(args, fakeApi({ lokacija: 'Drugi grad' }))).toBeNull();
  expect(await getPrayerTime(args, fakeApi({ vakat: [] }))).toBeNull();
  // neuspjeh se ne kešira
  expect(await getPrayerTime(args, fakeApi())).toBe('17:42');
});

test('prayerNote daje opis termina', () => {
  expect(prayerNote('jacija')).toBe('Poslije jacije');
  expect(prayerNote('ikindija')).toBe('Poslije ikindije');
  expect(prayerNote(null)).toBe('');
});
