const { BlockedError, assertNotBlocked, collectBrowser } = require('../services/scraper/fbCollect');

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

const graphqlFeed = (...times) => times.map((time) => JSON.stringify({
  label: '$stream$timeline_list_feed_units',
  data: { node: { post_id: String(time), comet_sections: { content: { story: { wwwURL: `${PAGE}/posts/${time}` } }, t: { creation_time: time } } } }
})).join('\n');

// Lažni browser: samo ono što collectBrowser dira na Playwright stranici
function fakeBrowser({ redirectTo = null, wallAfter = Infinity, graphqlStatus = 200, failBody = false, hangBody = false, feedTimes = null } = {}) {
  const state = { scrolls: 0, closed: false };
  let onResponse;
  const hidden = { first: () => hidden, isVisible: async () => false };
  const page = {
    on: (_, handler) => { onResponse = handler; },
    goto: async () => ({ status: () => 200, url: () => redirectTo || PAGE, text: async () => 'dokument' }),
    url: () => redirectTo || PAGE,
    waitForTimeout: async () => {},
    getByRole: () => hidden,
    locator: (selector) => ({ first: () => ({ isVisible: async () => selector.includes('pass') && state.scrolls >= wallAfter }) }),
    mouse: {
      wheel: async () => {
        state.scrolls++;
        onResponse({
          url: () => 'https://www.facebook.com/api/graphql/',
          status: () => graphqlStatus,
          text: async () => { if (hangBody) return new Promise(() => {}); if (failBody) throw new Error('nema tijela'); return feedTimes ? graphqlFeed(...feedTimes(state.scrolls)) : `odgovor-${state.scrolls}`; }
        });
      }
    }
  };
  return { state, browser: { newContext: async () => ({ newPage: async () => page, close: async () => { state.closed = true; } }) } };
}

describe('collectBrowser', () => {
  test('najviše 4 skrola, snima dokument i GraphQL', async () => {
    const { browser, state } = fakeBrowser();
    const result = await collectBrowser(browser, PAGE);
    expect(result.stoppedBecause).toBe('maxScrolls');
    expect(state.scrolls).toBe(4);
    expect(result.payloads.map((p) => p.body)).toEqual(['dokument', 'odgovor-1', 'odgovor-2', 'odgovor-3', 'odgovor-4']);
    expect(state.closed).toBe(true);
  });

  test('preusmjerenje na /login/ staje odmah, bez skrolanja', async () => {
    const { browser, state } = fakeBrowser({ redirectTo: 'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Fprimjer' });
    const result = await collectBrowser(browser, PAGE);
    expect(result.stoppedBecause).toBe('login');
    expect(state.scrolls).toBe(0);
    expect(state.closed).toBe(true);
  });

  test('staje na login zidu', async () => {
    const { browser, state } = fakeBrowser({ wallAfter: 2 });
    expect((await collectBrowser(browser, PAGE)).stoppedBecause).toBe('wall');
    expect(state.scrolls).toBe(2);
  });

  test('429 na GraphQL odgovoru je blokada, i context se zatvara', async () => {
    const { browser, state } = fakeBrowser({ graphqlStatus: 429 });
    await expect(collectBrowser(browser, PAGE)).rejects.toThrow(BlockedError);
    expect(state.scrolls).toBe(1);
    expect(state.closed).toBe(true);
  });

  test('odgovor koji se nikad ne završi ne blokira pokretanje', async () => {
    const { browser, state } = fakeBrowser({ hangBody: true });
    const result = await collectBrowser(browser, PAGE, { captureTimeoutMs: 10 });
    expect(result.captureErrors).toBe(4);
    expect(state.closed).toBe(true);
  }, 2000);

  test('nesnimljen odgovor se broji', async () => {
    const { browser } = fakeBrowser({ failBody: true });
    expect((await collectBrowser(browser, PAGE)).captureErrors).toBe(4);
  });

  describe('rano zaustavljanje kad su objave već viđene', () => {
    test('staje čim feed sadrži bar 2 poznate objave', async () => {
      const { browser, state } = fakeBrowser({ feedTimes: () => [300, 200, 100] });
      const result = await collectBrowser(browser, PAGE, { knownPostTimes: [100, 200] });
      expect(result.stoppedBecause).toBe('known');
      expect(state.scrolls).toBe(1);
    });

    test('jedna poznata objava nije dovoljna (može biti zakačena)', async () => {
      const { browser, state } = fakeBrowser({ feedTimes: () => [300, 100] });
      const result = await collectBrowser(browser, PAGE, { knownPostTimes: [100, 200] });
      expect(result.stoppedBecause).toBe('maxScrolls');
      expect(state.scrolls).toBe(4);
    });

    test('bez poznatih objava ponašanje je isto kao prije', async () => {
      const { browser, state } = fakeBrowser({ feedTimes: () => [300, 200, 100] });
      const result = await collectBrowser(browser, PAGE, { knownPostTimes: null });
      expect(result.stoppedBecause).toBe('maxScrolls');
      expect(state.scrolls).toBe(4);
    });
  });

  describe('rano zaustavljanje kad su objave prestare', () => {
    test('staje čim feed sadrži bar 2 objave starije od granice', async () => {
      const { browser, state } = fakeBrowser({ feedTimes: () => [300, 120, 100] });
      const result = await collectBrowser(browser, PAGE, { minPostedAt: 150 });
      expect(result.stoppedBecause).toBe('old');
      expect(state.scrolls).toBe(1);
    });

    test('jedna stara objava nije dovoljna (može biti zakačena)', async () => {
      const { browser, state } = fakeBrowser({ feedTimes: () => [300, 200, 100] });
      const result = await collectBrowser(browser, PAGE, { minPostedAt: 150 });
      expect(result.stoppedBecause).toBe('maxScrolls');
      expect(state.scrolls).toBe(4);
    });

    test('bez granice ponašanje je isto kao prije', async () => {
      const { browser } = fakeBrowser({ feedTimes: () => [300, 120, 100] });
      expect((await collectBrowser(browser, PAGE)).stoppedBecause).toBe('maxScrolls');
    });
  });
});
