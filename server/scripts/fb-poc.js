// Probni test vlastitog FB scrapera (bez baze). Vidi docs/scraper/PROBNI-TEST.md.
//   node server/scripts/fb-poc.js <url> <url> <url> [--out=<dir>]
const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');
const { runAll } = require('../services/fbPoc/runPage');
const { fetchPlugin, collectBrowser } = require('../services/fbPoc/collect');
const { normalizeSourceUrl } = require('../services/scraper/apifySource');

function parseArgs(argv) {
  let outDir = path.join(__dirname, 'fb-poc-output');
  const pages = [];
  for (const arg of argv) {
    if (arg.startsWith('--out=')) outDir = path.resolve(arg.slice('--out='.length));
    else {
      const url = normalizeSourceUrl(arg, 'facebook');
      if (!url) throw new Error(`Neispravan FB link ili opcija: ${arg}`);
      pages.push(url);
    }
  }
  if (!pages.length) throw new Error('Upotreba: node server/scripts/fb-poc.js <url> <url> <url> [--out=<dir>]');
  return { pages, outDir };
}

const readProc = (pid, file) => {
  try { return fs.readFileSync(`/proc/${pid}/${file}`, 'utf8'); } catch { return ''; }
};

// Zbir PSS memorije svih potprocesa (Chromium); uzorkovano, pa je donja granica
function childPssMb() {
  const parents = new Map();
  for (const pid of fs.readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    const ppid = /\) \S (\d+)/.exec(readProc(pid, 'stat'))?.[1];
    if (ppid) parents.set(pid, ppid);
  }
  const isChild = (pid) => {
    for (let p = parents.get(pid); p; p = parents.get(p)) if (p === String(process.pid)) return true;
    return false;
  };
  const kb = [...parents.keys()].filter(isChild)
    .reduce((sum, pid) => sum + Number(/^Pss:\s+(\d+)/m.exec(readProc(pid, 'smaps_rollup'))?.[1] || 0), 0);
  return Math.round(kb / 1024);
}

async function main() {
  const { pages, outDir } = parseArgs(process.argv.slice(2));
  let browser = null;
  let peakRamMb = 0;
  const sampler = setInterval(() => { peakRamMb = Math.max(peakRamMb, childPssMb()); }, 500);

  try {
    const run = await runAll({
      pages,
      outDir,
      depsFor: (page) => ({
        plugin: () => fetchPlugin(page),
        browser: async (isDone) => {
          browser = browser || await chromium.launch({ headless: true });
          return collectBrowser(browser, page, isDone);
        }
      })
    });

    const { file, ...data } = run;
    fs.writeFileSync(file, JSON.stringify({ ...data, peakRamMb }, null, 2));

    const lines = run.pages.map((r) => [
      run.startedAt, r.ok ? 'OK' : 'GREŠKA', r.page,
      `plugin ${r.pluginPosts.length}`, `browser ${r.browserPosts.length}`,
      `samo-plugin ${r.comparison.pluginOnly.length}`, r.stoppedBecause || '-',
      [...r.errors, ...r.warnings].join('; ')
    ].join(' | '));
    if (run.blocked) lines.push(`${run.startedAt} | BLOKADA | ${run.blockedReason}`);
    fs.appendFileSync(path.join(outDir, 'summary.log'), `${lines.join('\n')}\n`);
    console.log(lines.join('\n'));
    console.log(`Trajanje ${Math.round(run.durationMs / 1000)} s, vršni RAM Chromiuma ${peakRamMb} MB\n${file}`);

    if (run.blocked || run.pages.some((r) => !r.ok)) process.exitCode = 1;
  } finally {
    clearInterval(sampler);
    await browser?.close();
  }
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
});
