# Automatska objava predavanja

Uključeno 2026-11-30 s lokalnog računara. Od 2026-12-01 radi na VPS-u (`76.13.133.55`, vrijeme Europe/Sarajevo).

## Pravila rada

- Jasne najave objavljuju se same. Nejasne čekaju na `https://ders.ba/admin/scraped`, s razlogom u napomeni. Pravila su u `server/services/autoPublish/decide.js`.
- Naslov `OTKAZANO: ...` na čekanju: **ne odobravati** (nastalo bi novo predavanje), nego ručno provjeriti postojeće. Skripta ne mijenja i ne briše predavanja. Otkazivanje objavljeno nakon početka termina se preskače.
- Telegram kandidati u adminu nose oznaku "FB objava" (model na produkciji nema TG izvor); link vodi na `t.me`.
- Troši `ANTHROPIC_API_KEY`, po jedan poziv za svaku novu objavu.

## VPS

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

## Lokalno (ugašeno 2026-12-01)

Lokalni cron redovi `ders-fb-poc`, `ders-tg-poc` i `ders-auto-publish` su uklonjeni. Lokalno `auto-publish.js` bez env varijabli i dalje radi preko SSH (dry-run: `node server/scripts/auto-publish.js`). Ne pokretati lokalno s `--confirm`: lokalni `state.json` više nije ažuran.
