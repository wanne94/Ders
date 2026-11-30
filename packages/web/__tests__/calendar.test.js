import { generateICS } from '../src/utils/calendarUtils';

const lecture = { _id: '1', title: 'Halka', date: '2026-11-30T00:00:00.000Z', time: '', address: 'A', city: 'Breza' };

describe('kalendar bez satnice', () => {
  test('cjelodnevni događaj s opisom termina, bez izmišljenog sata', () => {
    const ics = generateICS({ ...lecture, timeNote: 'Poslije jacije', prayerTime: '17:42' });
    expect(ics).toContain('DTSTART;VALUE=DATE:20261130');
    expect(ics).toContain('DTEND;VALUE=DATE:20261201');
    expect(ics).toContain('DESCRIPTION:Poslije jacije (17:42)');
    expect(ics).not.toMatch(/DTSTART:\d{8}T/);
  });

  test('sa satnicom ostaje vremenski događaj', () => {
    const ics = generateICS({ ...lecture, time: '19:00' });
    expect(ics).toContain('DTSTART:20261130T190000');
    expect(ics).toContain('DTEND:20261130T200000');
  });
});
