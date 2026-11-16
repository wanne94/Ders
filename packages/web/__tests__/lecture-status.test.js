import { calculateLectureStatus } from '../src/utils/dataHelpers';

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
