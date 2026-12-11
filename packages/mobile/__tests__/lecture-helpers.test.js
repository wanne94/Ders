import { getLecturerName, getOrganizerName, getOrganizationId, filterDaijaIdsWithLectures, withOrganizationName, isLecturerNameEditable } from '../utils/lectureHelpers';
import { formatLectureTime } from '@ders-ba/shared/utils/lectureHelpers';

describe('getLecturerName', () => {
  test('profil daije ima prednost, s titulom', () => {
    expect(getLecturerName({ daija: { name: 'Amir Durmić', title: 'dr' }, daijaName: 'x' })).toBe('dr. Amir Durmić');
  });

  test('bez profila: daijaName, pa speaker, pa prazno', () => {
    expect(getLecturerName({ daijaName: 'Jakub Alagić', speaker: 'x' })).toBe('Jakub Alagić');
    expect(getLecturerName({ speaker: 'Stari Zapis' })).toBe('Stari Zapis');
    expect(getLecturerName({ daija: '65f000000000000000000001', daijaName: 'Jakub Alagić' })).toBe('Jakub Alagić');
    expect(getLecturerName({})).toBe('');
    expect(getLecturerName(null)).toBe('');
  });
});

describe('više predavača', () => {
  const pezic = { _id: 'a1', name: 'Elvedin Pezić' };
  const karic = { _id: 'b2', name: 'Sengor Karić' };

  test('profili pa gosti bez profila, odvojeni zarezom', () => {
    expect(getLecturerName({ daija: pezic, daijaIds: [pezic, karic], customSpeakers: ['Armin Jahić'], daijaName: 'Elvedin Pezić' }))
      .toBe('Elvedin Pezić, Sengor Karić, Armin Jahić');
  });

  test('daija sa predavanjima uključuje i one iz daijaIds', () => {
    expect([...filterDaijaIdsWithLectures([{ daija: pezic, daijaIds: [pezic, karic] }, { daija: 'c3' }])])
      .toEqual(['a1', 'b2', 'c3']);
  });
});

describe('organizator', () => {
  test('naziv: tekst iz predavanja, inače naziv popunjene organizacije', () => {
    expect(getOrganizerName({ organization: 'Tekst', organizationId: { name: 'Baza' } })).toBe('Tekst');
    expect(getOrganizerName({ organization: '', organizationId: { name: 'Baza' } })).toBe('Baza');
    expect(getOrganizerName({ organizationId: 'abc' })).toBe('');
  });

  test('ID iz objekta ili stringa', () => {
    expect(getOrganizationId({ organizationId: { _id: 'abc' } })).toBe('abc');
    expect(getOrganizationId({ organizationId: 'abc' })).toBe('abc');
    expect(getOrganizationId({ organizationId: null })).toBeNull();
    expect(getOrganizationId({})).toBeNull();
  });
});

describe('filterDaijaIdsWithLectures', () => {
  test('predavanja nemaju status, a daija se svejedno prepoznaje', () => {
    const ids = filterDaijaIdsWithLectures([{ daija: { _id: 'a' } }, { daija: 'b' }, { daijaName: 'x' }, null]);
    expect([...ids]).toEqual(['a', 'b']);
  });
});

describe('formatLectureTime (dijeljeno s webom)', () => {
  test('satnica, opis uz namaz sa i bez vremena', () => {
    expect(formatLectureTime({ time: '19:00', timeNote: 'x' })).toBe('19:00');
    expect(formatLectureTime({ timeNote: 'Poslije jacije', prayerTime: '17:40' })).toBe('Poslije jacije (17:40)');
    expect(formatLectureTime({ timeNote: 'Poslije jacije' })).toBe('Poslije jacije');
    expect(formatLectureTime({})).toBe('');
  });
});

describe('admin izmjena', () => {
  test('ručni naziv organizacije prekida vezu sa starim udruženjem', () => {
    const form = { title: 't', organization: 'A', organizationId: { _id: '1', name: 'A' } };
    expect(withOrganizationName(form, 'B')).toEqual({ title: 't', organization: 'B', organizationId: null });
  });

  test('ime predavača se unosi samo kad predavanje nema profil daije', () => {
    expect(isLecturerNameEditable({ daija: { _id: '1', name: 'X' } })).toBe(false);
    expect(isLecturerNameEditable({ daija: '65f000000000000000000001' })).toBe(false);
    expect(isLecturerNameEditable({ daijaName: 'Jakub Alagić' })).toBe(true);
  });
});
