// Obrada novih objava: ekstrakcija, odluka, upis. `done` su ključevi koji se više ne obrađuju.
const { matchDaija, sameSurname } = require('../scraper/matchDaija');
const { decide, findOrg, cityFromAddress } = require('./decide');

async function run({ posts, snapshot, deps, confirm, now, maxPublish, relaxed, before }) {
  const lectures = [...snapshot.lectures];
  const known = new Set(snapshot.sourceUrls);
  const items = [];
  const done = [];
  let published = 0;

  for (const post of posts) {
    if (known.has(post.sourceUrl)) {
      if (confirm) done.push(post.key);
      continue;
    }
    try {
      // Bez plakata se ne odlučuje: neuspjelo preuzimanje se pokušava idući put
      const imageBuffer = post.imageUrl ? await deps.download(post) : null;
      const pageOrg = findOrg({ pageUrl: post.pageUrl, name: '' }, snapshot.orgs);
      const extracted = await deps.extract({
        item: { text: post.text, postedAt: new Date(post.postedAt * 1000) },
        orgName: pageOrg?.name?.trim() || post.handle,
        // I blokirani, da im se ime tačno prepozna prije preskakanja
        daijaNames: [...snapshot.daije, ...(snapshot.blockedDaije || [])].map((d) => d.name),
        imageBuffer
      });
      // Organizator s plakata ima prednost: stranice dijele i tuđe objave
      const org = extracted.organizationName
        ? findOrg({ pageUrl: null, name: extracted.organizationName }, snapshot.orgs)
        : pageOrg;
      if (!extracted.city && !org?.city) {
        const city = cityFromAddress(extracted.address || org?.address, snapshot.places);
        if (city) {
          const notes = [extracted.notes, 'Grad dopunjen iz ranijih predavanja iste adrese.'].filter(Boolean).join(' ');
          Object.assign(extracted, { city, notes });
        }
      }
      const daija = matchDaija(extracted.daijaName, snapshot.daije);
      // Jedan po jedan: dvostruki zapis istog imena ne smije poništiti pogodak
      const rejectedDaija = (snapshot.rejectedDaije || []).some((d) => matchDaija(extracted.daijaName, [d]));
      const blockedDaija = (snapshot.blockedDaije || []).some((d) => matchDaija(extracted.daijaName, [d]));
      // Pogrešno pročitano ime blokiranog ne smije proći kao novi predavač
      const blockedSurname = (snapshot.blockedDaije || []).some((d) => sameSurname(extracted.daijaName, d.name));
      // Današnji termin "poslije <namaza>": vrijeme namaza govori je li već prošao
      const prayerTime = deps.prayerTime && extracted.date === now.date && !extracted.time && extracted.afterPrayer
        ? await deps.prayerTime({
          city: extracted.city || org?.city, date: new Date(`${extracted.date}T00:00:00.000Z`), prayer: extracted.afterPrayer
        })
        : null;
      let { action, reasons } = decide({
        extracted, text: post.text, daija, org, hasImage: Boolean(imageBuffer), lectures, now, relaxed, before, rejectedDaija, blockedDaija, blockedSurname, prayerTime
      });

      if (action === 'publish' && published >= maxPublish) {
        action = 'review';
        reasons = [`više od ${maxPublish} objava u jednom pokretanju`];
      }
      const cancelled = reasons.some((r) => r.startsWith('moguće otkazivanje'));
      // Naslov upozorava admina, jer odobravanje pravi novo predavanje
      const final = cancelled ? { ...extracted, title: `OTKAZANO: ${extracted.title}`.slice(0, 120) } : extracted;

      if (confirm && (action === 'publish' || action === 'review')) {
        const result = await deps.apply({ action, reasons, post, imageBuffer, extracted: final, daija, org });
        if (result.status === 'exists') action = 'duplicate';
      }
      if (action === 'publish') published++;
      if (action === 'publish' || action === 'review') {
        lectures.push({
          title: extracted.title, date: extracted.date, city: extracted.city || org?.city,
          organization: org?.name || extracted.organizationName, organizationId: org?._id, daija: daija?._id,
          daijaName: extracted.daijaName, time: extracted.time, afterPrayer: extracted.afterPrayer
        });
      }
      items.push({ post, action, reasons, extracted: final, daija, org });
      if (confirm) done.push(post.key);
    } catch (error) {
      // Istekao FB link slike se ne može obnoviti: ponavljanje bi vraćalo istu grešku
      if (post.key.startsWith('fb:') && error.response?.status === 403) {
        items.push({ post, action: 'skip', reasons: ['link slike je istekao'] });
        if (confirm) done.push(post.key);
        continue;
      }
      items.push({ post, action: 'error', reasons: [error.message] });
    }
  }
  return { items, done };
}

module.exports = { run };
