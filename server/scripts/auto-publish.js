// Iz rezultata FB i TG dohvata objavljuje jasne najave na produkciju; nejasne idu na /admin/scraped.
//   node server/scripts/auto-publish.js [opcije]
//     --confirm   upis na produkciju (bez ovoga dry-run: Claude se i dalje plaća)
//     --init      označi sve dosadašnje objave kao obrađene i izađi
//     --hours=<n> starost objava (default 720; starije termine odbacuje decide)
//     --past-days=<n> koliko dana unazad termin smije biti (default 7; 0 = samo termini koji nisu počeli)
//     --max=<n>   najviše samostalnih objava po pokretanju (default 10)
// Fajl STOP u folderu stanja zaustavlja upis.
// Env: DERS_ENV_FILE (env fajl), SCRAPER_DATA_DIR (<dir>/fb, /tg, /state), AUTO_PUBLISH_LOCAL=1 (radi na VPS-u, bez SSH)
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
require('dotenv').config({ path: settings(process.env).envFile });
const Anthropic = require('@anthropic-ai/sdk');
const { extractLecture, sarajevoDate } = require('../services/scraper/extractLecture');
const { downloadImage } = require('../services/imageService');
const { newPosts, postKeys, downloadImageFor } = require('../services/autoPublish/posts');
const { run } = require('../services/autoPublish/run');
const { buildScript, MARKER } = require('../services/autoPublish/remote');
const { getPrayerTime } = require('../services/prayerTimes');

function settings(env) {
  const sshTarget = 'root@76.13.133.55';
  const remoteCmd = 'cd /var/www/ders/server && NODE_ENV=production node -';
  const data = env.SCRAPER_DATA_DIR;
  const dataDir = (name, fallback) => (data ? path.join(data, name) : path.join(__dirname, fallback));
  return {
    envFile: env.DERS_ENV_FILE || path.resolve(__dirname, '..', '.env.development'),
    runDirs: { fb: dataDir('fb', 'fb-poc-output'), tg: dataDir('tg', 'tg-poc-output') },
    stateDir: dataDir('state', 'auto-publish-state'),
    transport: env.AUTO_PUBLISH_LOCAL === '1'
      ? ['sh', ['-c', remoteCmd]]
      : ['ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', sshTarget, remoteCmd]]
  };
}

function parseArgs(argv) {
  const options = { hours: 720, max: 10, pastDays: 7 };
  for (const arg of argv) {
    const number = /^--(hours|max)=([1-9]\d*)$/.exec(arg);
    const pastDays = /^--past-days=(\d{1,3})$/.exec(arg);
    if (arg === '--confirm') options.confirm = true;
    else if (arg === '--init') options.init = true;
    else if (number) options[number[1]] = Number(number[2]);
    else if (pastDays) options.pastDays = Number(pastDays[1]);
    else throw new Error(`Nepoznata opcija: ${arg}`);
  }
  return options;
}

// Svi dovršeni runovi, da se propušteni termin objave ne izgubi
function readRuns(folder, field) {
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => /^run-.*\.json$/.test(f)).sort() : [];
  return {
    [field]: files.flatMap((f) => {
      let data;
      try {
        data = JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'));
      } catch (error) {
        // Prekinut dohvat ostavi skraćen fajl; ne smije zaustaviti objavu iz ostalih
        console.warn(`Preskačem oštećen ${path.join(folder, f)}: ${error.message}`);
        return [];
      }
      return data.finishedAt ? data[field] : [];
    })
  };
}

const remote = ([command, args], payload) => new Promise((resolve, reject) => {
  const child = execFile(command, args,
    { timeout: 120000, maxBuffer: 20 * 1024 * 1024 }, (error, stdout, stderr) => {
      const line = stdout.split('\n').find((l) => l.startsWith(MARKER));
      if (error || !line) return reject(new Error(`SSH/produkcija: ${(stderr || error?.message || 'nema odgovora').trim().slice(-300)}`));
      resolve(JSON.parse(line.slice(MARKER.length)));
    });
  child.stdin.end(buildScript(payload));
});

const sarajevoTime = (date) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Sarajevo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
}).format(date);

// Najraniji termin koji se još objavljuje. Isti dan unazad: i termini koji su tog dana već počeli.
function termLimit(now, pastDays) {
  const today = sarajevoDate(now);
  if (!pastDays) return { date: today, time: sarajevoTime(now) };
  const day = new Date(`${today}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - pastDays);
  return { date: day.toISOString().slice(0, 10), time: '00:00' };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { runDirs, stateDir, transport } = settings(process.env);
  const stateFile = path.join(stateDir, 'state.json');
  const runs = { fb: readRuns(runDirs.fb, 'pages'), tg: readRuns(runDirs.tg, 'channels') };
  fs.mkdirSync(stateDir, { recursive: true });
  const seen = new Set(fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).seen : []);
  const saveState = () => fs.writeFileSync(stateFile, JSON.stringify({ seen: [...seen] }));

  if (options.init) {
    postKeys(runs).forEach((key) => seen.add(key));
    saveState();
    console.log(`Označeno obrađenim: ${seen.size}`);
    return;
  }
  if (options.confirm && fs.existsSync(path.join(stateDir, 'STOP'))) throw new Error('Postoji STOP fajl, upis je zaustavljen');
  // Bez početnog stanja bi se objavilo sve što je ikad dohvaćeno
  if (options.confirm && !fs.existsSync(stateFile)) throw new Error('Prvo pokreni --init');

  const now = new Date();
  console.log(`\n=== ${now.toISOString()} ${options.confirm ? 'CONFIRM' : 'DRY-RUN'}`);
  const posts = newPosts({ ...runs, seen, now: now.getTime(), maxAgeHours: options.hours });
  console.log(`Novih objava: ${posts.length}`);
  if (!posts.length) return;

  // Ista granica za termine i za postojeća predavanja, da se i prošli termini porede na duplikate
  const limit = termLimit(now, options.pastDays);
  const snapshot = await remote(transport, { op: 'snapshot', today: limit.date });
  const anthropic = new Anthropic();
  const result = await run({
    posts, snapshot, confirm: options.confirm, maxPublish: options.max,
    now: limit,
    deps: {
      download: (post) => downloadImageFor(post, { download: downloadImage }),
      extract: (args) => extractLecture(anthropic, args),
      prayerTime: (args) => getPrayerTime(args),
      apply: async ({ imageBuffer, daija, org, ...item }) => {
        const out = await remote(transport, {
          ...item, op: 'apply', daijaId: daija?._id, org: org || null, imageBase64: imageBuffer?.toString('base64') || null
        });
        console.log(`  upis: ${out.status}${out.id ? ` ${out.id}` : ''}${out.error ? ` (${out.error})` : ''} ← ${item.post.sourceUrl}`);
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
    console.log(`${item.action.toUpperCase()} | ${e.date || '-'} ${e.time || e.afterPrayer || ''} | ${e.title || '-'} | ${e.daijaName || '-'} | ${item.org?.name?.trim() || e.organizationName || '-'} | ${e.city || item.org?.city || '-'}`);
    if (item.action === 'publish' && !item.daija && e.daijaName) console.log(`    novi predavač bez profila: ${e.daijaName}`);
    if (item.reasons.length) console.log(`    razlog: ${item.reasons.join('; ')}`);
    console.log(`    ${item.post.sourceUrl}`);
  }
  console.log(`Ukupno: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ') || '0'}`);
  if (count.error) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, settings, readRuns, remote, sarajevoTime, termLimit };
