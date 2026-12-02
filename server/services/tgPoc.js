// Probni dohvat javnih Telegram kanala preko pregleda t.me/s/<kanal> (bez prijave i baze).
const fs = require('fs');
const path = require('path');

const NAME = /^[A-Za-z0-9_]{4,32}$/;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function channelName(value) {
  const name = String(value || '').trim()
    .replace(/^https?:\/\/(www\.)?t\.me\/(s\/)?/i, '')
    .replace(/^@/, '')
    .replace(/\/$/, '');
  return NAME.test(name) ? name : null;
}

const decode = (value) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
  if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? match;
  const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return point <= 0x10ffff ? String.fromCodePoint(point) : match;
});

const plainText = (html) => decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).trim() || null;

function parsePosts(html) {
  // Svaki dio počinje jednom porukom
  return String(html).split(/(?=<div class="tgme_widget_message_wrap)/).flatMap((block) => {
    const id = /data-post="([^"]+\/\d+)"/.exec(block)?.[1];
    // Samo <time class="time"> je vrijeme objave; video ima i <time> s trajanjem
    const time = /<time datetime="([^"]+)" class="time"/.exec(block)?.[1];
    if (!id || !time || /\bservice_message\b/.test(block)) return [];
    // Citat kod odgovora ima klasu js-message_reply_text, pa se ovdje ne hvata
    const text = /<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const image = /tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/.exec(block)?.[1];
    return [{
      id,
      url: `https://t.me/${id}`,
      postedAt: Math.floor(Date.parse(time) / 1000),
      text: text ? plainText(text) : null,
      image: image ? decode(image) : null
    }];
  });
}

const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function runAll({ channels, outDir, fetchFn = fetch, pauseMs = 2000, timeoutMs = 30000 }) {
  fs.mkdirSync(outDir, { recursive: true });
  // Run fajl postoji od početka, da se pad vidi (nema finishedAt)
  const startedAt = new Date().toISOString();
  const file = path.join(outDir, `run-${startedAt.replace(/[:.]/g, '-')}.json`);
  const run = { startedAt, blocked: false, channels: [] };
  writeJson(file, run);

  for (const [index, channel] of channels.entries()) {
    if (index) await sleep(pauseMs);
    let posts = [];
    let error = null;
    try {
      const response = await fetchFn(`https://t.me/s/${channel}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (response.status === 403 || response.status === 429) {
        run.blocked = true;
        run.blockedReason = `${channel}: HTTP ${response.status}`;
        error = `HTTP ${response.status}`;
      } else if (response.status !== 200) {
        error = `HTTP ${response.status}`;
      } else {
        posts = parsePosts(await response.text());
        if (!posts.length) error = '0 objava';
      }
    } catch (caught) {
      error = caught.message;
    }
    run.channels.push({ channel, ok: !error, error, posts });
    writeJson(file, run);
    if (run.blocked) break;
  }

  run.finishedAt = new Date().toISOString();
  writeJson(file, run);
  return { ...run, file };
}

// Historija kanala stranicu po stranicu (?before=<najmanji id>) do objave starije od sinceSec
async function fetchHistory(channel, sinceSec, { fetchFn = fetch, pauseMs = 1500, timeoutMs = 30000, maxPages = 200 } = {}) {
  const posts = new Map();
  let before = null;
  let error = null;
  let blocked = false;
  for (let page = 0; page < maxPages; page++) {
    if (page) await sleep(pauseMs);
    let batch;
    try {
      const response = await fetchFn(`https://t.me/s/${channel}${before ? `?before=${before}` : ''}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (response.status === 403 || response.status === 429) {
        blocked = true;
        error = `HTTP ${response.status}`;
        break;
      }
      if (response.status !== 200) {
        error = `HTTP ${response.status}`;
        break;
      }
      batch = parsePosts(await response.text());
    } catch (caught) {
      error = caught.message;
      break;
    }
    if (!batch.length) break;
    batch.forEach((p) => posts.set(p.id, p));
    const lowest = Math.min(...batch.map((p) => Number(p.id.split('/').pop())));
    // Bez napretka bi petlja ostala na istoj stranici
    if (before !== null && lowest >= before) break;
    before = lowest;
    if (batch.some((p) => p.postedAt < sinceSec) || lowest <= 1) break;
  }
  return { channel, posts: [...posts.values()].filter((p) => p.postedAt >= sinceSec), blocked, error };
}

module.exports = { channelName, parsePosts, runAll, fetchHistory };
