// Admin pregled kandidata sa FB/IG: lista, odobri, odbij.
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const ScrapedLecture = require('../models/ScrapedLecture');
require('../models/Organization');
const Daija = require('../models/Daija');
const { parseLectureDate, buildLecture, applyPrayerTime } = require('../services/lectureService');
const { savePlaceholderPoster } = require('../services/imageService');
const { authMiddleware: authenticateToken } = require('../utils/jwt');
const { isAdminOrSuperAdmin } = require('../middleware/auth');
const { isBlockedLecturer } = require('../services/blockedDaije');

router.use(authenticateToken, isAdminOrSuperAdmin);

const STATUSES = ['pending', 'approved', 'rejected', 'skipped'];
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// GET /?status=pending
router.get('/', async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    if (!STATUSES.includes(status)) return fail(res, 400, 'Neispravan status');
    const items = await ScrapedLecture.find({ status })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('organizationId', 'name city')
      .populate('matchedDaijaId', 'name title')
      .lean();
    res.json(items);
  } catch (error) {
    console.error('Greška pri dohvatanju kandidata:', error);
    fail(res, 500, 'Greska pri dohvacanju kandidata');
  }
});

// Atomski mijenja status samo ako je kandidat još na čekanju (štiti od duplog klika)
async function claim(req, res, status) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    fail(res, 400, 'Neispravan ID format');
    return null;
  }
  const candidate = await ScrapedLecture.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status }, { new: true })
    .populate('organizationId', 'name city');
  if (!candidate) {
    if (await ScrapedLecture.exists({ _id: req.params.id })) fail(res, 409, 'Kandidat je vec obradjen');
    else fail(res, 404, 'Kandidat nije pronadjen');
  }
  return candidate;
}

// Body može sadržavati admin ispravke; prazan string briše vrijednost
async function createLectureFrom(candidate, body) {
  const extracted = candidate.extracted || {};
  const org = candidate.organizationId;
  const pick = (field, fallback) => (body[field] !== undefined ? body[field] : fallback);

  const { date, error } = parseLectureDate(pick('date', extracted.date));
  if (error) throw Object.assign(new Error(error), { status: 400 });

  const lecture = buildLecture({
    title: pick('title', extracted.title),
    daija: pick('daija', candidate.matchedDaijaId),
    daijaName: pick('daijaName', extracted.daijaName),
    organization: pick('organization', org?.name?.trim() || extracted.organizationName),
    organizationId: pick('organizationId', org?._id),
    address: pick('address', extracted.address),
    city: pick('city', extracted.city),
    time: pick('time', extracted.time),
    image: candidate.image || 'placeholder'
  }, date);
  await lecture.validate();
  if (await isBlockedLecturer(lecture)) throw Object.assign(new Error('Predavač je blokiran'), { status: 400 });
  await applyPrayerTime(lecture, extracted.afterPrayer);

  if (!candidate.image) {
    const daija = lecture.daija ? await Daija.findById(lecture.daija).select('name').lean() : null;
    const poster = await savePlaceholderPoster({ title: lecture.title, daijaName: daija?.name || lecture.daijaName, city: lecture.city, date });
    lecture.image = poster.path;
  }
  return lecture.save();
}

router.post('/:id/approve', async (req, res) => {
  let candidate;
  try {
    candidate = await claim(req, res, 'approved');
    if (!candidate) return;

    let lecture;
    try {
      lecture = await createLectureFrom(candidate, req.body || {});
    } catch (error) {
      await ScrapedLecture.updateOne({ _id: candidate._id }, { status: 'pending' });
      throw error;
    }
    await ScrapedLecture.updateOne({ _id: candidate._id }, { lectureId: lecture._id });
    res.status(201).json({ success: true, message: 'Predavanje uspjesno kreirano', lecture });
  } catch (error) {
    if (error.status === 400) return fail(res, 400, error.message);
    if (error.name === 'ValidationError') return fail(res, 400, 'Neispravni podaci (naslov moze imati najvise 120 znakova).');
    console.error('Greška pri odobravanju kandidata:', error);
    fail(res, 500, 'Greska pri odobravanju');
  }
});

router.post('/:id/reject', async (req, res) => {
  try {
    if (await claim(req, res, 'rejected')) res.json({ success: true, message: 'Kandidat odbijen' });
  } catch (error) {
    console.error('Greška pri odbijanju kandidata:', error);
    fail(res, 500, 'Greska pri odbijanju');
  }
});

module.exports = router;
