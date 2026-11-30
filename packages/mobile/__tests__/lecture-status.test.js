import { calculateLectureStatus } from '../utils/lectureStatusHelpers';

// Lokalno vrijeme, jer funkcija koristi setHours()
const at = (h, m = 0) => new Date(2026, 5, 10, h, m);
const statusAt = (lecture, h, m) => {
  jest.setSystemTime(at(h, m));
  return calculateLectureStatus({ date: new Date(2026, 5, 10), ...lecture });
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('status predavanja na mobitelu', () => {
  const afterPrayer = { time: '', prayerTime: '17:42' };

  test('poslije namaza: "U toku" od 18:12 do 19:12', () => {
    expect(statusAt(afterPrayer, 18, 11).status).toBe('upcoming');
    expect(statusAt(afterPrayer, 18, 13)).toMatchObject({ status: 'active', badgeText: 'U toku' });
    expect(statusAt(afterPrayer, 19, 13).status).toBe('past');
  });

  test('sa satnicom piše "U toku" dok traje', () => {
    expect(statusAt({ time: '19:00' }, 19, 30).badgeText).toBe('U toku');
  });

  test('bez satnice i vremena namaza nikad nije "u toku", cijeli dan je "Danas"', () => {
    for (const [h, m] of [[0, 5], [12, 30], [23, 50]]) {
      expect(statusAt({ time: '' }, h, m)).toMatchObject({ status: 'upcoming', badgeText: 'Danas' });
    }
  });
});
