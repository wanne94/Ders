// Uvoz predavanja sa FB/IG preko Apify + Claude ekstrakcije u staging (ScrapedLecture).
// Dry-run po defaultu (ništa ne piše, ali Apify i Claude se naplaćuju). Iz root-a ili server/:
//   node server/scripts/scrape-lectures.js [opcije]
//     --confirm        upis kandidata u bazu i plakata u uploads/images
//     --source=...     fb,events,ig (default: svi)
//     --org=<id>       samo jedna organizacija
//     --limit=<n>      objava po profilu (default 10)
//     --since=<period> starost objava, npr. "7 days" (default "14 days"; ne važi za evente)
//     --no-ai          samo ispis skinutih objava, bez Claude poziva (ne ide uz --confirm)
//     --allow-prod     dozvoli bazu koja nije ders_dev (uz NODE_ENV=production)
const path = require('path');

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('dotenv').config({ path: path.resolve(__dirname, '..', `.env.${process.env.NODE_ENV}`) });

const mongoose = require('mongoose');
const { ApifyClient } = require('apify-client');
const Anthropic = require('@anthropic-ai/sdk');

const Organization = require('../models/Organization');
const Daija = require('../models/Daija');
const ScrapedLecture = require('../models/ScrapedLecture');
const { fetchSource } = require('../services/scraper/apifySource');
const { extractLecture } = require('../services/scraper/extractLecture');
const { processItem } = require('../services/scraper/processItem');
const { downloadImage, saveOptimizedImage, imagesDir } = require('../services/imageService');

const SOURCES = { fb: 'fb_post', events: 'fb_event', ig: 'ig_post' };

function parseArgs(argv) {
  const options = { sources: Object.values(SOURCES), limit: 10, since: '14 days' };
  for (const arg of argv) {
    const [flag, ...rest] = arg.split('=');
    const value = rest.join('=');
    if (flag === '--confirm') options.confirm = true;
    else if (flag === '--no-ai') options.noAi = true;
    else if (flag === '--allow-prod') options.allowProd = true;
    else if (flag === '--org' && mongoose.Types.ObjectId.isValid(value)) options.org = value;
    else if (flag === '--limit' && Number(value) > 0) options.limit = Math.floor(Number(value));
    else if (flag === '--since' && value) options.since = value;
    else if (flag === '--source' && value.split(',').every((s) => SOURCES[s])) options.sources = value.split(',').map((s) => SOURCES[s]);
    else throw new Error(`Nepoznata ili neispravna opcija: ${arg}`);
  }
  if (options.noAi && options.confirm) throw new Error('--no-ai ne ide uz --confirm');
  return options;
}

function checkEnvironment({ allowProd, noAi }) {
  const uri = process.env.MONGODB_URI || '';
  if (!uri) throw new Error('MONGODB_URI nije postavljen');
  if (!allowProd && !/\/ders_dev(\?|$)/.test(uri)) {
    throw new Error('Odbijeno: MONGODB_URI nije ders_dev. Za drugu bazu dodaj --allow-prod.');
  }
  if (!process.env.APIFY_TOKEN) throw new Error('APIFY_TOKEN nije postavljen');
  if (!noAi && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY nije postavljen (ili koristi --no-ai)');
  return uri;
}

const oneLine = (s, max = 140) => String(s || '').replace(/\s+/g, ' ').slice(0, max);

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const uri = checkEnvironment(options);

  // Dry-run ne smije ni praviti kolekcije ni indekse
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  console.log(`✅ Baza: ${uri.replace(/\/\/[^@/]+@/, '//****@')} | ${options.confirm ? 'CONFIRM (piše)' : 'DRY-RUN'}`);
  if (options.confirm) {
    await ScrapedLecture.createIndexes(); // unique sourceUrl mora postojati prije upisa
    console.log(`📁 Plakati: ${imagesDir()}`);
  }

  const orgFilter = options.org ? { _id: options.org } : { status: { $nin: ['pending', 'rejected'] } };
  const [orgs, daije] = await Promise.all([
    Organization.find(orgFilter).select('name facebook instagram').lean(),
    Daija.find({ status: { $ne: 'rejected' } }).select('name').lean()
  ]);
  if (!orgs.length) throw new Error('Nema organizacija za dati filter');

  const apify = new ApifyClient({ token: process.env.APIFY_TOKEN });
  const anthropic = options.noAi ? null : new Anthropic();
  const deps = {
    download: downloadImage,
    saveImage: saveOptimizedImage,
    extract: (args) => extractLecture(anthropic, args)
  };
  const stats = { pending: 0, skipped: 0, duplicate: 0, error: 0 };

  for (const source of options.sources) {
    console.log(`\n=== ${source} ===`);
    let result;
    try {
      result = await fetchSource(apify, source, orgs, options);
    } catch (error) {
      console.error(`❌ Apify (${source}): ${error.message}`);
      stats.error++;
      continue;
    }
    result.unusable.forEach(({ org, value }) => console.log(`⚠️  Neupotrebljiv link: ${org.name?.trim()} → "${value}"`));
    console.log(`Skinuto: ${result.rawCount}, upotrebljivo: ${result.items.length}`);

    for (const item of result.items) {
      console.log(`\n• ${item.org?.name?.trim() || '(nepoznata organizacija)'} | ${item.sourceUrl}`);
      if (options.noAi) {
        console.log(`  objavljeno: ${item.postedAt?.toISOString() || '?'} | slika: ${item.imageUrl ? 'da' : 'ne'}`);
        console.log(`  ${oneLine(item.text, 300)}`);
        continue;
      }
      try {
        const out = await processItem(item, { daije, confirm: options.confirm, deps });
        stats[out.status]++;
        console.log(`  → ${out.status}${out.error ? ` (${out.error})` : ''}`);
        if (out.extracted) {
          console.log(`  ${JSON.stringify(out.extracted)}`);
          if (out.extracted.daijaName) console.log(`  daija u bazi: ${out.daija?.name || 'nije pronađena'}`);
        }
      } catch (error) {
        // Pogrešan ključ bi pao na svakoj objavi
        if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw error;
        stats.error++;
        console.error(`  ❌ ${error.message}`);
      }
    }
  }

  if (!options.noAi) console.log(`\nUkupno: ${Object.entries(stats).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (!options.confirm) console.log('ℹ️  Dry-run, ništa nije upisano. Dodaj --confirm za upis.');
  if (stats.error) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
