// Uvoz daija i udruženja sa hajnaders.ba. Iz root-a ili server/:
//   node server/scripts/import-hajnaders.js --out=<plan.json>
//       dry-run: snima plan, ne piše u bazu i ne skida slike
//   node server/scripts/import-hajnaders.js --plan=<plan.json> --confirm
//       izvršava taj plan i snima <plan.json>.result.json (trag za poništavanje)
//   --allow-prod  dozvoli bazu koja nije ders_dev (uz NODE_ENV=production)
const fs = require('fs');
const path = require('path');

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('dotenv').config({ path: path.resolve(__dirname, '..', `.env.${process.env.NODE_ENV}`) });

const mongoose = require('mongoose');
const axios = require('axios');
const Organization = require('../models/Organization');
const Daija = require('../models/Daija');
const { buildPlan, applyPlan } = require('../services/importHajnaders');
const { downloadImage, saveOptimizedImage, imagesDir } = require('../services/imageService');

const SOURCE = 'https://hajnaders.ba';

function parseArgs(argv) {
  const options = {};
  for (const arg of argv) {
    const [flag, ...rest] = arg.split('=');
    const value = rest.join('=');
    if (flag === '--confirm') options.confirm = true;
    else if (flag === '--allow-prod') options.allowProd = true;
    else if (flag === '--out' && value) options.out = value;
    else if (flag === '--plan' && value) options.plan = value;
    else throw new Error(`Nepoznata ili neispravna opcija: ${arg}`);
  }
  if (Boolean(options.out) === Boolean(options.plan)) {
    throw new Error('Obavezna je tačno jedna opcija: --out=<plan.json> (dry-run) ili --plan=<plan.json> --confirm');
  }
  if (Boolean(options.plan) !== Boolean(options.confirm)) throw new Error('--plan i --confirm idu zajedno');
  return options;
}

function checkEnvironment({ allowProd }) {
  const uri = process.env.MONGODB_URI || '';
  if (!uri) throw new Error('MONGODB_URI nije postavljen');
  if (!allowProd && !/\/ders_dev(\?|$)/.test(uri)) {
    throw new Error('Odbijeno: MONGODB_URI nije ders_dev. Za drugu bazu dodaj --allow-prod.');
  }
  return uri;
}

async function fetchList(name) {
  const { data } = await axios.get(`${SOURCE}/api/${name}`, { timeout: 30000 });
  if (!Array.isArray(data) || !data.length) throw new Error(`${name}: očekivan neprazan niz`);
  return data;
}

const fetchImage = async (key) => saveOptimizedImage(await downloadImage(encodeURI(`${SOURCE}/slike/${key}`)));

function printPlan({ create, update, skipped }) {
  for (const [title, items] of [['NOVO', create], ['DOPUNA', update]]) {
    console.log(`\n=== ${title} (${items.length}) ===`);
    for (const item of items) {
      console.log(`• [${item.kind}] ${item.name}${item.imageKey ? ' | slika: da' : ' | slika: ne'}`);
      for (const warning of item.warnings || []) console.log(`    ⚠️  ${warning}`);
      for (const [field, value] of Object.entries(item.data)) if (value) console.log(`    ${field}: ${value}`);
    }
  }
  console.log(`\n=== PRESKOČENO (${skipped.length}) ===`);
  skipped.forEach((s) => console.log(`• [${s.kind}] ${s.name || '(bez imena)'}: ${s.reason}`));
}

async function dryRun(out) {
  const [daije, organizations] = await Promise.all([fetchList('daije'), fetchList('organizatori')]);
  // Svi statusi, da se pending i rejected zapisi ne dupliraju
  const [ourDaije, ourOrgs] = await Promise.all([Daija.find().lean(), Organization.find().lean()]);
  const plan = buildPlan({ daije, organizations }, { daije: ourDaije, organizations: ourOrgs });
  printPlan(plan);
  fs.writeFileSync(out, JSON.stringify(plan, null, 2));
  console.log(`\nℹ️  Dry-run, ništa nije upisano. Plan: ${out}`);
}

async function confirm(planPath) {
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  console.log(`📁 Slike: ${imagesDir()}`);
  let resultPath = `${planPath}.result.json`;
  if (fs.existsSync(resultPath)) resultPath = `${planPath}.result-${Date.now()}.json`;

  // Trag se snima nakon svake stavke, da ostane i kad se proces prekine (npr. pukne SSH)
  const save = (result) => fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
  save({ created: [], updated: [], errors: [] }); // pada prije ijednog upisa ako se trag ne može snimiti
  const result = await applyPlan(plan, { fetchImage, onProgress: save });

  result.errors.forEach((e) => console.error(`❌ [${e.kind}] ${e.name}: ${e.message}`));
  console.log(`\nUkupno: created ${result.created.length}, updated ${result.updated.length}, errors ${result.errors.length}`);
  console.log(`Izvještaj: ${resultPath}`);
  if (result.errors.length) process.exitCode = 1;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const uri = checkEnvironment(options);

  // Dry-run ne smije ni praviti kolekcije ni indekse
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  console.log(`✅ Baza: ${uri.replace(/\/\/[^@/]+@/, '//****@')} | ${options.confirm ? 'CONFIRM (piše)' : 'DRY-RUN'}`);
  await (options.confirm ? confirm(options.plan) : dryRun(options.out));
}

main()
  .catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
