const { ACTORS, normalizeSourceUrl, toEventsUrl, buildInput, normalizeItem, planSource, fetchSource } = require('../services/scraper/apifySource');

describe('normalizeSourceUrl (stvarni oblici iz baze)', () => {
  test('dodaje https i čisti tracking parametre', () => {
    expect(normalizeSourceUrl('www.facebook.com/ugetihad', 'facebook')).toBe('https://www.facebook.com/ugetihad');
    expect(normalizeSourceUrl('instagram.com/oazatuzla', 'instagram')).toBe('https://www.instagram.com/oazatuzla');
    expect(normalizeSourceUrl('https://www.instagram.com/radost.srebrenik/?hl=en', 'instagram')).toBe('https://www.instagram.com/radost.srebrenik');
    expect(normalizeSourceUrl(' https://www.facebook.com/share/16RcDX8kvV/?mibextid=wwXIfr ', 'facebook')).toBe('https://www.facebook.com/share/16RcDX8kvV');
  });

  test('zadržava id kod profile.php', () => {
    expect(normalizeSourceUrl('https://www.facebook.com/profile.php?id=100089684181878&ref=x', 'facebook'))
      .toBe('https://www.facebook.com/profile.php?id=100089684181878');
  });

  test('odbija običan tekst, tuđe domene, prazno i početnu stranicu', () => {
    expect(normalizeSourceUrl('Divan Tuzla', 'facebook')).toBeNull();
    expect(normalizeSourceUrl('https://www.youtube.com/OUMurabitun', 'instagram')).toBeNull();
    expect(normalizeSourceUrl('https://evilfacebook.com/x', 'facebook')).toBeNull();
    expect(normalizeSourceUrl('https://www.facebook.com/', 'facebook')).toBeNull();
    expect(normalizeSourceUrl('', 'facebook')).toBeNull();
    expect(normalizeSourceUrl(undefined, 'facebook')).toBeNull();
    expect(normalizeSourceUrl('javascript:alert(1)', 'facebook')).toBeNull();
  });
});

describe('toEventsUrl', () => {
  test('stranica s korisničkim imenom → upcoming_hosted_events', () => {
    expect(toEventsUrl('https://www.facebook.com/usfokus')).toBe('https://www.facebook.com/usfokus/upcoming_hosted_events');
  });

  test('profile.php, share i /p/ linkovi nisu podržani → null', () => {
    expect(toEventsUrl('https://www.facebook.com/profile.php?id=1')).toBeNull();
    expect(toEventsUrl('https://www.facebook.com/share/abc')).toBeNull();
    expect(toEventsUrl('https://www.facebook.com/p/UG-Savjet-61554006312184')).toBeNull();
  });
});

describe('planSource', () => {
  const orgs = [
    { _id: 'a', name: 'A', facebook: 'facebook.com/aaa', instagram: '' },
    { _id: 'b', name: 'B', facebook: 'Divan Tuzla', instagram: 'instagram.com/bbb' }
  ];

  test('daje URL-ove po izvoru i prijavljuje neupotrebljive', () => {
    const fb = planSource('fb_post', orgs);
    expect(fb.targets.map((t) => [t.org._id, t.url])).toEqual([['a', 'https://www.facebook.com/aaa']]);
    expect(fb.unusable).toEqual([{ org: orgs[1], value: 'Divan Tuzla' }]);
    expect(planSource('ig_post', orgs).targets.map((t) => t.org._id)).toEqual(['b']);
    expect(planSource('fb_event', orgs).targets[0].url).toBe('https://www.facebook.com/aaa/upcoming_hosted_events');
  });
});

describe('buildInput', () => {
  const urls = ['https://www.facebook.com/aaa'];
  test('svaki actor dobija svoja imena polja', () => {
    expect(buildInput('fb_post', urls, { limit: 5, since: '14 days' }))
      .toEqual({ startUrls: [{ url: urls[0] }], resultsLimit: 5, onlyPostsNewerThan: '14 days' });
    expect(buildInput('fb_event', urls, { limit: 5, since: '14 days' }))
      .toEqual({ startUrls: urls, maxEvents: 5 });
    expect(buildInput('ig_post', urls, { limit: 5, since: '14 days' }))
      .toEqual({ directUrls: urls, resultsType: 'posts', resultsLimit: 5, onlyPostsNewerThan: '14 days' });
  });
});

describe('normalizeItem', () => {
  test('FB objava: tekst + OCR plakata, prva slika', () => {
    const out = normalizeItem('fb_post', {
      url: 'https://www.facebook.com/aaa/posts/pfbid1',
      text: 'Pozivamo vas na predavanje',
      time: '2026-11-28T10:00:00.000Z',
      media: [{ ocrText: 'PETAK 19:00', photo_image: { uri: 'https://scontent.fbcdn.net/a.jpg' }, thumbnail: 'https://scontent.fbcdn.net/t.jpg' }]
    });
    expect(out).toEqual({
      source: 'fb_post',
      sourceUrl: 'https://www.facebook.com/aaa/posts/pfbid1',
      text: 'Pozivamo vas na predavanje\n\nTekst sa slike (OCR): PETAK 19:00',
      imageUrl: 'https://scontent.fbcdn.net/a.jpg',
      postedAt: new Date('2026-11-28T10:00:00.000Z')
    });
  });

  test('FB video: koristi thumbnail; permalink zadržava story_fbid', () => {
    const out = normalizeItem('fb_post', {
      url: 'https://www.facebook.com/permalink.php?story_fbid=pfbid2&id=100&__cft__=x',
      text: 't',
      media: [{ thumbnail: 'https://scontent.fbcdn.net/t.jpg' }]
    });
    expect(out.sourceUrl).toBe('https://www.facebook.com/permalink.php?story_fbid=pfbid2&id=100');
    expect(out.imageUrl).toBe('https://scontent.fbcdn.net/t.jpg');
    expect(out.postedAt).toBeNull();
  });

  test('FB event: spaja polja u tekst', () => {
    const out = normalizeItem('fb_event', {
      url: 'https://www.facebook.com/events/123/',
      name: 'Tribina', description: 'Opis', utcStartDate: '2026-12-05T18:00:00.000Z',
      dateTimeSentence: 'Saturday 19:00', address: 'Ferhadija 1, Sarajevo',
      location: { name: 'Mesdžid' }, organizedBy: 'A', imageUrl: 'https://scontent.fbcdn.net/e.jpg'
    });
    expect(out.sourceUrl).toBe('https://www.facebook.com/events/123');
    ['Tribina', 'Opis', '2026-12-05T18:00:00.000Z', 'Saturday 19:00', 'Ferhadija 1, Sarajevo', 'Mesdžid']
      .forEach((s) => expect(out.text).toContain(s));
    expect(out.imageUrl).toBe('https://scontent.fbcdn.net/e.jpg');
  });

  test('IG objava', () => {
    expect(normalizeItem('ig_post', {
      url: 'https://www.instagram.com/p/ABC/', caption: 'c', displayUrl: 'https://cdn/x.jpg', timestamp: '2026-11-20T10:00:04.000Z'
    })).toEqual({
      source: 'ig_post', sourceUrl: 'https://www.instagram.com/p/ABC', text: 'c',
      imageUrl: 'https://cdn/x.jpg', postedAt: new Date('2026-11-20T10:00:04.000Z')
    });
  });

  test('greške, otkazani/prošli eventi, tuđi URL i prazan sadržaj → null', () => {
    expect(normalizeItem('fb_post', { error: 'not_available', url: 'https://www.facebook.com/a' })).toBeNull();
    expect(normalizeItem('fb_post', { text: 'bez url-a' })).toBeNull();
    expect(normalizeItem('fb_post', { url: 'https://evil.example/x', text: 't' })).toBeNull();
    expect(normalizeItem('fb_event', { url: 'https://www.facebook.com/events/1', name: 'x', isCanceled: true })).toBeNull();
    expect(normalizeItem('fb_event', { url: 'https://www.facebook.com/events/1', name: 'x', isPast: true })).toBeNull();
    expect(normalizeItem('ig_post', { url: 'https://www.instagram.com/p/A' })).toBeNull();
  });
});

describe('fetchSource', () => {
  const orgs = [{ _id: 'a', name: 'A', facebook: 'facebook.com/AAA/' }];
  const fakeClient = (items, status = 'SUCCEEDED') => ({
    actor: jest.fn(() => ({ call: jest.fn(async () => ({ status, defaultDatasetId: 'd' })) })),
    dataset: jest.fn(() => ({ listItems: async () => ({ items }) }))
  });

  test('zove pravi actor i veže objavu za organizaciju preko inputUrl', async () => {
    const client = fakeClient([
      { inputUrl: 'https://www.facebook.com/AAA', url: 'https://www.facebook.com/AAA/posts/1', text: 't' },
      { error: 'x' }
    ]);
    const { items } = await fetchSource(client, 'fb_post', orgs, { limit: 5, since: '7 days' });
    expect(client.actor).toHaveBeenCalledWith(ACTORS.fb_post);
    expect(items).toHaveLength(1);
    expect(items[0].org).toBe(orgs[0]);
  });

  test('bez upotrebljivih URL-ova ne pokreće actor', async () => {
    const client = fakeClient([]);
    expect((await fetchSource(client, 'ig_post', orgs, { limit: 5 })).items).toEqual([]);
    expect(client.actor).not.toHaveBeenCalled();
  });

  test('neuspješan run baca grešku', async () => {
    await expect(fetchSource(fakeClient([], 'FAILED'), 'fb_post', orgs, { limit: 5 })).rejects.toThrow('FAILED');
  });
});
