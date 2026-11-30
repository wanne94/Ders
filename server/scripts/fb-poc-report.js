// Izvještaj FB probnog testa: node server/scripts/fb-poc-report.js <out-dir> <referenca.csv>
const fs = require('fs');
const path = require('path');
const { buildReport, parseReference } = require('../services/fbPoc/report');

try {
  const [outDir, referenceFile] = process.argv.slice(2);
  if (!outDir || !referenceFile) throw new Error('Upotreba: node server/scripts/fb-poc-report.js <out-dir> <referenca.csv>');

  const runs = fs.readdirSync(outDir).filter((f) => /^run-.*\.json$/.test(f)).sort().map((f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'));
    } catch (error) {
      console.error(`⚠️  Oštećen ${f}, računa se kao neuspješan: ${error.message}`);
      return { pages: [] };
    }
  });
  const report = buildReport(runs, parseReference(fs.readFileSync(referenceFile, 'utf8')));
  const percent = (value) => `${Math.round(value * 1000) / 10}%`;

  console.log([
    `Pokriveno barem jednim izvorom: ${percent(report.coverage)} (prag 100%)`,
    `Playwright s linkom: ${percent(report.browserWithLink)} (prag 80%)`,
    `Uspješna pokretanja: ${percent(report.successRate)} (prag 90%)`,
    `Izvršeni termini: ${report.executed} (prag 20; uključuje i ručna pokretanja u ovom folderu)`,
    `Blokade: ${report.blocked} (prag 0)`,
    `samo-plugin bez upozorenja: ${report.unwarned} (prag 0)`,
    ...report.missing.map((m) => `  NEDOSTAJE: ${m.page} ${new Date(m.postedAt * 1000).toISOString()} ${m.url}`),
    ...report.changedLinks.map((c) => `  Promijenjen link: ${c.page} ${new Date(c.postedAt * 1000).toISOString()} ${c.urls.join(' → ')}`),
    report.passed ? 'REZULTAT: PROLAZ' : 'REZULTAT: PAD'
  ].join('\n'));
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
}
