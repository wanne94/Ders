const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Lecture = require('../models/Lecture');
const Organization = require('../models/Organization');
const { authMiddleware: authenticateToken } = require('../utils/jwt');
const { isAdminOrSuperAdmin } = require('../middleware/auth');
const { parseLectureDate, buildLecture, byLecturer, lecturerRefs } = require('../services/lectureService');
const { getPrayerTime } = require('../services/prayerTimes');
const { withoutBlocked, isBlockedLecturer } = require('../services/blockedDaije');

// Mobilna izmjena šalje cijelo (populate-ovano) predavanje, pa veza može biti i objekat
const refId = (value) => value?._id || value;

// Forme šalju ime kao `speaker`; njihov prazan string ne smije obrisati sačuvano ime
const lecturerName = ({ daijaName, speaker }) => daijaName ?? (speaker || undefined);

const POPULATE = [
  { path: 'daija', select: 'name title' },
  { path: 'daijaIds', select: 'name title' },
  { path: 'organizationId', select: 'name slug' }
];

// GET /public - Vraca sve lectures (samo image + date)
router.get('/public', async (req, res) => {
  try {
    const lectures = await Lecture.find(await withoutBlocked({}))
      .sort({ date: -1 })
      .populate(POPULATE)
      .lean();

    res.json(lectures);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri dohvacanju predavanja' });
  }
});

// GET /latest - Najnovija predavanja
router.get('/latest', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const lectures = await Lecture.find(await withoutBlocked({}))
      .sort({ date: -1 })
      .limit(limit)
      .populate(POPULATE)
      .lean();

    res.json(lectures);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri dohvacanju predavanja' });
  }
});

// GET /daija/:id - Predavanja jednog daije
router.get('/daija/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Neispravan ID format' });
    }
    const lectures = await Lecture.find(await withoutBlocked(byLecturer(req.params.id)))
      .sort({ date: -1 })
      .populate(POPULATE)
      .lean();
    res.json(lectures);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri dohvacanju predavanja' });
  }
});

// GET /organization/:id - Predavanja jednog udruzenja (Lecture.organization cuva naziv)
router.get('/organization/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Neispravan ID format' });
    }
    const org = await Organization.findById(req.params.id).select('name').lean();
    if (!org) return res.json([]);
    const lectures = await Lecture.find(await withoutBlocked({ $or: [{ organizationId: org._id }, { organization: (org.name || '').trim() }] }))
      .sort({ date: -1 })
      .populate(POPULATE)
      .lean();
    res.json(lectures);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri dohvacanju predavanja' });
  }
});

// GET /:id - Jedno predavanje po ID
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Neispravan ID format' });
    }

    const lecture = await Lecture.findById(req.params.id).populate(POPULATE).lean();

    if (!lecture || await isBlockedLecturer(lecture)) {
      return res.status(404).json({ success: false, message: 'Predavanje nije pronadjeno' });
    }

    res.json(lecture);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri dohvacanju predavanja' });
  }
});

// POST / - Kreiranje novog predavanja
router.post('/', authenticateToken, isAdminOrSuperAdmin, async (req, res) => {
  try {
    const { title, image, date, daija, daijaIds, customSpeakers, organization, organizationId, address, city, time } = req.body;

    const { date: lectureDate, error } = parseLectureDate(date);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const refs = lecturerRefs({ daija, daijaIds, customSpeakers });
    if (await isBlockedLecturer({ ...refs, daijaName: lecturerName(req.body) })) {
      return res.status(400).json({ success: false, message: 'Predavač je blokiran' });
    }

    const newLecture = buildLecture({
      title, image, daija: refId(daija), daijaIds, customSpeakers, daijaName: lecturerName(req.body),
      organization, organizationId: refId(organizationId), address, city, time
    }, lectureDate);

    const savedLecture = await newLecture.save();

    res.status(201).json({
      success: true,
      message: 'Predavanje uspjesno kreirano',
      lecture: savedLecture
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri kreiranju predavanja', error: error.message });
  }
});

// PUT /:id - Update predavanja (samo image i date)
router.put('/:id', authenticateToken, isAdminOrSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Neispravan ID format' });
    }

    const { title, image, date, organization, address, city, time } = req.body;
    const refs = lecturerRefs(req.body);
    const organizationId = refId(req.body.organizationId);
    const daijaName = lecturerName(req.body);
    const updateData = { ...refs };

    if (await isBlockedLecturer({ ...refs, daijaName })) {
      return res.status(400).json({ success: false, message: 'Predavač je blokiran' });
    }

    if (title !== undefined) updateData.title = title;
    if (daijaName !== undefined) updateData.daijaName = daijaName;
    if (organization !== undefined) updateData.organization = organization;
    if (organizationId !== undefined) updateData.organizationId = mongoose.Types.ObjectId.isValid(organizationId) ? organizationId : null;
    if (address !== undefined) updateData.address = address;
    if (city !== undefined) updateData.city = city;
    if (time !== undefined) updateData.time = time;
    if (image !== undefined) updateData.image = image;
    if (date !== undefined) updateData.date = new Date(date);

    const updatedLecture = await Lecture.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    if (!updatedLecture) {
      return res.status(404).json({ success: false, message: 'Predavanje nije pronadjeno' });
    }

    // Vrijeme namaza zavisi od grada i datuma
    if (updatedLecture.prayer && (city !== undefined || date !== undefined)) {
      updatedLecture.prayerTime = (await getPrayerTime(updatedLecture)) || '';
      await updatedLecture.save();
    }

    await updatedLecture.populate(POPULATE);

    res.json({
      success: true,
      message: 'Predavanje uspjesno azurirano',
      lecture: updatedLecture
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri azuriranju predavanja', error: error.message });
  }
});

// DELETE /:id - Brisanje predavanja
router.delete('/:id', authenticateToken, isAdminOrSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Neispravan ID format' });
    }

    const lecture = await Lecture.findByIdAndDelete(req.params.id);

    if (!lecture) {
      return res.status(404).json({ success: false, message: 'Predavanje nije pronadjeno' });
    }

    res.json({
      success: true,
      message: 'Predavanje uspjesno obrisano'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri brisanju predavanja', error: error.message });
  }
});

// POST /bulk/delete - Bulk brisanje (admin)
router.post('/bulk/delete', authenticateToken, isAdminOrSuperAdmin, async (req, res) => {
  try {
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'IDs su obavezni' });
    }

    const result = await Lecture.deleteMany({ _id: { $in: ids } });

    res.json({
      success: true,
      message: `Uspjesno obrisano ${result.deletedCount} predavanja`,
      deletedCount: result.deletedCount
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Greska pri brisanju predavanja', error: error.message });
  }
});

module.exports = router;
