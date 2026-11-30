const { parsePlugin } = require('../services/fbPoc/parsePlugin');
const { parseFeed } = require('../services/fbPoc/parseFeed');

// Svi uzorci su izmišljeni
const pluginHtml = (posts) => `<html><script>x({"a":1,"timelinePosts":${JSON.stringify(posts)},"b":[2]});</script></html>`;

describe('parsePlugin', () => {
  test('čita vrijeme, a message null daje prazan tekst', () => {
    const [post] = parsePlugin(pluginHtml([{ createdTime: '1000', message: null, photoURL: 'https://img.test/a.jpg' }]));
    expect(post).toEqual({ postedAt: 1000, text: '', url: null, postId: null, imageUrl: 'https://img.test/a.jpg' });
  });

  test.each([
    ['nema timelinePosts', '<html></html>'],
    ['prazan niz', pluginHtml([])],
    ['stavka bez vremena', pluginHtml([{ message: 'x' }])],
    ['odsječen niz', '"timelinePosts":[{"createdTime":"1"']
  ])('baca grešku: %s', (_, html) => {
    expect(() => parsePlugin(html)).toThrow();
  });

  test('zagrade i navodnici u tekstu ne lome parsiranje', () => {
    const message = 'kraj ] i [ "citat" \\ }';
    expect(parsePlugin(pluginHtml([{ createdTime: 5, message }]))[0].text).toBe(message);
  });
});

const node = (id, time, text, extra = {}) => ({
  __typename: 'Story',
  post_id: id,
  comet_sections: {
    content: { story: { message: text ? { text } : null, wwwURL: `https://www.facebook.com/primjer/posts/${id}`, ...extra } },
    timestamp: time ? { story: { creation_time: time } } : {}
  }
});
const documentPayload = (...nodes) => ({
  type: 'html',
  body: `<script type="application/json" data-x>${JSON.stringify({ user: { timeline_list_feed_units: { edges: nodes.map((n) => ({ node: n })) } } })}</script>`
});
const streamLine = (n) => JSON.stringify({ label: 'Q$stream$X_timeline_list_feed_units', data: { node: n } });

describe('parseFeed', () => {
  test('čita ugrađenu i naknadno poslanu objavu', () => {
    const { posts, unparsed } = parseFeed([
      documentPayload(node('1', 100, 'prva')),
      { type: 'graphql', body: streamLine(node('2', 90, 'druga')) }
    ]);
    expect(unparsed).toBe(0);
    expect(posts).toEqual([
      { postedAt: 100, text: 'prva', url: 'https://www.facebook.com/primjer/posts/1', postId: '1', imageUrl: null },
      { postedAt: 90, text: 'druga', url: 'https://www.facebook.com/primjer/posts/2', postId: '2', imageUrl: null }
    ]);
  });

  test('ista objava dvaput se broji jednom', () => {
    const { posts } = parseFeed([documentPayload(node('1', 100, 'a')), { type: 'graphql', body: streamLine(node('1', 100, 'a')) }]);
    expect(posts).toHaveLength(1);
  });

  test('neispravan JSON se broji, a ispravna objava ostaje', () => {
    const { posts, unparsed } = parseFeed([{ type: 'graphql', body: `{pokvareno\n${streamLine(node('1', 100, 'a'))}\n` }]);
    expect(unparsed).toBe(1);
    expect(posts).toHaveLength(1);
  });

  test('podijeljena objava ne daje tekst, link ni vrijeme originala', () => {
    const shared = node('9', null, null, {
      attached_story: { message: { text: 'tuđi' }, wwwURL: 'https://www.facebook.com/tudja/posts/8', creation_time: 1 }
    });
    delete shared.comet_sections.content.story.wwwURL;
    shared.comet_sections.timestamp = { story: { creation_time: 500 } };
    const { posts } = parseFeed([documentPayload(shared)]);
    expect(posts[0]).toMatchObject({ postedAt: 500, text: '', url: null });
  });

  test('objava bez vlastitog vremena se ne vraća nego broji', () => {
    const noTime = node('3', null, 'bez vremena', { attached_story: { creation_time: 1 } });
    expect(parseFeed([documentPayload(noTime)])).toEqual({ posts: [], unparsed: 1 });
  });

  test('promijenjena struktura edge-a ne ruši parser nego se broji', () => {
    expect(parseFeed([documentPayload({ nesto: 'novo' })])).toEqual({ posts: [], unparsed: 1 });
  });

  test('uzima najveću vlastitu sliku', () => {
    const withImage = node('4', 100, 'a');
    withImage.attachments = [{ photo_image: { uri: 'https://img.test/mala.jpg', width: 100 } }, { viewer_image: { uri: 'https://img.test/velika.jpg', width: 900 } }];
    expect(parseFeed([documentPayload(withImage)]).posts[0].imageUrl).toBe('https://img.test/velika.jpg');
  });
});
