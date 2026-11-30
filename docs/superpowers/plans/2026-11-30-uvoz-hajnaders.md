# Uvoz daija i udruženja sa hajnaders.ba: plan implementacije

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jednokratnom skriptom dodati daije i udruženja koje nemamo i dopuniti prazna polja kod postojećih, zajedno sa slikama.

**Architecture:** Logika je u `server/services/importHajnaders.js`: `buildPlan` je čista funkcija, a `applyPlan` upisuje. CLI `server/scripts/import-hajnaders.js` ima dva koraka: dry-run snima plan u JSON fajl, a `--confirm` izvršava samo taj fajl.

**Tech Stack:** Node.js, Mongoose, axios, postojeći `imageService` (sharp), Jest + mongodb-memory-server. Bez novih paketa.

**Spec:** nema posebnog dokumenta. Opcija B (novi zapisi i dopuna praznih polja) odobrena je u razgovoru 2026-11-30, a odluke su u ovom zaglavlju.

## Očekivani rezultat (stanje javnih API-ja 2026-11-30)

- **Nove daije (3):** Emir Muratović, Hanka Vlahovljak (bez slike), Jakub Alagić.
- **Nova udruženja (3):** C.E. Emanet Mostar, Udruženje MISK Ilijaš, Udruženje Svjetlo.
- **Dopuna postojećih udruženja:** otprilike telegram 14, logo 10, adresa 10, facebook 10 polja. Brojke su bez spoja „Pozitiva Cazin“ → „Pozitiva“, pa mogu biti nešto veće.
- **Postojeće daije:** nema dopune slika.

Dry-run čita bazu direktno i vidi i `pending`/`rejected` zapise, pa se brojke mogu razlikovati.

## Global Constraints

- JavaScript (CommonJS), bez novih zavisnosti, bez izmjena modela, ruta i frontenda.
- Popunjavaju se samo prazna polja. Prazno je: `undefined`, `null`, `''` ili `'.'` nakon `trim()`.
- Postojećim zapisima se nikad ne mijenjaju `name`, `status`, `city`, `description`, `title` ni `biography`. Ništa se ne briše.
- Dopuna udruženja: `facebook`, `instagram`, `telegram`, `address`, `image`. Dopuna daija: `image`.
- Novi zapisi: `status: 'approved'`; `type: 'Daija'` odnosno `'Udruženje'`.
- Titula je jedna od `prof`, `mr`, `dr` (prvo poklapanje, pa `prof. hfz.` → `prof`).
- Koordinate, `web`, `zaKoga` i njihovi dersovi se ne uvoze.
- Slike: `https://hajnaders.ba/slike/<key>` → `downloadImage` → `saveOptimizedImage`. Nikad ne linkovati na njihov server.
- Linkovi se prihvataju samo ako počinju s `https://`.
- Ručni spojevi imena: `'Pozitiva Cazin'` → `'Pozitiva'`, `'Semir Vatić'` → `'Semir Vatrić'`. Naše pisanje ostaje.
- Zahtjevi prema njihovom serveru ne sadrže lične podatke.

## Review Focus

1. Isti zapis već postoji kao `pending` ili `rejected`: ne pravi se duplikat i status se ne mijenja.
2. Isti plan se pokrene dvaput: nema duplikata ni novih slika.
3. Admin popuni polje između dry-runa i `--confirm`: njegova vrijednost ostaje.
4. Slika ne postoji (njihova SPA vraća `200` i HTML): zapis prolazi bez slike i greška je u izvještaju.
5. Loši podaci: `null`, razmaci, `javascript:` link, dva zapisa istog imena, slično ali ne isto ime.

---

### Task 1: `buildPlan`

**Files:**
- Create: `server/services/importHajnaders.js`
- Test: `server/__tests__/import-hajnaders.test.js`

**Interfaces:**
- Consumes: `matchDaija(name, daije)` iz `server/services/scraper/matchDaija.js`.
- Produces:
  - `nameKey(s: string): string`: mala slova, bez dijakritika (`đ` → `d`), interpunkcija u razmak, riječi sortirane.
  - `isEmpty(v): boolean`
  - `buildPlan({ daije, organizations }, { daije, organizations }): Plan`. Prvi argument je njihov JSON, drugi su naši dokumenti svih statusa.
  - `Plan = { create: Item[], update: Item[], skipped: { kind, name, reason }[] }`
  - `Item = { kind: 'daija' | 'organization', id?: string, name: string, data: object, imageKey: string | null }`. `data` ne sadrži `image`. `id` postoji samo u `update`.

- [ ] **Step 1: Napisati testove koji padaju**

```js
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
```

- [ ] **Step 2: Pokrenuti testove i potvrditi da padaju**

Run: `npx jest server/__tests__/import-hajnaders.test.js` (iz root-a)
Expected: FAIL, `Cannot find module '../services/importHajnaders'`

- [ ] **Step 3: Implementirati `nameKey`, `isEmpty` i `buildPlan` u `server/services/importHajnaders.js`**

- Njihove vrijednosti se trimaju, a `null` postaje `''`. Novi zapis uzima `opis` → `description`, `biografija` → `biography`, `kratkiOpis` → `shortDescription`.
- Aliasi su konstanta `ALIASES` u istom fajlu.
- `matchDaija` se koristi samo za daije bez tačnog poklapanja: ako vrati pogodak, zapis ide u `skipped`.
- Uvozi se samo `tip === 'udruzenje'`. Ostali tipovi koji bi se pravili kao novi idu u `skipped`, da ih pregledamo ručno.
- Daije čiji `status` nije `odobren` idu u `skipped`.
- Stavka za dopunu bez ijednog polja i bez slike se ne dodaje.

- [ ] **Step 4: Pokrenuti testove**

Run: `npx jest server/__tests__/import-hajnaders.test.js`
Expected: PASS (10 testova)

- [ ] **Step 5: Commit**

```bash
git add server/services/importHajnaders.js server/__tests__/import-hajnaders.test.js
git commit -m "feat: plan uvoza daija i udruženja sa hajnaders.ba"
```

---

### Task 2: `applyPlan`

**Files:**
- Modify: `server/services/importHajnaders.js`
- Modify: `server/__tests__/import-hajnaders.test.js`

**Interfaces:**
- Consumes: `Plan`, `Item`, `nameKey`, `isEmpty` iz Task 1; `connect/clear/close` iz `server/test-utils/testDb.js`.
- Produces: `applyPlan(plan: Plan, { fetchImage }): Promise<{ created: { kind, id, name, image }[], updated: { kind, id, name, fields: object }[], errors: { kind, name, message }[] }>`.
  - `fetchImage(imageKey): Promise<{ path: string, filePath: string }>` se ubrizgava, da testovi ne idu na mrežu.

- [ ] **Step 1: Dodati testove koji padaju**

Testovi koriste pravi `Daija` i `Organization` model nad in-memory bazom. `fetchImage` je `jest.fn` koji vraća `{ path: '/uploads/images/t.webp', filePath }`.

| Test | Priprema | Provjere |
|---|---|---|
| `kreira zapis sa slikom` | jedna `create` stavka s `imageKey` | zapis ima `image === '/uploads/images/t.webp'`; `created` ima dužinu 1 |
| `drugo pokretanje ne pravi duplikat` | isti plan dvaput | `countDocuments() === 1`; `fetchImage` pozvan jednom |
| `postojeći pending zapis se ne dira` | u bazi `pending` zapis istog imena | `countDocuments() === 1`; `status === 'pending'` |
| `ne prepisuje polje popunjeno nakon dry-runa` | `update` stavka za `facebook` i `telegram`; u bazi `facebook` već popunjen | `facebook` nepromijenjen; `telegram` upisan; `fields` sadrži samo `telegram` |
| `popunjena slika se ne skida ponovo` | `update` s `imageKey`; zapis ima `image` | `fetchImage` nije pozvan |
| `greška slike ne ruši uvoz` | `fetchImage` baca `Error('Preuzeti sadržaj nije slika')` za prvu od dvije stavke | oba zapisa kreirana; prvi ima `image === ''`; `errors` ima dužinu 1 |
| `neuspio upis briše skinutu sliku` | `create` daije s `title: 'x'` (pada na enumu), `filePath` je pravi privremeni fajl | `fs.existsSync(filePath) === false`; `errors` ima dužinu 1 |
| `obrisan zapis se ne vraća` | `update` s nepostojećim `id` | `countDocuments() === 0`; `errors` ima dužinu 1 |

- [ ] **Step 2: Pokrenuti testove**

Run: `npx jest server/__tests__/import-hajnaders.test.js`
Expected: FAIL, `applyPlan is not a function`

- [ ] **Step 3: Implementirati `applyPlan`**

- Stavke se obrađuju redom, svaka u svom `try/catch`.
- Prije upisa se trenutno stanje ponovo čita iz baze. `create` se preskače ako postoji isti `nameKey` (bilo koji status). `update` zadržava samo polja koja su još prazna.
- Slika se skida tek nakon te provjere.
- Ako upis padne, briše se samo `filePath` napravljen u toj stavci.

- [ ] **Step 4: Pokrenuti sve testove**

Run: `npx jest server/__tests__/import-hajnaders.test.js`
Expected: PASS (18 testova)

- [ ] **Step 5: Commit**

```bash
git add server/services/importHajnaders.js server/__tests__/import-hajnaders.test.js
git commit -m "feat: upis plana uvoza bez prepisivanja postojećih podataka"
```

---

### Task 3: CLI i lokalna proba

**Files:**
- Create: `server/scripts/import-hajnaders.js`

**Interfaces:**
- Consumes: `buildPlan`, `applyPlan`; `downloadImage`, `saveOptimizedImage` iz `server/services/imageService.js`.
- Produces: komande
  - `node server/scripts/import-hajnaders.js --out=<plan.json>`: dry-run, ne piše u bazu i ne skida slike.
  - `node server/scripts/import-hajnaders.js --plan=<plan.json> --confirm`: izvršava plan i snima `<plan.json>.result.json`.
  - `--allow-prod`: dozvoljava bazu koja nije `ders_dev`.

- [ ] **Step 1: Implementirati CLI po obrascu `server/scripts/scrape-lectures.js`**

- Isto učitavanje `.env.${NODE_ENV}`, ista zaštita za `ders_dev` i `mongoose.connect(uri, { autoIndex: false, autoCreate: false })`.
- Tačno jedan način: `--out` ili `--plan` uz `--confirm`. Nepoznata opcija je greška.
- Izvori su `https://hajnaders.ba/api/daije` i `/api/organizatori`, uz timeout 30 s. Ako odgovor nije neprazan niz, skripta staje.
- `fetchImage = async (key) => saveOptimizedImage(await downloadImage(encodeURI('https://hajnaders.ba/slike/' + key)))`
- Dry-run ispisuje svaku stavku (ime, polja s vrijednostima, ima li sliku), sve `skipped` s razlogom i zbir.
- Ako `<plan.json>.result.json` već postoji, ne prepisuje ga, nego dodaje vremensku oznaku u ime. To je trag za poništavanje.
- Ako ima `errors`, izlazni kod je `1`.

- [ ] **Step 2: Provjeriti zaštite**

Run: `node server/scripts/import-hajnaders.js`
Expected: poruka o obaveznoj opciji, izlazni kod 1

Run: `node server/scripts/import-hajnaders.js --plan=/tmp/nema.json`
Expected: greška da `--plan` traži `--confirm`, izlazni kod 1

- [ ] **Step 3: Proba na lokalnoj bazi `ders_dev`**

```bash
node server/scripts/import-hajnaders.js --out=<scratchpad>/plan-dev.json
node server/scripts/import-hajnaders.js --plan=<scratchpad>/plan-dev.json --confirm
node server/scripts/import-hajnaders.js --plan=<scratchpad>/plan-dev.json --confirm
```

Expected: prvi `--confirm` kreira i dopunjuje bez grešaka. Drugi ima `created: 0` i `updated: 0`. U `ders_dev` ima manje podataka nego na produkciji, pa se brojke razlikuju.

- [ ] **Step 4: Pregledati slike**

Otvoriti nekoliko novih fajlova iz `server/uploads/images/`.
Expected: ispravne `.webp` slike, logotipi i fotografije čitljivi.

- [ ] **Step 5: Svi testovi i commit**

Run: `npm test`
Expected: PASS

```bash
git add server/scripts/import-hajnaders.js
git commit -m "feat: skripta za uvoz sa hajnaders.ba (dry-run po defaultu)"
```

---

### Task 4: Produkcija (svaki korak „STOP“ čeka potvrdu korisnika)

Nema build-a ni `pm2 restart`: skripta se pokreće ručno, a web i API se ne mijenjaju. Nema novih paketa, pa ne treba ni `npm install`.

- [ ] **Step 1: STOP.** Potvrda za `git push origin main`.

- [ ] **Step 2: Provjeriti šta bi `git pull` donio**

```bash
ssh root@76.13.133.55 "cd /var/www/ders && git status --short && git fetch -q && git log --oneline HEAD..origin/main"
```

Expected: čist `git status` i samo commitovi koje očekujemo. Ako ima drugih nedeployanih izmjena weba ili API-ja, **STOP** i dogovor.

- [ ] **Step 3: STOP.** Potvrda za pull, pa `ssh root@76.13.133.55 "cd /var/www/ders && git pull origin main"`

- [ ] **Step 4: Dry-run na produkciji** (plan se snima van repozitorija)

```bash
ssh root@76.13.133.55 "mkdir -p /root/ders-import && cd /var/www/ders && NODE_ENV=production node server/scripts/import-hajnaders.js --allow-prod --out=/root/ders-import/plan.json"
```

- [ ] **Step 5: STOP.** Korisniku pokazati cijeli spisak stavki i preskočenih, uz poređenje s očekivanim rezultatom. Korisnik može tražiti da se stavke uklone iz `plan.json`. Posebno potvrditi pisanje „Semir Vatić/Vatrić“.

- [ ] **Step 6: Backup**

Napomena za korisnika prije pokretanja: skripta čuva zadnja 3 backupa, pa ručni backup briše najstariji.

```bash
ssh root@76.13.133.55 "bash /root/backup-ders.sh"
```

Expected: `Backup completed successfully!` i nova `ders-backup-*.tar.gz` arhiva.

- [ ] **Step 7: STOP.** Potvrda za upis.

```bash
ssh root@76.13.133.55 "cd /var/www/ders && NODE_ENV=production node server/scripts/import-hajnaders.js --allow-prod --plan=/root/ders-import/plan.json --confirm"
```

Expected: `errors` je prazan.

- [ ] **Step 8: Provjera**

- `https://ders.ba/api/daije` i `/api/organizations` sadrže nove zapise.
- Za svaku novu `image` putanju iz `plan.json.result.json`, `curl -I https://ders.ba<putanja>` vraća `200` i `content-type: image/webp`.
- Na webu pregledati stranice daija i udruženja.

**Poništavanje:** `plan.json.result.json` sadrži ID-eve kreiranih zapisa i dopunjena polja, koja su prije uvoza bila prazna. Prvo se poništava ciljano po tom fajlu. Restore iz backupa je tek krajnja opcija. Slike se ne brišu bez posebne potvrde.
