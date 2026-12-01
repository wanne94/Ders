// Jednokratno: predavanjima bez daije dopisuje ime predavača iz scrapera.
// Mijenja samo Lecture.daijaName i samo gdje nema ni daija ni daijaName; ponovno pokretanje je bezopasno.
// Pokretanje (iz server/):
//   NODE_ENV=development node scripts/backfill-daija-name.js
//   NODE_ENV=production  node scripts/backfill-daija-name.js   (tek nakon backupa)
const path = require('path');
const Lecture = require('../models/Lecture');
const ScrapedLecture = require('../models/ScrapedLecture');

// Vraća broj dopunjenih predavanja
async function backfillDaijaName() {
  const candidates = await ScrapedLecture.find({ lectureId: { $ne: null } })
    .select('lectureId extracted.daijaName').lean();
  let updated = 0;
  for (const { lectureId, extracted } of candidates) {
    const daijaName = String(extracted?.daijaName || '').trim();
    if (!daijaName) continue;
    const result = await Lecture.updateOne(
      { _id: lectureId, daija: null, daijaName: { $in: [null, ''] } },
      { daijaName },
      { timestamps: false }
    );
    updated += result.modifiedCount;
  }
  return updated;
}

async function main() {
  const mongoose = require('mongoose');
  const envFile = `.env.${process.env.NODE_ENV || 'development'}`;
  require('dotenv').config({ path: path.join(__dirname, '..', envFile) });
  if (!process.env.MONGODB_URI) throw new Error(`MONGODB_URI nije postavljen (${envFile})`);
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
  try {
    console.log(`Baza: ${mongoose.connection.name}`);
    console.log(`Dopunjeno predavanja: ${await backfillDaijaName()}`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { backfillDaijaName };
