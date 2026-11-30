# Automatska objava predavanja

Uključeno 2026-11-30. Radi s lokalnog računara; na produkciju nije potreban deploy (`services/autoPublish/remote.js` ide preko SSH na `node -` i koristi postojeće funkcije na serveru).

| Vrijeme | Šta se dešava |
|---|---|
| 08:00, 20:00 | FB i TG dohvat ([PROBNI-TEST.md](PROBNI-TEST.md)) |
| 08:35, 20:35 | `server/scripts/auto-publish.js --confirm` |

- Jasne najave objavljuju se same. Nejasne čekaju na `https://ders.ba/admin/scraped`, s razlogom u napomeni. Pravila su u `server/services/autoPublish/decide.js`.
- Naslov `OTKAZANO: ...` na čekanju: **ne odobravati** (nastalo bi novo predavanje), nego ručno provjeriti postojeće. Skripta ne mijenja i ne briše predavanja. Otkazivanje objavljeno nakon početka termina se preskače.
- Telegram kandidati u adminu nose oznaku "FB objava" (model na produkciji nema TG izvor); link vodi na `t.me`.
- Log: `server/scripts/auto-publish-state/cron.log`. Stanje obrađenih objava: `state.json` u istom folderu (ne brisati; ako nestane, pokrenuti `--init`).
- **Zaustavljanje:** `touch server/scripts/auto-publish-state/STOP`, ili obrisati cron red `ders-auto-publish`.
- Dry-run: `node server/scripts/auto-publish.js` (ne upisuje, ali Claude API se naplaćuje).
- Troši `ANTHROPIC_API_KEY` iz `server/.env.development`, po jedan poziv za svaku novu objavu.

```cron
35 8,20 * * * cd <repo> && /usr/bin/flock -n /tmp/ders-auto-publish.lock /usr/bin/timeout 20m <node> server/scripts/auto-publish.js --confirm >> server/scripts/auto-publish-state/cron.log 2>&1 # ders-auto-publish
```
