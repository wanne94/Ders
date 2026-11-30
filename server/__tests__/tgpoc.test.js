const fs = require('fs');
const os = require('os');
const path = require('path');
const { channelName, parsePosts, runAll } = require('../services/tgPoc');

const text = (value) => `<div class="tgme_widget_message_text js-message_text" dir="auto">${value}</div>`;
const photo = (url) => `<a class="tgme_widget_message_photo_wrap 123" href="https://t.me/kanal/1" style="width:640px;background-image:url('${url}')"><div class="tgme_widget_message_photo"></div></a>`;
const message = (id, body, extraClass = '') => `
<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message ${extraClass} js-widget_message" data-post="kanal/${id}">
<div class="tgme_widget_message_user"><a href="https://t.me/kanal"><i><img src="https://cdn/avatar.jpg"></i></a></div>
${body}
<a class="tgme_widget_message_date" href="https://t.me/kanal/${id}"><time datetime="2026-11-29T19:30:18+00:00" class="time">19:30</time></a>
</div></div>`;
const pageOf = (...messages) => `<html><body><section>${messages.join('')}</section></body></html>`;
const TIME = Date.parse('2026-11-29T19:30:18+00:00') / 1000;

describe('channelName', () => {
  test.each(['udruzenjesebilj', '@udruzenjesebilj', 'https://t.me/udruzenjesebilj', 'https://t.me/s/udruzenjesebilj/'])(
    'prihvata %s', (value) => expect(channelName(value)).toBe('udruzenjesebilj'));

  test.each(['https://evil.com/abcd', 'https://t.me/+AbCdEf', 'ab', '', null, 'https://t.me/kanal/12'])(
    'odbija %s', (value) => expect(channelName(value)).toBeNull());
});

describe('parsePosts', () => {
  test('objava sa slikom i tekstom', () => {
    expect(parsePosts(pageOf(message(7, photo('https://cdn/slika.jpg') + text('Prvi red<br/>A &amp; B &#39;x&#39;'))))).toEqual([{
      id: 'kanal/7', url: 'https://t.me/kanal/7', postedAt: TIME, text: "Prvi red\nA & B 'x'", image: 'https://cdn/slika.jpg'
    }]);
  });

  test('samo slika ili samo tekst', () => {
    const [onlyPhoto, onlyText] = parsePosts(pageOf(message(1, photo('https://cdn/a.jpg')), message(2, text('Samo tekst'))));
    expect(onlyPhoto).toMatchObject({ text: null, image: 'https://cdn/a.jpg' });
    expect(onlyText).toMatchObject({ text: 'Samo tekst', image: null });
  });

  test('ugniježđene oznake, emoji i linkovi daju čist tekst', () => {
    const html = 'Ders <b>večeras</b> <i class="emoji" style="x"><b>❤</b></i> <a href="https://x">ovdje</a> &#x41;';
    expect(parsePosts(pageOf(message(3, text(html))))[0].text).toBe('Ders večeras ❤ ovdje A');
  });

  test('kod odgovora uzima tekst odgovora, ne citat', () => {
    const quote = '<a class="tgme_widget_message_reply" href="https://t.me/kanal/1"><div class="tgme_widget_message_text js-message_reply_text" dir="auto">Citat</div></a>';
    expect(parsePosts(pageOf(message(4, quote + text('Odgovor'))))[0].text).toBe('Odgovor');
    expect(parsePosts(pageOf(message(5, quote + photo('https://cdn/b.jpg'))))[0].text).toBeNull();
  });

  test('trajanje videa ne mijenja vrijeme objave', () => {
    const video = '<time class="message_video_duration js-message_video_duration">0:41</time>';
    expect(parsePosts(pageOf(message(6, video)))[0].postedAt).toBe(TIME);
  });

  test('preskače servisne poruke i blokove bez vremena', () => {
    const noTime = '<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="kanal/9"></div></div>';
    expect(parsePosts(pageOf(message(8, text('Kanal kreiran'), 'service_message'), noTime))).toEqual([]);
  });
});

describe('runAll', () => {
  const outDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tgpoc-'));
  const ok = (html = pageOf(message(1, text('Ders')))) => ({ status: 200, text: async () => html });
  const run = (channels, fetchFn, extra = {}) => runAll({ channels, outDir: outDir(), fetchFn, pauseMs: 0, ...extra });

  test('traži javni pregled kanala i snima rezultat u fajl', async () => {
    const fetchFn = jest.fn(async () => ok());
    const result = await run(['kanal'], fetchFn);
    expect(fetchFn.mock.calls[0][0]).toBe('https://t.me/s/kanal');
    const saved = JSON.parse(fs.readFileSync(result.file, 'utf8'));
    expect(saved.finishedAt).toBeTruthy();
    expect(saved.channels[0]).toMatchObject({ channel: 'kanal', ok: true, error: null });
    expect(saved.channels[0].posts).toHaveLength(1);
  });

  test('stranica bez objava je greška', async () => {
    const result = await run(['kanal'], async () => ok(pageOf()));
    expect(result.channels[0]).toMatchObject({ ok: false, error: '0 objava', posts: [] });
  });

  test('greška jednog kanala ne prekida ostale', async () => {
    const result = await run(['prvi', 'drugi'], async (url) => {
      if (url.endsWith('/prvi')) throw new Error('pad');
      return ok();
    });
    expect(result.channels.map((c) => c.ok)).toEqual([false, true]);
    expect(result.channels[0].error).toBe('pad');
  });

  test('zahtjev koji visi prekida se i ostali se obrađuju', async () => {
    const hang = (url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    const result = await run(['prvi', 'drugi'], (url, options) => (url.endsWith('/prvi') ? hang(url, options) : ok()), { timeoutMs: 20 });
    expect(result.channels.map((c) => c.ok)).toEqual([false, true]);
  });

  test('ostali statusi su greška kanala', async () => {
    const result = await run(['prvi', 'drugi'], async () => ({ status: 500, text: async () => '' }));
    expect(result.blocked).toBe(false);
    expect(result.channels.map((c) => c.error)).toEqual(['HTTP 500', 'HTTP 500']);
  });

  test.each([403, 429])('status %i prekida pokretanje', async (status) => {
    const fetchFn = jest.fn(async () => ({ status, text: async () => '' }));
    const result = await run(['prvi', 'drugi'], fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(result.blocked).toBe(true);
    expect(result.blockedReason).toBe(`prvi: HTTP ${status}`);
  });
});
