const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const db = require('../test-utils/testDb');
const Daija = require('../models/Daija');
const Organization = require('../models/Organization');
const { nameKey, buildPlan, applyPlan } = require('../services/importHajnaders');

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

test('alias ne smeta kad je kod nas isto pisanje kao kod njih', () => {
  const p = plan({ daije: [dj({ ime: 'Semir Vatić', slikaKey: 'daije/s.webp' })] }, { daije: [{ _id: '2', name: 'Semir Vatić' }] });
  expect(p.skipped).toHaveLength(0);
  expect(p.update.map((u) => u.id)).toEqual(['2']);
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

test('dopuna udruženja upozorava kad se grad razlikuje', () => {
  const p = plan({ organizations: [org({ naziv: 'Centar', grad: 'Ilidža', telegram: 'https://t.me/c' })] },
    { organizations: [{ _id: '1', name: 'Centar', city: 'Rakovica' }] });
  expect(p.update[0].warnings).toEqual(['grad: kod nas "Rakovica", kod njih "Ilidža"']);
});

test('novo udruženje upozorava na naše sa sličnim imenom', () => {
  const p = plan({ organizations: [org({ naziv: 'Pozitiva Tešanj' })] }, { organizations: [{ _id: '1', name: 'Pozitiva' }] });
  expect(p.create[0].warnings).toEqual(['slično ime kod nas: "Pozitiva"']);
});

test('daija slična na dva naša zapisa se ne uvozi', () => {
  const p = plan({ daije: [dj({ ime: 'Mersed Suljkanvić' })] },
    { daije: [{ _id: '1', name: 'Mersed Suljkanović' }, { _id: '2', name: 'Mersed Suljkanvići' }] });
  expect(p.create).toHaveLength(0);
  expect(p.skipped[0].reason).toMatch(/slično/);
});

describe('applyPlan', () => {
  beforeAll(db.connect);
  afterEach(db.clear);
  afterAll(db.close);

  const IMG = '/uploads/images/t.webp';
  const image = (filePath = '/nema/t.webp') => jest.fn().mockResolvedValue({ path: IMG, filePath });
  const createOrg = (name = 'Novo', imageKey = 'organizatori/n.webp') =>
    ({ kind: 'organization', name, imageKey, data: { type: 'Udruženje', name, status: 'approved' } });
  const updateOrg = (id, data, imageKey = null) => ({ kind: 'organization', id: String(id), name: 'Amber', data, imageKey });
  const run = (parts, fetchImage = image()) => applyPlan({ create: [], update: [], skipped: [], ...parts }, { fetchImage });

  test('kreira zapis sa slikom', async () => {
    const result = await run({ create: [createOrg()] });
    expect((await Organization.findOne()).image).toBe(IMG);
    expect(result.created).toHaveLength(1);
  });

  test('drugo pokretanje ne pravi duplikat', async () => {
    const fetchImage = image();
    await run({ create: [createOrg()] }, fetchImage);
    const second = await run({ create: [createOrg()] }, fetchImage);
    expect(await Organization.countDocuments()).toBe(1);
    expect(fetchImage).toHaveBeenCalledTimes(1);
    expect(second.created).toHaveLength(0);
  });

  test('postojeći pending zapis se ne dira', async () => {
    await Organization.create({ name: 'novo ', status: 'pending' });
    await run({ create: [createOrg()] });
    expect(await Organization.countDocuments()).toBe(1);
    expect((await Organization.findOne()).status).toBe('pending');
  });

  test('ne prepisuje polje popunjeno nakon dry-runa', async () => {
    const { _id } = await Organization.create({ name: 'Amber', facebook: 'https://facebook.com/nas' });
    const result = await run({ update: [updateOrg(_id, { facebook: 'https://facebook.com/njihov', telegram: 'https://t.me/x' })] });
    const saved = await Organization.findById(_id);
    expect(saved.facebook).toBe('https://facebook.com/nas');
    expect(saved.telegram).toBe('https://t.me/x');
    expect(result.updated[0].fields).toEqual({ telegram: 'https://t.me/x' });
  });

  test('popunjena slika se ne skida ponovo', async () => {
    const { _id } = await Organization.create({ name: 'Amber', image: '/uploads/images/stara.webp' });
    const fetchImage = image();
    const result = await run({ update: [updateOrg(_id, {}, 'organizatori/a.webp')] }, fetchImage);
    expect(fetchImage).not.toHaveBeenCalled();
    expect(result.updated).toHaveLength(0);
  });

  test('greška slike ne ruši uvoz', async () => {
    const fetchImage = image().mockRejectedValueOnce(new Error('Preuzeti sadržaj nije slika'));
    const result = await run({ create: [createOrg('Prvo'), createOrg('Drugo')] }, fetchImage);
    expect(await Organization.countDocuments()).toBe(2);
    expect((await Organization.findOne({ name: 'Prvo' })).image).toBe('');
    expect(result.errors).toHaveLength(1);
  });

  test('neuspio upis briše skinutu sliku', async () => {
    const filePath = path.join(os.tmpdir(), `ders-import-${process.pid}.webp`);
    fs.writeFileSync(filePath, 'x');
    const result = await run({ create: [{ kind: 'daija', name: 'Neko Neki', imageKey: 'daije/n.webp',
      data: { name: 'Neko Neki', title: 'x', status: 'approved' } }] }, image(filePath));
    expect(fs.existsSync(filePath)).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(await Daija.countDocuments()).toBe(0);
  });

  test('obrisan zapis se ne vraća', async () => {
    const result = await run({ update: [updateOrg(new mongoose.Types.ObjectId(), { telegram: 'https://t.me/x' })] });
    expect(await Organization.countDocuments()).toBe(0);
    expect(result.errors).toHaveLength(1);
  });

  test('trag se predaje nakon svake stavke, prije obrade sljedeće', async () => {
    const snapshots = [];
    await applyPlan({ create: [createOrg('Prvo'), createOrg('Drugo')], update: [], skipped: [] },
      { fetchImage: image(), onProgress: (r) => snapshots.push(r.created.map((c) => c.name)) });
    expect(snapshots).toEqual([['Prvo'], ['Prvo', 'Drugo']]);
  });

  test('ne prepisuje vrijednost upisanu dok se slika skida', async () => {
    const { _id } = await Organization.create({ name: 'Amber' });
    const filePath = path.join(os.tmpdir(), `ders-import-race-${process.pid}.webp`);
    fs.writeFileSync(filePath, 'x');
    const fetchImage = jest.fn(async () => {
      await Organization.updateOne({ _id }, { $set: { image: '/uploads/images/admin.webp', facebook: 'https://facebook.com/admin' } });
      return { path: IMG, filePath };
    });
    const result = await run({ update: [updateOrg(_id, { facebook: 'https://facebook.com/njihov' }, 'organizatori/a.webp')] }, fetchImage);
    const saved = await Organization.findById(_id);
    expect([saved.image, saved.facebook]).toEqual(['/uploads/images/admin.webp', 'https://facebook.com/admin']);
    expect(result.updated).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(fs.existsSync(filePath)).toBe(false);
  });
});
