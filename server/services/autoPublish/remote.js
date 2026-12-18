// Izvršava se NA PRODUKCIJI: šalje se preko SSH na `node -` iz foldera server/, bez deploya.
// Koristi samo ono što je tamo već objavljeno. Ništa ne briše i ne mijenja postojeća predavanja.
async function remoteMain(payload) {
  const path = require('path');
  const load = (m) => require(path.resolve(m));
  const dep = (m) => require(require.resolve(m, { paths: [process.cwd()] }));
  dep('dotenv').config({ path: '.env.production' });
  const mongoose = dep('mongoose');
  const Lecture = load('models/Lecture');
  const Daija = load('models/Daija');
  const Organization = load('models/Organization');
  const ScrapedLecture = load('models/ScrapedLecture');
  const day = (d) => d.toISOString().slice(0, 10);

  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
  try {
    if (payload.op === 'snapshot') {
      const [lectures, allDaije, orgs, scraped, places] = await Promise.all([
        Lecture.find({ date: { $gte: new Date(`${payload.today}T00:00:00.000Z`) } })
          .select('title date daija daijaIds daijaName organization organizationId city time prayer').lean(),
        // Dijeli se ispod, u JS-u: objavljeni model možda još nema polje `blocked`
        Daija.find().select('name status blocked').lean(),
        Organization.find({ status: { $nin: ['pending', 'rejected'] } }).select('name city address facebook').lean(),
        ScrapedLecture.find().select('sourceUrl status extracted organizationId matchedDaijaId').lean(),
        // Sva predavanja, i prošla: za dopunu grada po adresi
        Lecture.find({ address: { $nin: [null, ''] }, city: { $nin: [null, ''] } }).select('address city -_id').lean()
      ]);
      // Kandidati na čekanju sprječavaju da ista najava s drugog izvora ponovo uđe
      const waiting = scraped.filter((s) => s.status === 'pending' && s.extracted?.date).map((s) => ({
        title: s.extracted.title, date: s.extracted.date, city: s.extracted.city,
        organization: s.extracted.organizationName, organizationId: s.organizationId, daija: s.matchedDaijaId,
        daijaName: s.extracted.daijaName, time: s.extracted.time, afterPrayer: s.extracted.afterPrayer
      }));
      const pick = (keep) => allDaije.filter(keep).map(({ _id, name }) => ({ _id, name }));
      const daije = pick((d) => !d.blocked && d.status !== 'rejected');
      const rejectedDaije = pick((d) => !d.blocked && d.status === 'rejected');
      const blockedDaije = pick((d) => d.blocked);
      return {
        lectures: [...lectures.map((l) => ({ ...l, date: day(l.date) })), ...waiting],
        daije, rejectedDaije, blockedDaije, orgs, places, sourceUrls: scraped.map((s) => s.sourceUrl)
      };
    }

    const { buildLecture, applyPrayerTime } = load('services/lectureService');
    const { saveOptimizedImage } = load('services/imageService');
    const { action, reasons, post, imageBase64, extracted: e, daijaId, org } = payload;
    if (await ScrapedLecture.exists({ sourceUrl: post.sourceUrl })) return { status: 'exists' };
    const date = new Date(`${e.date}T00:00:00.000Z`);
    const city = e.city || org?.city || '';
    // Opšti naslov se ne poredi samo po gradu; za njega je odlučio decide
    if (action === 'publish' && e.title && !/^(predavanje|ders|seminar)$/i.test(e.title)) {
      const sameDay = await Lecture.find({ date, city }).select('title').lean();
      if (sameDay.some((l) => (l.title || '').toLowerCase() === e.title.toLowerCase())) return { status: 'exists' };
    }

    const image = imageBase64 ? (await saveOptimizedImage(Buffer.from(imageBase64, 'base64'))).path : undefined;
    const notes = [reasons.length ? `ČEKA PREGLED: ${reasons.join('; ')}.` : '', e.notes].filter(Boolean).join(' ');
    // Zapis nastaje prvi: unique sourceUrl sprječava dvostruku objavu
    const record = await ScrapedLecture.create({
      source: 'fb_post', sourceUrl: post.sourceUrl, organizationId: org?._id, rawText: post.text,
      rawImageUrl: post.imageUrl || undefined, image, postedAt: new Date(post.postedAt * 1000),
      extracted: { ...e, city, notes }, matchedDaijaId: daijaId || undefined, status: 'pending'
    });
    if (action !== 'publish') return { status: 'review', id: String(record._id) };

    try {
      const lecture = buildLecture({
        title: e.title, image, daija: daijaId, daijaName: e.daijaName, organization: (org?.name || e.organizationName || '').trim(),
        organizationId: org?._id, address: e.address || org?.address || '', city, time: e.time
      }, date);
      await applyPrayerTime(lecture, e.afterPrayer);
      await lecture.save();
      await ScrapedLecture.updateOne({ _id: record._id }, { status: 'approved', lectureId: lecture._id });
      return { status: 'published', id: String(lecture._id) };
    } catch (error) {
      await ScrapedLecture.updateOne({ _id: record._id }, { error: error.message });
      return { status: 'review', id: String(record._id), error: error.message };
    }
  } finally {
    await mongoose.disconnect();
  }
}

const MARKER = '@@DERS@@';

// Podaci iz objava idu kao JSON literal, nikad kroz shell
const buildScript = (payload) => `(${remoteMain.toString()})(${JSON.stringify(payload)})
  .then((r) => process.stdout.write('\\n${MARKER}' + JSON.stringify(r) + '\\n'))
  .catch((e) => { console.error(e.message); process.exitCode = 1; });
`;

module.exports = { buildScript, MARKER };
