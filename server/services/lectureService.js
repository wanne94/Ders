// Zajednička pravila za novi Lecture (ručni unos i odobravanje kandidata).
const mongoose = require('mongoose');
const Lecture = require('../models/Lecture');
const { prayerNote, getPrayerTime } = require('./prayerTimes');

// Vraća { date } ili { error }
function parseLectureDate(value) {
  if (!value) return { error: 'Datum je obavezan.' };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { error: 'Neispravan datum.' };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date < today) return { error: 'Datum predavanja ne moze biti u proslosti.' };
  return { date };
}

function buildLecture({ title, image, daija, daijaName, organization, organizationId, address, city, time }, date) {
  return new Lecture({
    title: title || '',
    daija: mongoose.Types.ObjectId.isValid(daija) ? daija : undefined,
    daijaName: daijaName || undefined,
    organization: organization || '',
    organizationId: mongoose.Types.ObjectId.isValid(organizationId) ? organizationId : undefined,
    address: address || '',
    city: city || '',
    time: time || '',
    image: image || '',
    date
  });
}

// Za termin "poslije <namaza>" bez satnice dopisuje opis i vrijeme namaza
async function applyPrayerTime(lecture, prayer) {
  if (lecture.time || !prayerNote(prayer)) return lecture;
  lecture.prayer = prayer;
  lecture.timeNote = prayerNote(prayer);
  lecture.prayerTime = (await getPrayerTime({ city: lecture.city, date: lecture.date, prayer })) || '';
  return lecture;
}

module.exports = { parseLectureDate, buildLecture, applyPrayerTime };
