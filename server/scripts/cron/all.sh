#!/bin/sh
# Dohvat (TG pa FB) i odmah zatim auto-objava. Pokreće se iz root foldera repoa.
# Objava ide i kad dohvat padne ili istekne. Lockovi su odvojeni jer backfill-past.js drži lock objave.
STATE=server/scripts/auto-publish-state

flock -n /tmp/ders-scraper-fetch.lock /bin/sh -c \
  'timeout 10m sh server/scripts/cron/tg.sh; timeout 25m sh server/scripts/cron/fb.sh' \
  >> "$STATE/fetch.log" 2>&1

flock -n /tmp/ders-auto-publish.lock timeout 20m node server/scripts/auto-publish.js --confirm \
  >> "$STATE/cron.log" 2>&1
