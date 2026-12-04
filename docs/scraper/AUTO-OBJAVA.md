# Automatska objava predavanja

Uključeno 2026-11-30. **Radi s lokalnog računara.** Prelazak na VPS 2026-12-01 je pripremljen, ali nije uključen.

## Lokalno (aktivno)

| Vrijeme | Šta se dešava |
|---|---|
| 08:00, 20:00 | FB i TG dohvat ([PROBNI-TEST.md](PROBNI-TEST.md)) |
| 08:35, 20:35 | `server/scripts/auto-publish.js --confirm` |

- Log: `server/scripts/auto-publish-state/cron.log`. Stanje: `state.json` u istom folderu (ne brisati; ako nestane, pokrenuti `--init`).
- **Zaustavljanje:** `touch server/scripts/auto-publish-state/STOP`, ili obrisati cron red `ders-auto-publish`.
- Dry-run: `node server/scripts/auto-publish.js` (ne upisuje, ali Claude API se naplaćuje).
- Ključ `ANTHROPIC_API_KEY` je u `server/.env.development`. Lokalni upis ide preko SSH.

```cron
35 8,20 * * * cd <repo> && /usr/bin/flock -n /tmp/ders-auto-publish.lock /usr/bin/timeout 20m <node> server/scripts/auto-publish.js --confirm >> server/scripts/auto-publish-state/cron.log 2>&1 # ders-auto-publish
```

## Uvoz prošlih predavanja (backfill)

Jednokratni uvoz predavanja koja su već prošla: Telegram historija (`t.me/s/<kanal>?before=<id>`) i FB objave koje već leže u `server/scripts/fb-poc-output/run-*.json`. Nema novog FB skrolanja. Ista pravila kao kod redovne objave: jasne najave se objavljuju, nejasne idu na `/admin/scraped`.

```bash
# uzorak, dry-run (Claude API se plaća)
node server/scripts/backfill-past.js --from=2026-10-01 --limit=30 <kanal>...
# upis, pod istim lockom kao cron
flock -n /tmp/ders-auto-publish.lock node server/scripts/backfill-past.js --from=2026-10-01 --confirm <kanal>...
```

- Opcije: `--from` (obavezno), `--confirm`, `--limit=<n>`, `--max=<n>` (samostalne objave, default 300). Kanali su argumenti, kao kod `tg-poc.js`.
- Stanje: `server/scripts/auto-publish-state/backfill-state.json`. Živi `state.json` se ne čita i ne mijenja. Ponovno pokretanje nastavlja gdje je stalo.
- **Zaustavljanje:** isti `STOP` fajl u folderu stanja.
- Prije `--confirm` napraviti ručni backup na produkciji (`bash /root/backup-ders.sh`), jer se upisuju slike.
- Otkazana prošla predavanja idu na pregled s naslovom `OTKAZANO:`; na pregledu ih odbiti.

## Pravila rada

- Datum ili dan: samo s plakata. Samo dan (npr. "u srijedu") znači prvi takav dan od datuma objave.
- Ni datum ni dan na plakatu: ručni pregled.
- Sat ili namaz ("u 20h", "nakon jacije"): s plakata, a ako ga tamo nema, iz teksta objave.
- Ako se plakat i tekst razlikuju: vrijedi plakat, a predavanje ide na ručni pregled.
- Jasne najave objavljuju se same. Nejasne čekaju na `https://ders.ba/admin/scraped`, s razlogom u napomeni. Pravila su u `server/services/autoPublish/decide.js`.
- Grad: ako ga nema ni na plakatu, ni u tekstu, ni kod organizacije, uzima se iz ranijih predavanja iste adrese, samo kad adresa ima broj i sva imaju isti grad. Napomena na kandidatu to bilježi.
- Naslov `OTKAZANO: ...` na čekanju: **ne odobravati** (nastalo bi novo predavanje), nego ručno provjeriti postojeće. Skripta ne mijenja i ne briše predavanja. Otkazivanje objavljeno nakon početka termina se preskače.
- Telegram kandidati u adminu nose oznaku "FB objava" (model na produkciji nema TG izvor); link vodi na `t.me`.
- Troši `ANTHROPIC_API_KEY`, po jedan poziv za svaku novu objavu.

## VPS (pripremljeno, nije uključeno)

**Zašto nije:** ručni test 2026-12-01 na VPS-u (`76.13.133.55`): TG 17/17 (289 objava), a FB objave samo na 13/31 stranica (ukupno 16), uz `blocked: false`. Lokalni run istog dana: 31/31 (285 objava). Vjerovatan uzrok je da FB ograničava prikaz IP adresi data centra (nije potvrđeno). `blocked: false` zato ne znači da je dohvat ispravan.

Na serveru postoje `/var/lib/ders-scraper/` (s `.env`), Chromium i njegovih 25 apt biblioteka. **Cron redovi `ders-scraper-*` nisu dodani.** Prije uključivanja: riješiti FB, kopirati lokalni `state.json` u `/var/lib/ders-scraper/state/` i ugasiti lokalni cron.

Planirani raspored (vrijeme Europe/Sarajevo):

| Vrijeme | Šta se dešava |
|---|---|
| 10:00, 15:00, 22:30 | TG pa FB dohvat (`server/scripts/cron/tg.sh`, `fb.sh`; tu su i liste izvora) |
| 10:35, 15:35, 23:05 | `auto-publish.js --confirm` |
| 04:00 | brišu se `run-*.json` stariji od 7 dana |

Sve izvan repoa je u `/var/lib/ders-scraper/`:

| Putanja | Sadržaj |
|---|---|
| `.env` | samo `ANTHROPIC_API_KEY` (`chmod 600`). Druge varijable ne dodavati: nadjačale bi `.env.production` pri upisu |
| `fb/`, `tg/` | rezultati dohvata i `summary.log` |
| `state/state.json` | obrađene objave (ne brisati; vidi „Ako nestane stanje“) |
| `fetch.log`, `cron.log` | log dohvata i log objave |

- **Zaustavljanje objave:** `touch /var/lib/ders-scraper/state/STOP`, ili obrisati cron red `ders-scraper-publish`. Za gašenje dohvata obrisati redove `ders-scraper-fetch`.
- Dry-run (ne upisuje, ali Claude API se naplaćuje), iz `/var/www/ders`:

```bash
AUTO_PUBLISH_LOCAL=1 SCRAPER_DATA_DIR=/var/lib/ders-scraper DERS_ENV_FILE=/var/lib/ders-scraper/.env node server/scripts/auto-publish.js
```

- **Ako nestane stanje:** bez `state/state.json` objava staje s porukom „Prvo pokreni --init“. `--init` označi sve dosad dohvaćeno kao obrađeno, i ono što još nije objavljeno. Uvijek s punim prefiksom, inače stanje završi unutar repoa:

```bash
AUTO_PUBLISH_LOCAL=1 SCRAPER_DATA_DIR=/var/lib/ders-scraper DERS_ENV_FILE=/var/lib/ders-scraper/.env node server/scripts/auto-publish.js --init
```

- Chromium za FB dohvat: `npx playwright install chromium` (ponoviti ako se nadogradi `@playwright/test`).
- Root crontab. Mijenjati samo redove s oznakom `ders-scraper-*`:

```cron
0 10,15 * * * cd /var/www/ders && PATH=/usr/bin:/bin /usr/bin/flock -n /tmp/ders-scraper-fetch.lock /bin/sh -c 'timeout 10m nice sh server/scripts/cron/tg.sh --out=/var/lib/ders-scraper/tg; timeout 25m nice sh server/scripts/cron/fb.sh --out=/var/lib/ders-scraper/fb' >> /var/lib/ders-scraper/fetch.log 2>&1 # ders-scraper-fetch
30 22 * * * cd /var/www/ders && PATH=/usr/bin:/bin /usr/bin/flock -n /tmp/ders-scraper-fetch.lock /bin/sh -c 'timeout 10m nice sh server/scripts/cron/tg.sh --out=/var/lib/ders-scraper/tg; timeout 25m nice sh server/scripts/cron/fb.sh --out=/var/lib/ders-scraper/fb' >> /var/lib/ders-scraper/fetch.log 2>&1 # ders-scraper-fetch
35 10,15 * * * cd /var/www/ders && PATH=/usr/bin:/bin AUTO_PUBLISH_LOCAL=1 SCRAPER_DATA_DIR=/var/lib/ders-scraper DERS_ENV_FILE=/var/lib/ders-scraper/.env /usr/bin/flock -n /tmp/ders-scraper-publish.lock /usr/bin/timeout 20m /usr/bin/node server/scripts/auto-publish.js --confirm >> /var/lib/ders-scraper/cron.log 2>&1 # ders-scraper-publish
5 23 * * * cd /var/www/ders && PATH=/usr/bin:/bin AUTO_PUBLISH_LOCAL=1 SCRAPER_DATA_DIR=/var/lib/ders-scraper DERS_ENV_FILE=/var/lib/ders-scraper/.env /usr/bin/flock -n /tmp/ders-scraper-publish.lock /usr/bin/timeout 20m /usr/bin/node server/scripts/auto-publish.js --confirm >> /var/lib/ders-scraper/cron.log 2>&1 # ders-scraper-publish
0 4 * * * find /var/lib/ders-scraper/fb /var/lib/ders-scraper/tg -name 'run-*.json' -mtime +7 -delete # ders-scraper-cleanup
```
