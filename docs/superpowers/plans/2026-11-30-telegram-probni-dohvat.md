# Probni dohvat Telegram kanala: plan implementacije

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cron u 08:00 i 20:00 snima objave 17 javnih Telegram kanala u JSON.

**Architecture:** Servis s parserom i jednim pokretanjem (`fetch` se ubacuje radi testa) i tanka CLI skripta. Potpuno odvojeno od FB testa.

**Tech Stack:** Node 22 (CommonJS), ugrađeni `fetch`, Jest. Bez novih paketa (parsiranje regexom).

**Spec:** [dizajn](../specs/2026-11-30-telegram-probni-dohvat-design.md)

## Global Constraints
- GET na `https://t.me/s/<kanal>`, jedan po jedan, pauza 2000 ms, bez lažnog `User-Agent`a.
- Bez baze, Claudea i skidanja slika. FB kod se ne mijenja.
- Izlaz `server/scripts/tg-poc-output/` ide u `.gitignore`. Testni uzorak je izmišljen, bez tuđeg sadržaja.
- Commit samo kad korisnik zatraži.

## Review Focus
- Odgovor na drugu objavu: citirani tekst ne smije zamijeniti tekst objave (Task 1).
- Objava samo sa slikom ili samo s tekstom: ostaje, drugo polje je `null` (Task 1).
- Kanal bez javnog pregleda (stranica bez objava): greška, ne uspjeh (Task 1).
- Zahtjev koji visi: timeout 30 s, ostali kanali se obrađuju (Task 1).
- HTML entiteti i `<br>` u tekstu: dekodirani, novi redovi sačuvani (Task 1).

### Task 1: Parser i pokretanje

**Files:**
- Create: `server/services/tgPoc.js`
- Test: `server/__tests__/tgpoc.test.js`

**Interfaces (Produces):**
- `channelName(value: string) -> string|null`: prima ime, `@ime`, `https://t.me/ime` i `https://t.me/s/ime`; ime je `^[A-Za-z0-9_]{4,32}$`.
- `parsePosts(html: string) -> Array<{id, url, postedAt, text, image}>`: `id` je `kanal/broj`, `url` `https://t.me/kanal/broj`, `postedAt` unix sekunde, `text` i `image` su `string|null`. Servisne poruke (`service_message`) i blokovi bez vremena se preskaču.
- `runAll({channels, outDir, fetchFn = fetch, pauseMs = 2000, timeoutMs = 30000}) -> Promise<run>`: `run = {startedAt, finishedAt, blocked, blockedReason?, file, channels: [{channel, ok, error, posts}]}`. Piše `run-*.json` od početka i nakon svakog kanala.

- [ ] **Step 1: Napisati testove** na izmišljenom HTML-u istog oblika (`tgme_widget_message_wrap`, `data-post`, `tgme_widget_message_text js-message_text`, `tgme_widget_message_photo_wrap` s `background-image:url('…')`, `tgme_widget_message_reply`, `<time datetime="…" class="time">`):
  - `channelName` prihvata četiri oblika; `https://evil.com/abcd` i `https://t.me/+AbCdEf` daju `null`.
  - `parsePosts`: objava sa slikom i tekstom `Prvi red<br/>A &amp; B &#39;x&#39;` daje `"Prvi red\nA & B 'x'"`; samo slika daje `text: null`; samo tekst daje `image: null`; kod odgovora `text` je tekst odgovora, ne citata; trajanje videa (`<time class="message_video_duration">`) ne mijenja `postedAt`.
  - `runAll`: stranica bez objava daje `ok: false`; bačena greška na prvom kanalu ne sprječava drugi; zahtjev koji poštuje `signal` i ne odgovara prekida se uz `timeoutMs: 20`; status 429 daje `blocked: true` i ne zove sljedeće kanale.
- [ ] **Step 2:** `npx jest server/__tests__/tgpoc.test.js` → FAIL (modul ne postoji).
- [ ] **Step 3:** Implementirati tri funkcije; `AbortSignal.timeout(timeoutMs)`. Ne-200 status je greška kanala; 403 i 429 prekidaju pokretanje.
- [ ] **Step 4:** Ista komanda → PASS.

### Task 2: CLI, proba i cron

**Files:**
- Create: `server/scripts/tg-poc.js`
- Modify: `.gitignore` (dodati `server/scripts/tg-poc-output/`)
- Modify: `docs/scraper/PROBNI-TEST.md` (kratak odjeljak: Telegram i trenutni FB cron s 31 stranicom preko `cron-fb.sh`)

**Interfaces (Consumes):** `channelName`, `runAll` iz Taska 1.

- [ ] **Step 1:** CLI `node server/scripts/tg-poc.js <kanal>... [--out=<dir>]`. Neispravan argument prekida prije dohvata. U `summary.log` i na stdout red po kanalu: `startedAt | OK|GREŠKA | kanal | objava N | greška`. Exit 1 ako ima greška ili blokada.
- [ ] **Step 2:** Napraviti `server/scripts/tg-poc-output/cron-tg.sh` sa 17 kanala iz `docs/scraper/IZVORI.md` i apsolutnom putanjom do `node`.
- [ ] **Step 3:** Pokrenuti jednom: `env -i /bin/sh server/scripts/tg-poc-output/cron-tg.sh` → 17 redova `OK`. Provjeriti u JSON-u po jednu objavu s tekstom i slikom naspram stranice.
- [ ] **Step 4:** Dodati u crontab (sadržaj slati preko `crontab -`), uz čuvanje postojećih redova:
  `0 8,20 * * * cd /home/wanne/Dev-Projekti/Ders && /usr/bin/flock -n /tmp/ders-tg-poc.lock /usr/bin/timeout 10m /bin/sh server/scripts/tg-poc-output/cron-tg.sh >> server/scripts/tg-poc-output/cron.log 2>&1 # ders-tg-poc`
- [ ] **Step 5:** `crontab -l` pokazuje oba reda; `npx jest server/__tests__/tgpoc server/__tests__/fbpoc` → PASS; `git status` ne pokazuje izlazni folder.
