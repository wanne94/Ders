import { calculateLectureStatus, formatLectureTime, sortLecturesByTimeProximity } from '../src/utils/dataHelpers';

// Lokalno vrijeme, jer funkcija koristi setHours()
const at = (h, m = 0) => new Date(2026, 5, 10, h, m);

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(at(12, 0));
});
afterEach(() => jest.useRealTimers());

const lecture = (time, extra = {}) => ({ date: new Date(2026, 5, 10), time, ...extra });

describe('calculateLectureStatus', () => {
  test('budući ders → upcoming', () => {
    expect(calculateLectureStatus(lecture('18:00')).status).toBe('upcoming');
  });

  test('ders u toku (default 60 min) → active', () => {
    expect(calculateLectureStatus(lecture('11:30')).status).toBe('active');
  });

  test('ders u toku poštuje duration', () => {
    expect(calculateLectureStatus(lecture('09:00', { duration: 60 })).status).toBe('past');
    expect(calculateLectureStatus(lecture('09:00', { duration: 240 })).status).toBe('active');
  });

  test('završen ders → past', () => {
    expect(calculateLectureStatus(lecture('08:00')).status).toBe('past');
  });

  test('ders od jučer → past', () => {
    expect(calculateLectureStatus({ date: new Date(2026, 5, 9), time: '20:00' }).status).toBe('past');
  });

  test('otkazan i bez datuma', () => {
    expect(calculateLectureStatus(lecture('18:00', { isCancelled: true })).status).toBe('cancelled');
    expect(calculateLectureStatus({}).status).toBe('unknown');
  });
});

describe('predavanje bez satnice', () => {
  const noTime = (day) => ({ date: new Date(2026, 5, day), time: '' });

  test('na dan održavanja je cijeli dan "Danas", nikad "u toku" ni "završava"', () => {
    for (const [h, m] of [[0, 5], [12, 5], [23, 50]]) {
      jest.setSystemTime(at(h, m));
      expect(calculateLectureStatus(noTime(10))).toMatchObject({ status: 'upcoming', badgeText: 'Danas' });
    }
  });

  test('sutra, za više dana i prošlo', () => {
    expect(calculateLectureStatus(noTime(11)).badgeText).toBe('Sutra');
    expect(calculateLectureStatus(noTime(13)).badgeText).toBe('za 3 dana');
    expect(calculateLectureStatus(noTime(9))).toMatchObject({ status: 'past', badgeText: 'prije 1 dan' });
  });

  test('današnje ostaje među budućim i poslije podne', () => {
    jest.setSystemTime(at(15, 0));
    const [first] = sortLecturesByTimeProximity([{ date: new Date(2026, 5, 9), time: '20:00' }, noTime(10)]);
    expect(first.isFuture).toBe(true);
  });
});

describe('formatLectureTime', () => {
  test('satnica ima prednost, inače opis i vrijeme namaza', () => {
    const note = { timeNote: 'Poslije jacije', prayer: 'jacija', prayerTime: '17:42' };
    expect(formatLectureTime({ ...note, time: '19:00' })).toBe('19:00');
    expect(formatLectureTime({ ...note, time: '' })).toBe('Poslije jacije (17:42)');
    expect(formatLectureTime({ ...note, prayerTime: '' })).toBe('Poslije jacije');
    expect(formatLectureTime({})).toBe('');
  });
});

describe('predavanje poslije namaza: počinje 30 min nakon namaza i traje 1h', () => {
  const afterPrayer = { date: new Date(2026, 5, 10), time: '', prayerTime: '17:42' };
  const statusAt = (h, m) => {
    jest.setSystemTime(at(h, m));
    return calculateLectureStatus(afterPrayer);
  };

  test('prije 18:12 još nije počelo', () => {
    expect(statusAt(18, 11).status).toBe('upcoming');
  });

  test('od 18:12 do 19:12 piše "U toku"', () => {
    expect(statusAt(18, 13)).toMatchObject({ status: 'active', badgeText: 'U toku' });
    expect(statusAt(19, 11)).toMatchObject({ status: 'active', badgeText: 'U toku' });
  });

  test('poslije 19:12 je prošlo', () => {
    expect(statusAt(19, 13).status).toBe('past');
  });

  test('i predavanje sa satnicom piše "U toku" dok traje', () => {
    expect(calculateLectureStatus(lecture('11:30')).badgeText).toBe('U toku');
  });

  test('sortiranje: nakon kraja više nije među budućim', () => {
    jest.setSystemTime(at(20, 0));
    const [first] = sortLecturesByTimeProximity([afterPrayer]);
    expect(first.isFuture).toBe(false);
  });
});
