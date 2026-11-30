# Uvoz predavanja preko Playwrighta (bez Apifyja)

**Datum:** 2026-11-30 · **Status:** odluke odobrene i implementirane; cron i produkcija nisu dio ovog rada
**Podloga:** [NALAZI-2026-11-30.md](../../scraper/NALAZI-2026-11-30.md), [dizajn probnog testa](2026-11-30-fb-scraper-probni-test-design.md), [učestalost provjere](2026-11-30-cron-ucestalost-design.md)

## Namjera

Apify je preskup. Objave se dohvaćaju vlastitim Playwright kodom, istim koji koristi probni test. Obrada (Claude ekstrakcija, staging, admin pregled) ostaje.

## Odluke

| Tema | Odluka |
|---|---|
| Izvori | Samo **FB objave**. Instagram i FB eventi su izbačeni; mogu se vratiti nakon posebnog testa. |
| Šta prolazi | Samo predavanje s **određenim datumom** koji nije prošao, i kad je dio serijala. „Svakog petka” bez datuma se preskače. |
| Probni test | Ostaje: 08:00 i 20:00, 4 stranice, 14 dana. |
| Raspored za pravi rad | 10:00, 15:00 i 22:30 (`Europe/Sarajevo`), tek ako test prođe. |
| Gdje se vrti | Odluka kasnije. |

## Tok

```
cron (još ne postoji)
  → server/scripts/scrape-lectures.js
  → services/scraper/fbSource.js      stranice jedna po jedna, pauza 5 s
      fbCollect.js + fbParseFeed.js   zajedničko s probnim testom
  → services/scraper/processItem.js   dedup → slika → Claude → mapiranje daije
  → ScrapedLecture (staging)
  → admin pregled → Lecture
```

## Ponašanje

- Dry-run po defaultu; upis samo uz `--confirm`. Dry-run bez `--no-ai` i dalje plaća Claude API.
- Po stranici: objave novije od `--since` (default 14 dana), od najnovije, najviše `--limit` (default 10).
- Greška ili **0 objava** na stranici: stranica se prijavljuje kao neuspjela, ostale se nastavljaju.
- Objava bez linka se ne obrađuje i dobija upozorenje.
- Objava bez teksta i bez slike (npr. gola podijeljena objava) se preskače bez Claude poziva.
- HTTP 403/429, CAPTCHA ili checkpoint prekidaju cijelo pokretanje (ni ranije dohvaćene stranice se ne obrađuju) i prave `server/scripts/scrape-state/BLOCKED`. Nova pokretanja se odbijaju dok se fajl ručno ne obriše.
- Exit code 1: blokada, neuspjela stranica ili greška obrade.
- Dedup po `sourceUrl` **ili** `postId` (`sparse` unique indeks), jer stabilnost `pfbid` linkova nije dokazana na dužem periodu.
- `source` enum dozvoljava samo `fb_post`. Stari `ig_post` i `fb_event` zapisi se ne mijenjaju.
- `recurring` ne utiče na odluku; ostaje kao napomena adminu. Claude prompt traži `date: null` kad objava navodi samo ponavljanje.

## Rizici

- **Preskočene objave se ne otkrivaju automatski.** Playwright je u probama znao ne dobiti novije objave.
- Najava kojoj Claude ne pročita datum se preskače i pamti kao `skipped`, pa se ne obrađuje ponovo. Izuzetak: ako plakat nije preuzet, pokušava se opet.
- Dvije objave o istom predavanju (najava i podsjetnik) daju dva kandidata.
- Dedup po `postId` ne pokriva zapise nastale preko Apifyja, jer nemaju `postId`. Njih prepoznaje samo isti link.
- Automatizovan pristup mimo Graph API-ja suprotan je Meta pravilima ([RESEARCH.md](../../scraper/RESEARCH.md), odjeljak 7).

## Van opsega

Instagram, FB eventi, cron, izbor servera, instalacija na VPS-u, deploy.

## Otvorena pitanja

1. Gdje se vrti (lokalno ili VPS)? Browser na VPS-u nije testiran. `@playwright/test` je zasad samo root `devDependency`.
2. Kako saznati da je scraper stao ili je blokiran? Automatsko obavještenje ne postoji.
3. Probni test i uvoz imaju **odvojene** oznake `BLOCKED` i nemaju zajedničko zaključavanje. Blokada u jednom ne zaustavlja drugi. Dok test traje, uvoz ne pokretati nad 4 testne stranice (isti IP, dodatni zahtjevi).
4. Rade li `/share/`, `profile.php?id=` i `/p/` linkovi?
5. Zaštita od preklapanja pokretanja (`flock`) dolazi uz cron.
