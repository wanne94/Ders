const mongoose = require('mongoose');

const lectureSchema = new mongoose.Schema({
  title: { type: String, trim: true, maxlength: 120 },
  // Glavni predavač; kod više predavača to je prvi iz `daijaIds`
  daija: { type: mongoose.Schema.Types.ObjectId, ref: 'Daija' },
  // Svi predavači s profilom, kad ih je više
  daijaIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Daija' }],
  // Predavači bez profila koji gostuju uz one iz `daijaIds`
  customSpeakers: [{ type: String, trim: true }],
  // Ime predavača koji nema profil daije
  daijaName: { type: String, trim: true },
  organization: { type: String, trim: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
  address: { type: String, trim: true },
  city: { type: String, trim: true },
  time: { type: String, trim: true },
  // Termin vezan za namaz kad nema satnice: opis, koji namaz i njegovo vrijeme za taj grad i datum
  timeNote: { type: String, trim: true },
  prayer: { type: String, trim: true },
  prayerTime: { type: String, trim: true },
  image: { type: String, required: true },
  date: { type: Date, required: true }
}, { timestamps: true });

// Index za sortiranje po datumu
lectureSchema.index({ date: 1 });
lectureSchema.index({ organizationId: 1 });
lectureSchema.index({ daijaIds: 1 });

module.exports = mongoose.model('Lecture', lectureSchema);
