import { getLecturers, hasLecturer } from '../src/utils';

// imageUtils preko shared paketa uvlači Expo ESM, koji Jest ne parsira
jest.mock('../src/utils/imageUtils', () => ({}));

const pezic = { _id: 'a1', name: 'Elvedin Pezić' };
const karic = { _id: 'b2', name: 'Sengor Karić', title: 'prof' };

describe('getLecturers', () => {
  test('više profila pa gosti bez profila', () => {
    expect(getLecturers({ daija: pezic, daijaIds: [pezic, karic], customSpeakers: ['Armin Jahić'], daijaName: 'Elvedin Pezić' }))
      .toEqual([{ _id: 'a1', name: 'Elvedin Pezić' }, { _id: 'b2', name: 'Sengor Karić, prof.' }, { name: 'Armin Jahić' }]);
  });

  test('staro predavanje: samo daija, daijaName se ne duplira', () => {
    expect(getLecturers({ daija: pezic, daijaName: 'Elvedin Pezić' })).toEqual([{ _id: 'a1', name: 'Elvedin Pezić' }]);
  });

  test('bez profila: upisano ime', () => {
    expect(getLecturers({ daijaName: 'Jakub Alagić' })).toEqual([{ name: 'Jakub Alagić' }]);
    expect(getLecturers({})).toEqual([]);
  });
});

describe('hasLecturer', () => {
  test('glavni ili jedan od više', () => {
    expect(hasLecturer({ daija: 'a1', daijaIds: ['a1', 'b2'] }, 'b2')).toBe(true);
    expect(hasLecturer({ daija: pezic }, 'a1')).toBe(true);
    expect(hasLecturer({ daija: pezic }, 'b2')).toBe(false);
  });
});
