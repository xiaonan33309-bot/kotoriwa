const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CloudServices, codeFromLink } = require('../build/firebase.js');
const { connectedScreen, mockOffer, DAY } = require('../build/domain.js');
const { screens } = require('../build/screens.js');
const { randomUUID } = require('node:crypto');
const { AppState } = require('../build/state.js');
const { renderPage } = require('../build/ui/shell.js');
const { locales } = require('../build/policies.js');
const { notices, publicUrl, supportEmail } = require('../build/notices/index.js');
const cfg = {
  endpoint: 'https://gateway.invalid/kotoriwa',
  host: 'https://provider.invalid',
  authHost: 'test.firebaseapp.com',
};
const email = 'learner@example.com';
const action = 'https://' + cfg.authHost + '/__/auth/action?mode=signIn&oobCode=demo';
test('privacy notice is public, localized, and never triggers an API call', () => {
  const adapter = new CloudServices(cfg, () => assert.fail('unexpected request'));
  const state = new AppState('P01', adapter);
  assert.equal(connectedScreen('P01', adapter.user), 'P01');
  assert.deepEqual(Object.keys(notices).sort(), [...locales].sort());
  for (const locale of locales) {
    state.lang.preference = locale;
    const page = renderPage(state);
    assert(page.includes(notices[locale].policy));
    assert(page.includes('href="' + publicUrl('privacy',locale) + '"'));
    assert(page.includes('mailto:' + supportEmail));
    assert(!page.includes('example.com'));
    for (const route of ['A01','A03','U12']) {
      assert(renderPage(new AppState(route,adapter)).includes('data-go="P01"'));
    }
  }
});
test('only the configured Firebase action domain supplies login codes', () => {
  assert.equal(codeFromLink(action, cfg.authHost), 'demo');
  assert.equal(
    codeFromLink(
      action.replace('test.firebaseapp.com', 'test.firebaseapp.com.evil.invalid'),
      cfg.authHost,
    ),
    '',
  );
  assert.equal(codeFromLink(action.replace('signIn', 'resetPassword'), cfg.authHost), '');
});
test('mobile never sends UID or learner ID, coalesces simultaneous entries, and fails closed', async () => {
  const calls = [];
  let wrong = false;
  const adapter = new CloudServices(cfg, async (url, opts) => {
    assert.equal(url, cfg.endpoint);
    const { action, data } = JSON.parse(opts.body);
    calls.push(action);
    if (action === 'verify')
      return Response.json({
        profile: { email, name: 'demo', nick: 'test' },
        authTime: Date.now(),
        idToken: randomUUID(),
        refreshToken: randomUUID(),
        order: { ...mockOffer(Date.now(), 0), id: 'paid' },
        consented: true,
      });
    assert.equal(action, 'study');
    assert.deepEqual(data, {});
    return Response.json({
      href: (wrong ? 'https://other.invalid' : cfg.host) + '/sso/login?ticket=sample',
      expiresAt: Date.now() + 60000,
      until: Date.now() + 600000,
    });
  });
  assert.equal((await adapter.ippo.open('C01')).kind, 'reauth');
  await adapter.account.verify(email, action);
  const [first, second] = await Promise.all([adapter.ippo.open('L05'), adapter.ippo.open('L05')]);
  assert.equal(first.kind, 'hosted');
  assert.equal(second.kind, 'hosted');
  assert.deepEqual(calls, ['verify', 'study']);
  wrong = true;
  assert.equal((await adapter.ippo.open('L05')).kind, 'error');
  await assert.rejects(adapter.billing.create(), /UNAVAILABLE/);
  await adapter.account.signOut();
  assert.equal((await adapter.ippo.open('L05')).kind, 'reauth');
});

test('guest and unpaid accounts cannot navigate to learning or start a ticket request', async () => {
  const calls = [];
  const adapter = new CloudServices(cfg, async (_, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.action);
    assert.equal(body.action, 'verify');
    return Response.json({
      profile: { email, name: 'demo', nick: 'test' }, authTime: Date.now(),
      idToken: randomUUID(), refreshToken: randomUUID(), order: null, consented: false,
    });
  });
  const targets = Object.keys(screens).filter(id => /^(H01|L|C|F|D05|D08|D12|D13)/.test(id));
  for (const target of targets) assert.equal(connectedScreen(target, adapter.user), 'A01');
  assert.equal((await adapter.ippo.open('C01', true)).kind, 'reauth');
  await adapter.account.verify(email, action);
  for (const target of targets) assert.equal(connectedScreen(target, adapter.user), 'H02');
  assert.equal((await adapter.ippo.open('F04', true)).kind, 'denied');
  assert.equal(connectedScreen('M01', adapter.user), 'M01');
  assert.equal(connectedScreen('M07', adapter.user), 'H02');
  assert.equal(adapter.catalog.categories.length, 0);
  assert.deepEqual(calls, ['verify']);
});
test('sharing and credential renewal accompany the next ticket with no extra call', async () => {
  const calls = [];
  const adapter = new CloudServices(cfg, async (_, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.action);
    if (body.action === 'verify')
      return Response.json({
        profile: { email, name: 'demo', nick: 'test' }, authTime: Date.now(),
        idToken: randomUUID(), refreshToken: randomUUID(),
        order: { ...mockOffer(Date.now(), 0), id: 'order' }, consented: false,
      });
    assert.equal(body.action, 'study');
    assert.equal(body.data.acceptSharing, true);
    assert.equal(typeof body.data.refreshToken, 'string');
    assert(!opts.headers.Authorization);
    return Response.json({
      refreshed: { idToken: randomUUID(), refreshToken: randomUUID() },
      href: cfg.host + '/sso/login?ticket=example',
      expiresAt: Date.now() + 59000,
      until: Date.now() + DAY,
    });
  });
  await adapter.account.verify(email, action);
  assert.equal((await adapter.ippo.open('C01')).kind, 'denied');
  adapter.renewAt = 0;
  const grant = await adapter.ippo.open('C01', true);
  assert.equal(grant.kind, 'hosted');
  assert(!adapter.needsConsent);
  assert(grant.until <= adapter.user.sessionUntil);
  assert.equal(connectedScreen('F03', adapter.user), 'H01');
  assert.equal(connectedScreen('H01', adapter.user, grant.until + 32 * DAY), 'S02');
  adapter.user.sessionUntil = Date.now() - 1;
  assert.equal((await adapter.ippo.open('C01')).kind, 'reauth');
  assert.deepEqual(calls, ['verify', 'study']);
});
test('unpaid signup and Apple sandbox UI do not show placeholder messaging', async () => {
  const {appleStore,appleProduct}=require('../build/apple.js');
  const now=Date.now();
  const rows=[], order={ ...mockOffer(now,0),id:'98765' };
  const user={profile:{email,name:'Member',nick:'Tester'},order:null,authTime:now,consented:false};
  let offline=true;
  const native={postMessage:async input=>{
    rows.push(input.action);
    const row={status:'signed',transactionId:order.id,signedTransaction:'sample.transaction.signature'};
    if(input.action==='buy') {
      assert.equal(input.productId,appleProduct);
      return row;
    }
    if(input.action==='recover') return {items:[row]};
    if(input.action==='restore') return {items:[]};
    assert.equal(input.action,'finish');
    assert.equal(input.transactionId,order.id);
    return {status:'finished'};
  }};
  const adapter = new CloudServices(cfg,async (_,opts)=>{
    const {action,data}=JSON.parse(opts.body);
    rows.push(action);
    if(action==='verify') return Response.json({...user,idToken:randomUUID(),refreshToken:randomUUID()});
    if(action==='applePrepare') {
      assert.deepEqual(data,{period:order.period});
      return Response.json({payment:{period:order.period,productId:appleProduct,appAccountToken:randomUUID()}});
    }
    if(action==='profile') return Response.json({...user,order});
    assert.equal(action,'appleVerify');
    assert.deepEqual(Object.keys(data),['signedTransaction']);
    if(offline) throw Error('offline');
    return Response.json({...user,order,payment:{status:'paid',transactionId:order.id}});
  },appleStore(native));
  const prior=global.window;
  global.window={webkit:{messageHandlers:{kotoriwaStore:native}}};
  try {
    await adapter.account.verify(email,action);
    for (const locale of locales){
      for(const page of ['A02','A03','M01','M03','P02','P03','U07','U12','D02']) {
        const state=new AppState(page,adapter);
        state.lang.preference=locale;
        const html=renderPage(state);
        assert(!html.includes(state.lang.t('trial')));
        assert(!/Square|Firebase|undefined|NaN|storePayError/.test(html),locale+page);
        if(page==='M03'){
          assert(html.includes('data-go="storePay"'));
          assert(html.includes('data-go="restoreStore"'));
          assert(html.includes(state.lang.t('noauto')));
        }
      }
    }
    await assert.rejects(adapter.buy(order),/offline/);
    assert.equal(adapter.user.orders.length,0);
    assert.equal(rows.includes('finish'),false);
    offline=false;
    assert(await adapter.recover());
    assert.equal(adapter.user.orders[0].id,order.id);
    assert.deepEqual(rows,['verify','applePrepare','buy','appleVerify','recover','appleVerify','finish']);
    await assert.rejects(adapter.buy(order),/ALREADY/);
    await adapter.recover(true);
    assert.deepEqual(rows.slice(-2),['restore','profile']);
  } finally {
    if (prior) global.window=prior;else delete global.window;
  }
});
test('closing an account clears credentials but distinguishes pending upstream deletion',async()=>{
  const ref=randomUUID();
  const adapter=new CloudServices(cfg,async (_,opts)=>{
    const {action,data}=JSON.parse(opts.body);
    if(action==='verify') return Response.json({idToken:randomUUID(),refreshToken:randomUUID(),
      profile:{email,name:'User',nick:'Demo'},authTime:Date.now(),consented:true,order:null});
    assert.equal(action,'close');
    assert.deepEqual(data,{confirm:'DELETE'});
    return Response.json({requestId:ref,authPending:false,providerPending:true});
  });
  await adapter.account.verify(email,action);
  assert.equal(await adapter.account.requestClosure(),ref);
  assert.equal(connectedScreen('D03',adapter.user),'D03');
  assert.equal(adapter.user.signedIn,false);
  assert.equal(adapter.user.profile.email,'');
  assert.equal(adapter.user.closurePending,true);
  await assert.rejects(adapter.reload(),/AUTH/);
  for(const locale of locales){
    const state=new AppState('D03',adapter);
    state.lang.preference=locale;
    const html=renderPage(state);
    assert(html.includes(state.lang.t('closePending')));
    assert(!html.includes(state.lang.t('closeDone')));
    assert(!html.includes(email));
  }
});
test('staging study fixtures require a paid session, never issue a ticket, and clear on logout',async()=>{
  const calls=[];
  let order=null;
  const staging={...cfg,studyPreview:true,authHost:'kotoriwa-staging.firebaseapp.com'};
  const adapter=new CloudServices(staging,async(_,opts)=>{
    const {action}=JSON.parse(opts.body);
    calls.push(action);
    return Response.json({idToken:randomUUID(),refreshToken:randomUUID(),order,
      profile:{email,name:'Study',nick:'Demo'},authTime:Date.now(),consented:false});
  });
  assert.equal(new CloudServices({...cfg,studyPreview:true}).studyPreview,false);
  assert.equal(connectedScreen('C01',adapter.user,Date.now(),true),'A01');
  await adapter.account.verify(email,action.replace(cfg.authHost,staging.authHost));
  assert.equal(connectedScreen('C01',adapter.user,Date.now(),true),'H02');
  await assert.rejects(adapter.ippo.ask('test','unpaid'),/DENIED/);
  order={...mockOffer(Date.now(),0),id:'one'};
  await adapter.reload();
  assert.equal(connectedScreen('C01',adapter.user,Date.now(),true),'C01');
  assert.equal(connectedScreen('C01',adapter.user),'H01');
  assert.equal(connectedScreen('M04',adapter.user,Date.now(),true),'H01');
  assert.equal(adapter.studyPreview,true);
  const lesson=adapter.catalog.lessonList('ori').find(l=>l.completeAllowed);
  assert.ok(lesson);
  await adapter.ippo.complete(lesson);
  await adapter.ippo.ask('practice','local');
  assert.deepEqual(adapter.finished,[lesson.id]);
  assert.deepEqual(calls,['verify','profile']);
  await adapter.account.signOut();
  assert.equal(adapter.finished.length,0);
  assert.equal(connectedScreen('F01',adapter.user,Date.now(),true),'A01');
});
