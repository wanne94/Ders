const { personKey, matchDaija } = require('../services/scraper/matchDaija');

const daije = [
  { _id: '1', name: 'hfz. Sead Subašić' },
  { _id: '2', name: 'Amir Durmić' },
  { _id: '3', name: 'Mersed Suljkanović' },
  { _id: '4', name: 'Abdulvaris Ribo' }
];
const id = (name, list = daije) => matchDaija(name, list)?._id ?? null;

describe('personKey', () => {
  test('uklanja titule, interpunkciju i dijakritike', () => {
    expect(personKey('Prof. dr. Sead Subašić')).toBe('sead subasic');
    expect(personKey('hafiz Đemo ef. Hadžić, mr.')).toBe('demo hadzic');
  });

  test('ne siječe imena koja počinju kao titula', () => {
    expect(personKey('Drndić Nisad')).toBe('drndic nisad');
  });
});

describe('matchDaija', () => {
  test('poklapa uz titule i bez dijakritika', () => {
    expect(id('mr. Sead Subasic')).toBe('1');
  });

  test('poklapa obrnut redoslijed imena i prezimena', () => {
    expect(id('Durmić Amir')).toBe('2');
  });

  test('toleriše jednu tipfeler grešku u prezimenu', () => {
    expect(id('Mersed Suljkanovic h')).toBeNull();
    expect(id('Mersed Suljkanvić')).toBe('3');
  });

  test('ne spaja različita imena koja se razlikuju u prvom slovu', () => {
    expect(id('Emir Durmić')).toBeNull();
  });

  test('samo prezime, nepoznato ime ili prazno → null', () => {
    expect(id('Subašić')).toBeNull();
    expect(id('Neko Nepoznat')).toBeNull();
    expect(id('')).toBeNull();
    expect(id(null)).toBeNull();
    expect(id('prof. dr.')).toBeNull();
  });

  test('dvosmisleno poklapanje → null', () => {
    expect(id('Amir Durmić', [...daije, { _id: '9', name: 'dr. Amir Durmić' }])).toBeNull();
  });
});
