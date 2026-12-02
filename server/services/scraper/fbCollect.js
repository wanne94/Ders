// Dohvat FB stranice (koriste ga uvoz i probni test). Bez logina i bez izmjene User-Agenta; odgovori se samo čitaju.
const { parseFeed } = require('./fbParseFeed');

const MAX_SCROLLS = 4;
// Jedna poznata ili stara objava može biti zakačena na vrhu, pa staje tek kod dvije
const STOP_AFTER_KNOWN = 2;
const STOP_AFTER_OLD = 2;
const CAPTURE_TIMEOUT_MS = 20000;
const LOGIN_WALL = '[role="dialog"] input[name="pass"]';
const CAPTCHA = 'iframe[src*="captcha"], #captcha';

class BlockedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BlockedError';
  }
}

function assertNotBlocked({ status, url }) {
  if (status === 403 || status === 429) throw new BlockedError(`HTTP ${status}: ${url}`);
  if (/\/(checkpoint|captcha)(\/|\?|$)/.test(new URL(url).pathname)) throw new BlockedError(`Checkpoint ili CAPTCHA: ${url}`);
}

const isLoginRedirect = (url) => /^\/login(\/|\?|$)/.test(new URL(url).pathname);

const isVisible = (locator) => locator.isVisible().catch(() => false);

// knownPostTimes: vremena objava iz prošlog pokretanja; minPostedAt: starije objave nikoga ne zanimaju.
// Kad se vidi dovoljno jednih ili drugih, dalje skrolanje nema smisla.
async function collectBrowser(browser, pageUrl, { captureTimeoutMs = CAPTURE_TIMEOUT_MS, knownPostTimes = null, minPostedAt = null } = {}) {
  const context = await browser.newContext({ locale: 'bs-BA', viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    const payloads = [];
    const pending = [];
    let captureErrors = 0;
    let blocked = null;

    page.on('response', (response) => {
      if (!response.url().includes('/api/graphql')) return;
      try {
        assertNotBlocked({ status: response.status(), url: response.url() });
      } catch (error) {
        blocked = error;
        return;
      }
      // Odgovor koji se nikad ne završi ne smije zaglaviti pokretanje
      let timer;
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), captureTimeoutMs); });
      pending.push(Promise.race([response.text(), timeout]).then(
        (body) => { payloads.push({ type: 'graphql', body }); },
        () => { captureErrors++; }
      ).finally(() => clearTimeout(timer)));
    });

    // Čeka snimanje i provjerava blokadu prije svakog sljedećeg koraka
    const checkpoint = async () => {
      await Promise.all(pending);
      if (blocked) throw blocked;
      assertNotBlocked({ status: 200, url: page.url() });
      if (await isVisible(page.locator(CAPTCHA).first())) throw new BlockedError(`CAPTCHA: ${page.url()}`);
    };

    const response = await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    assertNotBlocked({ status: response.status(), url: response.url() });
    payloads.unshift({ type: 'html', body: await response.text() });
    // FB sa nekih IP adresa (npr. VPS) cijelu stranicu preusmjeri na /login/; skrolanje tu nema smisla
    if (isLoginRedirect(page.url())) return { payloads, stoppedBecause: 'login', captureErrors };
    await page.waitForTimeout(5000);

    let stoppedBecause = 'maxScrolls';
    for (let scrolls = 0; ; scrolls++) {
      await checkpoint();
      // Jedina dozvoljena interakcija osim skrola
      const close = page.getByRole('button', { name: /^(Zatvori|Close)$/i }).first();
      if (await isVisible(close)) {
        await close.click();
        await page.waitForTimeout(1500);
        await checkpoint();
      }
      if (await isVisible(page.locator(LOGIN_WALL).first())) { stoppedBecause = 'wall'; break; }
      if (knownPostTimes?.length || minPostedAt) {
        const { posts } = parseFeed(payloads);
        if (knownPostTimes?.length && posts.filter((p) => knownPostTimes.includes(p.postedAt)).length >= STOP_AFTER_KNOWN) {
          stoppedBecause = 'known';
          break;
        }
        if (minPostedAt && posts.filter((p) => p.postedAt < minPostedAt).length >= STOP_AFTER_OLD) {
          stoppedBecause = 'old';
          break;
        }
      }
      if (scrolls === MAX_SCROLLS) break;
      await page.mouse.wheel(0, 2500);
      await page.waitForTimeout(3000);
    }

    return { payloads, stoppedBecause, captureErrors };
  } finally {
    await context.close();
  }
}

module.exports = { BlockedError, assertNotBlocked, collectBrowser };
