# Probni test: vlastiti FB scraper (Playwright + Page Plugin)

**Datum:** 2026-11-30 · **Status:** odobren 2026-11-30
**Podloga:** [RESEARCH.md](../../scraper/RESEARCH.md), [ISTRAGA-nepotpuni-rezultati.md](../../scraper/ISTRAGA-nepotpuni-rezultati.md)

## Izmjena 2026-11-30: samo Playwright (pristup A)

Korisnik je nakon ručne probe odlučio da se sve uzima Playwrightom jer je Page Plugin nestabilan (za Sebilj vraća `has_posts: false`). **Ova izmjena važi ispred svega ispod što spominje Plugin.**

- Jedini izvor je Playwright; do 4 skrola ili login zid.
- Pragovi: 100% objava iz ručne reference, od toga barem 80% referenci s linkom; ostali pragovi isti.
- Upozorenje: pokretanje bez ijedne objave iz prethodnog. **Pojedinačne preskočene objave automatski se ne otkrivaju**; to može samo ručna referenca. U probi je upravo Plugin otkrio da je Playwright na `usfokus` preskočio 3 od 5 najnovijih.
- Stranice: `usfokus`, `sebiljvisoko`, `udruzenje.kutubhana`, `PalmaKladanj` (dodata isti dan; test prati 4 stranice).

Stavke označene s *(prijedlog)* nisu dogovorene i mogu se promijeniti.

## Namjera

Apify je preskup jer potrošnja prelazi ono što pokriva besplatni plan (procjena, stvarni trošak nije provjeren). Želimo vlastiti scraper s Playwrightom. Test treba pokazati možemo li mu vjerovati.

## Cilj

Uz provjeru **2x dnevno** utvrditi:
1. Koliko stvarnih objava dobija Playwright, s linkom.
2. Hvata li Page Plugin kontrola ono što Playwright preskoči.
3. Radi li to kroz više dana bez blokade.

**Nije cilj:** baza, Claude ekstrakcija, admin, VPS, Instagram, FB eventi, zamjena Apifyja.

**Neuspjeh, čak i ako skripta radi:** objava koju ne prijave ni Playwright ni Plugin, a da to ne primijetimo.

## Ograničenja

- Bez FB računa, kolačića, proxyja, stealth dodataka i CAPTCHA solvera. Na login zidu se staje. Dozvoljeno je samo zatvoriti prozor običnim dugmetom „Zatvori”/„Close”.
- Bez lažnog `User-Agent`a. Raniji `curl` testovi slali su desktop Chrome `User-Agent`, pa **Plugin s podrazumijevanim zaglavljima nije testiran**. Ako tako ne radi, stajemo i dogovaramo se.
- Stranice se obrađuju jedna po jedna.
- Automatizovano prikupljanje mimo Graph API-ja suprotno je Meta pravilima (RESEARCH.md, odjeljak 7). Rizik postoji i uz gornja ograničenja.
- Radi samo na lokalnom računaru (WSL2).

## Pristupi

| Pristup | Dobro | Loše |
|---|---|---|
| A) Samo Playwright | Jednostavan, daje linkove | U oba ranija testa tiho preskočio 2 novije objave |
| **B) Playwright + Plugin kontrola** | Otkriva rupe među 5 najnovijih | Dva parsera i uparivanje; potpunost Plugina nije dokazana |
| C) Samo Plugin | Najmanje resursa | Nema linka ni ID-a objave; nije Playwright |

**Izabran B.**

## Kako radi

Skripta `server/scripts/fb-poc.js` *(prijedlog)*, za svaku stranicu:

1. **Plugin:** jedan GET na `plugins/page.php`, parsira `timelinePosts` (do 5 objava: vrijeme, tekst, slika).
2. **Playwright:** headless Chromium, najviše 4 skrola; staje ranije kad pronađe sve objave iz Plugina ili naiđe na zid. Parsira ugrađeni JSON i GraphQL odgovore (RESEARCH.md, odjeljak 9, korak B).
3. **Poređenje:** uparuje po vremenu objave, uz toleranciju 60 s *(prijedlog)*. Podudaranje vremena ova dva izvora treba potvrditi u prvom pokretanju. Imena slika se ne koriste.
4. **Rezultat po objavi:** `oba`, `samo-plugin` (upozorenje, uz link na stranicu) ili `samo-playwright`.

Svako pokretanje zapisuje JSON i jedan red sažetka po stranici u `server/scripts/fb-poc-output/`. Folder ide u `.gitignore` jer sadrži tuđi sadržaj.

Greška jednog izvora ili stranice se zapisuje i ne prekida ostale. **0 objava je greška**, ne uspjeh. Ako Plugin padne, pokretanje se označava kao „bez kontrole”. Ako je svih 5 objava iz Plugina novo od prošlog pokretanja, upozorava da je nešto možda ispalo. Prvo pokretanje je izuzetak.

Na HTTP 403/429, CAPTCHA ili checkpoint prekida se cijelo pokretanje i svako naredno, dok se ručno ne obriše oznaka blokade *(prijedlog)*. Login zid nije blokada: staje se samo za tu stranicu.

## Raspored

- **2x dnevno**, lokalni cron u 08:00 i 20:00 *(prijedlog za sate)*, uz zaštitu od preklapanja (`flock`).
- Trajanje **14 dana**, najviše 28 pokretanja *(prijedlog, prema Fazi 2 iz RESEARCH.md)*.
- Cron radi samo dok su računar i WSL upaljeni. Propušteni termini se ne nadoknađuju i broje se odvojeno. Treba provjeriti da cron u WSL-u radi.
- Cron se dodaje tek nakon uspješnog ručnog pokretanja i uklanja po završetku testa.

## Provjera i kriteriji

**Stranice:** 3 stranice za koje imamo dozvolu. Linkovi se unose prije testa.

**Ručna referenca (radiš ti):** najmanje na 3 različita dana *(prijedlog)* popišeš sve nove objave na te 3 stranice (vrijeme i link) za period od prethodnog popisa ili početka testa. Bez toga ne znamo šta su propustila oba izvora.

Test prolazi ako *(prijedlog za pragove)*:

| Mjera | Prag |
|---|---|
| Objave iz reference koje je prijavio barem jedan izvor, u bilo kojem pokretanju | 100% |
| Objave iz reference koje je Playwright dobio s linkom | ≥ 80% |
| Objave `samo-plugin` koje su dobile upozorenje | 100% |
| Pokretanja bez greške, od izvršenih, uz oba izvora | ≥ 90% |
| Izvršeni termini | ≥ 20 od 28 |
| Blokade | 0 |

Referenca je uzorak, pa prolaz ne dokazuje da se nikad ništa neće propustiti.

Bilježe se i: trajanje, vršni RAM, stabilnost linkova između pokretanja, format linkova u odnosu na Apify (ako imamo uzorak), albumi i podijeljene objave.

**Ako padne:** Apify ostaje, a o sljedećem koraku se dogovaramo na osnovu izmjerenog.

## Prepušteno implementaciji

Struktura koda, format JSON-a i način mjerenja RAM-a. Parser dobija test na anonimiziranom uzorku. Koristi se Playwright koji već dolazi uz `@playwright/test`; po potrebi se lokalno instalira Chromium.
