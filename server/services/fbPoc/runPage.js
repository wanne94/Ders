// Jedno pokretanje probnog testa: Playwright po stranici i zapis rezultata.
const fs = require('fs');
const path = require('path');
const { parseFeed } = require('../scraper/fbParseFeed');
const { BlockedError } = require('../scraper/fbCollect');
const { normalizeSourceUrl } = require('../scraper/facebookUrl');

// Auto-objava gleda zadnjih 72h; ostatak je rezerva za zakašnjeli cron
const MAX_AGE_HOURS = 96;

async function runPage(pageUrl, seenPostTimes, deps) {
  const errors = [];
  const warnings = [];
  let posts = [];
  let stoppedBecause = null;
  try {
    const collected = await deps.browser({ knownPostTimes: seenPostTimes, minPostedAt: Math.floor(Date.now() / 1000) - MAX_AGE_HOURS * 3600 });
    stoppedBecause = collected.stoppedBecause;
    const parsed = parseFeed(collected.payloads);
    posts = parsed.posts.map((post) => ({ ...post, url: post.url && normalizeSourceUrl(post.url) }));
    if (stoppedBecause === 'login') errors.push('Facebook preusmjerio na prijavu (login)');
    else if (!posts.length) errors.push('Browser: 0 objava');
    if (parsed.unparsed) warnings.push(`Neparsiranih dijelova: ${parsed.unparsed}`);
    if (collected.captureErrors) warnings.push(`Nesnimljenih odgovora: ${collected.captureErrors}`);
  } catch (error) {
    if (error instanceof BlockedError) throw error;
    errors.push(`Browser: ${error.message}`);
  }

  // Bez nezavisne kontrole ovo je jedini znak rupe; pojedinačne preskočene objave ne otkriva
  if (seenPostTimes?.length && posts.length && posts.every((p) => !seenPostTimes.includes(p.postedAt))) {
    warnings.push(`Nema nijedne objave iz prošlog pokretanja, nešto je možda ispalo: ${pageUrl}`);
  }

  return { page: pageUrl, ok: !errors.length, errors, warnings, stoppedBecause, posts };
}

const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

async function runAll({ pages, outDir, depsFor }) {
  fs.mkdirSync(outDir, { recursive: true });
  const blockedFile = path.join(outDir, 'BLOCKED');
  if (fs.existsSync(blockedFile)) throw new Error(`Postoji oznaka BLOCKED (${blockedFile}). Provjeri uzrok pa je obriši ručno.`);

  const stateFile = path.join(outDir, 'state.json');
  let state = {};
  let stateWarning = null;
  if (fs.existsSync(stateFile)) {
    try {
      state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {};
    } catch (error) {
      stateWarning = `Oštećen state.json, prethodno stanje zanemareno: ${error.message}`;
    }
  }

  // Run fajl postoji od početka, da se pad vidi (nema finishedAt)
  const startedAt = new Date().toISOString();
  const runFile = path.join(outDir, `run-${startedAt.replace(/[:.]/g, '-')}.json`);
  const run = { startedAt, blocked: false, pages: [] };
  writeJson(runFile, run);

  for (const page of pages) {
    try {
      const result = await runPage(page, state[page] || null, depsFor(page));
      if (stateWarning) result.warnings.push(stateWarning);
      run.pages.push(result);
      writeJson(runFile, run);
      // Spaja se sa starim: kad dohvat stane rano, vraća malo objava, a poznate treba zadržati
      if (result.posts.length) state[page] = [...new Set([...result.posts.map((p) => p.postedAt), ...(state[page] || [])])].slice(0, 50);
      writeJson(stateFile, state);
    } catch (error) {
      if (!(error instanceof BlockedError)) throw error;
      run.blocked = true;
      run.blockedReason = `${page}: ${error.message}`;
      fs.writeFileSync(blockedFile, `${new Date().toISOString()} ${run.blockedReason}\n`);
      break;
    }
  }

  run.finishedAt = new Date().toISOString();
  run.durationMs = Date.parse(run.finishedAt) - Date.parse(startedAt);
  writeJson(runFile, run);
  return { ...run, file: runFile };
}

module.exports = { runPage, runAll };
