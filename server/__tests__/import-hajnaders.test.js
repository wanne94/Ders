const { nameKey, buildPlan } = require('../services/importHajnaders');

const org = (o) => ({ tip: 'udruzenje', naziv: 'X', grad: 'Tuzla', adresa: null, opis: null,
  logoKey: null, facebook: null, instagram: null, telegram: null, ...o });
const dj = (d) => ({ ime: 'X', titula: 'prof', slikaKey: null, biografija: null, kratkiOpis: null, status: 'odobren', ...d });
const plan = (theirs = {}, ours = {}) => buildPlan(
  { daije: [], organizations: [], ...theirs }, { daije: [], organizations: [], ...ours });

test('nameKey ignoriše dijakritike, razmake, interpunkciju i redoslijed', () => {
  expect(nameKey('  Ribo  Abdulvaris ')).toBe(nameKey('Abdulvaris Ribo'));
  expect(nameKey('Đemo Hadžić.')).toBe('demo hadzic');
});

test('nova daija: titula, status i slika', () => {
  const [item] = plan({ daije: [dj({ ime: ' Hanka Vlahovljak ', titula: 'prof. hfz.', slikaKey: 'daije/a.webp' })] }).create;
  expect(item).toEqual({ kind: 'daija', name: 'Hanka Vlahovljak', imageKey: 'daije/a.webp',
    data: { type: 'Daija', name: 'Hanka Vlahovljak', title: 'prof', status: 'approved', biography: '', shortDescription: '' } });
});

test('daija bez prepoznate titule se preskače', () => {
  const p = plan({ daije: [dj({ ime: 'Neko Neki', titula: 'hfz.' })] });
  expect(p.create).toHaveLength(0);
  expect(p.skipped[0].reason).toMatch(/titula/);
});

test('novo udruženje: polja i samo https linkovi', () => {
  const [item] = plan({ organizations: [org({ naziv: 'Novo', grad: 'Mostar', adresa: ' Tekija 22 ',
    facebook: 'javascript:alert(1)', telegram: 'https://t.me/x' })] }).create;
  expect(item.data).toEqual({ type: 'Udruženje', name: 'Novo', city: 'Mostar', address: 'Tekija 22',
    description: '', facebook: '', instagram: '', telegram: 'https://t.me/x', status: 'approved' });
});

test('pending zapis istog imena ne pravi duplikat', () => {
  const p = plan({ organizations: [org({ naziv: 'Amber' })] },
    { organizations: [{ _id: '1', name: 'Amber ', status: 'pending' }] });
  expect(p.create).toHaveLength(0);
  expect(p.update).toHaveLength(0);
});

test('dopunjuju se samo prazna polja', () => {
  const p = plan(
    { organizations: [org({ naziv: 'Amber', adresa: 'Nova', facebook: 'https://facebook.com/a', opis: 'Opis', logoKey: 'organizatori/a.webp' })] },
    { organizations: [{ _id: '1', name: 'Amber', address: 'Stara', facebook: ' . ', image: '', description: '', status: 'approved' }] });
  expect(p.update).toEqual([{ kind: 'organization', id: '1', name: 'Amber',
    data: { facebook: 'https://facebook.com/a' }, imageKey: 'organizatori/a.webp' }]);
});

test('ručni spojevi: Pozitiva Cazin i Semir Vatić', () => {
  const p = plan(
    { organizations: [org({ naziv: 'Pozitiva Cazin', telegram: 'https://t.me/p' })], daije: [dj({ ime: 'Semir Vatić' })] },
    { organizations: [{ _id: '1', name: 'Pozitiva' }], daije: [{ _id: '2', name: 'Semir Vatrić', image: '/uploads/images/s.webp' }] });
  expect(p.create).toHaveLength(0);
  expect(p.update.map((u) => u.id)).toEqual(['1']);
});

test('slično ime daije se ne uvozi nego prijavljuje', () => {
  const p = plan({ daije: [dj({ ime: 'Mersed Suljkanvić' })] }, { daije: [{ _id: '1', name: 'Mersed Suljkanović' }] });
  expect(p.create).toHaveLength(0);
  expect(p.skipped[0].reason).toMatch(/slično/);
});

test('dvosmislena imena se preskaču s obje strane', () => {
  expect(plan({ organizations: [org({ naziv: 'A B', telegram: 'https://t.me/x' })] },
    { organizations: [{ _id: '1', name: 'A B' }, { _id: '2', name: 'B A' }] }).skipped).toHaveLength(1);
  const p = plan({ organizations: [org({ naziv: 'Novo' }), org({ naziv: 'novo ' })] });
  expect(p.create).toHaveLength(1);
  expect(p.skipped).toHaveLength(1);
});

test('nepoznat tip organizatora i prazno ime se preskaču', () => {
  const p = plan({ organizations: [org({ naziv: 'M', tip: 'drugo' }), org({ naziv: '   ' })] });
  expect(p.create).toHaveLength(0);
  expect(p.skipped).toHaveLength(2);
});
