const mongoose = require('mongoose');

const daijaSchema = new mongoose.Schema({

  type: {
    type: String,
    required: false,
    default: 'Daija'
  },
  name: {
    type: String,
    required: true
  },
 
  title: {
    type: String,
    required: true,
    enum: ['prof', 'mr', 'dr']
  },
  dateOfBirth: {
    type: Date
  },
  biography: {
    type: String,
    required: false
  },
  shortDescription: {
    type: String,
    required: false
  },
  education: [{
    type: String
  }],
  image: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  // Blokiran: profil i predavanja se ne prikazuju javno, nove najave se ne objavljuju
  blocked: {
    type: Boolean,
    default: false
  },
  rejectionReason: {
    type: String,
    required: false
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// 🚀 PERFORMANCE INDEXES for Daija model
daijaSchema.index({ status: 1 }); // For filtering by status
daijaSchema.index({ name: 1 }); // For sorting by name
daijaSchema.index({ status: 1, name: 1 }); // Compound for active daije sorted by name
daijaSchema.index({ type: 1 }); // For filtering by type

// Text search index for searching daije
daijaSchema.index({ 
  name: 'text', 
  biography: 'text',
  shortDescription: 'text'
});

module.exports = mongoose.model('Daija', daijaSchema); 