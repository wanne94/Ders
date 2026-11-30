// Page Plugin u HTML-u ima ugrađen JSON niz "timelinePosts" (bez linka i ID-a objave).

// Indeks iza zagrade koja zatvara niz; zagrade unutar stringova se ne broje.
function arrayEnd(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  throw new Error('Plugin: niz timelinePosts nije zatvoren');
}

function parsePlugin(html) {
  const marker = /"timelinePosts"\s*:\s*\[/.exec(html);
  if (!marker) throw new Error('Plugin: nema timelinePosts');
  const start = marker.index + marker[0].length - 1;
  const items = JSON.parse(html.slice(start, arrayEnd(html, start)));
  if (!items.length) throw new Error('Plugin: 0 objava');

  return items.map((item) => {
    const postedAt = Number(item.createdTime);
    if (!Number.isFinite(postedAt) || postedAt <= 0) throw new Error('Plugin: objava bez vremena');
    const message = item.message?.text ?? item.message;
    return { postedAt, text: typeof message === 'string' ? message : '', url: null, postId: null, imageUrl: item.photoURL || null };
  });
}

module.exports = { parsePlugin };
