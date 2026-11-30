// Obrada jedne normalizovane objave: dedup → slika → Claude → mapiranje daije → staging.
const ScrapedLecture = require('../../models/ScrapedLecture');
const { classify } = require('./extractLecture');
const { matchDaija } = require('./matchDaija');

async function processItem(item, { daije, confirm, deps }) {
  // Prije skidanja i Claude poziva, da se ne plaća ponovo za viđene objave
  const keys = [{ sourceUrl: item.sourceUrl }];
  if (item.postId) keys.push({ postId: item.postId });
  if (await ScrapedLecture.exists({ $or: keys })) return { status: 'duplicate' };

  let imageBuffer = null;
  let error;
  if (item.imageUrl) {
    try {
      imageBuffer = await deps.download(item.imageUrl);
    } catch (e) {
      error = `Slika nije preuzeta: ${e.message}`;
    }
  }

  const extracted = await deps.extract({
    item,
    orgName: item.org?.name?.trim(),
    daijaNames: daije.map((d) => d.name),
    imageBuffer
  });
  const status = classify(extracted);
  const daija = matchDaija(extracted.daijaName, daije);
  const result = { status, extracted, daija, error };

  // Preskakanje bez plakata nije pouzdano, pa se ne pamti i pokušava se ponovo
  if (!confirm || (status === 'skipped' && error)) return result;

  let image;
  if (status === 'pending' && imageBuffer) {
    try {
      image = (await deps.saveImage(imageBuffer)).path;
    } catch (e) {
      result.error = `Slika nije spremljena: ${e.message}`;
    }
  }

  try {
    await ScrapedLecture.create({
      source: item.source,
      sourceUrl: item.sourceUrl,
      postId: item.postId || undefined,
      organizationId: item.org?._id,
      rawText: item.text,
      rawImageUrl: item.imageUrl || undefined,
      image,
      postedAt: item.postedAt || undefined,
      extracted,
      matchedDaijaId: daija?._id,
      status,
      error: result.error
    });
  } catch (e) {
    if (e.code === 11000) return { ...result, status: 'duplicate' };
    throw e;
  }
  return result;
}

module.exports = { processItem };
