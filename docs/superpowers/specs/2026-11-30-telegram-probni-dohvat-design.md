# Probni dohvat Telegram kanala

**Datum:** 2026-11-30 · **Status:** odobren 2026-11-30 · **Veličina:** mala izmjena

## Namjera
Uz FB probni test, cron u 08:00 i 20:00 prikuplja i objave javnih Telegram kanala iz [IZVORI.md](../../scraper/IZVORI.md) (17 kanala). Daljnja upotreba objava nije dogovorena.

## Ciljevi i granice
- Za svaku objavu: link, vrijeme, tekst, link slike (ako postoje).
- Nije cilj: baza, Claude, admin, preuzimanje slika, VPS, izmjena FB testa ili njegovog izvještaja.
- Neuspjeh: kanal bez objava prikazan kao uspjeh.

## Pristupi
- **Izabran:** običan GET na javni pregled `t.me/s/<kanal>`. Radi bez prijave na svih 17 kanala (provjereno 30.11), bez browsera. Vidi samo najnovijih oko 20 objava i zavisi od HTML-a stranice.
- Playwright: isti HTML uz više resursa.
- Telegram API: traži dodatno podešavanje pristupa.

## Ponašanje
- `server/scripts/tg-poc.js <kanal ili link>...`, kanali jedan po jedan, pauza 2 s. Bez lažnog `User-Agent`a.
- Izlaz u `server/scripts/tg-poc-output/` (nije u gitu): `run-*.json` i `summary.log`.
- Greška kanala ne prekida ostale. 0 objava je greška. HTTP 403/429 prekida pokretanje.
- Zaseban red u crontabu, s `flock` i `timeout`.
