// Zajednička pravila za novi Lecture (ručni unos i odobravanje kandidata).
const mongoose = require('mongoose');
const Lecture = require('../models/Lecture');
const { prayerNote, getPrayerTime } = require('./prayerTimes');

const refId = (value) => value?._id || value;

// Predavanje pripada daiji ako je glavni predavač ili jedan od više njih
const byLecturer = (id) => ({ $or: [{ daija: id }, { daijaIds: id }] });

// Usklađuje `daija` i `daijaIds`: `daija` je uvijek prvi iz liste.
// Bez liste, ili s praznom (staro predavanje vraćeno kroz mobilnu izmjenu), lista se gradi od `daija`.
// Vraća samo polja koja zahtjev mijenja.
function lecturerRefs({ daija, daijaIds, customSpeakers }) {
  const out = {};
  if (Array.isArray(daijaIds) && (daijaIds.length || daija === undefined)) {
    const ids = [...new Set(daijaIds.map((d) => String(refId(d) || '')))].filter((id) => mongoose.Types.ObjectId.isValid(id));
    out.daijaIds = ids;
    out.daija = ids[0] || null;
  } else if (daija !== undefined) {
    const id = refId(daija);
    out.daija = mongoose.Types.ObjectId.isValid(id) ? id : null;
    out.daijaIds = out.daija ? [out.daija] : [];
  }
  if (Array.isArray(customSpeakers)) {
    out.customSpeakers = customSpeakers.map((n) => String(n || '').trim()).filter(Boolean);
  }
  return out;
}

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

function buildLecture({ title, image, daija, daijaIds, customSpeakers, daijaName, organization, organizationId, address, city, time }, date) {
  const refs = lecturerRefs({ daija, daijaIds, customSpeakers });
  return new Lecture({
    title: title || '',
    daija: refs.daija || undefined,
    daijaIds: refs.daijaIds || [],
    customSpeakers: refs.customSpeakers || [],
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

module.exports = { parseLectureDate, buildLecture, applyPrayerTime, byLecturer, lecturerRefs };
