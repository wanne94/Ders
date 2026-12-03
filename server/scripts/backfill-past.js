// Uvoz prošlih predavanja: Telegram historija + FB objave iz lokalnih run fajlova.
//   node server/scripts/backfill-past.js --from=2026-10-01 [--confirm] [--limit=<n>] [--max=<n>] <kanal>...
//     --confirm  upis na produkciju (bez ovoga dry-run: Claude se i dalje plaća)
//     --limit=n  obradi najviše n objava (uzorak)
//     --skip=n   preskoči prvih n (najstarijih) objava, za dijeljenje posla na dijelove
//     --max=n    najviše samostalnih objava (default 300)
// Vlastito stanje: auto-publish-state/backfill-state.json (state.json se ne dira). STOP fajl važi i ovdje.
// Pokretati pod istim lockom kao cron: flock -n /tmp/ders-auto-publish.lock node server/scripts/backfill-past.js ...
const fs = require('fs');
const path = require('path');
const { settings, readRuns, remote } = require('./auto-publish');
const Anthropic = require('@anthropic-ai/sdk');
const { extractLecture, sarajevoDate } = require('../services/scraper/extractLecture');
const { downloadImage } = require('../services/imageService');
const { newPosts, downloadImageFor } = require('../services/autoPublish/posts');
const { run } = require('../services/autoPublish/run');
const { channelName, fetchHistory } = require('../services/tgPoc');

function parseArgs(argv) {
  const options = { max: 300, channels: [] };
  for (const arg of argv) {
    const number = /^--(limit|skip|max)=([1-9]\d*)$/.exec(arg);
    const from = /^--from=(\d{4}-\d{2}-\d{2})$/.exec(arg);
    if (arg === '--confirm') options.confirm = true;
    else if (from) options.from = from[1];
    else if (number) options[number[1]] = Number(number[2]);
    else if (arg.startsWith('--')) throw new Error(`Nepoznata opcija: ${arg}`);
    else {
      const name = channelName(arg);
      if (!name) throw new Error(`Neispravan Telegram kanal: ${arg}`);
      options.channels.push(name);
    }
  }
  if (!options.from || Number.isNaN(Date.parse(options.from))) throw new Error('Obavezno --from=YYYY-MM-DD');
  return options;
}

async function backfill({ options, runDirs, stateDir, transport, deps = {}, log = console.log, nowMs = Date.now() }) {
  const stateFile = path.join(stateDir, 'backfill-state.json');
  fs.mkdirSync(stateDir, { recursive: true });
  if (options.confirm && fs.existsSync(path.join(stateDir, 'STOP'))) throw new Error('Postoji STOP fajl, upis je zaustavljen');
  const seen = new Set(fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).seen : []);
  const saveState = () => fs.writeFileSync(stateFile, JSON.stringify({ seen: [...seen] }));

  const sinceSec = Date.parse(`${options.from}T00:00:00Z`) / 1000;
  const channels = [];
  for (const channel of options.channels) {
    const result = await (deps.fetchHistory || fetchHistory)(channel, sinceSec);
    log(`TG ${channel}: ${result.posts.length} objava${result.error ? ` (${result.error})` : ''}`);
    channels.push(result);
    if (result.blocked) {
      log('Telegram je blokirao dohvat, nastavljam s onim što je stiglo');
      break;
    }
  }
  const runs = { fb: readRuns(runDirs.fb, 'pages'), tg: { channels } };
  const maxAgeHours = Math.ceil((nowMs / 1000 - sinceSec) / 3600);
  let posts = newPosts({ ...runs, seen, now: nowMs, maxAgeHours });
  const total = posts.length;
  if (options.skip) posts = posts.slice(options.skip);
  if (options.limit) posts = posts.slice(0, options.limit);
  log(`\n=== ${new Date(nowMs).toISOString()} BACKFILL ${options.confirm ? 'CONFIRM' : 'DRY-RUN'} od ${options.from}`);
  log(`Neobrađenih objava: ${total}, obrađujem: ${posts.length}`);
  if (!posts.length) return { items: [], count: {} };

  const snapshot = await (deps.remote || remote)(transport, { op: 'snapshot', today: options.from });
  const extract = deps.extract || ((args) => extractLecture(new Anthropic(), args));
  const result = await run({
    posts, snapshot, confirm: options.confirm, maxPublish: options.max, relaxed: true,
    // `now` je donja granica perioda, `before` gornja: današnje i buduće termine radi redovni cron
    before: sarajevoDate(new Date(nowMs)),
    now: { date: options.from, time: '00:00' },
    deps: {
      // Stari Telegram linkovi slika isteknu, pa se svježi traži na stranici oko te objave
      download: (post) => downloadImageFor(post, {
        download: deps.download || downloadImage,
        fetchFn: (url, opts) => fetch(`${url}?before=${Number(post.key.split('/').pop()) + 1}`, opts)
      }),
      extract,
      apply: async ({ imageBuffer, daija, org, ...item }) => {
        const out = await (deps.remote || remote)(transport, {
          ...item, op: 'apply', daijaId: daija?._id, org: org || null, imageBase64: imageBuffer?.toString('base64') || null
        });
        log(`  upis: ${out.status}${out.id ? ` ${out.id}` : ''}${out.error ? ` (${out.error})` : ''} ← ${item.post.sourceUrl}`);
        // Odmah zabilježeno, da pad usred posla ne ponavlja plaćene pozive
        seen.add(item.post.key);
        saveState();
        return out;
      }
    }
  });
  result.done.forEach((key) => seen.add(key));
  if (options.confirm) saveState();

  const count = {};
  for (const item of result.items) {
    count[item.action] = (count[item.action] || 0) + 1;
    if (item.action === 'skip') continue;
    const e = item.extracted || {};
    log(`${item.action.toUpperCase()} | ${e.date || '-'} ${e.time || e.afterPrayer || ''} | ${e.title || '-'} | ${e.daijaName || '-'} | ${item.org?.name?.trim() || e.organizationName || '-'} | ${e.city || item.org?.city || '-'}`);
    if (item.reasons.length) log(`    razlog: ${item.reasons.join('; ')}`);
    log(`    ${item.post.sourceUrl}`);
  }
  log(`Ukupno: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ') || '0'}`);
  return { ...result, count };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { runDirs, stateDir, transport } = settings(process.env);
  const { count } = await backfill({ options, runDirs, stateDir, transport });
  if (count.error) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, backfill };
