# Vlastiti Facebook scraper za ders.ba: istraživanje

> **Napomena (2026-11-30):** Apify je uklonjen iz projekta; uvoz koristi samo Playwright i samo FB objave. Vidi [dizajn](../superpowers/specs/2026-11-30-playwright-scraper-design.md) i [nalaze](NALAZI-2026-11-30.md). Tekst ispod je istorijski i nije mijenjan.

**Datum:** 2026-11-30 · **Status:** za diskusiju, ništa nije implementirano

> **Dopuna istog dana:** [ISTRAGA-nepotpuni-rezultati.md](ISTRAGA-nepotpuni-rezultati.md) istražuje nepotpune rezultate, Page Plugin, tuđi kod i HTTP test s VPS-a. **Dok se ne utvrdi pouzdan način prikupljanja, ne kombinuju se plugin i Playwright i ne razvija se sistem**; odjeljci 6–9 su zato samo skice.

Oznake:

| Oznaka | Značenje |
|---|---|
| ✅ **TEST** | Potvrđeno vlastitim testom 2026-11-30 (vidi [Dodatak](#dodatak-reprodukcija-testova)) |
| 📄 **IZVOR** | Piše u linkovanom izvoru, nismo sami provjerili |
| ❓ **PRETPOSTAVKA** | Zaključak ili procjena koju tek treba testirati |

---

## 1. Sažetak i preporuka

**Tehnički: djelimično izvodivo. U testu nijedna metoda sama nije ispunila sve zahtjeve.** Na stranici [facebook.com/usfokus](https://www.facebook.com/usfokus), bez Facebook računa (✅ TEST):

| Metoda | Dobro | Nedostaje |
|---|---|---|
| **Page Plugin, jedan HTTP GET** | 5 najnovijih objava, s vremenom, tekstom (jedna ga u JSON-u nema) i po jednom slikom ili sličicom; bez browsera | **Nema permalinka ni ikakvog ID-a objave** |
| **Headless Chromium** | 9 i 27 objava s permalinkom i `postId` | **U oba pokretanja preskočio 2. i 3. najnoviju objavu**; login zid; 0,5–0,7 GB RAM-a |

To je **jedna stranica, jedna mreža (lokalni WSL2, ne VPS) i jedan dan**.

**Pravno: svaki automatizovani pristup mimo Graph API-ja suprotan je Meta pravilima**, i bez logina. [`robots.txt`](https://www.facebook.com/robots.txt) za `User-agent: *` ima `Disallow: /`, a [Automated Data Collection Terms](https://www.facebook.com/legal/automated_data_collection_terms) traže izričitu pisanu dozvolu. Dozvola vlasnika stranice nije dozvola Mete. Pravila ne prave izuzetak za posrednika, pa ni korištenje Apifyja ne daje tu dozvolu.

**Preporuka, redom:**

1. **Usklađeni put (preporučen kao dugoročni):** organizacije koje su ionako na ders.ba daju pristup svojoj stranici, a objave čitamo kroz Graph API s Page tokenom. Prije odluke treba provjeriti koliki App Review to traži (Faza 0).
2. **Ako svjesno prihvatiš rizik iz odjeljka 7:** prvo isprobati mali HTTP izvor preko Page Plugina (najlakši za resurse i jedini je u testu dao svih 5 najnovijih). Prije toga treba odlučiti je li prihvatljivo da kandidat nema link na originalnu objavu. Ako nije, treba i Playwright za permalinkove, a on ima gore navedene rupe. Oba bez logina i rijetko.
3. **Apify zadržati kao rezervu** dok se vlastito rješenje ne dokaže barem 2–4 sedmice na VPS-u.

**Šta se ne preporučuje:** korištenje FB računa ili kolačića (rizik blokade računa i izričito kršenje uslova), proxy rotacija, stealth dodaci, CAPTCHA solveri i ponavljanje internih GraphQL poziva s `doc_id`.

### Napomena o stacku

Početni opis navodi TypeScript i PostgreSQL. Dogovoreno je da ostajemo na **JavaScript + MongoDB**: staging model, dedup, Claude ekstrakcija i admin pregled već postoje. Novi scraper mijenja samo dobavljanje objava.

---

## 2. Potvrđeno naspram pretpostavljenog

| # | Tvrdnja | Status |
|---|---|---|
| 1 | Običan HTTP GET na `www.facebook.com/usfokus` vraća 200 bez preusmjeravanja na login | ✅ TEST (1 zahtjev, s desktop Chrome `User-Agent` stringom) |
| 2 | Taj HTML ima ugrađen Relay JSON s **samo 1** objavom (najnovijom u trenutku testa) | ✅ TEST |
| 3 | `m.facebook.com` preusmjerava na `www` i daje isto | ✅ TEST |
| 4 | `mbasic.facebook.com` preusmjerava na login (`refsrc=deprecated`) | ✅ TEST |
| 5 | Page Plugin preko `curl`-a ima prazan vidljivi HTML, ali ugrađen JSON `timelinePosts` s **5 objava**: `createdTime`, `message`, `attachmentType`, `photoURL`, dimenzije | ✅ TEST (1 zahtjev) |
| 6 | U tom JSON-u i HTML-u nema permalinka, `post_id` ni `pfbid`. Prikazani tekst u browseru ima samo relativno vrijeme („11h”, „1d”), a apsolutno je u JSON-u | ✅ TEST |
| 7 | Headless Chromium bez logina dobija dodatne objave kroz `ProfileCometTimelineFeedRefetchQuery` | ✅ TEST (2/2 pokretanja) |
| 8 | Login prozor pri učitavanju može se zatvoriti običnim dugmetom „Zatvori” | ✅ TEST (2/2) |
| 9 | Drugi login prozor **bez dugmeta za zatvaranje** može zaključati skrol | ✅ TEST (1/2; u drugom pokretanju se nije pojavio u 6 skrolova) |
| 10 | `postId`, permalink, tekst i vrijeme isti su između dva pokretanja (9/9 zajedničkih) | ✅ TEST, razmak samo nekoliko minuta |
| 11 | Puni URL slike se mijenja između dva browser pokretanja, a putanja fajla ostaje (provjereno na 5 zajedničkih objava sa slikom) | ✅ TEST |
| 11a | Browser (oba pokretanja) nije dobio objave od 2026-11-28 19:00:04 (foto) i 2026-11-27 19:30:45 (reel) UTC, tj. 2. i 3. najnoviju prema pluginu. Njihov timestamp nismo našli ni u jednom browser snimku | ✅ TEST |
| 11b | Za istu objavu plugin i browser daju **različita imena fajla** slike (2/2 upoređene). Slike nismo vizuelno uporedili | ✅ TEST |
| 11c | Te dvije objave nisu ni u jednom mrežnom odgovoru; gube se na prvom spoju straničenja. Zašto, nije utvrđeno ([istraga](ISTRAGA-nepotpuni-rezultati.md#1-mrežni-zahtjevi)) | ✅ lokacija / ❓ uzrok |
| 12 | CDN URL ističe: parametar `oe=` pokazivao je 2026-12-04 (4 dana) | ✅ TEST (tumačenje `oe` kao roka isteka je ❓) |
| 13 | Slika se s CDN-a skida običnim GET-om (JPEG 521×640, iste dimenzije kao u JSON-u) | ✅ TEST (1 slika) |
| 14 | Isto ponašanje s IP adrese VPS-a | ✅ za HTTP (po 1 zahtjev za `www`, plugin i sliku) · ❓ **browser na VPS-u nije testiran** |
| 15 | Isto ponašanje na drugim stranicama koje pratimo | ❓ Nije testirano |
| 16 | Rad kroz više dana ili sedmica bez blokade | ❓ Nije testirano |
| 17 | `pfbid` permalinkovi ostaju isti danima | ❓ Nije testirano |
| 18 | Format URL-a je isti kao onaj koji vraća Apify (bitno za dedup) | ❓ Nije testirano (lokalna `ders_dev` nema `fb_post` zapisa) |
| 19 | Tekst iz GraphQL-a je uvijek cijeli (nije skraćen) | ❓ Nije upoređeno s prikazom na stranici; najduži dobijen tekst ima 2106 znakova |
| 20 | Prva objava u SSR HTML-u je uvijek najnovija (a ne npr. prikačena) | ❓ |

---

## 3. Rezultati istraživanja

### 3.1 Apify Facebook Posts Scraper

Izvor: [stranica actora](https://apify.com/apify/facebook-posts-scraper) (📄 IZVOR).

- Radi samo s javnim sadržajem. Stranica ne navodi da traži FB login ili kolačiće (potreban je Apify račun i token).
- Ulaz: `startUrls`, `resultsLimit`, `onlyPostsNewerThan`, `onlyPostsOlderThan`, `captionText`.
- Izlaz uključuje `url`, `time`, `text`, `postId` i `media[]` s `photo_image { uri, width, height }`, `thumbnail` i `ocrText`. Garantovana rezolucija nije navedena; primjeri su 960×540 i 526×526.
- FAQ navodi da u pozadini koriste **residential proxy**. Interna implementacija actora nije javno dokumentovana, pa ne znamo kako tačno dobija podatke.
- Cijena je na istoj stranici **nedosljedna**: zaglavlje kaže „from $2.00 / 1,000 posts”, README „$5 for every 1,000 posts” (Starter $4), a filter po datumu se doplaćuje $2 / 1.000. Stvarnu cijenu provjeri u svom Apify računu.

❓ Računski primjer: 20 stranica × 10 objava × 1 pokretanje dnevno = 6.000 rezultata mjesečno, tj. oko $12–30 mjesečno prije doplate za datum. Broj naplaćenih rezultata zavisi od toga koliko ih filter datuma odbaci.

### 3.2 Službeni Graph API

**Vlastite ili upravljane stranice** ([Page Feed referenca](https://developers.facebook.com/docs/graph-api/reference/page/feed/), 📄):

- Treba token osobe koja na stranici može `CREATE_CONTENT`, `MANAGE` ili `MODERATE`, uz `pages_read_engagement` i `pages_read_user_content`.
- Korisna polja: `message`, `created_time`, `permalink_url`, `full_picture` (najveća dimenzija **720 px**), `attachments`.
- Ograničenja: oko 600 rangiranih objava godišnje, najviše 100 po zahtjevu. Referenca navodi i da za video objave podnosilac zahtjeva mora biti admin stranice.
- ❓ Za plakate veće od 720 px treba provjeriti daje li `attachments` veću rezoluciju.

**Tuđe stranice**: potreban je [Page Public Content Access](https://developers.facebook.com/docs/features-reference/page-public-content-access) (📄):

- Traži **App Review** i **verifikaciju biznisa**, a mogu tražiti i dodatne ugovore.
- Dozvoljena upotreba: „Analyze and/or display posts and engagement on Pages”.
- Prije odobrenja aplikacija vidi samo stranice čiji admin ima ulogu na aplikaciji.
- ❓ Da li bi ders.ba prošao review, ne znamo. Treba pravno lice koje se može verifikovati.

❓ **Ključno otvoreno pitanje:** možemo li za partnerske organizacije koristiti samo dozvole za upravljane stranice (admin se poveže kroz Facebook Login ili dodijeli ulogu na aplikaciji) bez punog App Reviewa. Za mali broj stranica uloga na aplikaciji u development modu možda je dovoljna, ali to treba potvrditi probom s jednom organizacijom.

### 3.3 Direktni HTTP zahtjevi

- ✅ `www` HTML (oko 190 KB preko mreže, 1,33 MB raspakovan, 0,8 s) sadrži `<script type="application/json">` blokove s `RelayPrefetchedStreamCache` / `__bbox`. Iz njih je izvučena **jedna** objava: reel od 2026-11-29. Njen medij je video, pa u njoj nismo našli foto sliku.
- ✅ Meta tagovi `og:*` daju samo podatke o stranici (naziv, opis, logo), ne o objavama.
- 📄 Više objava bez browsera zahtijeva ponavljanje internih GraphQL poziva s `doc_id` i tokenima iz stranice. Zajednica navodi da se ti ID-evi često mijenjaju i da zahtjevi tada padaju (primjer projekta koji to radi: [KarkiMilan/facebook-scrapper](https://github.com/KarkiMilan/facebook-scrapper), koji parametre prvo hvata browserom). **Nismo testirali** i ne preporučujemo: to je oponašanje internog API-ja.
- ✅ Jedini testirani HTTP put do više objava bez internog API-ja je Page Plugin (3.4).
- ✅ `mbasic` više nije upotrebljiv. Gašenje je [ranije najavljeno](https://news.ycombinator.com/item?id=42212460) (📄). Stariji alati koji se oslanjaju na `mbasic`/`m` HTML zato su sumnjivi.

### 3.4 Page Plugin (javni embed)

- 📄 [Dokumentacija](https://developers.facebook.com/docs/plugins/page-plugin) i dalje opisuje `timeline` tab. [Meta objava o gašenju pluginova](https://developers.facebook.com/blog/post/2025/11/10/platform-evolution-facebook-social-plugins-to-be-discontinued-february-2026) navodi samo Like i Comment dugme.
- ✅ **Browser nije potreban:** jedan GET (oko 21 KB preko mreže, 79 KB raspakovan, 0,46 s) sadrži JSON `timelinePosts` s 5 najnovijih objava.
- ✅ Polja: `createdTime`, `message`, `attachmentType`, `photoURL`, `photoWidth`, `photoHeight`, `albumPhotoCount`, `albumPhotoURLs`, `attachedStory`, `videoDurationMs`, brojači reakcija.
- ✅ U 3 objave koje ima i browser vrijeme se poklapa, a tekst je identičan. Jedna foto objava (28.11.) u JSON-u nema tekst; ima li ga na stranici, nismo provjerili.
- ✅ Slike su 521×640 i 526×526, ili manje nego u browseru (552×379 naspram 787×540). Video sličica je navedena kao 500×888.
- ✅ **Nema permalinka ni ID-a objave.**
- ❓ Albume i podijeljene objave (`albumPhotoURLs`, `attachedStory`) nismo mogli provjeriti: u 5 dobijenih objava ta polja su bila prazna.
- ❓ Da li uvijek vraća tačno 5 objava i da li to radi na drugim stranicama.
- Učitan u browseru (PW3) trošio je 30 zahtjeva, 1,1 MB i 299 MB RAM-a; to je nepotrebno ako se čita JSON.
- **Zaključak:** najlakši testirani izvor za otkrivanje novih objava. Glavni nedostatak je link na original, koji je u zahtjevima. `ScrapedLecture.sourceUrl` je obavezan i unique, pa bi trebala izmjena modela (npr. `externalKey` = stranica + `createdTime`), a admin bi dobio samo link na stranicu. Namijenjen je za prikaz na tuđim sajtovima, a automatizovano čitanje potpada pod ista Meta pravila (`robots.txt`, ADC Terms).

### 3.5 Playwright, Puppeteer, Crawlee

**Playwright** (✅ TEST):

| Mjera | PW1 | PW2 (blokirani `image`/`media`/`font`) | PW3 (Page Plugin) |
|---|---|---|---|
| Objava dobijeno | 9 | 27 | bez permalinkova |
| Drugi login zid | da, na 2. skrolu | ne, u 6 skrolova | ne |
| Vršni RAM Chromiuma (PSS) | 529 MB | 722 MB | 299 MB |
| RAM Node procesa (max RSS) | 104 MB | 137 MB | 90 MB |
| CPU vrijeme Chromiuma | 4,7 s | 12,1 s | 0,8 s |
| Trajanje | 24,6 s | 24,6 s | 21,1 s |
| Mrežni zahtjevi | 187 | 549 | 30 |
| Preuzeto | 9,6 MB | 76 MB | 1,1 MB |

Kako čitati tabelu:

- PW1 i PW2 **nisu uporedivi** po resursima: PW2 je zbog izostanka zida učitao tri puta više objava.
- Razliku u zidu **ne pripisujemo** blokiranju medija; dva pokretanja nisu dovoljna za zaključak.
- ❓ Visokih 76 MB uz blokirane medije vjerovatno su video segmenti koji idu kao `fetch`/`xhr`. URL-ove nismo logovali.
- Trajanje je uglavnom zbir fiksnih pauza u skripti (oko 21 s kad je prozor zatvoren).
- Mjereno na WSL2 (6 jezgri, 16 GB), ne na VPS-u. CPU i RAM su uzorkovani svakih 300 ms, pa su to donje granice.

Šta je dobijeno u PW2 (27 objava): permalink 27/27, vrijeme 27/27, tekst 24/27.

**Slike** (✅ TEST):

- Pojedinačne foto objave: `photo_image`, viđene dimenzije od 512×640 do 960×540.
- Multi-foto objave: `viewer_image` do 2048×1460 i 1536×1920.
- **Albumi su nepotpuni u feedu:** album s 9 slika vratio je samo 5.
- Reelovi i videi: postoji `thumbnailImage` (viđen kod 13 objava u PW2), bez dimenzija u JSON-u. Rezoluciju nismo provjerili.
- ❓ Da li postoji veći original od `photo_image` (npr. na stranici same fotografije), nije provjereno.
- `accessibility_caption` je bez logina davao samo generičke opise (npr. „Slika može predstavljati tekst”, ponekad s nabrojanim objektima), dakle **nema OCR teksta** koji Apify vraća kao `ocrText`. Kod nas je to ublaženo jer `processItem` šalje sliku Claudeu.

**Puppeteer** (❓, nije testirano): ista klasa rješenja (Chromium), pa ne očekujemo prednost. Playwright je već u repou (`@playwright/test`).

**Crawlee** ([repo](https://github.com/apify/crawlee), aktivan, zadnji commit 2026-11-27): donosi red čekanja, retry, autoscaling i upravljanje sesijama. Za desetak do nekoliko desetina stranica koje se obrađuju jedna po jedna to nije potrebno. Ne rješava ni login zid ni promjene Facebook strukture.

### 3.6 Meta uslovi i pravni okvir

- 📄 [Terms of Service 3.2.3, citiran na Meta developer stranici](https://developers.facebook.com/docs/development/terms-and-policies/automated-data-collection/): „You may not access or collect data from our Products using automated means (without our prior permission).” Ista stranica kaže da su Platform API-ji jedini dozvoljen programski pristup bez pisane dozvole.
- 📄 [Automated Data Collection Terms](https://www.facebook.com/legal/automated_data_collection_terms) (na snazi od 2024-10-07): potrebna je izričita pisana dozvola; samo prihvatanje tih uslova nije dozvola.
- ✅ [`robots.txt`](https://www.facebook.com/robots.txt): uvodna napomena zabranjuje automatsko prikupljanje bez pisane dozvole; `User-agent: *` → `Disallow: /`.
- 📄 **Meta v. Bright Data** (N.D. Cal., januar 2024): sud je [presudio da tadašnji uslovi ne zabranjuju logged-off scraping javnih podataka](https://www.quinnemanuel.com/the-firm/news-events/client-alert-meta-v-bright-data-significant-decision-for-web-scraping-industry/), a Meta je zatim [povukla preostali zahtjev i odrekla se žalbe](https://techcrunch.com/2024/02/26/meta-drops-lawsuit-against-web-scraping-firm-bright-data-that-sold-millions-of-instagram-records/).
  - To je presuda jednog američkog prvostepenog suda o konkretnom slučaju. **Nije opća dozvola**, posebno ne u BiH ili EU.
  - Gornji ADC Terms datiraju **poslije** presude.
  - Ako neko od nas ima FB račun ili Meta aplikaciju, ugovorni odnos s Metom ipak postoji. ❓ Kako to utiče na naš slučaj, pitanje je za pravnika.
- ❓ Objave mogu sadržavati lične podatke (imena, fotografije ljudi). Zakoni o zaštiti ličnih podataka važe nezavisno od Meta uslova. Čuvati samo ono što treba za predavanje.

**Rate limiting:** za pristup bez logina nismo našli službeno objavljene limite. ❓ Treba pretpostaviti da postoje neobjavljeni pragovi po IP adresi.

---

## 4. Open-source rješenja

Datumi i status su iz GitHub API-ja, 2026-11-30. **Nijedan alat nismo pokretali.** „Aktivan” znači samo da ima nedavne commite, ne da radi. Opisi su iz njihovih README fajlova.

| Repo | Jezik / licenca | Zadnji commit | Napomena |
|---|---|---|---|
| [kevinzg/facebook-scraper](https://github.com/kevinzg/facebook-scraper) (3,3k★) | Python / MIT | **2023-10-30** | Zastario. Otvoreni issuei „[Example Scrape does not return any posts](https://github.com/kevinzg/facebook-scraper/issues/1130)”, „[Couldn't get any posts](https://github.com/kevinzg/facebook-scraper/issues/1123)” |
| [moda20/facebook-scraper](https://github.com/moda20/facebook-scraper) | Python / MIT | 2024-06-14 | Fork gornjeg, miruje |
| [shaikhsajid1111/facebook_page_scraper](https://github.com/shaikhsajid1111/facebook_page_scraper) | Python / MIT | 2024-07-14 | Miruje |
| [hhsm95/FacebookPostsScraper](https://github.com/hhsm95/FacebookPostsScraper) | Python / MIT | 2026-09-10 | **Arhiviran**; zadnji commit ga označava kao neispravan (login forma više ne postoji) |
| [whispyy/facebook-post-scraper](https://github.com/whispyy/facebook-post-scraper) | TS / bez licence | 2022-12-06 | Zastario |
| [ramasedang/facebook-page-scraper](https://github.com/ramasedang/facebook-page-scraper) | JS / bez licence | 2025-11-18 | Mali projekat, 0★ |
| [KarkiMilan/facebook-scrapper](https://github.com/KarkiMilan/facebook-scrapper) | TS / bez licence | 2026-09-28 | Playwright, bez logina; hvata GraphQL parametre pa ih ponavlja. Bez licence se kod ne smije kopirati |
| [2scraper/facebook-pages-scraper](https://github.com/2scraper/facebook-pages-scraper) | Python / MIT | 2026-11-27 | Bez logina, čita podatke ugrađene u stranicu. Nov (2026-10), 8★, nudi i plaćeni 2Captcha browser |
| [teampostharvest/PostHarvest](https://github.com/teampostharvest/PostHarvest) | Python / Apache-2.0 | 2026-09-24 | Nov. Za puni sadržaj nudi login kolačićima |
| [Scrapeclaw/facebook-scraper](https://github.com/Scrapeclaw/facebook-scraper) | Python / bez licence | 2026-02-26 | Prema opisu iz pretrage, orijentisan na login sesije |
| [XD-MHLOO/facebook-gql-scraper](https://github.com/XD-MHLOO/facebook-gql-scraper) (116★) | Python / MIT | 2026-11-27 | Anonimni način: „strict rate limits; results may be incomplete” |
| [FaustRen/facebook-graphql-scraper](https://github.com/FaustRen/facebook-graphql-scraper) | Python / MIT | 2026-11-11 | Selenium; bez logina zatvara popup. Ima issue i PR o promijenjenom dugmetu za zatvaranje |
| [mohdtalal3/facebook_post_comment_scraper](https://github.com/mohdtalal3/facebook_post_comment_scraper) | Python / MIT | 2026-11-15 | Oslanja se i na proxy rotaciju i kolačiće (opcionalno) |
| [sokomishalov/skraper](https://github.com/sokomishalov/skraper) | Kotlin / Apache-2.0 | 2026-08-03 | Više platformi; README upozorava na IP blokade i preporučuje proxy |
| [francescov1/facebook-event-scraper](https://github.com/francescov1/facebook-event-scraper) | **TS** (GitHub ga vodi kao HTML) / MIT u `package.json`, bez `LICENSE` fajla | 2026-11-07 | Samo **eventi**, običan GET. Kandidat za zamjenu `fb_event` izvora |

**Proširena pretraga** (isti dan, s naglaskom na JavaScript/TypeScript):

| Repo | Jezik / licenca | Zadnji commit | Šta stvarno radi (prema README-u) |
|---|---|---|---|
| [tamnd/facebook-cli](https://github.com/tamnd/facebook-cli) | Go / Apache-2.0 | 2026-07-29 | Bez API tokena; vremenska linija **dalje od prve objave** traži kolačiće prijavljenog računa |
| [SweetAsCuz/facebook-scraper](https://github.com/SweetAsCuz/facebook-scraper) | JS / bez licence | 2026-07-15 | Puppeteer, headed; preporučuje login jer bez njega paginacija ima limit |
| [opplieam/FacebookCrawler](https://github.com/opplieam/FacebookCrawler) | Python / bez licence | 2026-10-04 | Traži login; README upozorava na suspenziju računa |
| [navo-health/facebook-scraper](https://github.com/navo-health/facebook-scraper) | TS / bez licence | 2026-03-17 | Grupe, preko prijavljene Chrome sesije |
| [anthony0816/facebook-scraper](https://github.com/anthony0816/facebook-scraper) | JS / bez licence | 2026-10-24 | Koristi korisnikov browser profil |
| [vyquocvu/vreap-crawler](https://github.com/vyquocvu/vreap-crawler) | TS / bez licence | 2026-03-24 | Crawlee, samo grupe |
| [brightdata/facebook-scraper-node](https://github.com/brightdata/facebook-scraper-node) | JS / Apache-2.0 | 2026-11-28 | **Nije self-hosted:** klijent za plaćeni Bright Data API |
| [apivault-labs/n8n-nodes-apivault-facebook](https://github.com/apivault-labs/n8n-nodes-apivault-facebook) | TS / MIT | 2026-10-19 | **Nije self-hosted:** poziva Apify |
| [davidfl678/Fb-scraper-api](https://github.com/davidfl678/Fb-scraper-api) | JS / MIT | 2026-10-27 | Samo videi i reelovi, na Cloudflare Workers |

U pregledanim README fajlovima „no login” često znači ograničen domet ili plaćeni servis u pozadini.

Neke pretrage vraćale su i `vortixo/facebook-page-archiver`, ali je GitHub API za njega 2026-11-30 vratio 404.

**Zaključak:** ne postoji održavana, provjerena Node.js biblioteka koju bismo mirno dodali kao zavisnost za objave stranica među pregledanim rezultatima. Vlastiti mali modul (parsiranje JSON-a koji stranica sama učita) ima manje koda i manje zavisnosti. Pretraga GitHuba nije bila iscrpna.

---

## 5. Poređenje pristupa

„Direktni HTTP” u tabeli znači Page Plugin JSON (`www` HTML je dao samo 1 objavu).

| Kriterij | Graph API (upravljane str.) | Graph API + PPCA | Direktni HTTP | Playwright | Crawlee + Playwright | Apify (sada) |
|---|---|---|---|---|---|---|
| **Pouzdanost** | Visoka ❓ (dokumentovan, verzionisan API) | Visoka ako prođe review ❓ | Nepoznata ❓ (1 uspješan zahtjev) | Niska ili srednja ❓: preskočene objave ✅, zid u 1 od 2 pokretanja ✅ | Kao Playwright ❓ | Održava ga dobavljač ❓ |
| **Performanse** | Jedan API poziv po stranici ❓ | Isto ❓ | 0,46 s po stranici ✅ | Oko 25 s po stranici s fiksnim pauzama ✅ | Slično ❓ | Nije mjereno |
| **RAM / CPU** | Zanemarivo ❓ | Zanemarivo ❓ | Zanemarivo ❓ | 530–720 MB + oko 100–140 MB Node ✅ | Najmanje kao Playwright ❓ | 0 na našem serveru |
| **FB račun** | Da (admin stranice) | Da (developer + biznis) | Ne ✅ | Ne ✅ | Ne ❓ | Ne naš |
| **Ograničenja** | ~600 objava godišnje, slika `full_picture` 720 px 📄 | Review i verifikacija 📄 | 5 objava, bez permalinka ✅ | Login zid, albumi nepotpuni, nema OCR ✅ | Isto | Limiti plana 📄 |
| **Troškovi** | Besplatan API ❓ | Besplatan API, trošak vremena ❓ | 0 | 0 uz postojeći VPS ❓ | Isto | $2–5 / 1.000 objava 📄 |
| **Implementacija** | Srednja (OAuth, tokeni) ❓ | Visoka (proces) ❓ | Mala + izmjena modela za dedup ❓ | Mala do srednja ❓ | Srednja ❓ | Gotova |
| **Održavanje** | Nisko: tokeni i verzije API-ja ❓ | Nisko + periodične provjere Mete ❓ | Srednje do visoko: nedokumentovan JSON ❓ | **Visoko**: promjene DOM-a, GraphQL-a i zida ❓ | Visoko ❓ | Nisko za nas ❓ |
| **Skalabilnost** | Dobra, ali svaka organizacija mora pristati | Dobra ❓ | Rizik blokade IP-a ❓ | Slaba: RAM i rizik blokade ❓ | Bolje upravljanje redom, isti rizik ❓ | Dobra 📄 |
| **Usklađenost s Meta pravilima** | Da 📄 | Da, nakon odobrenja 📄 | ❌ Ne | ❌ Ne | ❌ Ne | ❌ Nema vidljive Meta dozvole ❓ |

### Browser automatizacija naspram direktnog HTTP-a

| | HTTP (`www` HTML) | HTTP (Page Plugin) | Browser (Playwright) |
|---|---|---|---|
| Objava po učitavanju | 1 ✅ | 5 ✅ | 9–27 ✅ |
| Svih 5 najnovijih | Ne ✅ | Da ✅ (referenca je sam plugin; ručno nije provjereno) | **Ne**, nedostaju 2. i 3. ✅ |
| Permalink | Da ✅ | **Ne** ✅ | Da ✅ |
| Preneseno | ~0,19 MB ✅ | ~0,02 MB ✅ | 9,6–76 MB ✅ |
| RAM | desetine MB ❓ | desetine MB ❓ | 0,5–0,7 GB ✅ |
| Šta ga lomi ❓ | Promjena ugrađenog JSON-a | Promjena JSON-a ili gašenje plugina | Isto + promjena popupa i login zida |

**Hibrid (❓):** plugin za otkrivanje novih objava, a browser samo za permalink, uparen po `createdTime`. U testu to **ne bi uspjelo za 2 od 5** objava, jer ih browser nije dobio. Takve bi morale u admin s linkom na stranicu.

---

## 6. Preporučena arhitektura (vlastiti izvor)

Uklapa se kao još jedan dobavljač objava. Redoslijed: prvo plugin (običan `axios` GET, bez nove zavisnosti), a Playwright samo ako je permalink obavezan. Tok ispod vrijedi za obje varijante. Stavke o skrolu, login zidu i pokretanju Chromiuma odnose se samo na browser.

**Varijanta s pluginom:** nema `sourceUrl`, pa `processItem` i model traže izmjenu: `externalKey` (stranica + `createdTime`) kao unique ključ dedupa, `sourceUrl` više nije obavezan i unique, a admin prikazuje link na stranicu. ❓ Treba provjeriti mijenja li se `createdTime` nakon uređivanja objave. Dedup između plugina i Apifyja po URL-u nije moguć.

**Praznine u postojećem kodu (obje varijante):**

- **Oblici linkova.** U lokalnoj `ders_dev` bazi 9 od 20 FB linkova organizacija je oblika `/share/…`, jedan je `profile.php?id=`, a jedan `/p/…` (✅ upit nad dev bazom; produkcija nije provjerena). Testiran je samo vanity URL, pa za ostale oblike ne znamo rade li (❓).
- **Greška po stranici.** `fetchSource` vraća jedan rezultat za sve organizacije, a `scrape-lectures.js` hvata izuzetak za cijeli izvor. Novi izvor treba polje tipa `failed[]`, da kvar jedne stranice ne odbaci rezultate ostalih.
- **`--source`.** `SOURCES` mapira CLI ključ direktno na `item.source`, a po toj vrijednosti se bira i dobavljač. `fb` i `fb-self` oba bi bili `'fb_post'`, pa mapa mora promijeniti oblik.
- **`--since`.** Vrijednost tipa „14 days” danas parsira Apify. Novi izvor treba vlastiti parser.

```
cron → scrape-lectures.js --source=fb-self
          │
          ├─ services/scraper/fbSelfSource.js   (NOVO)
          │     Playwright → snimi SSR JSON + GraphQL odgovore → parsiraj
          │     vraća { items, unusable, rawCount }  (isti oblik kao apifySource.fetchSource)
          │     item = { source: 'fb_post', sourceUrl, text, imageUrl, postedAt, org }
          │
          └─ processItem.js → dedup → downloadImage → Claude → ScrapedLecture → admin/scraped
```

**Odluke i detalji uklapanja:**

- `item.source` ostaje `'fb_post'`. `fb-self` je samo CLI izbor dobavljača, pa se enum u `ScrapedLecture` i admin ne mijenjaju.
- `planSource` i `normalizeSourceUrl` iz `apifySource.js` koriste se i dalje.
- Treba i izmjena u `scrape-lectures.js`: stavke iznad i **uslovna** provjera `APIFY_TOKEN` (sada je obavezna).
- **Dedup:** jedini ključ je `ScrapedLecture.sourceUrl`. Dok ne uporedimo formate Apifyja i našeg scrapera (br. 18), prelazak može napraviti duplikate. Ako se formati razlikuju ili `pfbid` nije stabilan, dodati opcionalno polje `postId` sa `sparse` unique indeksom i provjeravati oba ključa.
- **Nove objave:** uzeti zadnjih N, primijeniti `--since` filter i prepustiti ostalo dedupu. Poseban „cursor” po stranici nije potreban. Objave sortirati po `postedAt`, ne po redoslijedu dolaska.
- **Slike:** skidati odmah (URL ističe). `imageUrl` je jedna slika: uzeti prvu foto sliku s najvećom dostupnom dimenzijom, a za video sličicu. `downloadImage` i `saveOptimizedImage` ostaju (potonji smanjuje na najviše 1080 px visine).
- **Dodavanje stranice:** polje `facebook` na `Organization` već postoji, uz gornju ogradu o oblicima linkova.
- **Stop uslovi:** prekinuti čim imamo N objava, kad se pojavi login zid koji se ne može zatvoriti ili nakon fiksnog broja skrolova. Na preusmjeravanje na login ili `checkpoint` prekinuti **cijelo pokretanje**, bez ponavljanja.
- **Tihi kvar:** „0 objava” sa stranice mora biti greška u logu i exit code 1, a ne uredan prazan rezultat.

**Pokretanje na VPS-u** (server je dijeljen s 12+ tuđih projekata):

- Kratkotrajan proces iz crona, **ne** stalni PM2 proces. Jedan browser, stranice jedna po jedna, pauza između njih, `flock` da se pokretanja ne preklapaju.
- Učestalost: za početak jednom dnevno.
- Limit memorije (npr. `systemd-run --scope -p MemoryMax=1G`) da Chromium ne ugrozi druge projekte. ❓ Provjeriti slobodan RAM i podršku za cgroups na serveru.
- `playwright` bi postao zavisnost u `server/`. `npx playwright install --with-deps` instalira **sistemske pakete preko apt-a**, što na dijeljenom serveru traži tvoje izričito odobrenje. Alternativa je **Docker** (službena Playwright slika) s `--memory` limitom: izoluje zavisnosti, ali troši više diska i traži pristup MongoDB-u na hostu.

---

## 7. Rizici i ograničenja

| Rizik | Uticaj | Ublažavanje |
|---|---|---|
| Kršenje Meta uslova | Cease-and-desist, blokada IP-a, moguće mjere prema povezanim Meta računima i aplikacijama (❓ obim) | Jedino potpuno rješenje je Graph API ili pisana dozvola Mete. Ne koristiti lične FB račune |
| Login zid bez logina | Manje objava ili nijedna | Tražiti samo zadnjih 5–10; stati na zidu, ne zaobilaziti |
| Browser tiho preskače nove objave ✅ | Propušteno predavanje bez ikakve greške u logu | Porediti s pluginom; alarm kad se skupovi `createdTime` razlikuju |
| Plugin nema permalink ✅ | Admin ne može direktno otvoriti original | Link na stranicu + tekst i vrijeme; ili hibrid |
| IP VPS-a (datacentar) tretiran strože | Rješenje možda uopće ne radi na serveru | Testirati u Fazi 2, prije bilo kakve integracije |
| Blokada **dijeljenog** IP-a | Može pogoditi i druge projekte na istom serveru koji koriste Meta servise | Mala učestalost, trenutni prekid na znak blokade; prije toga provjeriti koriste li drugi projekti Meta API-je |
| Promjena JSON strukture ili popupa | Tihi prekid prikupljanja | Alarm na 0 objava; test parsera na snimljenom primjeru; Apify kao rezerva |
| RAM headless Chromiuma | Pritisak na druge procese | Limit memorije, jedan po jedan, noćni cron |
| Nepotpuni albumi, videi bez plakata, bez OCR teksta | Propušteni podaci | Admin pregled s linkom na original |
| Dupli kandidati pri prelasku s Apifyja | Dupli Claude troškovi i posao za admina | Provjera formata URL-a prije prelaska (br. 18) |

**Van obima ovog istraživanja:** Instagram (`ig_post`) i FB eventi (`fb_event`) nisu testirani. Vlastiti scraper iz ovog prijedloga zamjenjuje **samo `fb_post`**, pa trošak Apifyja ne nestaje dok se koriste ostala dva izvora.

---

## 8. Plan implementacije po fazama

**Faza 0: odluka (bez koda)**

1. Prihvata li se rizik kršenja Meta uslova, ili idemo samo službenim putem?
2. S jednom organizacijom provjeriti Graph API: aplikacija u development modu, uloga admina, `/{page-id}/feed`, rezolucija slika. Utvrditi šta bi tražio App Review.

**Faza 1: PoC lokalno** (ako se bira vlastiti scraper): `server/scripts/fb-poc.js`, opis u odjeljku 9.
*Kriterij:* 3 stranice za koje imamo dozvolu (različiti oblici linka). Zadnjih 5 objava mora se poklopiti s **ručnim pregledom stranice**: nije dovoljno da ih bude 5. Uporediti tekst, datum i sliku, te link ako ga metoda daje.

**Faza 2: provjera na VPS-u** (uz tvoje odobrenje za instalaciju): isti PoC, bez baze, jednom dnevno kroz 2 sedmice.
*Kriterij:* uspješnost barem 90%, bez znakova blokade, izmjeren vršni RAM. Usput provjeriti stabilnost permalinkova i uporediti ih s Apifyjem.
*Ako padne:* ostaje Apify ili Graph API.

**Faza 3: integracija:** `fbSelfSource.js`, `--source=fb-self`, testovi parsera na anonimiziranom snimku, po potrebi `postId` dedup. Prvo dry-run, uporedo s Apifyjem.

**Faza 4: produkcija:** cron s `flock` i limitom memorije, alarm na grešku, Apify kao ručna rezerva. Deploy isključivo kroz Git postupak iz `CLAUDE.md`.

---

## 9. Prijedlog PoC implementacije

**Ne implementira se dok se ne dogovorimo.**

```bash
node server/scripts/fb-poc.js https://www.facebook.com/<stranica>
```

Izlaz na `stdout` (logovi idu na `stderr`):

```json
{
  "page": "https://www.facebook.com/<stranica>",
  "fetchedAt": "2026-11-30T10:00:00.000Z",
  "stoppedBecause": "limit",
  "posts": [
    {
      "url": "https://www.facebook.com/<stranica>/posts/pfbid…",
      "text": "…",
      "postedAt": "2026-11-27T11:45:24.000Z",
      "images": [{ "url": "https://scontent…", "width": 521, "height": 640 }]
    }
  ]
}
```

Za video objave `width` i `height` mogu biti `null`.

**Korak A, plugin (prvo se radi):**

1. GET `https://www.facebook.com/plugins/page.php?href=<URL stranice>&tabs=timeline&width=500&height=800`.
2. U odgovoru naći niz `"timelinePosts"` i parsirati ga kao JSON (primjer: `plugin_posts.py` u dodatku).
3. Mapirati `createdTime` → `postedAt`, `message` → `text`, `photoURL`, `photoWidth`, `photoHeight` i `albumPhotoURLs` → `images`.
4. U ovom koraku `url` je `null`. Ako niza nema ili je prazan, exit code 1.

**Korak B, browser (samo ako je permalink obavezan):**

1. Provjeriti URL preko postojećeg `normalizeSourceUrl(url, 'facebook')`.
2. Pokrenuti headless Chromium bez kolačića i bez izmjene `User-Agent`a. Slušati odgovore čiji URL sadrži `/api/graphql`.
3. Otvoriti stranicu; zatvoriti login prozor samo ako ima vidljivo dugme „Zatvori”/„Close”.
4. Skrolati najviše 4 puta s pauzama; stati kad ima 5 objava ili se pojavi zid.
5. Parsirati sve `<script type="application/json">` blokove i GraphQL odgovore (JSON po linijama).
6. Objava je objekat s `__typename: "Story"`, `post_id` i `comet_sections`. Grupisati po `post_id`.
7. Unutar objave, **preskačući** `attached_story`, `recommended` i `feedback`:

| Polje izlaza | Gdje u JSON-u (viđeno 2026-11-30) |
|---|---|
| `text` | prvi `message.text` |
| `postedAt` | `creation_time` ili `publish_time` (Unix sekunde) |
| `url` | `wwwURL` / `permalink_url` / `url` koji liči na `/posts/`, `/reel/`, `/videos/` |
| `images` | `viewer_image` ili `photo_image` na `Photo` objektima, po slici najveća širina; za video `thumbnailImage.uri` |

8. Sortirati po `postedAt` silazno i vratiti prvih 5. Ako ih je 0, exit code 1 s razlogom.

Preskakanje `attached_story` znači da kod **podijeljenih objava** tekst originala neće biti uključen. Plakati se često dijele s tuđe stranice, pa to u Fazi 1 treba posebno provjeriti.

---

## 10. Pitanja za dogovor

1. Prihvataš li rizik kršenja Meta uslova, ili radimo samo Graph API?
1a. Ako prihvataš: je li link na originalnu objavu obavezan, ili je dovoljan link na stranicu (tada je moguća laka varijanta bez browsera)?
2. Koliko stranica pratimo i koliko bi organizacija pristalo dati pristup?
3. Postoji li pravno lice za Meta verifikaciju biznisa?
4. Koliko trenutno plaćamo Apify mjesečno? Isplati li se uopće održavanje vlastitog rješenja?
5. Za test na VPS-u: sistemska instalacija Chromiuma ili Docker?

---

## Dodatak: reprodukcija testova

**Obim:** 7 učitavanja stranice (4 × `curl`, 3 × browser), plus jedno preuzimanje `robots.txt` i jedne slike s CDN-a. Browser učitavanja su ukupno napravila oko 770 mrežnih zahtjeva. Bez logina, bez proxyja, bez stealth dodataka, bez CAPTCHA servisa. Jedina interakcija: klik na „Zatvori” i skrol. Na zidu bez dugmeta za zatvaranje ništa nije pokušavano.

`curl` testovi slali su desktop Chrome `User-Agent` i uobičajena browser zaglavlja. Ponašanje s izvornim `curl` zaglavljima nije testirano. Playwright je koristio svoj podrazumijevani `User-Agent`. Verzija: Playwright 1.55.1.

### HTTP

```bash
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
for url in \
  https://www.facebook.com/usfokus \
  https://m.facebook.com/usfokus \
  https://mbasic.facebook.com/usfokus \
  'https://www.facebook.com/plugins/page.php?href=https%3A%2F%2Fwww.facebook.com%2Fusfokus&tabs=timeline&width=500&height=800'
do
  curl -sS -L --max-redirs 5 -m 30 --compressed -A "$UA" -H 'Accept-Language: bs,en;q=0.8' \
    -H 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' \
    -H 'Sec-Fetch-Mode: navigate' -H 'Sec-Fetch-Site: none' -H 'Sec-Fetch-Dest: document' \
    -o /dev/null -w '%{http_code} redirects=%{num_redirects} bytes=%{size_download} t=%{time_total}s %{url_effective}\n' "$url"
  sleep 3
done
```

Za analizu sadržaja zamijeniti `-o /dev/null` imenom fajla.

### Browser

Skraćena verzija korištene skripte (bez mjerenja i screenshotova). Pokrenuti iz roota repoa nakon `npx playwright install chromium`.

```js
const { chromium } = require('playwright');
const url = process.argv[2];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'bs-BA', viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on('response', (res) => {
    if (res.url().includes('/api/graphql')) {
      console.log(res.status(), new URLSearchParams(res.request().postData() || '').get('fb_api_req_friendly_name'));
    }
  });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);
  const close = page.getByRole('button', { name: /^(Zatvori|Close)$/i }).first();
  if (await close.isVisible().catch(() => false)) { await close.click(); await page.waitForTimeout(1500); }
  for (let i = 1; i <= 6; i++) {
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(2500);
    console.log('skrol', i, await page.evaluate(() => ({
      height: document.body.scrollHeight,
      articles: document.querySelectorAll('[role="article"]').length,
      loginDialog: !!document.querySelector('[role="dialog"] input[name="pass"]')
    })));
  }
  await browser.close();
})();
```

- PW2: prije `goto` dodato `page.route` koje prekida zahtjeve tipa `image`, `media` i `font`.
- PW3: ista skripta na URL-u Page Plugina.
- Korištena skripta je prije „Zatvori” provjeravala i dugme za odbijanje neobaveznih kolačića. U konzoli je javljeno da nije vidljivo.
- Gornja skraćena skripta **ne snima** odgovore. Za ekstrakciju treba dodati `fs.writeFileSync` za `await page.content()` i za `await res.text()` svakog GraphQL odgovora (`gql-N.txt`).
- Brojke o vremenu, RAM-u, CPU-u i zahtjevima su iz konzolnog ispisa pokretanja; log nije sačuvan u fajl.
- Ime `ProfileCometTimelineFeedRefetchQuery` ispisano je iz zahtjeva u konzoli.
- RAM: zbir `Pss` iz `/proc/<pid>/smaps_rollup` za sve Chromium potprocese. (`/usr/bin/time -v` prikazuje samo najveći pojedinačni proces.)
- CPU: `utime + stime` iz `/proc/<pid>/stat`.

Snimljeni odgovori nisu dodati u repo jer sadrže tuđi sadržaj. Originali su u privremenom folderu sesije i neće trajno ostati.

### Ekstrakcija iz Page Plugina (`plugin_posts.py`)

```python
# Izvlači "timelinePosts" iz HTML-a Page Plugina (offline). python3 -I plugin_posts.py plugin.html [posts.json]
import json,re,sys,datetime,glob
s=open(sys.argv[1],errors='replace').read()
i=s.find('"timelinePosts"')
start=s.index('[',i)
posts,_=json.JSONDecoder().raw_decode(s[start:])
print('objava:',len(posts)); print('ključevi:',sorted(posts[0].keys()))
pw=json.load(open(sys.argv[2])) if len(sys.argv)>2 else []
pwt={datetime.datetime.fromisoformat(p['time']).timestamp():p for p in pw}
for p in posts:
    t=int(p['createdTime']); m=p.get('message') or ''
    if isinstance(m,dict): m=m.get('text','')
    q=pwt.get(t)
    print(datetime.datetime.fromtimestamp(t,datetime.timezone.utc).isoformat(),p.get('attachmentType'),p.get('photoWidth'),p.get('photoHeight'),'albumUrls=',len(p.get('albumPhotoURLs') or []),'| tekst',len(m),m[:50].replace('\n',' '))
    if pw: print('     u browseru:', 'DA, tekst isti='+str((q['text'] or '')==m) if q else 'NE')
```

Pokretanje: `python3 -I plugin_posts.py plugin.html [posts.json]`. Drugi argument je izlaz donje skripte, radi poređenja.

### Ekstrakcija iz browser snimaka (`stories.py`)

```python
# Spaja objave iz SSR HTML-a i snimljenih GraphQL odgovora (offline)
import re,json,sys,datetime,glob,os,urllib.parse
def roots_from(path):
    s=open(path,errors='replace').read()
    if path.endswith('.html'):
        chunks=re.findall(r'<script type="application/json"[^>]*>(.*?)</script>',s,re.S)
    else: chunks=s.split('\n')
    for c in chunks:
        try: yield json.loads(c)
        except Exception: pass
def walk(o):
    if isinstance(o,dict):
        yield o
        for v in o.values(): yield from walk(v)
    elif isinstance(o,list):
        for v in o: yield from walk(v)
def own(o,skip=('attached_story','recommended','feedback')):
    # bez ugniježđenih (podijeljenih) objava i komentara
    if isinstance(o,dict):
        yield o
        for k,v in o.items():
            if k not in skip: yield from own(v,skip)
    elif isinstance(o,list):
        for v in o: yield from own(v,skip)
posts={}; order=[]
for path in sys.argv[1:]:
    for r in roots_from(path):
        for d in walk(r):
            if d.get('__typename')=='Story' and d.get('post_id') and 'comet_sections' in d:
                if d['post_id'] not in posts: posts[d['post_id']]=[]; order.append(d['post_id'])
                posts[d['post_id']].append((os.path.basename(path),d))
            elif d.get('post_id') and isinstance(r,dict) and d.get('__typename')=='Story' and d['post_id'] in posts:
                posts[d['post_id']].append((os.path.basename(path),d))
out=[]
for pid in order:
    ds=[d for _,d in posts[pid]]
    msg=url=ct=None; imgs={}; types=set()
    for d in ds:
        for x in own(d):
            m=x.get('message')
            if not msg and isinstance(m,dict) and m.get('text'): msg=m['text']
            c=x.get('creation_time') or x.get('publish_time')
            if isinstance(c,int) and not ct: ct=c
            for k in ('wwwURL','permalink_url','url'):
                u=x.get(k)
                if not url and isinstance(u,str) and re.search(r'facebook\.com/(.*/posts/|reel/|.*/videos/|photo|permalink|events/\d)',u): url=u
            if x.get('__typename') in('Photo','Video'): types.add(x['__typename'])
            if x.get('__typename')=='Photo' or x.get('__isMedia')=='Photo':
                for k in ('viewer_image','photo_image','large_share_image','image'):
                    i=x.get(k)
                    if isinstance(i,dict) and i.get('uri'):
                        if x.get('id') not in imgs or (i.get('width') or 0)>(imgs[x.get('id')].get('width') or 0): imgs[x.get('id')]=i
    out.append(dict(postId=pid,src=sorted({p for p,_ in posts[pid]}),url=url,time=datetime.datetime.fromtimestamp(ct,datetime.timezone.utc).isoformat() if ct else None,text=msg,types=sorted(types),images=[dict(w=i.get('width'),h=i.get('height'),uri=i['uri']) for i in imgs.values()]))
json.dump(out,open('fb-live/posts.json','w'),ensure_ascii=False,indent=1)
print('objava:',len(out))
for p in out:
    print('--',p['postId'],p['time'],p['src'],p['types'])
    print('  ',p['url'])
    print('  ',len(p['text'] or ''),'znak.',(p['text'] or '')[:100].replace('\n',' '))
    for i in p['images']:
        q=urllib.parse.parse_qs(urllib.parse.urlparse(i['uri']).query)
        print('   slika',i['w'],'x',i['h'],'stp=',q.get('stp'),'oe=',datetime.datetime.fromtimestamp(int(q['oe'][0],16),datetime.timezone.utc).date() if 'oe' in q else None)
```

Pokretanje: `python3 -I stories.py page.html gql-*.txt` (očekuje postojeći folder `fb-live/` za izlaz).
