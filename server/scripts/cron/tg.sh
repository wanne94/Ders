#!/bin/sh
# Telegram kanali iz docs/scraper/IZVORI.md. Pokreće se iz root foldera repoa; dodatne opcije (--out=<dir>) idu dalje.
exec node server/scripts/tg-poc.js \
  pozitivabanovici \
  udruzenjeriznica \
  ehlus_sunne \
  udruzenjecentar \
  ugkrug \
  Ehlenbikum \
  sultanjajce \
  oupalma \
  ceemostar \
  tullabul \
  udruzenjestudent \
  radost_srebrenik \
  ugdivan \
  udruzenje_kutubhana_visoko \
  udruzenjesebilj \
  fokuszenica \
  udruzenjeprijatelj \
  oumurabitun \
  amberkakanj \
  "$@"
