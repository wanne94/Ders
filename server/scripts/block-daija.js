// Blokira predavača: profil i predavanja nestaju s javnog prikaza, nove najave se ne objavljuju.
// Ništa ne briše. Bez --confirm samo ispisuje šta bi uradila.
// Pokretanje (iz server/), ime ili ID profila:
//   NODE_ENV=development node scripts/block-daija.js "Ime Prezime" [--confirm] [--unblock]
//   NODE_ENV=production  node scripts/block-daija.js "Ime Prezime" [--confirm] [--unblock]   (tek nakon backupa)
const path = require('path');

async function main() {
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith('--'));
  const unknown = args.filter((a) => a.startsWith('--') && !['--confirm', '--unblock'].includes(a));
  if (!name || unknown.length) throw new Error('Upotreba: node scripts/block-daija.js "Ime Prezime" [--confirm] [--unblock]');
  const confirm = args.includes('--confirm');
  const unblock = args.includes('--unblock');

  const mongoose = require('mongoose');
  const envFile = `.env.${process.env.NODE_ENV || 'development'}`;
  require('dotenv').config({ path: path.join(__dirname, '..', envFile) });
  if (!process.env.MONGODB_URI) throw new Error(`MONGODB_URI nije postavljen (${envFile})`);
  const { blockDaija } = require('../services/blockedDaije');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
  try {
    const r = await blockDaija(name, { confirm, unblock });
    const day = (d) => new Date(d).toISOString().slice(0, 10);
    console.log(`Baza: ${mongoose.connection.name}`);
    console.log(`Profil: ${r.daija.name} (${r.daija._id}), status ${r.daija.status}, blokiran prije: ${r.daija.blocked ? 'da' : 'ne'}`);
    console.log(`Predavanja vezanih za profil: ${r.lectures}`);
    console.log(`Predavanja samo s imenom (vežu se za profil pri blokadi): ${r.nameOnly.length}`);
    r.nameOnly.forEach((l) => console.log(`  ${day(l.date)}  ${l.daijaName}  |  ${l.title || ''}`));
    console.log(`Kandidata na čekanju (ostaju u adminu, odobravanje je odbijeno): ${r.pending}`);
    if (!r.applied) console.log(`\nNišta nije promijenjeno. Za ${unblock ? 'skidanje blokade' : 'blokadu'} dodaj --confirm.`);
    else console.log(unblock ? '\nBlokada je skinuta.' : '\nPredavač je blokiran.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
