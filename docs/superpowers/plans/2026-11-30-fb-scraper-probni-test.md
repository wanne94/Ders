# FB scraper: probni test, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lokalni test koji 2x dnevno poredi Playwright i Page Plugin na 3 FB stranice i mjeri koliko im se može vjerovati.

**Architecture:** Čisti moduli za parsiranje i poređenje, tanak sloj za mrežu i browser, skripta za jedno pokretanje i skripta za izvještaj. Bez baze; rezultati su JSON fajlovi.

**Tech Stack:** Node 22, JavaScript (CommonJS), `chromium` iz `@playwright/test` (instalirana verzija 1.55.1), ugrađeni `fetch`, Jest iz roota, cron + `flock`.

**Spec:** [dizajn](../specs/2026-11-30-fb-scraper-probni-test-design.md). Detalji JSON strukture: [RESEARCH.md](../../scraper/RESEARCH.md) (odjeljak 9), [istraga](../../scraper/ISTRAGA-nepotpuni-rezultati.md) (`feed_strict.py`).

> **Izmjena 2026-11-30:** nakon probe izbačen je Page Plugin (vidi izmjenu u spec-u). Dijelovi zadataka 1–5 o Pluginu i poređenju više ne važe.

## Global Constraints

- Bez FB računa, kolačića, proxyja, stealth dodataka, CAPTCHA solvera i izmjene `User-Agent`a.
- Ne ponavljati i ne mijenjati interne GraphQL zahtjeve; odgovori se samo čitaju.
- Dozvoljen je samo klik na „Zatvori”/„Close”. Na login zidu se staje.
- Stranice jedna po jedna; najviše 4 skrola.
- HTTP 403/429, CAPTCHA ili checkpoint: prekid i oznaka blokade koja se briše samo ručno.
- Bez baze, Claudea, VPS-a i produkcije.
- `server/scripts/fb-poc-output/` mora biti u `.gitignore`. U testnim uzorcima nema stvarnog tuđeg sadržaja.
- Bez novih npm zavisnosti.
- Testovi se pokreću iz roota: `npx jest server/__tests__/<fajl>`.

## Review Focus

- Facebook promijeni JSON, pa parser vrati 0 ili dio objava: mora biti greška odnosno upozorenje, nikad tihi uspjeh (Task 1).
- Dvije objave s vremenima unutar 60 s: svaka se uparuje najviše jednom (Task 2).
- Podijeljena objava: ne smije preuzeti tekst, link ni vrijeme originala (Task 1).
- Pad usred pokretanja ili preskočen termin: izvještaj ne smije to računati kao uspjeh (Task 4).
- Oštećen ili nepostojeći fajl prethodnog stanja: pokretanje radi i to prijavljuje (Task 4).

---

### Task 1: Parseri

**Files:**
- Create: `server/services/fbPoc/parsePlugin.js`, `server/services/fbPoc/parseFeed.js`
- Test: `server/__tests__/fbpoc-parsers.test.js`

**Interfaces (Produces):**
- `parsePlugin(html: string) -> Post[]`; baca `Error` ako nema `timelinePosts`, niz je prazan ili stavka nema vrijeme.
- `parseFeed(payloads: {type: 'html'|'graphql', body: string}[]) -> { posts: Post[], unparsed: number }`
- `Post = { postedAt: number /* Unix s */, text: string, url: string|null, postId: string|null, imageUrl: string|null }`

- [ ] **Step 1: Napisati testove** s ručno sastavljenim, izmišljenim uzorcima.
  - Plugin: `createdTime: "1000"`, `message: null` daje `{postedAt: 1000, text: '', url: null, postId: null}`.
  - Plugin: `<html></html>`, `"timelinePosts":[]` i stavka bez `createdTime` → `toThrow()`.
  - Plugin: `]` i `\"` unutar teksta ne lome parsiranje.
  - Feed: objava iz `timeline_list_feed_units.edges[].node` i iz dijela s `$stream$` labelom daju 2 objave; isti `post_id` dvaput daje 1.
  - Feed: neispravna JSON linija uz ispravnu daje `unparsed === 1`, a ispravna objava ostaje.
  - Feed: node s `attached_story` (drugi tekst, link, `creation_time`) vraća samo vlastite vrijednosti.
  - Feed: node bez vremena ne ulazi u `posts` i povećava `unparsed`.
- [ ] **Step 2:** `npx jest server/__tests__/fbpoc-parsers.test.js` → FAIL (modul ne postoji).
- [ ] **Step 3: Implementirati.** Za Plugin pronaći kraj niza uz praćenje stringova i escape znakova, pa `JSON.parse`. Za feed čitati samo putanje iz `feed_strict.py`; vrijeme tražiti preskačući `attached_story`, `recommended`, `feedback`.
- [ ] **Step 4:** Isti test → PASS.
- [ ] **Step 5:** Commit `feat: parseri za FB probni test`.

### Task 2: Poređenje

**Files:**
- Create: `server/services/fbPoc/compare.js`
- Test: `server/__tests__/fbpoc-compare.test.js`

**Interfaces:**
- Consumes: `Post`
- Produces: `comparePosts(plugin: Post[], browser: Post[], toleranceSec = 60) -> { both: {plugin: Post, browser: Post}[], pluginOnly: Post[], browserOnly: Post[] }`

- [ ] **Step 1: Testovi:** razlika 60 s se uparuje, 61 s ne; plugin `[1000, 1030]` i browser `[1030]` daje `both` s 1030 i `pluginOnly` s 1000; prazan browser daje sve u `pluginOnly`.
- [ ] **Step 2:** Pokrenuti test → FAIL.
- [ ] **Step 3: Implementirati:** parove sortirati po razlici vremena i uzimati najbliže, svaku objavu jednom.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Commit `feat: poređenje Plugin i browser objava`.

### Task 3: Dohvat i otkrivanje blokade

**Files:**
- Create: `server/services/fbPoc/collect.js`
- Test: `server/__tests__/fbpoc-collect.test.js`

**Interfaces:**
- Produces:
  - `class BlockedError extends Error`
  - `assertNotBlocked({ status: number, url: string, body?: string }) -> void`
  - `fetchPlugin(pageUrl: string, fetchImpl = fetch) -> Promise<string>`
  - `collectBrowser(browser, pageUrl: string, isDone: (payloads) => boolean) -> Promise<{ payloads, stoppedBecause: 'found'|'wall'|'maxScrolls', captureErrors: number }>`

- [ ] **Step 1: Testovi:** status 403 i 429 te URL s `/checkpoint/` bacaju `BlockedError`; 200 s login poljem ne baca; status 500 iz `fetchPlugin` baca običan `Error`; URL Plugina sadrži enkodiran `href` i `tabs=timeline`; `fetchImpl` ne dobija `User-Agent` zaglavlje.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3: Implementirati** prema skripti iz RESEARCH.md (dodatak, „Browser”): `locale: 'bs-BA'`, viewport 1280×900, timeout 60 s, novi context po stranici. CAPTCHA prepoznati po vidljivom elementu ili URL-u, ne po riječi u izvornom kodu. Greške snimanja odgovora brojati u `captureErrors`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Commit `feat: dohvat za FB probni test`.

### Task 4: Pokretanje

**Files:**
- Create: `server/scripts/fb-poc.js`, `server/services/fbPoc/runPage.js`
- Modify: `.gitignore` (dodati `server/scripts/fb-poc-output/`)
- Test: `server/__tests__/fbpoc-run.test.js`

**Interfaces:**
- Consumes: sve iz Task 1–3
- Produces:
  - `runPage(pageUrl, seenPluginTimes: number[]|null, deps: { plugin: () => Promise<string>, browser: (isDone) => ReturnType<collectBrowser> }) -> Promise<PageResult>`
  - `PageResult = { page, ok: boolean, noControl: boolean, errors: string[], warnings: string[], stoppedBecause, comparison, browserPosts: Post[], pluginPosts: Post[] }`
  - CLI: `node server/scripts/fb-poc.js <url> <url> <url> [--out=<dir>]`; izlaz `run-<ISO>.json` = `{ startedAt, finishedAt, durationMs, peakRamMb, blocked, pages: PageResult[] }`, `state.json` i datoteka `BLOCKED`.

- [ ] **Step 1: Testovi** s lažnim `deps`:
  - Plugin baca → `noControl: true`, `ok: false`, browser se ipak pokreće.
  - Browser baca ili vrati 0 objava → `ok: false`.
  - `pluginOnly` neprazan → upozorenje sadrži URL stranice.
  - `unparsed > 0` ili `captureErrors > 0` → upozorenje.
  - Svih 5 vremena novo uz neprazan `seenPluginTimes` → upozorenje; uz `null` nema upozorenja.
  - `BlockedError` se ne hvata u `runPage`, nego prolazi dalje.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3: Implementirati.** Skripta odbija rad ako postoji `BLOCKED`; na `BlockedError` ga kreira i staje. `run-<ISO>.json` upisati na početku bez `finishedAt` i dopunjavati poslije svake stranice, da se pad vidi. Oštećen `state.json` tretirati kao `null` uz upozorenje. Linkove provjeriti s `normalizeSourceUrl`. Exit code 1 ako ijedna stranica nije `ok`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Commit `feat: skripta za FB probni test`.

### Task 5: Izvještaj

**Files:**
- Create: `server/scripts/fb-poc-report.js`, `server/services/fbPoc/report.js`
- Test: `server/__tests__/fbpoc-report.test.js`

**Interfaces:**
- Consumes: `run-<ISO>.json`
- Produces: `buildReport(runs, reference: {page, postedAt: number, url}[]) -> { coverage, browserWithLink, successRate, executed, blocked, missing: [], passed: boolean }`
- CLI: `node server/scripts/fb-poc-report.js <out-dir> <referenca.csv>`; CSV zaglavlje `page,postedAt,url`, vrijeme u ISO 8601 s vremenskom zonom.

- [ ] **Step 1: Testovi:** pragovi iz spec-a su granice (`coverage` 1.0, `browserWithLink` ≥ 0.8, `successRate` ≥ 0.9, `executed` ≥ 20, `blocked` 0); run bez `finishedAt` nije uspješan; prazna referenca daje `passed: false`; uparivanje prvo po normalizovanom linku, zatim po vremenu uz 120 s *(ručno vrijeme ima tačnost do minute)*, samo unutar iste stranice; svaka objava iz izvora pokriva najviše jednu iz reference. `samo-plugin` bez upozorenja daje `passed: false`.
- [ ] **Step 2:** Test → FAIL.
- [ ] **Step 3: Implementirati.** Izvještaj ispisuje i linkove koji su se mijenjali između pokretanja za isti `postedAt`.
- [ ] **Step 4:** Test → PASS, zatim `npx jest server/__tests__/fbpoc-` → sve PASS.
- [ ] **Step 5:** Commit `feat: izvještaj FB probnog testa`.

### Task 6: Ručno pokretanje i cron

**Files:** Create: `docs/scraper/PROBNI-TEST.md` (komande, format reference, brisanje `BLOCKED`, uklanjanje crona)

**Potrebno od korisnika:** 3 linka stranica za koje postoji dozvola.

- [ ] **Step 1:** Jedno ručno pokretanje s 3 linka. Očekivano: `run-*.json` s 3 stranice. Ako Plugin ne radi bez izmijenjenih zaglavlja, **stati i pitati**.
- [ ] **Step 2:** Provjeriti da se vremena Plugina i browsera poklapaju unutar 60 s. Ako ne, stati i pitati.
- [ ] **Step 3:** Dodati u korisnički crontab liniju za `0 8,20 * * *`, s `flock -n`, apsolutnim putanjama do `node` i repoa i logom u output folderu. Prethodni crontab sačuvati. Provjeriti vremensku zonu (`date`).
- [ ] **Step 4:** Probati istu komandu s praznim okruženjem (`env -i /bin/sh -c '…'`) → exit 0 i novi `run-*.json`.
- [ ] **Step 5:** Commit `docs: upute za FB probni test`.

---

## Live (nije dio ovog plana)

Izlazak na produkciju dolazi poslije testa i dobija zaseban dizajn i plan. Odobreni dizajn testa isključuje bazu i VPS. Prije tog plana treba dogovoriti:

1. Šta znači „podaci kao na lokalnoj”: koji podaci i slike idu na live.
2. Gdje se scraper izvršava (VPS ili lokalni računar).

Produkcijske slike su jedina kopija: lokalna baza ili `uploads/` ne smiju prepisati produkciju. Prije svake izmjene podataka radi se backup, a kod ide samo kroz Git postupak iz `CLAUDE.md`.
