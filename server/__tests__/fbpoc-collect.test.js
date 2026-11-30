const { BlockedError, assertNotBlocked, fetchPlugin, collectBrowser } = require('../services/fbPoc/collect');

const PAGE = 'https://www.facebook.com/primjer';

describe('assertNotBlocked', () => {
  test.each([
    [{ status: 403, url: PAGE }],
    [{ status: 429, url: PAGE }],
    [{ status: 200, url: 'https://www.facebook.com/checkpoint/123' }],
    [{ status: 200, url: 'https://www.facebook.com/captcha/' }]
  ])('blokada: %j', (response) => {
    expect(() => assertNotBlocked(response)).toThrow(BlockedError);
  });

  test('login polje i riječ captcha u izvornom kodu nisu blokada', () => {
    expect(() => assertNotBlocked({ status: 200, url: PAGE, body: '<input name="pass">captcha' })).not.toThrow();
  });
});

describe('fetchPlugin', () => {
  const reply = (status, body = 'html') => jest.fn(async (url) => ({ status, ok: status < 400, url, text: async () => body }));

  test('šalje enkodiran href i ne postavlja User-Agent', async () => {
    const fetchImpl = reply(200);
    await expect(fetchPlugin(PAGE, fetchImpl)).resolves.toBe('html');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain(`plugins/page.php?href=${encodeURIComponent(PAGE)}&tabs=timeline`);
    expect(Object.keys(init?.headers || {}).map((k) => k.toLowerCase())).not.toContain('user-agent');
  });

  test('500 je obična greška, 429 je blokada', async () => {
    const error = await fetchPlugin(PAGE, reply(500)).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(BlockedError);
    await expect(fetchPlugin(PAGE, reply(429))).rejects.toThrow(BlockedError);
  });
});

// Lažni browser: samo ono što collectBrowser dira na Playwright stranici
function fakeBrowser({ wallAfter = Infinity, graphqlStatus = 200, failBody = false, hangBody = false } = {}) {
  const state = { scrolls: 0, closed: false };
  let onResponse;
  const hidden = { first: () => hidden, isVisible: async () => false };
  const page = {
    on: (_, handler) => { onResponse = handler; },
    goto: async () => ({ status: () => 200, url: () => PAGE, text: async () => 'dokument' }),
    url: () => PAGE,
    waitForTimeout: async () => {},
    getByRole: () => hidden,
    locator: (selector) => ({ first: () => ({ isVisible: async () => selector.includes('pass') && state.scrolls >= wallAfter }) }),
    mouse: {
      wheel: async () => {
        state.scrolls++;
        onResponse({
          url: () => 'https://www.facebook.com/api/graphql/',
          status: () => graphqlStatus,
          text: async () => { if (hangBody) return new Promise(() => {}); if (failBody) throw new Error('nema tijela'); return `odgovor-${state.scrolls}`; }
        });
      }
    }
  };
  return { state, browser: { newContext: async () => ({ newPage: async () => page, close: async () => { state.closed = true; } }) } };
}

describe('collectBrowser', () => {
  test('najviše 4 skrola, snima dokument i GraphQL', async () => {
    const { browser, state } = fakeBrowser();
    const result = await collectBrowser(browser, PAGE, () => false);
    expect(result.stoppedBecause).toBe('maxScrolls');
    expect(state.scrolls).toBe(4);
    expect(result.payloads.map((p) => p.body)).toEqual(['dokument', 'odgovor-1', 'odgovor-2', 'odgovor-3', 'odgovor-4']);
    expect(state.closed).toBe(true);
  });

  test('staje kad je sve nađeno', async () => {
    const { browser, state } = fakeBrowser();
    const result = await collectBrowser(browser, PAGE, (payloads) => payloads.length >= 2);
    expect(result.stoppedBecause).toBe('found');
    expect(state.scrolls).toBe(1);
  });

  test('staje na login zidu', async () => {
    const { browser, state } = fakeBrowser({ wallAfter: 2 });
    expect((await collectBrowser(browser, PAGE, () => false)).stoppedBecause).toBe('wall');
    expect(state.scrolls).toBe(2);
  });

  test('429 na GraphQL odgovoru je blokada, i context se zatvara', async () => {
    const { browser, state } = fakeBrowser({ graphqlStatus: 429 });
    await expect(collectBrowser(browser, PAGE, () => false)).rejects.toThrow(BlockedError);
    expect(state.scrolls).toBe(1);
    expect(state.closed).toBe(true);
  });

  test('odgovor koji se nikad ne završi ne blokira pokretanje', async () => {
    const { browser, state } = fakeBrowser({ hangBody: true });
    const result = await collectBrowser(browser, PAGE, () => false, { captureTimeoutMs: 10 });
    expect(result.captureErrors).toBe(4);
    expect(state.closed).toBe(true);
  }, 2000);

  test('nesnimljen odgovor se broji', async () => {
    const { browser } = fakeBrowser({ failBody: true });
    expect((await collectBrowser(browser, PAGE, () => false)).captureErrors).toBe(4);
  });
});
