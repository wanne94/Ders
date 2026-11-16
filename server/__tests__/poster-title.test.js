const { titleTspans } = require('../scripts/lib/poster-title');

const lines = (svg) => [...svg.matchAll(/<tspan[^>]*>(.*?)<\/tspan>/g)].map((m) => m[1]);
const fontOf = (svg) => Number(svg.match(/font-size="(\d+)"/)[1]);

describe('titleTspans', () => {
  test('kratak naslov: jedan red, font 64', () => {
    const svg = titleTspans('Kratak naslov');
    expect(lines(svg)).toEqual(['Kratak naslov']);
    expect(fontOf(svg)).toBe(64);
  });

  test('dug naslov: više redova, nikad više od maxLines', () => {
    const svg = titleTspans('Islamski pogled na savremene izazove u modernom društvu');
    expect(lines(svg).length).toBeGreaterThan(1);
    expect(lines(svg).length).toBeLessThanOrEqual(4);
  });

  test('predug naslov: font pada na minFont i zadnji red završava sa …', () => {
    const svg = titleTspans('riječ '.repeat(100));
    expect(fontOf(svg)).toBe(32);
    const l = lines(svg);
    expect(l).toHaveLength(4);
    expect(l[3].endsWith('…')).toBe(true);
  });

  test('riječ duža od reda se siječe', () => {
    const svg = titleTspans('a'.repeat(200), { maxLines: 20 });
    const maxChars = Math.floor(600 / (fontOf(svg) * 0.55));
    const l = lines(svg);
    expect(l.length).toBeGreaterThan(1);
    l.forEach((line) => expect(line.length).toBeLessThanOrEqual(maxChars));
  });

  test('escapuje &, <, > (nema SVG injectiona)', () => {
    const svg = titleTspans('A & B <script>');
    expect(svg).toContain('A &amp; B &lt;script&gt;');
    expect(svg).not.toContain('<script>');
  });

  test('prazan i null naslov ne bacaju grešku', () => {
    expect(() => titleTspans('')).not.toThrow();
    expect(() => titleTspans(null)).not.toThrow();
    expect(() => titleTspans(undefined)).not.toThrow();
  });

  test('opacity se pojavljuje samo kad je zadana', () => {
    expect(titleTspans('x')).not.toContain('opacity');
    expect(titleTspans('x', { opacity: 0.5 })).toContain('opacity="0.5"');
  });
});
