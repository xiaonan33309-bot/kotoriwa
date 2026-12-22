const { assert, root, issues, run, go, fs, path, url } = require('./base.cjs');
let actions = 0,
  routes = [],
  tests = [];
run(async (page) => {
  const p = await page(390, 808);
  const current = () => p.locator('.screen').getAttribute('data-p');
  const see = async (id) => {
    try {
      await p.locator('.screen[data-p="' + id + '"]').waitFor({ state: 'visible' });
      routes.push(id);
    } catch {
      throw Error(
        'expected ' +
          id +
          ' got ' +
          (await current()) +
          ' after ' +
          actions +
          ' ' +
          routes.slice(-4) +
          ' ' +
          (await p.locator('.screen').innerText()).slice(0, 180),
      );
    }
  };
  const press = async (k, id) => {
    const selector = k.startsWith('.') ? k : '[data-go="' + k + '"]';
    let loc = p.locator(selector).filter({ visible: true });
    if ((await loc.count()) > 1) {
      const modal = p.locator('.dialog ' + selector);
      if (await modal.count()) loc = modal;
      else loc = loc.first();
    }
    await loc.tap();
    actions++;
    if (id) await see(id);
  };
  const start = async (id) => {
    await go(p, id);
    await see(id);
  };
  const check = async (label) => {
    tests.push(label);
    console.log('ok', label);
  };
  const back = async (id) => {
    await p.evaluate(() => window.kotoriwaBack());
    actions++;
    await see(id);
  };
  const pathFlow = async (items) => {
    for (const item of items.split(' ')) {
      const [key, id] = item.split(':');
      await press(key, id ?? key);
    }
  };
  const field = (k) => p.locator('[name="' + k + '"]');
  const has = async (txt) => assert((await p.locator('.screen').innerText()).includes(txt), txt);
  try {
    await p.goto(url);
    await see('H01');
    assert((await p.title()).includes('Kotoriwa'));
    assert.equal(await p.locator('.nav .tab').count(), 3);
    await p.locator('.sim').tap();
    assert.equal(await p.locator('.inspector .index-grid').last().locator('button').count(), 90);
    await press('preview-A01', 'A01');
    await press('A03', 'A03');
    await field('name').fill('小周');
    await field('nick').fill('Koto & 小周');
    await field('email').fill('test@example.com');
    await press('P01', 'P01');
    await back('A03');
    assert.equal(await field('name').inputValue(), '小周');
    await press('A06', 'A06');
    await press('set-ja', 'A03');
    assert.equal(await p.locator('.screen').getAttribute('lang'), 'ja-JP');
    await press('A06', 'A06');
    await press('set-auto', 'A03');
    await press('send', 'A03');
    assert.equal(await p.locator('.toast').count(), 1);
    await field('agree').check();
    await press('send', 'A04');
    await press('resend', 'D09');
    await back('A04');
    await press('D06', 'D06');
    await field('cross').fill('abc@example.com');
    await press('verifyOther', 'D06');
    await p.locator('.error').waitFor();
    await field('cross').fill('test@example.com');
    await press('verifyOther', 'H02');
    await check('signup, validation, language persistence, cross-device');
    await pathFlow('U01 U02:U04 membership:M01 M02 M01 M03 D05');
    await back('M03');
    await pathFlow('D05 create:M04 D04');
    await back('M04');
    await pathFlow('pay:M05 recheck:H05 recheck:M07');
    await pathFlow('L05:D12 acceptShare:D13 providerTerms:P01');
    await back('D13');
    await pathFlow('acceptTerms:L04 lv3:L04 levelDone:L05');
    await has('JLPT N3');
    await check('current month payment, payment acknowledgement, separate consents');
    await pathFlow('L03 C01 C04 C07 course-bn:C08');
    assert.equal(await p.locator('[data-lesson]').count(), 46);
    await pathFlow('lesson-1:C09 playing:C09');
    await p.waitForFunction(() => document.querySelector('#elapsed')?.textContent === '00:01');
    await press('playing', 'C09');
    await press('complete', 'C09');
    await p.locator('.completed').waitFor();
    await pathFlow('F11 question-meaning:F12');
    await field('question').fill('testing');
    await press('ask', 'F11');
    await back('C09');
    await press('nextLesson', 'C09');
    assert.equal(await p.locator('.player6').count(), 0);
    await back('C08');
    await press('lesson-45', 'C09');
    await back('C08');
    assert((await p.locator('.view').evaluate((el) => el.scrollTop)) > 200);
    await check('46 lessons, player state, completion, question, next and scroll restoration');
    await start('H01');
    await pathFlow('C01 C03 C10 jlpt-4:C11');
    assert.equal(await p.locator('[data-lesson]').count(), 15);
    await back('C10');
    await pathFlow('L03 F01 F02');
    await back('F01');
    await pathFlow('L03 F04 train-reading:F03');
    await has('阅读');
    await pathFlow('L03 F05 word-2:F06');
    await has('N2');
    await pathFlow('L03 F07 episode-3:F07 playing:F07 episode-1:F07');
    assert.equal(await p.locator('#elapsed').innerText(), '00:00');
    await pathFlow('L03 F08 L06 L03 F10 guide-bn:F10');
    await check('JLPT, tests, training, vocabulary, radio, certificates and user guide');
    await start('U01');
    await pathFlow('U07 U08');
    await field('display').fill('A & B <C>');
    await back('D07');
    await press('back', 'U08');
    assert.equal(await field('display').inputValue(), 'A & B <C>');
    await press('saveNick', 'U07');
    await p.locator('.seed').waitFor();
    await has('A & B <C>');
    assert.equal(await p.locator('C').count(), 0);
    await back('U01');
    await pathFlow('U12 S01 D01 logout:A01 A02');
    await field('email').fill('abc');
    await press('send', 'D10');
    await field('email').fill('rafi@example.com');
    await pathFlow('send:A04 verified:H01 U01');
    await has('A & B <C>');
    await pathFlow('U12 D02 closeAccount:D03 U12');
    await check('display name, escaping, sign-out, invalid email, mock sign-in, closure');
    await start('H01');
    await pathFlow('membership:M10 M11 create:M04 pay:M05 recheck:M12');
    await back('H01');
    await pathFlow('membership:M10 D15 nextOrder:U03');
    await check('renewal and duplicate purchase guard');
    await start('H02');
    await pathFlow('M01 M02 M03 D05 create:M04 pay:M05 recheck:M08 home:H04 U03');
    await check('scheduled month');
    await start('M04');
    await pathFlow('D04 cancelPayment:P04 recheck:U02');
    await start('H01');
    await pathFlow('U01 U02 order-1:U06 U11');
    await field('support').fill('test');
    await pathFlow('makeDraft:P06 home:H01');
    await check('cancel, refunds and unsent support draft');
    for (const [key, end] of [
      ['M01-failed', 'M06'],
      ['M01-conflict', 'M09'],
      ['M01-delayed', 'P05'],
      ['H01-ticket', 'L02'],
      ['H01-error', 'D08'],
    ]) {
      await start('H01');
      await press('inspect');
      await press('preview-' + key, key.slice(0, 3));
      if (key.startsWith('M')) {
        await pathFlow('M03 D05 create:M04');
        await press('pay', end === 'M06' ? end : 'M05');
        if (end !== 'M06') await press('recheck', end === 'M09' ? end : 'H05');
        if (end === 'P05') await press('recheck', end);
      } else await press('C01', end);
    }
    await check('failure, conflict, delayed activation, expired ticket, provider error');
    await start('A05');
    await press('resend', 'A04');
    await start('H03');
    await pathFlow('M01 P02 P03 U11');
    await start('H06');
    await pathFlow('U10 U11');
    await start('H06');
    await pathFlow('retryHome:D14');
    await see('H01');
    await start('S03');
    await pathFlow('U03 copy:D11');
    await back('U03');
    await start('U05');
    await pathFlow('U02');
    await start('U01');
    await pathFlow('U07 U09 U11');
    await start('L01');
    await pathFlow('launch:L05 L03 C01 C02 topic-0:C11');
    await back('C02');
    await back('C01');
    await pathFlow('C05 C12 care-version:C11');
    await back('C12');
    await back('C05');
    await back('C01');
    await pathFlow('C06 topic-0:C11');
    await start('F09');
    await has('PDF');
    await back('L03');
    await check(
      'link expiry, expired and offline profiles, account recovery, legal, course variants and clipboard',
    );
    await start('H01');
    await p.evaluate(() => {
      for (let i = 0; i < 35; i++) {
        window.kotoriwaPause();
        window.kotoriwaResume();
      }
    });
    await see('H01');
    await p.evaluate(() => {
      const n = Date.now() + 31 * 86400000;
      Date.now = () => n;
      window.kotoriwaResume();
    });
    await see('S02');
    await check('35 resumes and expiry gate');
    assert.equal(new Set(routes).size, 90);
    console.log('actions', actions, 'routes', new Set(routes).size);
  } finally {
    fs.writeFileSync(path.join(root, 'flows.json'), JSON.stringify({ actions, routes, tests, issues }));
    await p.screenshot({ path: path.join(root, 'last.png') });
  }
}).catch((e) => {
  console.error(e.message.slice(0, 640), issues.slice(0, 2));
  process.exitCode = 1;
});
