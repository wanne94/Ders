# Vrijeme namaza (api.vaktija.ba)

**Datum:** 2026-11-30 · **Status:** implementirano lokalno (`feat/scrape-lectures`), nije na produkciji

Mnoge najave nemaju satnicu, nego „poslije jacije” i slično. Za takva predavanja uz opis prikazujemo vrijeme tog namaza za grad i datum predavanja. **Koristimo `api.vaktija.ba`.**

Vrijeme namaza **nije početak predavanja**. Polje `time` ostaje prazno.

## API

Javni GET, u testu radio bez API ključa.

| Poziv | Vraća |
|---|---|
| `https://api.vaktija.ba/vaktija/v1/lokacije` | niz naziva lokacija (118 na dan testa); **ID lokacije je indeks u nizu** (Sarajevo = 77) |
| `https://api.vaktija.ba/vaktija/v1/{id}/{godina}/{mjesec}/{dan}` | `{ id, lokacija, godina, mjesec, dan, datum, vakat }` |

`vakat` je niz od 6 vremena: `0` sabah (zora), `1` izlazak sunca, `2` podne, `3` ikindija, `4` akšam, `5` jacija.

**Nije provjereno:** zvanična dokumentacija i uslovi korištenja nisu pronađeni pretragom. Odgovor ima zaglavlje `x-ratelimit-limit: 100`, a period na koji se odnosi ne znamo. **Prije produkcije provjeriti s vaktija.ba.**

## Gdje se provjerava

Jedini kod koji zove API je [`server/services/prayerTimes.js`](../../server/services/prayerTimes.js) (`getPrayerTime`). Koristi se na dva mjesta:

| Kada | Gdje |
|---|---|
| Admin odobri kandidata koji nema satnicu, a ima `afterPrayer` | `server/routes/scrapedLecturesRoutes.js` → `applyPrayerTime` u `server/services/lectureService.js` |
| Izmjena predavanja (`PUT /api/lectures/:id`) kojom se šalje grad ili datum | `server/routes/lecturesRoutes.js` |

Posjetiocima se prikazuje vrijednost sačuvana u bazi. Pregled stranice **ne zove** vaktija.ba.

## Tok podataka

1. Claude ekstrakcija (`server/services/scraper/extractLecture.js`) vraća `afterPrayer` (`sabah`, `podne`, `ikindija`, `akšam`, `jacija` ili `null`). Ako postoji satnica, `afterPrayer` je `null`.
2. Pri odobravanju se u `Lecture` upisuju `prayer`, `timeNote` („Poslije jacije”) i `prayerTime` („17:42”). Ako admin upiše satnicu, ta polja se ne dodaju.
3. Web (`packages/web/src/utils/dataHelpers.js`):
   - `formatLectureTime` → „Poslije jacije (17:42)”, ili samo „Poslije jacije” kad vrijeme nije dostupno;
   - `calculateLectureStatus` → bez satnice gleda samo dan: „Danas”, „Sutra”, „za N dana”, „prije …”. Nema „u toku” ni „Završava sada”.
4. Sortiranje (`dataHelpers.js`, `helpers/sortingHelpers.ts`): predavanje bez satnice ostaje aktuelno do kraja dana.
5. Kalendar (`utils/calendarUtils.js`): bez satnice nastaje cjelodnevni događaj s opisom termina.

## Mapiranje gradova

Naziv se poredi bez razlike velikih i malih slova. Naselja kojih nema na listi mapiraju se u `ALIASES` u `prayerTimes.js`:

| U našoj bazi | Računa se kao |
|---|---|
| Ilidža, Dobrinja, Vogošća, Rakovica | Sarajevo |
| Kelesija (greška u kucanju) | Kalesija |

Mapiranje na Sarajevo je naša pretpostavka za okolna naselja. Za grad koji nije prepoznat prikazuje se samo opis; tada ga treba dodati u `ALIASES`.

## Kada API ne radi

Greška, istek vremena (8 s), HTTP status koji nije uspješan (npr. ograničenje zahtjeva) ili neočekivan odgovor daju `null`. Predavanje se svejedno sprema, s praznim `prayerTime`. Nema automatskog ponovnog pokušaja: vrijeme se ponovo dohvata kad se izmijeni grad ili datum.

## Poznata ograničenja

- `LectureFormNew.jsx` pri izmjeni predavanja bez satnice popunjava `18:00`; ako se tako sačuva, satnica zamjenjuje opis po namazu.
- Mobilna aplikacija nije mijenjana i ne prikazuje `timeNote`.
- Ručni unos predavanja nema opciju „poslije namaza”.

## Testovi

`server/__tests__/prayer-times.test.js`, `scraped-lectures-routes.test.js`, `lectures-routes.test.js`, `scraper-extractLecture.test.js`, `packages/web/__tests__/lecture-status.test.js`, `calendar.test.js`. Testovi ne zovu pravi API.

```bash
JWT_SECRET=test-secret npx jest server/__tests__ packages/web/__tests__ --forceExit
```
