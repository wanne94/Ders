# Probni test FB scrapera: upute

Izvor je samo Playwright. **Nema automatske kontrole preskočenih objava**, pa je ručna referenca jedina provjera potpunosti: popisati *sve* nove objave na sve 4 stranice.

Dizajn: [spec](../superpowers/specs/2026-11-30-fb-scraper-probni-test-design.md). Testirati samo stranice za koje postoji dozvola.

## Jedno pokretanje

Iz roota repoa:

```bash
node server/scripts/fb-poc.js <url1> <url2> <url3> <url4>
```

Rezultati su u `server/scripts/fb-poc-output/` (nije u gitu): `run-*.json`, `summary.log`, `state.json`. Run bez `finishedAt` znači da je pokretanje prekinuto.

## Ručna referenca

CSV fajl, najmanje na 3 različita dana. Vrijeme je u ISO 8601 sa zonom (zimi `+01:00`):

```csv
page,postedAt,url
https://www.facebook.com/<stranica>,2026-12-01T20:00:00+01:00,https://www.facebook.com/<stranica>/posts/<id>
```

`url` može biti prazan; tada se uparuje po vremenu (do 120 s). Kolona `page` ne smije sadržavati zarez.

## Izvještaj

```bash
node server/scripts/fb-poc-report.js server/scripts/fb-poc-output referenca.csv <početak YYYY-MM-DD>
```

Računa se prvi run svakog termina (08:00–08:14 i 20:00–20:14, lokalno vrijeme) kroz 14 dana od datuma početka. Ručna pokretanja i ponavljanja se ne računaju, ni za pokrivenost. Blokada se računa uvijek, pa folder s blokadom iz ranijih proba treba arhivirati prije novog testa. Svaki termin mora obraditi ista 4 linka.

## Blokada

Na HTTP 403/429, CAPTCHA ili checkpoint nastaje `server/scripts/fb-poc-output/BLOCKED` i naredna pokretanja se odbijaju. Prvo pogledati uzrok u fajlu. Brisati ga samo ručno i samo nakon dogovora.

## Cron (08:00 i 20:00)

Radi samo dok su računar i WSL upaljeni. Prije dodavanja:

1. Provjeriti da cron radi: `pgrep -a cron`. Ako ne radi: `sudo service cron start` (bez systemd-a u WSL-u treba ga pokretati nakon svakog restarta WSL-a).
2. Provjeriti vremensku zonu naredbom `date`.
3. Napraviti folder: `mkdir -p server/scripts/fb-poc-output` (bez njega preusmjeravanje u `cron.log` ne uspijeva).
4. Probati komandu iz crona s praznim okruženjem: `env -i /bin/sh -c '<komanda>'`.
5. Sačuvati postojeći crontab: `crontab -l > crontab.bak`.

Zatim `crontab -e`:

```cron
0 8,20 * * * cd <repo> && /usr/bin/flock -n /tmp/ders-fb-poc.lock /usr/bin/timeout 12m <apsolutna-putanja-do-node> server/scripts/fb-poc.js <url1> <url2> <url3> <url4> >> server/scripts/fb-poc-output/cron.log 2>&1 # ders-fb-poc
```

Uklanjanje po završetku: `crontab -e` i obrisati red s oznakom `ders-fb-poc`.
