# Direktni linkovi na predavanja

Odobreno 2026-11-30. Mala izmjena, samo web.

## Namjera

Link mora otvoriti baš ono predavanje na koje se kliknulo. Format:
`/profile/lecture/<id>/<slug-naslova>`, npr. `/profile/lecture/6b0ddb1c7e8c408440d04d45/tefsir-sure-lukman`.

Uzrok problema: kartice vode na `/predavanje/<slug>`, a ta stranica uzima prvo predavanje s tim slugom. Na produkciji 2026-11-30: 165 predavanja, 16 slugova s duplikatom, 52 predavanja dijele slug s nekim ispred sebe na listi.

## Ciljevi

- Kartice predavanja, canonical URL (i sve što ga koristi) i preusmjerenje nakon promjene naslova koriste novi format.
- Jedan helper `generateLectureUrl(lecture)` u `packages/web/src/utils/index.js`, po uzoru na `generateDaijaUrl`. Slug pravi postojeći `generateSlug`.

## Nije cilj

- Mobilna aplikacija, server i baza.
- Linkovi za daije i udruženja.
- Limit API zahtjeva na početnoj (odvojen posao).

## Ograničenja

- Stari linkovi `/predavanje/<slug>` moraju i dalje raditi. Kod duplikata otvaraju prvo s liste, jer nemaju ID.
- Slug je samo za čitljivost; predavanje određuje ID. Naslov bez ijednog slova ili broja daje URL bez sluga.
- Deploy tek uz posebnu potvrdu.

## Pristupi

1. **ID i slug u URL-u (izabrano).** Ruta već postoji, nema migracije, ID je jedinstven.
2. **Jedinstven slug u bazi.** Kraći URL, ali traži novo polje, migraciju i rješavanje sudara.

## Ostavljeno izvođaču

Nazivi testova i raspored izmjena po koracima.
