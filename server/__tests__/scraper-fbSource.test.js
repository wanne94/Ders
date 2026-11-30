const { fetchPages } = require('../services/scraper/fbSource');
const { BlockedError } = require('../services/scraper/fbCollect');

// Svi uzorci su izmišljeni
const at = (iso) => Date.parse(iso) / 1000;
const post = (id, iso, { url = `https://www.facebook.com/aaa/posts/${id}?__cft__=x`, text = `tekst ${id}`, image } = {}) => ({
  post_id: id,
  comet_sections: {
    content: { story: { message: { text }, wwwURL: url, attachments: image ? [{ photo_image: { uri: image, width: 100 } }] : [] } },
    timestamp: { story: { creation_time: at(iso) } }
  }
});
const feed = (...nodes) => ({
  payloads: [{ type: 'graphql', body: nodes.map((node) => JSON.stringify({ label: '$stream$timeline_list_feed_units', data: { node } })).join('\n') }]
});

const orgA = { _id: 'a', name: 'A', facebook: 'facebook.com/aaa' };
const orgB = { _id: 'b', name: 'B', facebook: 'facebook.com/bbb' };
const orgC = { _id: 'c', name: 'C', facebook: 'facebook.com/ccc' };
const options = { since: new Date('2026-11-16T00:00:00Z'), limit: 10, pauseMs: 0 };
const fetchWith = (collect, over = {}) => fetchPages({ orgs: [orgA], collect, ...options, ...over });

test('objava postaje item vezan za organizaciju, s očišćenim linkom', async () => {
  const collect = jest.fn(async () => feed(post('1', '2026-11-28T10:00:00Z', { image: 'https://cdn/x.jpg' })));
  const result = await fetchWith(collect);
  expect(collect).toHaveBeenCalledWith('https://www.facebook.com/aaa');
  expect(result).toEqual({
    items: [{
      source: 'fb_post', sourceUrl: 'https://www.facebook.com/aaa/posts/1', postId: '1', text: 'tekst 1',
      imageUrl: 'https://cdn/x.jpg', postedAt: new Date('2026-11-28T10:00:00Z'), org: orgA
    }],
    unusable: [], failed: [], warnings: [], rawCount: 1
  });
});

test('filtrira po since, sortira od najnovije i reže na limit po stranici', async () => {
  const collect = async (url) => (url.endsWith('aaa')
    ? feed(post('1', '2026-11-20T10:00:00Z'), post('2', '2026-11-01T10:00:00Z'), post('3', '2026-11-29T10:00:00Z'), post('4', '2026-11-25T10:00:00Z'))
    : feed(post('5', '2026-11-28T10:00:00Z')));
  const { items, rawCount, failed } = await fetchWith(collect, { orgs: [orgA, orgB], limit: 2 });
  expect(items.map((i) => i.postId)).toEqual(['3', '4', '5']);
  expect(rawCount).toBe(5);
  expect(failed).toEqual([]);
});

test('objave starije od since nisu greška stranice', async () => {
  const result = await fetchWith(async () => feed(post('1', '2026-01-01T10:00:00Z')));
  expect(result).toMatchObject({ items: [], failed: [], rawCount: 1 });
});

test('objava bez upotrebljivog linka se ne obrađuje i dobija upozorenje', async () => {
  const collect = async () => feed(
    post('1', '2026-11-28T10:00:00Z', { url: null }),
    post('2', '2026-11-27T10:00:00Z', { url: 'https://evil.example/x' }),
    post('3', '2026-11-26T10:00:00Z')
  );
  const { items, warnings } = await fetchWith(collect, { limit: 1 });
  expect(items.map((i) => i.postId)).toEqual(['3']);
  expect(warnings).toHaveLength(2);
  expect(warnings[0]).toContain('A');
  expect(warnings[0]).toContain('1');
});

test('greška ili 0 objava ide u failed, a ostale stranice se nastavljaju', async () => {
  const collect = async (url) => {
    if (url.endsWith('aaa')) throw new Error('timeout');
    if (url.endsWith('bbb')) return feed();
    return feed(post('9', '2026-11-28T10:00:00Z'));
  };
  const { items, failed } = await fetchWith(collect, { orgs: [orgA, orgB, orgC] });
  expect(items.map((i) => i.org)).toEqual([orgC]);
  expect(failed).toEqual([
    { org: orgA, url: 'https://www.facebook.com/aaa', error: 'timeout' },
    { org: orgB, url: 'https://www.facebook.com/bbb', error: '0 objava' }
  ]);
});

test('BlockedError prekida cijelo pokretanje', async () => {
  const collect = jest.fn(async () => { throw new BlockedError('HTTP 429'); });
  await expect(fetchWith(collect, { orgs: [orgA, orgB] })).rejects.toThrow(BlockedError);
  expect(collect).toHaveBeenCalledTimes(1);
});

test('stranice idu jedna po jedna, uz pauzu samo između njih', async () => {
  jest.useFakeTimers();
  try {
    const collect = jest.fn(async () => feed(post('1', '2026-11-28T10:00:00Z')));
    const done = fetchWith(collect, { orgs: [orgA, orgB], pauseMs: undefined });
    await jest.advanceTimersByTimeAsync(0);
    expect(collect).toHaveBeenCalledTimes(1); // bez pauze prije prve
    await jest.advanceTimersByTimeAsync(4999);
    expect(collect).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(collect).toHaveBeenCalledTimes(2);
    await done;
    expect(jest.getTimerCount()).toBe(0); // bez pauze poslije zadnje
  } finally {
    jest.useRealTimers();
  }
});

test('neupotrebljiv link se prijavljuje i ne dohvaća', async () => {
  const bad = { _id: 'x', name: 'X', facebook: 'Divan Tuzla' };
  const collect = jest.fn();
  const result = await fetchWith(collect, { orgs: [bad] });
  expect(result.unusable).toEqual([{ org: bad, value: 'Divan Tuzla' }]);
  expect(collect).not.toHaveBeenCalled();
});

test('objava bez teksta i slike se ne obrađuje, a samo tekst ili samo slika prolaze', async () => {
  const collect = async () => feed(
    post('1', '2026-11-28T10:00:00Z', { text: '' }),
    post('2', '2026-11-27T10:00:00Z', { text: '', image: 'https://cdn/x.jpg' }),
    post('3', '2026-11-26T10:00:00Z')
  );
  const { items, rawCount, warnings } = await fetchWith(collect, { limit: 2 });
  expect(items.map((i) => i.postId)).toEqual(['2', '3']);
  expect(rawCount).toBe(3);
  expect(warnings).toEqual([]);
});
