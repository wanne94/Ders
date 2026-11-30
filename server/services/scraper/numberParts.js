// "trinaesti dio" → "13. dio" (redni brojevi 1–199).
const UNITS = ['prvi', 'drugi', 'treći', 'četvrti', 'peti', 'šesti', 'sedmi', 'osmi', 'deveti'];
const TEENS = ['deseti', 'jedanaesti', 'dvanaesti', 'trinaesti', 'četrnaesti', 'petnaesti', 'šesnaesti', 'sedamnaesti', 'osamnaesti', 'devetnaesti'];
const TENS = ['dvadeset', 'trideset', 'četrdeset', 'pedeset', 'šezdeset', 'sedamdeset', 'osamdeset', 'devedeset'];

const values = new Map([
  ...UNITS.map((word, i) => [word, i + 1]),
  ...TEENS.map((word, i) => [word, i + 10]),
  ...TENS.map((word, i) => [`${word}i`, (i + 2) * 10])
]);

const alternatives = (words) => [...words].sort((a, b) => b.length - a.length).join('|');
const ORDINAL = `(?:sto\\s*)?(?:(?:${alternatives(TENS)})(?:\\s*i\\s+|\\s*)(?:${alternatives(UNITS)})|${alternatives(values.keys())})|stoti`;
// Samo kad je "dio" na kraju cjeline, da "Prvi dio noći" ostane netaknut
const END = '(?=\\s*(?:$|[)\\]:;,.!?"“”|–—-]))';
const BEFORE = new RegExp(`(?<!\\p{L})(${ORDINAL})\\s+(dio)${END}`, 'giu');
const AFTER = new RegExp(`(?<!\\p{L})(dio)\\s+(${ORDINAL})${END}`, 'giu');

function toNumber(phrase) {
  let rest = phrase.toLowerCase().replace(/\s+/g, ' ');
  if (rest === 'stoti') return 100;
  let total = 0;
  if (rest.startsWith('sto')) {
    total = 100;
    rest = rest.slice(3).trim();
  }
  if (values.has(rest)) return total + values.get(rest);
  const ten = TENS.findIndex((word) => rest.startsWith(word));
  const unit = rest.slice(TENS[ten].length).trim().replace(/^i /, '');
  return total + (ten + 2) * 10 + values.get(unit);
}

const numberParts = (title) => title
  .replace(BEFORE, (_, ordinal, dio) => `${toNumber(ordinal)}. ${dio}`)
  .replace(AFTER, (_, dio, ordinal) => `${toNumber(ordinal)}. ${dio}`);

module.exports = { numberParts };
