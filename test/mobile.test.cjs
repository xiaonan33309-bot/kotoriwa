const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolveLocale, locales } = require('../build/policies.js');
const {
  membership,
  DAY,
  mockOffer,
  refreshDeadline,
  midnight,
  escapeText,
} = require('../build/domain.js');
const { LocalServices, seed } = require('../build/mock/services.js');
const { screens } = require('../build/screens.js');
const { AppState } = require('../build/state.js');
const { renderPage } = require('../build/ui/shell.js');
const time = Date.parse('2026-12-18T08:12:00+09:00');
const app = (id) => new LocalServices('test', id, false);
test('language defaults, manual override, region and script variants', () => {
  assert.equal(resolveLocale('auto', ['fr', 'ja-JP', 'es']), 'ja');
  assert.equal(resolveLocale('auto', ['zh-Hant']), 'zh');
  assert.equal(resolveLocale('auto', ['bn_BD']), 'bn');
  assert.equal(resolveLocale('de', ['th']), 'de');
  assert.equal(resolveLocale('auto', ['fr']), 'en');
});
test('all languages contain all parameter placeholders', () => {
  const base = require('../src/locales/zh.json');
  const slots = (v) => v.match(/{[^}]*}/g)?.sort() ?? [];
  for (const l of locales) {
    const file = require('../src/locales/' + l + '.json');
    assert.deepEqual(Object.keys(file).sort(), Object.keys(base).sort());
    for (const [k, v] of Object.entries(file)) {
      assert(v.trim());
      assert.deepEqual(slots(v), slots(base[k]));
    }
  }
});
test('90 mobile states, including 15 D routes, render in nine languages', () => {
  const all = Object.keys(screens);
  assert.equal(all.length, 90);
  assert.equal(all.filter((k) => k.startsWith('D')).length, 15);
  for (const route of all) {
    assert.match(route, /^[AHMUCLFDPS]\d\d$/);
    const state = new AppState(route, app(route));
    for (const l of locales) {
      state.lang.preference = l;
      const html = renderPage(state);
      assert(html.includes('data-p="' + route + '"'));
      assert(!/undefined|NaN|\uFFFD|{terms}|{n}/.test(html), route);
      if (route === 'C08') assert.equal(html.match(/data-lesson=/g).length, 46);
      if (route === 'C11') assert.equal(html.match(/data-lesson=/g).length, 15);
    }
  }
});
test('month boundaries are expressed in Japan time, including leap years', () => {
  assert.equal(mockOffer(time, 0).days, 14);
  assert.equal(mockOffer(time, 1).period, '2027-01');
  assert.equal(mockOffer(Date.parse('2028-01-31T15:00:00Z'), 0).days, 29);
  assert.equal(mockOffer(Date.parse('2028-02-29T23:59:59+09:00'), 0).days, 1);
});
test('the fee is JPY 1000 for every start date, next month and renewals', async () => {
  for (const stamp of [
    '2028-02-01T00:00:00+09:00',
    '2028-02-15T12:00:00+09:00',
    '2028-02-29T23:59:59+09:00',
    '2026-12-31T23:59:59+09:00',
  ]) {
    for (const offset of [0, 1]) assert.equal(mockOffer(Date.parse(stamp), offset).yen, 1000);
  }
  const client = app('H01');
  const next = client.billing.offers()[1];
  await assert.rejects(() => client.billing.create({ ...next, yen: 1999 }), /OFFER_CHANGED/);
  const renewal = await client.billing.create(next);
  assert.equal(renewal.renewal, true);
  assert.equal(renewal.yen, 1000);
  assert.equal((await client.billing.checkout(renewal.id)).yen, 1000);
  assert.equal((await client.billing.recheck(renewal.id)).yen, 1000);
});
test('all nine languages show the full fee on plans, checkout, orders and refunds', () => {
  const counts = {
    M01: 3,
    M02: 3,
    M03: 1,
    M04: 1,
    M05: 1,
    M11: 1,
    P02: 1,
    U02: 2,
    U03: 1,
    U05: 1,
    U06: 1,
  };
  for (const [route, count] of Object.entries(counts)) {
    const state = new AppState(route, app(route));
    for (const l of locales) {
      state.lang.preference = l;
      const html = renderPage(state);
      assert.equal(html.split(state.lang.amount(1000)).length - 1, count, route + '/' + l);
    }
  }
});
test('expired and future memberships cannot unlock study', () => {
  const u = seed('H01', time);
  assert.equal(membership(u, u.orders[0].end - 1).state, 'active');
  assert.equal(membership(u, u.orders[0].end).state, 'expired');
  assert.equal(membership(seed('H04', time), time).state, 'scheduled');
  assert.equal(membership(seed('H05', time), time).state, 'pending');
  assert.equal(membership(seed('S03', time), time).state, 'paused');
  assert.equal(membership(seed('M09', time), time).state, 'conflict');
});
test('same-day free login, contiguous paid renewal and expired login ceiling', () => {
  assert.equal(seed('H02', time).sessionUntil, midnight(time) + DAY);
  assert.equal(seed('H04', time).sessionUntil, midnight(time) + DAY);
  const member = seed('M12', time);
  assert.equal(member.sessionUntil, time + 30 * DAY);
  const end = member.sessionUntil;
  refreshDeadline(member, end + 1);
  assert.equal(member.sessionUntil, end);
});
test('a duplicate checkout cannot create a second month or grant access by itself', async () => {
  const client = app('H02'),
    o = client.billing.offers()[0];
  const [a, b] = await Promise.all([client.billing.create(o), client.billing.create(o)]);
  assert.equal(a.id, b.id);
  assert.equal(client.user.orders.length, 1);
  await client.billing.checkout(a.id);
  assert.equal(membership(client.user).state, 'free');
  await client.billing.recheck(a.id);
  assert.equal(membership(client.user).state, 'pending');
  assert.equal((await client.ippo.open('C01')).kind, 'denied');
  await client.billing.recheck(a.id);
  assert.equal(membership(client.user).state, 'active');
  assert.equal((await client.ippo.open('C01')).kind, 'session');
});
test('mock authentication consumes the challenge once and checks exact mailbox', async () => {
  const client = app('A01'),
    profile = { email: 'demo@example.com', name: 'Sample', nick: 'あ' };
  await client.account.requestLink(profile, true);
  assert.equal(await client.account.verify('wrong@example.com'), 'mismatch');
  assert.equal((await client.account.verify(profile.email)).profile.nick, 'あ');
  assert.equal(await client.account.verify(profile.email), 'expired');
  assert.equal(membership(client.user).state, 'free');
});
test('provider consents require order and no repeated completion', async () => {
  const client = app('M07');
  await assert.rejects(() => client.ippo.accept('terms'));
  await client.ippo.accept('share');
  await client.ippo.accept('terms');
  await client.ippo.chooseLevel(3);
  assert.equal(client.user.level, 3);
  const list = client.catalog.lessonList('ori');
  await client.ippo.complete(list[0]);
  await client.ippo.complete(list[0]);
  assert.equal(client.finished.length, 1);
  await assert.rejects(() => client.ippo.complete(list[1]));
});
test('untrusted display values are treated as text', () => {
  assert.equal(escapeText('<img src="x">'), '&lt;img src=&quot;x&quot;&gt;');
  const state = new AppState('U01', app('U01'));
  state.user.profile.nick = '<svg onload="x()">';
  assert(!renderPage(state).includes('<svg onload='));
});
test('both native applications use identical assets with networking disabled', () => {
  const a = fs.readFileSync('android/app/src/main/assets/client.html', 'utf8');
  assert.equal(a, fs.readFileSync('ios/Kotoriwa/Resources/client.html', 'utf8'));
  assert(a.includes("connect-src 'none'"));
  assert(!/serviceWorker|<script [^>]*src=|<meta name="kotoriwa-cloud"/.test(a));
  assert(
    !fs
      .readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
      .includes('android.permission.INTERNET'),
  );
});
