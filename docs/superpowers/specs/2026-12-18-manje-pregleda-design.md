# Manje najava na ručnom pregledu

**Zašto:** od 30.11. do 18.12. trećina redovnih najava (47 od 141) otišla je na `/admin/scraped`, a većina je odobrena.

**Pravila (odobreno 2026-12-18):**
1. Predavač nije u bazi: objavljuje se samo s imenom (`daijaName`), bez profila; u logu piše "novi predavač bez profila". Na pregled ide ako je ranije odbijen, ako ima isto prezime kao blokirani (dozvoljeno jedno slovo razlike) ili ako ime nije potpuno ili je navedeno više osoba.
2. Halka bez predavača objavljuje se ako je organizacija u bazi.
3. Prag sigurnosti je 0,80 (bio 0,85).
4. Duplikat se preskače: isti datum, isti predavač i isto poznato vrijeme, uz istu organizaciju ili temu. Ako vrijeme fali, odlučuje admin.

**Ne mijenja se:** otkazivanja, neslaganje plakata i teksta, bez grada/vremena/plakata, ponavljajući termini, datum samo s plakata.

**Pristupi:** izabrane su izmjene pravila u `decide.js`. Odbačeno: automatsko pravljenje profila (predavačice ne idu među daije) i objava svega uz naknadni pregled (greške bi bile javne).
