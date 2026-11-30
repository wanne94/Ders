import { generateLectureUrl, getSavedLectureUrl } from '../src/utils';

// imageUtils preko shared paketa uvlači Expo ESM, koji Jest ne parsira
jest.mock('../src/utils/imageUtils', () => ({}));

const id = '6b0ddb1c7e8c408440d04d45';

describe('generateLectureUrl', () => {
  test('ID i slug naslova', () => {
    expect(generateLectureUrl({ _id: id, title: 'Tefsir sure Lukman' }))
      .toBe(`/profile/lecture/${id}/tefsir-sure-lukman`);
  });

  test('isti naslov, različiti URL-ovi', () => {
    const title = 'Tefsir sure Lukman';
    expect(generateLectureUrl({ _id: 'a', title })).not.toBe(generateLectureUrl({ _id: 'b', title }));
  });

  test('dijakritici i interpunkcija', () => {
    expect(generateLectureUrl({ _id: id, title: '“Čuvaj Šta Đaci Žele”: ćitab (2. dio)' }))
      .toBe(`/profile/lecture/${id}/cuvaj-sta-daci-zele-citab-2-dio`);
  });

  test.each([[''], ['—!?'], [undefined]])('naslov %p daje URL bez sluga', (title) => {
    expect(generateLectureUrl({ _id: id, title })).toBe(`/profile/lecture/${id}`);
  });

  test.each([[undefined], [null], [{ title: 'Bez ID-a' }]])('%p daje prazan string', (lecture) => {
    expect(generateLectureUrl(lecture)).toBe('');
  });
});

describe('getSavedLectureUrl', () => {
  test('čita predavanje iz odgovora PUT /lectures/:id', () => {
    const response = { success: true, message: 'ok', lecture: { _id: id, title: 'Novi naslov' } };
    expect(getSavedLectureUrl(response)).toBe(`/profile/lecture/${id}/novi-naslov`);
  });

  test.each([[undefined], [{ success: false }]])('odgovor %p daje prazan string', (response) => {
    expect(getSavedLectureUrl(response)).toBe('');
  });
});
