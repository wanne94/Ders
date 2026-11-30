const { comparePosts } = require('../services/fbPoc/compare');

const posts = (...times) => times.map((postedAt) => ({ postedAt }));
const times = (list) => list.map((p) => p.postedAt);

test('razlika 60 s se uparuje, 61 s ne', () => {
  expect(comparePosts(posts(1000), posts(1060)).both).toHaveLength(1);
  const far = comparePosts(posts(1000), posts(1061));
  expect(far.both).toHaveLength(0);
  expect(times(far.pluginOnly)).toEqual([1000]);
  expect(times(far.browserOnly)).toEqual([1061]);
});

test('svaka objava se uparuje najviše jednom, i to s najbližom', () => {
  const result = comparePosts(posts(1000, 1030), posts(1030));
  expect(result.both).toEqual([{ plugin: { postedAt: 1030 }, browser: { postedAt: 1030 } }]);
  expect(times(result.pluginOnly)).toEqual([1000]);
  expect(result.browserOnly).toEqual([]);
});

test('prazan browser: sve je samo u pluginu', () => {
  expect(times(comparePosts(posts(1, 500), []).pluginOnly)).toEqual([1, 500]);
});
