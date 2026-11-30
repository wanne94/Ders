// Nakon znaka blokade nema novih zahtjeva prema FB-u dok se oznaka ručno ne obriše.
const fs = require('fs');
const path = require('path');
const { BlockedError } = require('./fbCollect');

async function withBlockMarker(stateDir, run) {
  const file = path.join(stateDir, 'BLOCKED');
  if (fs.existsSync(file)) throw new Error(`Postoji oznaka BLOCKED (${file}). Provjeri uzrok pa je obriši ručno.`);
  try {
    return await run();
  } catch (error) {
    if (error instanceof BlockedError) {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(file, `${new Date().toISOString()} ${error.message}\n`);
    }
    throw error;
  }
}

module.exports = { withBlockMarker };
