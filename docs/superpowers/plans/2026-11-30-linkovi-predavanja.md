# Direktni linkovi na predavanja Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link na predavanje otvara baš to predavanje, preko `/profile/lecture/<id>/<slug-naslova>`.

**Architecture:** Jedan helper u `src/utils/index.js` pravi URL; kartica, canonical URL i preusmjerenje nakon izmjene naslova ga koriste. Postojeća ruta `pages/profile/[type]/[[...params]].js` već čita ID iz `params[0]`.

**Tech Stack:** Next.js (Pages Router), JavaScript, Jest.

**Spec:** `docs/superpowers/specs/2026-11-30-linkovi-predavanja-design.md`

## Global Constraints

- Samo `packages/web`; server, baza i mobilna aplikacija se ne diraju.
- `pages/predavanje/[slug].js` ostaje nepromijenjen (stari linkovi).
- Linkovi za daije i udruženja ostaju nepromijenjeni.
- Slug pravi postojeći `generateSlug`; on se ne mijenja.
- Testovi se pokreću iz korijena repoa (`npm test`); polazno stanje 283/283.
- Commit samo ako korisnik to zatraži. Bez deploya bez posebne potvrde.

## Review Focus

- Naslov s navodnicima, dvotačkom, zagradama i dijakriticima: URL sadrži samo `a-z0-9-`.
- Naslov bez ijednog slova ili broja, ili bez naslova: URL je `/profile/lecture/<id>`, bez završne kose crte.
- Dva predavanja s istim naslovom: različiti URL-ovi.
- Predavanje bez `_id`: prazan string, nikad `/profile/lecture/undefined`.

---

### Task 1: URL predavanja s ID-om

**Files:**
- Modify: `packages/web/src/utils/index.js` (uz `generateDaijaUrl`)
- Modify: `packages/web/src/components/UniversalCard.jsx:139-153` (`onClick` kartice predavanja)
- Modify: `packages/web/pages/profile/[type]/[[...params]].js` (`getCanonicalUrl` oko r. 625; preusmjerenje oko r. 1515)
- Test: `packages/web/__tests__/lecture-url.test.js`

**Interfaces:**
- Consumes: `generateSlug(text: string): string`
- Produces: `generateLectureUrl(lecture: { _id: string, title?: string }): string` (relativna putanja ili `''`)

- [ ] **Step 1: Napiši test koji pada**

```js
import { generateLectureUrl } from '../src/utils';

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
```

- [ ] **Step 2: Potvrdi da pada**

Run: `npx jest lecture-url`
Expected: FAIL, `generateLectureUrl is not a function`

- [ ] **Step 3: Implementiraj `generateLectureUrl(lecture)` u `src/utils/index.js`**

Isti oblik kao `generateDaijaUrl`; uslov za prazan rezultat je nedostatak `_id`.

- [ ] **Step 4: Potvrdi da prolazi**

Run: `npx jest lecture-url`
Expected: PASS

- [ ] **Step 5: Poveži tri mjesta**

- `UniversalCard.jsx`: kartica predavanja radi `router.push(generateLectureUrl(data))`; `logLectureView` ostaje. U tom `onClick` ukloni debug `console.log` pozive koji ispisuju stari URL.
- `getCanonicalUrl`, grana `lecture`: `https://ders.ba` + `generateLectureUrl(profile)`.
- Nakon promjene naslova: `router.push(generateLectureUrl(updatedLecture))`.

- [ ] **Step 6: Provjeri**

Run: `npm test`
Expected: svi testovi prolaze, 0 neuspjelih

Run: `grep -rn '/predavanje/' packages/web/src packages/web/pages/profile`
Expected: bez rezultata

Run: `npm run build`
Expected: build završava bez greške

Run: `npm run dev`, klik na karticu predavanja na `http://localhost:3001`
Expected: adresa je `/profile/lecture/<id>/<slug>` i naslov odgovara kartici

- [ ] **Step 7: Commit (samo ako korisnik zatraži)**

```bash
git add packages/web/__tests__/lecture-url.test.js packages/web/src/utils/index.js packages/web/src/components/UniversalCard.jsx 'packages/web/pages/profile/[type]/[[...params]].js'
git commit -m "fix: link na predavanje otvara tačno to predavanje"
```
