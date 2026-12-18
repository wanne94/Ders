# Automatska objava predavanja

Uključeno 2026-11-30. **Radi s lokalnog računara** (WSL). VPS cron je ugašen 2026-12-05.

## Lokalno (aktivno)

| Vrijeme | Šta se dešava |
|---|---|
| 10:00, 15:00, 22:30 | `server/scripts/cron/all.sh`: TG pa FB dohvat (`tg.sh`, `fb.sh`; tu su i liste izvora), pa odmah `server/scripts/auto-publish.js --confirm` |

- Cron radi samo dok je računar upaljen i WSL pokrenut. Propušteni termin se ne nadoknađuje.
- Rezultati dohvata: `server/scripts/fb-poc-output/`, `tg-poc-output/` (`run-*.json`, `summary.log`).
- Log dohvata `server/scripts/auto-publish-state/fetch.log`, log objave `cron.log`. Stanje: `state.json` u istom folderu (ne brisati; ako nestane, pokrenuti `--init`, što sve dosad dohvaćeno označi kao obrađeno).
- **Zaustavljanje objave:** `touch server/scripts/auto-publish-state/STOP` (dohvat i dalje radi). Za gašenje svega obrisati cron redove `ders-scraper`.
- Dry-run: `node server/scripts/auto-publish.js` (ne upisuje, ali Claude API se naplaćuje).
- Obrađuju se još neviđene objave stare do 30 dana (`--hours`, default 720), da najava ne propadne ako objava nekoliko dana stoji. Termini stariji od 7 dana (`--past-days`, 0 = samo termini koji nisu počeli) se preskaču.
- Ključ `ANTHROPIC_API_KEY` je u `server/.env.development`. Lokalni upis ide preko SSH.
- `PATH` u cron redu mora sadržavati nvm `node`, jer ga skripte zovu po imenu. Nakon promjene verzije Node-a ažurirati redove.
- Dohvat i objava su do 2026-12-08 bili odvojeni cron redovi s razmakom od 35 minuta. Sada objava kreće čim dohvat završi (oko 5 minuta), i kad dohvat padne. Lockovi su ostali odvojeni (`ders-scraper-fetch`, `ders-auto-publish`).

```cron
0 10,15 * * * cd <repo> && PATH=<node-bin>:/usr/bin:/bin /bin/sh server/scripts/cron/all.sh >> server/scripts/auto-publish-state/fetch.log 2>&1 # ders-scraper
30 22 * * * cd <repo> && PATH=<node-bin>:/usr/bin:/bin /bin/sh server/scripts/cron/all.sh >> server/scripts/auto-publish-state/fetch.log 2>&1 # ders-scraper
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
- Prošli termin: objavljuje se ako je u zadnjih 7 dana (od 2026-12-18), po istim pravilima i uz istu provjeru duplikata. Naredno pravilo za današnji termin važi samo uz `--past-days=0`.
- Današnji termin: objavljuje se dok nije počeo. Za "poslije <namaza>" početak je vrijeme tog namaza s vaktija.ba; kad je prošlo, najava se preskače (`termin je prošao`). Ako vrijeme namaza nije dostupno, poslije 12:00 ide na ručni pregled.
- Jasne najave objavljuju se same. Nejasne čekaju na `https://ders.ba/admin/scraped`, s razlogom u napomeni. Pravila su u `server/services/autoPublish/decide.js`.
- Predavač koji nije u bazi: objavljuje se samo s imenom, bez profila; u `cron.log` piše `novi predavač bez profila: <ime>`. Na pregled ide ako je ranije odbijen, ako ima isto prezime kao blokirani ili ako ime nije jasno (nepotpuno, više osoba).
- Halka bez predavača objavljuje se ako je organizacija u bazi.
- Prag sigurnosti prepoznavanja je 0,80.
- Duplikat se preskače i kad isti predavač ima isti datum i isto vrijeme (ili namaz), uz istu organizaciju ili temu. Bez poznatog vremena ide na pregled.
- Grad: ako ga nema ni na plakatu, ni u tekstu, ni kod organizacije, uzima se iz ranijih predavanja iste adrese, samo kad adresa ima broj i sva imaju isti grad. Napomena na kandidatu to bilježi.
- Naslov `OTKAZANO: ...` na čekanju: **ne odobravati** (nastalo bi novo predavanje), nego ručno provjeriti postojeće. Skripta ne mijenja i ne briše predavanja. Otkazivanje pokupljeno nakon termina također ide na čekanje, dok je termin u zadnjih 7 dana.
- Blokirani predavači (`Daija.blocked`): najava se preskače bez kandidata u adminu, ostaje samo red `predavač je blokiran` u `cron.log`. Profil i sva njegova predavanja skriveni su s javnog prikaza, ništa se ne briše. Uključuje se na serveru, iz `server/`: `NODE_ENV=production node scripts/block-daija.js "Ime Prezime"` (ispis bez izmjena), zatim s `--confirm`; `--unblock --confirm` vraća sve.
- Telegram kandidati u adminu nose oznaku "FB objava" (model na produkciji nema TG izvor); link vodi na `t.me`.
- Troši `ANTHROPIC_API_KEY`, po jedan poziv za svaku novu objavu.

## VPS (ugašeno 2026-12-05)

**Zašto:** FB s IP adrese VPS-a (`76.13.133.55`) preusmjerava na `/login/` (2026-12-03: samo 7/32 stranica OK), a lokalno radi. Vjerovatan uzrok je ograničenje za IP adrese data centra (nije potvrđeno). `blocked: false` zato ne znači da je dohvat ispravan.

- Iz root crontaba obrisani su svi redovi `ders-scraper-*`. Crontab prije toga: `/root/crontab-prije-2026-12-05.bak` (tu su i obrisani redovi).
- `/var/lib/ders-scraper/` (s `.env`, rezultatima i stanjem), Chromium i apt biblioteke ostali su na serveru.
- Njegov `state.json` je 2026-12-05 spojen u lokalni.
- **Ponovno uključivanje:** prvo riješiti FB, zatim lokalni `state.json` kopirati u `/var/lib/ders-scraper/state/`, ugasiti lokalni cron i vratiti redove iz backupa. Mijenjati samo redove `ders-scraper-*`.
