# Istraga: zašto browser ne dobija sve objave

**Datum:** 2026-11-30 · Dopuna uz [RESEARCH.md](RESEARCH.md) · Nije razvijan nikakav produkcijski kod.

Oznake: ✅ vlastiti test ili pregled · 📄 piše u tuđem kodu ili dokumentaciji, nismo pokretali · ❓ pretpostavka

Opis zadatka ima tačke 1, 2, 3 i 5. Tačka 4 nije navedena.

---

## 0. Zaključak

| Pitanje | Odgovor |
|---|---|
| Gdje se gube 2 objave? | **Nisu isporučene browseru.** Nema ih ni u jednom snimljenom odgovoru, pa ih parsiranje i filtriranje nisu mogli izgubiti ✅ |
| Na kojem mjestu? | Na **prvom spoju straničenja**: između objave ugrađene u dokument i prvog sljedećeg zahtjeva ✅ |
| Zašto server tako odgovara? | **Nije utvrđeno.** Kursor je šifriran ✅ |
| Ima li Page Plugin ID objave? | **Ne.** Jedini ID u podacima koji se odnosi na sadržaj je `pageID` ✅ |
| Radi li HTTP s VPS-a? | Da, za `usfokus` u jednom pokušaju: isti rezultat kao lokalno ✅ |
| Radi li browser s VPS-a? | **Nije testirano.** Nedostaje 9 sistemskih biblioteka; zaustavljeno prije `apt` instalacije (odjeljak 4) |
| Imamo li pouzdan način prikupljanja? | **Još ne** |

---

## 1. Mrežni zahtjevi

### Metoda

Jedno novo učitavanje (07:47 UTC) s Playwright `recordHar` (`content: 'embed'`). Snimljeno je 187 unosa sa zahtjevima i odgovorima. Playwright je samo posmatrao: nijedan zahtjev nije mijenjan. DOM je snimljen u 5 faza. Interakcija je ista kao ranije: „Zatvori”, zatim skrol do login zida bez dugmeta za zatvaranje, gdje se staje. Neposredno prije toga uzeta je referenca iz Page Plugina.

### Gdje su podaci o objavama ✅

| # | Odgovor | Upit | Poslane varijable | Vraćene objave (UTC) |
|---|---|---|---|---|
| 0 | HTML dokument, `<script type="application/json">` | `ProfileCometTimelineFeedQuery` | `count: 1`, `stream_count: 1`, `omitPinnedPost: true` | 29.11. 19:31; `end_cursor` **A** |
| 1 | `/api/graphql`, 1,1 s nakon navigacije, **prije ikakve interakcije** | `ProfileCometTimelineFeedRefetchQuery` | `count: 2`, `cursor:` **A** | 27.11. 11:45, 26.11. 09:34; `end_cursor` B |
| 2 | `/api/graphql`, nakon „Zatvori” | isti | `count: 3`, `cursor: B` | 24.11. 19:27, 24.11. 12:00, 23.11. 19:15; `end_cursor` C |
| 3 | `/api/graphql`, nakon 1. skrola | isti | `count: 3`, `cursor: C` | 23.11. 12:00, 22.11. 19:30, 21.11. 18:48 |

Referenca (plugin) između 29.11. 19:31 i 27.11. 11:45 ima još **28.11. 19:00** (foto) i **27.11. 19:30** (reel).

### Jesu li dvije objave u mrežnim odgovorima? Ne ✅

- Pretražena su tijela svih odgovora na njihov `createdTime` (`1795892404`, `1795807845`) i na tekst reela. **0 pogodaka.** Kontrolna objava (29.11.) nađena je u dokumentu.
- 3 od 187 unosa nemaju tijelo. Dokument i sva 3 GraphQL odgovora ga imaju.
- Konzola nije prijavila nijedan neuspio `document`, `xhr` ili `fetch` zahtjev.
- Ni u jednom od 5 DOM snimaka ih nema.
- Isti izostatak viđen je u **3 od 3** browser pokretanja istog dana, na istoj stranici i istoj mreži.

### Učitavanje, parsiranje ili filtriranje?

| Faza | Nalaz |
|---|---|
| Učitavanje | Browser je poslao zahtjev s kursorom **identičnim** onom iz dokumenta (poređeno hashom) i dobio odgovor HTTP 200, u kojem te objave nema ✅ |
| Parsiranje | Strogi parser (`feed_strict.py`, dodatak): 9 objava, 9 jedinstvenih, **0 neparsiranih JSON dijelova** ✅ |
| Filtriranje | Strogi parser ne filtrira po tipu, datumu ni obliku URL-a ✅ |
| Prikaz | DOM ih nema ✅ |

U dokumentu postoje dvije `field_exception` greške, ali se po `path` odnose na polja za oglase (`delegate_page.ctwa_ad4ad_insights` i `…benchmark_page_id`), ne na timeline ✅.

### Uzrok: dokle se došlo

**Lokalizovano:** upit s `count: 1` vrati objavu #1 i kursor A. Facebookov vlastiti JavaScript zatim s kursorom A traži još objava, a server vraća #4 i #5. Moj kod u tom lancu samo čita.

**Nije utvrđeno** zašto. Kursori su šifrirani binarni sadržaj (omotač sadrži `organic_cursor`, ostalo je nečitljivo), pa se pozicija ne može očitati ✅.

Hipoteze (❓, nijedna nije potvrđena):

- **H1:** kursor poslije prve stranice već „potroši” 3 objave iako je vraćena jedna.
- **H2:** server te dvije objave iz nekog razloga ne uključuje u ovaj upit za odjavljene. Tip nije očito objašnjenje, jer druge foto i reel objave prolaze.

**Oborena hipoteza:** pretpostavio sam da nedostaju `$stream` dijelovi u dokumentu. Provjera varijabli pokazala je da dokument traži `count: 1`, pa dodatnih dijelova ni ne treba biti.

**Zašto nisam išao dalje:** provjera H1 tražila bi slanje izmijenjenih internih zahtjeva (npr. drugi kursor ili `count`) kako bi se dobilo nešto što server odjavljenom posjetiocu nije isporučio. To smatram zaobilaženjem, pa to nisam radio.

**Drugi spojevi (❓):** u ranijem pokretanju s 27 objava razmaci između odgovora bili su 4,5–56 h, a unutar odgovora 6–26 h. Prvi spoj (56 h) potvrđeno gubi 2 objave. Razmak od 38 h između 26.11. 09:34 i 24.11. 19:27 je **sumnjiv**, ali nemamo referencu. Ostali se ne mogu procijeniti iz ritma objavljivanja.

### Mreža naspram DOM-a ✅

| | Mreža | DOM |
|---|---|---|
| Objava | 9 | 7 (`aria-posinset` 1–7) |
| Poklapanje | – | svih 7 po permalinku, istim redom |
| Tekst | cijeli | skraćen uz „Prikaži više” |
| Vrijeme | Unix sekunde | tekst na jeziku sučelja, do minute |
| Prije „Zatvori” | 3 (1 + 2) | 1 |

Posljednje 2 objave iz mreže nisu prikazane jer se u međuvremenu pojavio zid. **DOM nije pouzdaniji izvor: ima manje podataka.**

### Pouzdanije parsiranje ✅

Umjesto traženja bilo kojeg `Story` objekta s `comet_sections` (kako je radila prva skripta), čitati samo:

1. `…timeline_list_feed_units.edges[].node` (ugrađeni edge),
2. dijelove čiji `label` sadrži `$stream$` i završava na `timeline_list_feed_units` → `data.node`,
3. tekst iz `node.comet_sections.content.story.message.text`, link iz `…story.wwwURL`, vrijeme iz `creation_time`,
4. svaki neparsiran dio **brojati i prijaviti**, a ne prešutjeti. Prva skripta (`pw.js`) gutala je greške pri snimanju.

Na ovom snimku: 9/9 s tekstom, linkom i vremenom. Parsiranje podijeljenih objava i albuma time nije provjereno. **Ovo ne rješava dvije nedostajuće objave.**

---

## 2. Page Plugin

Pregledan je sirovi HTML jednog svježeg GET-a (`plug.py`).

### Identifikatori ✅

| Traženo | Rezultat |
|---|---|
| `post_id`, `pfbid`, `permalink`, `story_fbid`, `/posts/`, `/reel/` | 0 pogodaka (provjereno na prvom snimku) |
| Poznati `post_id` brojevi istih objava | 0 pogodaka (prvi snimak) |
| Dugi brojevi izvan URL-ova slika | samo `pageID`, `APP_ID` i serverski ID zahtjeva |
| base64 koji bi dekodirao u story ili feedback ID | nije nađen |
| Polja u `timelinePosts` | `message`, `createdTime`, `attachmentType`, `photoURL`, `photoWidth`, `photoHeight`, `videoDurationMs`, `linkTitle`, `linkDomain`, `albumPhotoURLs`, `albumPhotoCount`, `attachedStory`, brojači |

**Broj u imenu slike nije ID koji možemo koristiti.** Srednji dio imena fajla liči na Facebook ID, ali se ne poklapa s `Photo.id` iz browsera: za jednu objavu `1627165056104007` naspram `1627165046104008`, a za drugu potpuno drugačiji.

**Mogući ključ za dedup:** `pageID` + `createdTime`. `createdTime` je bio isti u više dohvata tokom istog dana, lokalno i s VPS-a ✅. Mijenja li se nakon uređivanja ili zakazanog objavljivanja, i mogu li dvije objave imati istu sekundu, ne znamo ❓.

### Zašto jedna objava nema tekst

Objava od 28.11. 19:00:

- U JSON-u stoji **eksplicitno `"message": null`** ✅. Parser ga nije izgubio.
- Ni prikaz plugina u browseru uz nju ne ispisuje tekst ✅.
- Slika je plakat s apelom za donacije, dakle nije predavanje; sve informacije su na samoj slici ✅.
- ❓ Ima li originalna objava tekst, ne možemo provjeriti: browser je nije dobio, a plugin nema link. **Treba ručna provjera na stranici.**

### Jesu li slike originalne?

Upoređene su vizuelno i po dimenzijama ✅:

| Objava | Plugin | Browser | Nalaz |
|---|---|---|---|
| 27.11. (uspravan plakat) | 521×640, `s640x640` | 521×640 | Isti prikaz i dimenzije |
| 26.11. (položena slika) | 552×379, `s552x414` | 787×540 | Isti prikaz, **plugin umanjen** |
| 28.11. (kvadrat) | 526×526, `p526x296` | nema objave | Nema poređenja |
| Reelovi | 500×888 navedeno u JSON-u | sličica bez dimenzija | Dimenzije fajlova nisu provjerene |

- Plugin daje **varijante za prikaz** (parametar `stp` s ograničenjem veličine). Za položenu sliku to je dokazano umanjenje.
- ❓ Ni za jednu sliku ne znamo dimenzije originala koji je postavljen. Ni browserska verzija nije dokazano original.
- Imena i formati fajlova razlikuju se (`.jpg` u pluginu, `.png` u putanji kod browsera, oboje isporučeno kao JPEG), iako je sadržaj vizuelno isti. **Ime fajla nije ključ za dedup između metoda.** Time je objašnjen raniji nalaz o različitim imenima.
- Parametre u potpisanim URL-ovima nisam mijenjao radi dobijanja veće slike.
- Za Claude OCR: na pregledanim plakatima od 521×640 glavni tekst je čitljiv. Kvalitet ekstrakcije nisam testirao.

---

## 3. Kako parsiraju drugi alati

Čitan je izvorni kod i dokumentacija (preuzeto 2026-11-30, **ništa nije pokretano**). Pregled je bio ciljan, po ključnim dijelovima, a ne potpun audit.

| Repo @ commit | Izvor podataka | Straničenje | Za nas |
|---|---|---|---|
| [2scraper/facebook-pages-scraper](https://github.com/2scraper/facebook-pages-scraper) @ `d4893e1` | **JSON** iz dokumenta + presretnut `RefetchQuery` odgovor | Ne straniči sam | Najsličnije našem pristupu |
| [KarkiMilan/facebook-scrapper](https://github.com/KarkiMilan/facebook-scrapper) @ `467bf1f` | Mrežni GraphQL; ima i `scrollFlow` | **Ponavlja** interni poziv s uhvaćenim `doc_id`, uz izmjenu `cursor` i `beforeTime` | Ne: ponavljanje internog API-ja |
| [FaustRen/facebook-graphql-scraper](https://github.com/FaustRen/facebook-graphql-scraper) @ `c2e475b` | Selenium hvata payload, zatim `requests.post` | Isto: `cursor` + `beforeTime` | Ne |
| [mohdtalal3/facebook_post_comment_scraper](https://github.com/mohdtalal3/facebook_post_comment_scraper) @ `0dccf9f` | Direktan GraphQL, `timeline_list_feed_units.edges` | Počinje s `cursor: None`, `count: 3` | Ne: fiksni `doc_id`, nudi proxy rotaciju |
| [XD-MHLOO/facebook-gql-scraper](https://github.com/XD-MHLOO/facebook-gql-scraper) @ `052ab72` | Direktan GraphQL s otkrivanjem `doc_id` | `cursor`, `beforeTime` | Ne |
| [tamnd/facebook-cli](https://github.com/tamnd/facebook-cli) @ `f50ef61` | HTTP, ugrađeni JSON | Bez prijave nema straničenja | – |
| [teampostharvest/PostHarvest](https://github.com/teampostharvest/PostHarvest) @ `994798d` | Mrežni GraphQL **i DOM** (`article`, `data-ad-preview`) | skrol; kolačići za više | DOM nam ne pomaže |
| [kevinzg/facebook-scraper](https://github.com/kevinzg/facebook-scraper) @ `567711f` | HTML s `m.` i `mbasic` adresa | – | Zastarjelo |

**Najvažnije potvrde (📄):**

- 2scraper navodi mjerenje od 2026-10-06: odjavljeni posjetilac dobija **najviše 3 objave**, jednu ugrađenu i dvije kroz `RefetchQuery` pri učitavanju, a skrol ne donosi više. Naše `count: 1` + `count: 2` odgovara tome. Naša skripta je nakon „Zatvori” dobijala i dalje stranice, što se **razlikuje** od njihovog mjerenja.
- tamnd/facebook-cli u [vodiču](https://github.com/tamnd/facebook-cli/blob/main/docs/content/guides/authentication.md) kaže da bez prijave Facebook uz stranicu profila isporučuje tačno jednu objavu i odbija straničenje (njegov HTTP pristup).
- Pretragom README fajlova (i `tamnd` dokumentacije) za pet alata nisam našao spomen preskakanja objava. To nije dokaz da problem nemaju; možda ga ne porede s referencom.

Alati s `beforeTime` mogli bi teoretski dohvatiti objave po vremenskom prozoru, ali to radi ponavljanjem i izmjenom internih zahtjeva. Nisam to testirao i ne predlažem.

---

## 4. Testiranje: lokalno i VPS

Testirana je samo `usfokus`, jedina stranica koju si dao. **Druge stranice s dozvolom nisu testirane.**

### HTTP, upareno, 07:50 UTC ✅

| Zahtjev | VPS (`srv1311057`) | Lokalno |
|---|---|---|
| Plugin | 200, 21,1 KB, 0,67 s, **5 objava** | 200, 20,9 KB, 0,47 s, **5 objava** |
| `www` | 200, bez redirecta, 192 KB, 1,10 s, **1 objava** | 200, bez redirecta, 192 KB, 0,68 s, **1 objava** |
| Slika s CDN-a | 200, 526×526, bajtovi identični lokalnim | – |

Ispis plugin parsera (vremena, tipovi, dimenzije, dužine teksta) jednak je na oba mjesta.

Na VPS-u nije ništa instalirano ni zapisano: `curl` je pokrenut preko SSH, a odgovor usmjeren na lokalni disk. To je **po jedan pokušaj**, pa ništa ne govori o ponašanju kroz dane ili pri redovnom dohvatu.

### Browser na VPS-u: zaustavljen prije pokretanja

**Test nije izvršen.** Nakon odobrenja (izolovan folder, stati prije `apt` instalacije) provjera je pokazala da headless Chromium nema potrebne sistemske biblioteke ✅.

Stanje servera prije testa: Ubuntu 24.04, 2 jezgra, 7,9 GB RAM-a (oko 4,3 GB dostupno), Node 22.22.2. Chromium i Docker nisu nađeni.

**Urađeno:** u `/root/fb-test/` instaliran `playwright@1.55.1` i skinut Chromium Headless Shell 140 (build v1193) i FFmpeg. `HOME`, `TMPDIR`, npm cache i `PLAYWRIGHT_BROWSERS_PATH` bili su usmjereni u taj folder. Zauzima 379 MB. Browser nije pokretan i prema Facebooku nije poslan nijedan zahtjev.

**Nedostaje 9 biblioteka (`ldd`):** `libatk-1.0.so.0`, `libatk-bridge-2.0.so.0`, `libatspi.so.0`, `libXcomposite.so.1`, `libXdamage.so.1`, `libXfixes.so.3`, `libXrandr.so.2`, `libgbm.so.1`, `libasound.so.2`.

**Paketi:** `libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64`

**Simulacija (`apt-get install -s`, bez `apt update`, ništa nije instalirano):**

| Varijanta | Novih paketa | Nadogradnje | Uklanjanja |
|---|---|---|---|
| Podrazumijevana | 35 | 0 | 0 |
| `--no-install-recommends` | 25 | 0 | 0 |

U obje varijante, pored traženih, dolaze zavisnosti poput `mesa-libgallium`, `libllvm20` i `libdrm-*`. Rezultat simulacije važi za trenutne liste paketa.

**Provjera poslije ✅:** `dpkg` i dalje ima 726 paketa, vrijeme izmjene `dpkg` statusa je nepromijenjeno (27.11.), a svih 10 PM2 procesa je online s istim brojem restartova.

**Opcije (čekaju odluku):**

| Opcija | Šta mijenja | Napomena |
|---|---|---|
| 1. Odustati zasad od browser testa na VPS-u | Ništa; `/root/fb-test/` se briše | **Preporuka:** test ne bi objasnio zašto se objave preskaču |
| 2. `apt-get install --no-install-recommends` (25 paketa) | Sistemski paketi na dijeljenom serveru | ❓ Prije toga provjeriti hoće li `needrestart` na Ubuntu 24.04 restartovati servise drugih projekata |
| 3. Paketi samo raspakovani u `/root/fb-test/` (`apt-get download`, `dpkg -x`, `LD_LIBRARY_PATH`) | Samo test folder | Ništa se ne instalira u sistem. ❓ Nestandardno; možda će trebati još biblioteka |
| 4. Docker | Instalacija Dockera | Najveća promjena |

Za eventualnu produkciju: Playwright podrazumijevano pokreće Chromium bez sandboxa, pa browser ne bi trebalo pokretati kao `root`.

---

## 5. Šta dalje (bez razvoja sistema)

1. **Ručna referenca (tvoj korak, najvrjedniji):** na stranici `usfokus` popiši sve objave od 21.11. do 29.11. s vremenom i naznači ima li objava od 28.11. 19:00 UTC (20:00 po lokalnom) tekst. Time se provjerava:
   - je li plugin zaista potpun za zadnjih 5,
   - gubi li browser objave i na drugim spojevima (posebno 25.–26.11.).
2. **Još 2–3 stranice s dozvolom**, uključujući neku s `/share/` linkom, albumom i podijeljenom objavom: gubi li se uvijek 2. i 3., i radi li plugin.
3. **Ponavljanje kroz nekoliko dana**, uz rijetke zahtjeve: stabilnost `createdTime`, ponašanje poslije nove objave, uređene objave.
4. **Provjera kroz Graph API** na jednoj organizaciji koja da pristup, kao jedini dokumentovan i usklađen put.

Meta ograničenja iz [RESEARCH.md, 3.6](RESEARCH.md#36-meta-uslovi-i-pravni-okvir) važe za sve gore osim Graph API-ja. Tokom pregleda slika viđena je i smrtovnica s ličnim podacima: automatsko prikupljanje obuhvata i sadržaj koji nije predavanje.

---

## Dodatak

**Obim ove runde:** 1 browser učitavanje, 2 plugin GET-a lokalno, 1 `www` GET lokalno, po 1 plugin i `www` GET s VPS-a. S CDN-a su skinute 3 slike lokalno i 1 na VPS-u. Bez logina, proxyja i stealth dodataka. Na zidu se stalo. `curl` je slao desktop Chrome `User-Agent` kao ranije.

**Snimanje** (ključni dio skripte `cap.js`):

```js
const context = await browser.newContext({
  locale: 'bs-BA', viewport: { width: 1280, height: 900 },
  recordHar: { path: 'net.har', content: 'embed' }
});
// goto → 5 s → klik "Zatvori" → do 3 skrola po 2500 px s pauzom 3 s;
// stati čim je vidljiv [role="dialog"] input[name="pass"]
// DOM: document.querySelectorAll('[aria-posinset]') → innerText i linkovi, nakon svake faze
await context.close(); // tek tada se HAR zapisuje
```

HAR i odgovori nisu u repou: sadrže tuđi sadržaj i kolačiće anonimne sesije. Nalaze se u privremenom folderu sesije i neće trajno ostati.

**Strogi parser (`feed_strict.py`):**

```python
# Strogi parser: samo feed putanje; svaku grešku prijavljuje. python3 -I feed_strict.py <net.har> [dom.json]
import json,re,sys,base64,datetime
def body(e):
    c=e['response']['content']; t=c.get('text','')
    return base64.b64decode(t).decode('utf8') if c.get('encoding')=='base64' else t
def walk(o):
    if isinstance(o,dict):
        yield o
        for v in o.values(): yield from walk(v)
    elif isinstance(o,list):
        for v in o: yield from walk(v)
def first(o,key,typ):
    for d in walk(o):
        if isinstance(d.get(key),typ) and d[key]: return d[key]
def payloads(e):
    text=body(e)
    if '/api/graphql' in e['request']['url']:
        return [l for l in text.split('\n') if l.strip()]
    return re.findall(r'<script type="application/json"[^>]*>(.*?)</script>',text,re.S)
posts=[]; bad=0
for n,e in enumerate(json.load(open(sys.argv[1]))['log']['entries']):
    u=e['request']['url']; gql='/api/graphql' in u
    if not (gql or e['response']['content'].get('mimeType','').startswith('text/html')): continue
    for raw in payloads(e):
        try: r=json.loads(raw)
        except ValueError: bad+=1; continue
        nodes=[]
        for d in walk(r):
            tl=d.get('timeline_list_feed_units')
            if isinstance(tl,dict): nodes+=[x['node'] for x in tl.get('edges',[])]
            lab=str(d.get('label',''))
            if '$stream$' in lab and lab.endswith('timeline_list_feed_units'): nodes.append(d['data']['node'])
        for node in nodes:
            msg=None
            story=(node.get('comet_sections') or {}).get('content',{}).get('story',{})
            msg=(story.get('message') or {}).get('text')
            posts.append(dict(resp=n,src='graphql' if gql else 'dokument',postId=node['post_id'],time=first(node,'creation_time',int),url=story.get('wwwURL'),text=msg))
print('objava:',len(posts),'| jedinstvenih:',len({p['postId'] for p in posts}),'| neparsiranih JSON dijelova:',bad)
print('s tekstom',sum(bool(p['text']) for p in posts),'| s url',sum(bool(p['url']) for p in posts),'| s vremenom',sum(bool(p['time']) for p in posts))
dom=json.load(open(sys.argv[2])) if len(sys.argv)>2 else []
def clean(u): return (u or '').split('?')[0].rstrip('/')
domlinks={clean(l):d for d in dom for l in d['links']}
for p in posts:
    d=domlinks.get(clean(p['url']))
    extra=''
    if dom: extra='| DOM: '+(('pos '+d['pos']+(' tekst se slaže' if p['text'] and re.sub(r'\W','',p['text'])[:40] in re.sub(r'\W','',d['text']) else ' tekst: nije uporediv')) if d else 'NEMA')
    print(datetime.datetime.fromtimestamp(p['time'],datetime.timezone.utc).strftime('%d.%m %H:%M:%S'),p['src'],'odg#',p['resp'],p['postId'],extra)
json.dump(posts,open('strict.json','w'),ensure_ascii=False,indent=1)
```
