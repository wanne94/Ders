// Probni dohvat javnih Telegram kanala (bez baze). Vidi docs/scraper/PROBNI-TEST.md.
//   node server/scripts/tg-poc.js <kanal ili link>... [--out=<dir>]
const fs = require('fs');
const path = require('path');
const { channelName, runAll } = require('../services/tgPoc');

function parseArgs(argv) {
  let outDir = path.join(__dirname, 'tg-poc-output');
  const channels = [];
  for (const arg of argv) {
    if (arg.startsWith('--out=')) outDir = path.resolve(arg.slice('--out='.length));
    else {
      const name = channelName(arg);
      if (!name) throw new Error(`Neispravan Telegram kanal ili opcija: ${arg}`);
      channels.push(name);
    }
  }
  if (!channels.length) throw new Error('Upotreba: node server/scripts/tg-poc.js <kanal ili link>... [--out=<dir>]');
  return { channels, outDir };
}

async function main() {
  const { channels, outDir } = parseArgs(process.argv.slice(2));
  const run = await runAll({ channels, outDir });

  const lines = run.channels.map((c) => [
    run.startedAt, c.ok ? 'OK' : 'GREŠKA', c.channel, `objava ${c.posts.length}`, c.error || '-'
  ].join(' | '));
  if (run.blocked) lines.push(`${run.startedAt} | BLOKADA | ${run.blockedReason}`);
  fs.appendFileSync(path.join(outDir, 'summary.log'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  console.log(run.file);

  if (run.blocked || run.channels.some((c) => !c.ok)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
});
