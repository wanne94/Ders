// Uparivanje po vremenu objave: Plugin nema ni link ni ID, a imena slika se razlikuju.
function comparePosts(plugin, browser, toleranceSec = 60) {
  const candidates = [];
  plugin.forEach((p, i) => browser.forEach((b, j) => {
    const diff = Math.abs(p.postedAt - b.postedAt);
    if (diff <= toleranceSec) candidates.push({ diff, i, j });
  }));

  const usedPlugin = new Set();
  const usedBrowser = new Set();
  const both = [];
  for (const { i, j } of candidates.sort((a, b) => a.diff - b.diff)) {
    if (usedPlugin.has(i) || usedBrowser.has(j)) continue;
    usedPlugin.add(i);
    usedBrowser.add(j);
    both.push({ plugin: plugin[i], browser: browser[j] });
  }

  return {
    both,
    pluginOnly: plugin.filter((_, i) => !usedPlugin.has(i)),
    browserOnly: browser.filter((_, j) => !usedBrowser.has(j))
  };
}

module.exports = { comparePosts };
