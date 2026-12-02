const sharp = require('sharp');
const { extractLecture, cleanExtraction, classify } = require('../services/scraper/extractLecture');

const base = {
  isLecture: true, confidence: 0.9, title: 'Sabur', daijaName: 'Amir Durmić', date: '2026-12-05', time: '19:00',
  city: 'Tuzla', address: 'Ulica 1', organizationName: 'A', cancelled: false, conflict: false, recurring: false, notes: '', afterPrayer: null, dateOnPoster: true
};
const item = { source: 'fb_post', text: 'Tekst objave', postedAt: new Date('2026-11-28T10:00:00Z') };

describe('cleanExtraction', () => {
  test('neispravan datum i vrijeme postaju prazni, naslov se reže na 120', () => {
    const out = cleanExtraction({ ...base, date: '2026-02-31', time: '25:00', title: 'x'.repeat(200) });
    expect(out.date).toBeNull();
    expect(out.time).toBe('');
    expect(out.title).toHaveLength(120);
  });

  test('null polja postaju prazni stringovi, vrijeme se dopunjava nulom', () => {
    const out = cleanExtraction({ ...base, daijaName: null, city: null, time: '9:30' });
    expect(out.daijaName).toBe('');
    expect(out.city).toBe('');
    expect(out.time).toBe('09:30');
  });
});

describe('redni broj dijela u naslovu', () => {
  test.each([
    ["Dževami'ul ahbar – trinaesti dio", "Dževami'ul ahbar – 13. dio"],
    ['Sira (Drugi dio)', 'Sira (2. dio)'],
    ['FIKH – DVANAESTI DIO', 'FIKH – 12. DIO'],
    ['Tefsir, dio treći', 'Tefsir, 3. dio'],
    ['Akida - dvadeset i prvi dio', 'Akida - 21. dio'],
    ['Akida - četrdeset treći dio', 'Akida - 43. dio'],
    ['Akida - pedeseti dio', 'Akida - 50. dio'],
    ['Olakšani fikh – sto šezdeset osmi dio', 'Olakšani fikh – 168. dio'],
    ['Halka - stoti dio', 'Halka - 100. dio']
  ])('%s → %s', (input, expected) => {
    expect(cleanExtraction({ ...base, title: input }).title).toBe(expected);
  });

  test.each(['Prvi dio noći', 'Peti stub islama', 'Put do čistog srca (43. dio)', 'Drugi svijet'])('ne dira: %s', (title) => {
    expect(cleanExtraction({ ...base, title }).title).toBe(title);
  });
});

describe('afterPrayer', () => {
  test('zadržava poznat namaz kad nema satnice', () => {
    expect(cleanExtraction({ ...base, time: null, afterPrayer: 'jacija' }).afterPrayer).toBe('jacija');
  });

  test('nepoznata vrijednost ili postojeća satnica → null', () => {
    expect(cleanExtraction({ ...base, time: null, afterPrayer: 'teravija' }).afterPrayer).toBeNull();
    expect(cleanExtraction({ ...base, time: '19:00', afterPrayer: 'jacija' }).afterPrayer).toBeNull();
  });
});

describe('classify', () => {
  const today = '2026-11-30';
  test('predavanje danas ili u budućnosti → pending', () => {
    expect(classify({ ...base, date: today }, today)).toBe('pending');
  });
  test('nije predavanje ili je prošlo → skipped', () => {
    expect(classify({ ...base, isLecture: false }, today)).toBe('skipped');
    expect(classify({ ...base, date: '2026-11-29' }, today)).toBe('skipped');
  });
  test('bez datuma → skipped, i kad se ponavlja ("svakog petka")', () => {
    expect(classify({ ...base, date: null }, today)).toBe('skipped');
    expect(classify({ ...base, date: null, recurring: true }, today)).toBe('skipped');
  });
  test('ponavljajuće: prolazi s budućim datumom, ne prolazi s prošlim', () => {
    expect(classify({ ...base, date: '2026-12-04', recurring: true }, today)).toBe('pending');
    expect(classify({ ...base, date: '2026-11-29', recurring: true }, today)).toBe('skipped');
  });
});

describe('extractLecture', () => {
  const fakeClient = (response) => ({ beta: { messages: { create: jest.fn(async () => response) } } });
  const ok = { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(base) }] };

  test('šalje sliku kao base64, tekst, organizaciju i daije; vraća očišćen JSON', async () => {
    const client = fakeClient(ok);
    const imageBuffer = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#000' } }).png().toBuffer();
    const out = await extractLecture(client, { item, orgName: 'Udruženje A', daijaNames: ['Amir Durmić'], imageBuffer });
    expect(out).toEqual(base);

    const req = client.beta.messages.create.mock.calls[0][0];
    expect(req.model).toBe('claude-sonnet-5-5');
    expect(req.fallbacks).toBe('default');
    expect(req.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(req.output_config.effort).toBe('low');
    expect(req.output_config.format.type).toBe('json_schema');
    const [image, text] = req.messages[0].content;
    expect(image.source).toMatchObject({ type: 'base64', media_type: 'image/jpeg' });
    const meta = await sharp(Buffer.from(image.source.data, 'base64')).metadata();
    expect(Math.max(meta.width, meta.height)).toBe(1568);
    ['Tekst objave', 'Udruženje A', 'Amir Durmić', '2026-11-28'].forEach((s) => expect(text.text).toContain(s));
  });

  test('bez slike šalje samo tekst', async () => {
    const client = fakeClient(ok);
    await extractLecture(client, { item, orgName: 'A', daijaNames: [] });
    expect(client.beta.messages.create.mock.calls[0][0].messages[0].content.map((b) => b.type)).toEqual(['text']);
  });

  test('refusal i max_tokens bacaju grešku', async () => {
    await expect(extractLecture(fakeClient({ stop_reason: 'refusal', content: [] }), { item, daijaNames: [] })).rejects.toThrow('refusal');
    await expect(extractLecture(fakeClient({ stop_reason: 'max_tokens', content: [] }), { item, daijaNames: [] })).rejects.toThrow('max_tokens');
  });
});
