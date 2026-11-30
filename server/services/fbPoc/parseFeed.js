// Objave iz ugrađenog JSON-a stranice i snimljenih GraphQL odgovora. Čita samo feed putanje.

// Podijeljena objava, preporuke i komentari nose tuđe vrijeme, tekst i slike
const FOREIGN = ['attached_story', 'recommended', 'feedback'];

const isObject = (value) => value !== null && typeof value === 'object';

function* walk(value, skip = []) {
  if (!isObject(value)) return;
  if (!Array.isArray(value)) yield value;
  for (const [key, child] of Object.entries(value)) {
    if (!skip.includes(key)) yield* walk(child, skip);
  }
}

function chunksOf({ type, body }) {
  if (type === 'graphql') return body.split('\n').filter((line) => line.trim());
  return [...body.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

function* feedNodes(data) {
  for (const object of walk(data)) {
    const edges = object.timeline_list_feed_units?.edges;
    if (Array.isArray(edges)) for (const edge of edges) yield edge?.node;
    const label = String(object.label || '');
    if (label.includes('$stream$') && label.endsWith('timeline_list_feed_units')) yield object.data?.node;
  }
}

function toPost(node) {
  if (!node?.post_id) return null;
  let postedAt = null;
  let image = null;
  for (const object of walk(node, FOREIGN)) {
    const time = object.creation_time ?? object.publish_time;
    if (!postedAt && Number.isInteger(time)) postedAt = time;
    for (const key of ['viewer_image', 'photo_image', 'thumbnailImage']) {
      const candidate = object[key];
      if (candidate?.uri && (!image || (candidate.width || 0) > (image.width || 0))) image = candidate;
    }
  }
  if (!postedAt) return null;
  const story = node.comet_sections?.content?.story;
  return {
    postedAt,
    text: story?.message?.text || '',
    url: story?.wwwURL || null,
    postId: String(node.post_id),
    imageUrl: image?.uri || null
  };
}

function parseFeed(payloads) {
  const byId = new Map();
  let unparsed = 0;
  for (const payload of payloads) {
    for (const chunk of chunksOf(payload)) {
      let data;
      try {
        data = JSON.parse(chunk);
      } catch {
        unparsed++;
        continue;
      }
      for (const node of feedNodes(data)) {
        const post = toPost(node);
        if (!post) unparsed++;
        else if (!byId.has(post.postId)) byId.set(post.postId, post);
      }
    }
  }
  return { posts: [...byId.values()], unparsed };
}

module.exports = { parseFeed };
