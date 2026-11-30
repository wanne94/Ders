// Jedno pokretanje probnog testa: oba izvora po stranici, poređenje i zapis rezultata.
const fs = require('fs');
const path = require('path');
const { parsePlugin } = require('./parsePlugin');
const { parseFeed } = require('./parseFeed');
const { comparePosts } = require('./compare');
const { BlockedError } = require('./collect');
const { normalizeSourceUrl } = require('../scraper/apifySource');

const PLUGIN_SIZE = 5;

async function runPage(pageUrl, seenPluginTimes, deps) {
  const errors = [];
  const warnings = [];
  const fail = (label, error) => {
    if (error instanceof BlockedError) throw error;
    errors.push(`${label}: ${error.message}`);
  };

  let pluginPosts = [];
  try {
    pluginPosts = parsePlugin(await deps.plugin());
  } catch (error) {
    fail('Plugin', error);
  }
  const noControl = !pluginPosts.length;

  let browserPosts = [];
  let stoppedBecause = null;
  try {
    const isDone = (payloads) => !noControl && !comparePosts(pluginPosts, parseFeed(payloads).posts).pluginOnly.length;
    const collected = await deps.browser(isDone);
    stoppedBecause = collected.stoppedBecause;
    const { posts, unparsed } = parseFeed(collected.payloads);
    browserPosts = posts.map((post) => ({ ...post, url: post.url && normalizeSourceUrl(post.url, 'facebook') }));
    if (!posts.length) errors.push('Browser: 0 objava');
    if (unparsed) warnings.push(`Neparsiranih dijelova: ${unparsed}`);
    if (collected.captureErrors) warnings.push(`Nesnimljenih odgovora: ${collected.captureErrors}`);
  } catch (error) {
    fail('Browser', error);
  }

  const comparison = comparePosts(pluginPosts, browserPosts);
  if (comparison.pluginOnly.length) {
    warnings.push(`samo-plugin: ${comparison.pluginOnly.length} objava browser nije dobio, provjeri ${pageUrl}`);
  }
  if (seenPluginTimes?.length && pluginPosts.length >= PLUGIN_SIZE && pluginPosts.every((p) => !seenPluginTimes.includes(p.postedAt))) {
    warnings.push(`Sve objave iz Plugina su nove, nešto je možda ispalo: ${pageUrl}`);
  }

  return { page: pageUrl, ok: !errors.length, noControl, errors, warnings, stoppedBecause, comparison, browserPosts, pluginPosts };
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
      if (!result.noControl) state[page] = result.pluginPosts.map((p) => p.postedAt);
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
