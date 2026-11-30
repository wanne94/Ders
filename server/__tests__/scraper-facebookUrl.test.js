const { normalizeSourceUrl, planPages } = require('../services/scraper/facebookUrl');

describe('normalizeSourceUrl (stvarni oblici iz baze)', () => {
  test('dodaje https i čisti tracking parametre', () => {
    expect(normalizeSourceUrl('www.facebook.com/ugetihad')).toBe('https://www.facebook.com/ugetihad');
    expect(normalizeSourceUrl(' https://www.facebook.com/share/16RcDX8kvV/?mibextid=wwXIfr ')).toBe('https://www.facebook.com/share/16RcDX8kvV');
    expect(normalizeSourceUrl('https://m.facebook.com/aaa/')).toBe('https://www.facebook.com/aaa');
  });

  test('zadržava parametre koji identifikuju sadržaj', () => {
    expect(normalizeSourceUrl('https://www.facebook.com/profile.php?id=100089684181878&ref=x'))
      .toBe('https://www.facebook.com/profile.php?id=100089684181878');
    expect(normalizeSourceUrl('https://www.facebook.com/permalink.php?story_fbid=pfbid2&id=100&__cft__=x'))
      .toBe('https://www.facebook.com/permalink.php?story_fbid=pfbid2&id=100');
  });

  test.each([
    'Divan Tuzla',
    'https://www.instagram.com/oazatuzla',
    'https://evilfacebook.com/x',
    'https://www.facebook.com/',
    'javascript:alert(1)',
    '',
    undefined
  ])('odbija: %s', (value) => {
    expect(normalizeSourceUrl(value)).toBeNull();
  });
});

describe('planPages', () => {
  test('daje URL po organizaciji, prijavljuje neupotrebljive i preskače prazne', () => {
    const orgs = [
      { _id: 'a', name: 'A', facebook: 'facebook.com/aaa' },
      { _id: 'b', name: 'B', facebook: 'Divan Tuzla' },
      { _id: 'c', name: 'C', facebook: '', instagram: 'instagram.com/ccc' }
    ];
    expect(planPages(orgs)).toEqual({
      targets: [{ org: orgs[0], url: 'https://www.facebook.com/aaa' }],
      unusable: [{ org: orgs[1], value: 'Divan Tuzla' }]
    });
  });
});
