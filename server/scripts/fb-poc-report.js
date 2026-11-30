// Izvještaj FB probnog testa: node server/scripts/fb-poc-report.js <out-dir> <referenca.csv> <početak YYYY-MM-DD>
const fs = require('fs');
const path = require('path');
const { buildReport, parseReference } = require('../services/fbPoc/report');

try {
  const [outDir, referenceFile, start] = process.argv.slice(2);
  if (!outDir || !referenceFile || !start) throw new Error('Upotreba: node server/scripts/fb-poc-report.js <out-dir> <referenca.csv> <početak YYYY-MM-DD>');

  const runs = fs.readdirSync(outDir).filter((f) => /^run-.*\.json$/.test(f)).sort().map((f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'));
    } catch (error) {
      console.error(`⚠️  Oštećen ${f}, računa se kao neuspješan: ${error.message}`);
      // Vrijeme iz imena fajla, da oštećen run i dalje zauzme svoj termin
      return { startedAt: f.slice(4, -5).replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z/, 'T$1:$2:$3.$4Z'), pages: [] };
    }
  });
  const report = buildReport(runs, parseReference(fs.readFileSync(referenceFile, 'utf8')), { start });
  const percent = (value) => `${Math.round(value * 1000) / 10}%`;

  console.log([
    `Objave iz reference koje je Playwright dobio: ${percent(report.coverage)} (prag 100%)`,
    `Dobijene s linkom: ${percent(report.withLink)} (prag 80%)`,
    `Uspješna pokretanja: ${percent(report.successRate)} (prag 90%)`,
    `Izvršeni termini: ${report.executed} od 28 (prag 20), propušteno ili još nije došlo: ${report.missed}`,
    `Runovi van termina i ponavljanja (ne računaju se): ${report.ignored}`,
    `Blokade: ${report.blocked} (prag 0)`,
    `Upozorenja u terminima: ${report.warnings} (pogledati summary.log)`,
    ...report.missing.map((m) => `  NEDOSTAJE: ${m.page} ${new Date(m.postedAt * 1000).toISOString()} ${m.url}`),
    ...report.changedLinks.map((c) => `  Promijenjen link: ${c.page} ${new Date(c.postedAt * 1000).toISOString()} ${c.urls.join(' → ')}`),
    report.passed ? 'REZULTAT: PROLAZ' : 'REZULTAT: PAD'
  ].join('\n'));
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
}
