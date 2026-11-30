# Učestalost provjere novih objava

**Datum:** 2026-11-30 · **Status:** odobren 2026-11-30 · plan implementacije čeka rezultat probnog testa

## Namjera

Organizacije predavanja najavljuju par dana ranije, a nekad i isti dan. Provjera treba biti dovoljno česta da najava stigne na vrijeme, uz što manje zahtjeva prema Facebooku.

## Ciljevi i ne-ciljevi

- **Cilj:** 3 provjere dnevno: **10:00, 15:00 i 22:30** po vremenu `Europe/Sarajevo`.
- **Nije cilj:** postavljanje crona, spajanje Playwright dohvata s uvozom u bazu, izbor servera, automatska objava bez admin pregleda.
- **Neuspjeh:** najave redovno stižu prekasno za pregled i objavu, a da to ne primijetimo.

## Ograničenja

- Raspored važi za pravi rad i **samo ako probni test prođe**. Probni test ostaje na 08:00 i 20:00 ([dizajn testa](2026-11-30-fb-scraper-probni-test-design.md)), jer izvještaj računa samo te termine.
- Ostaju pravila iz probnog testa: bez FB računa, proxyja i stealth dodataka, stranice jedna po jedna, zaštita od preklapanja i prekid svih pokretanja na znak blokade.
- Provjera samo pronalazi objavu. Do prikaza na ders.ba potreban je i admin pregled.

## Pristupi

| Pristup | Dobro | Loše |
|---|---|---|
| A) 09:00, 15:00 | Najmanje zahtjeva | Večernje objave čekaju do jutra |
| **B) 10:00, 15:00, 22:30** | Jutarnje, podnevne i večernje objave | Objava poslije 15:00 čeka do 22:30 |
| C) svaka 2 sata, 08:00–22:00 | Danju kašnjenje najviše oko 2 h | Oko 2,7 puta više zahtjeva od B, veći rizik blokade (obim nepoznat) |

**Izabran B.**

## Podloga

Doba 36 objava iz dohvata na 4 stranice (2026-11-30): 8 prije 12:00, 8 od 12:00 do 17:00, 20 od 17:00 do 23:00. Uzorak je mali, dohvat može preskočiti objave, a nije provjereno koje su objave najave.

## Kada preispitati

- Ako najave objavljene poslije 15:00 za isto veče češće kasne, dodati termin u **17:30**. Prag za „češće” nije određen.
- Da češće provjere smanjuju broj preskočenih objava je nepotvrđena pretpostavka i nije razlog za izbor B.

## Ostaje za kasnije

Gdje se cron vrti. Lokalni radi samo dok su računar i WSL upaljeni, a Playwright na VPS-u nije testiran.
