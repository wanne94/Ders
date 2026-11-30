const mongoose = require('mongoose');

// Staging: kandidati sa FB/IG koji čekaju admina. Pravi Lecture nastaje tek odobrenjem.
const scrapedLectureSchema = new mongoose.Schema({
  source: { type: String, enum: ['fb_post', 'fb_event', 'ig_post'], required: true },
  sourceUrl: { type: String, required: true, unique: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
  rawText: { type: String },
  rawImageUrl: { type: String },
  image: { type: String }, // lokalna kopija plakata (/uploads/images/...)
  postedAt: { type: Date },
  extracted: { type: mongoose.Schema.Types.Mixed },
  matchedDaijaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Daija' },
  // 'skipped' i 'rejected' se čuvaju radi dedupa
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'skipped'], required: true },
  lectureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lecture' },
  error: { type: String }
}, { timestamps: true });

scrapedLectureSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('ScrapedLecture', scrapedLectureSchema);
