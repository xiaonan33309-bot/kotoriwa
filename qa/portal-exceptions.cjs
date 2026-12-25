// Run from the project root with Playwright. Every browser request is intercepted.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const engine=process.argv[2]||'chromium';
const fixed=Date.parse('2026-12-31T23:57:00+09:00');
const period='2026-12', next='2027-01';
const email='portal@example.invalid';
const account={profile:{email,name:'Sample',nick:'Sample'},idToken:'fixture',order:null,upcoming:null,checkoutEnabled:true};
const order={period, start:fixed, yen:1000};
const endpoint='https://demo.web.app/';
const action=k=>'[data-action="'+k+'"]';
const fields=k=>'[name="'+k+'"]';
const browserOptions={viewport:{width:320,height:568},locale:'ja-JP',isMobile:true,hasTouch:true,serviceWorkers:'block'};
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 let ok=0,failed=0;
 async function check(key,fn) {
  const context=await browser.newContext(browserOptions);
  context.setDefaultTimeout(4500);
  const page=await context.newPage();
  const calls=[],errors=[];
  const state={profile:account,items:[],attempt:'ALREADY',code:null,session:true,expected:null};
  context.on('weberror',()=>errors.push('pageerror'));
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.origin!=='https://demo.web.app'){state.outgoing=(state.outgoing||0)+1;return r.abort()}
   if(/^\/icons\/[\w-]+\.svg$/.test(u.pathname)||['/','/member.css','/member.js','/labels.js','/terms.html'].includes(u.pathname))return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
   if(u.pathname!=='/api')return r.abort();
   const {action:a,data:d}=r.request().postDataJSON(); calls.push({a,d});
   if(a==='send'&&state.limited)return r.fulfill({status:429,json:{code:'LIMIT'}});
   if(a==='send')return r.fulfill({json:{ok:true}});
   if(a==='verify'&&state.verifyError)return r.fulfill({status:400,json:{code:state.verifyError}});
   if(a==='verify')return r.fulfill({json:state.profile});
   if(a==='profile'){
    if(state.code)return r.fulfill({status:401,json:{code:state.code}});
    return r.fulfill({json:state.profile});
   }
   if(a==='orders')return r.fulfill({json:{items:state.items,before:state.before||null}});
   if(a==='squareCheckout'&&state.reply)return r.fulfill({json:state.reply});
   if(a==='squareCheckout')return r.fulfill({status:409,json:{code:state.attempt}});
   return r.abort();
  });
  const idle=()=>page.waitForFunction(()=>!document.getElementById('panel').inert);
  const goto=async()=>{
   await page.addInitScript(({t,s,e})=>{
    Date.now=()=>t;
    if(s)sessionStorage.setItem('session','fixture');
    if(e)sessionStorage.setItem('period',e);
   },{t:fixed,s:state.session,e:state.expected});
   await page.goto(endpoint+(state.expected?'?return=1':''));
   await page.waitForSelector('#panel[data-screen]');
   await idle();
  };
  const press=async s=>{await page.locator(s).click();await idle()};
  const tap=a=>press(action(a)),submit=()=>press('[type=submit]');
  const fill=(k,v)=>page.fill(fields(k),v);
  const any=a=>page.locator(action(a)).count();
  const count=a=>calls.filter(e=>e.a===a).length;
  try{
   await fn({page,state,calls,goto,tap,submit,fill,any,count,idle});
   assert.deepEqual(errors,[]);
   console.log('PORTAL OK '+key);ok++;
  }catch(e){
   failed++;
   const line=String(e.stack).split('\n').find(l=>/portal-exceptions\.cjs:\d+/.test(l))?.match(/cjs:(\d+)/)?.[1];
   console.log('PORTAL FAIL '+key+' '+e.name+' at '+line);
  }finally{await context.close()}
 }
 try{
  for(const key of ['name','nick'])await check('trim-'+key,async({page,state,goto,tap,submit,fill,count})=>{
   state.session=false;await goto();await tap('register');await fill('email',email);
   await fill('name','Test');await fill('nick','Test');await fill(key,key==='name'?'\u3000':'   ');
   await page.check(fields('consent'));await submit();
   assert.equal(count('send'),0);
   assert.equal(await page.getAttribute('#panel','data-screen'),'register');
  });
  await check('verify-invalid-and-nested',async({state,goto,submit,fill,any,count,calls})=>{
   state.session=false;await goto();await fill('email',email);await submit();
   await fill('link','incomplete');await submit();assert.equal(count('verify'),0);
   const base='https://demo.firebaseapp.com/__/auth/';
   await fill('link',base+'links?link='+encodeURIComponent(base+'action?mode=signIn&oobCode=sample'));await submit();
   assert.equal(count('verify'),1);assert.equal(calls.find(x=>x.a==='verify').d.register,false);
   assert.equal(await any('logout'),1);
  });
  for(const reason of ['ALREADY','PENDING'])await check('concurrent-'+reason,async({state,goto,tap,submit,any,count,page})=>{
   await goto();await tap('select0');await page.check(fields('consent'));
   state.attempt=reason;
   state.profile=reason==='ALREADY'?{...account,order}:{...account,pendingPeriod:period,checkoutState:'checking'};
   await submit();
   assert.equal(count('squareCheckout'),1);
   assert.equal(await any('select0'),0);
   assert.equal(await page.locator('.active').count(),reason==='ALREADY'?1:0);
   assert.equal(await any('refresh'),1);
  });
  for(const reason of ['cancelled','refunded','review','checking'])await check('return-'+reason,async({state,goto,any,tap,page,calls,count})=>{
   state.expected=period;state.profile={...account,checkoutState:reason,
     accessState:reason==='refunded'?'revoked':reason==='review'?'review':'inactive'};
   await goto();
   assert.equal(calls[0].d.reconcile,period);
   assert.equal(await page.locator('.active').count(),0);
   assert.equal(await any('select0'),['cancelled','refunded'].includes(reason)?1:0);
   assert.equal(await any('select1'),0);
   if(reason==='checking'){state.profile={...account,order};await tap('refresh');assert.equal(await page.locator('.active').count(),1)}
   assert.equal(count('squareCheckout'),0);
  });
  await check('review-on-login',async({state,goto,any})=>{
   state.profile={...account,accessState:'review'};await goto();
   assert.equal(await any('select0'),0);assert.equal(await any('select1'),0);
  });
  await check('rollover-does-not-charge-old-month',async({state,goto,tap,page,submit,any,count})=>{
   await goto();await tap('select0');await page.check(fields('consent'));
   await page.evaluate(t=>{Date.now=()=>t},fixed+180000);
   state.profile={...account,order:{...order,period:next,start:fixed+180000}};
   await submit();assert.equal(count('squareCheckout'),0);assert.equal(await any('select0'),0);
   assert.equal(await page.locator('.active').count(),1);
  });
  await check('prepaid-tail-retry-after-login',async({page,state,goto,any,tap,calls})=>{
   state.profile={...account,order,paidThrough:'2027-11',pendingPeriod:'2027-12',
      pendingPlans:[{period:'2027-12',termStart:'2027-12',duration:6,totalJPY:6000}],checkoutState:'open'};
   await goto();assert.equal(await any('select1'),0);
   await tap('refresh');assert.equal(calls.at(-1).d.reconcile,'2027-12');
   assert.equal(await any('select1'),1);
   await tap('select1');
   assert.match(await page.locator('#panel').innerText(),/6,000/);
   assert.match(await page.locator('#panel').innerText(),/2028年5月31日/);
  });
  await check('stale-extension-never-silently-moves',async({page,state,goto,any,tap,submit,count})=>{
   state.profile={...account,order,paidThrough:'2027-02'};
   await goto();await tap('select1');await page.check(fields('consent'));
   state.attempt='OVERLAP';state.profile={...account,order,paidThrough:'2027-05'};
   await submit();assert.equal(count('squareCheckout'),1);assert.equal(await any('select1'),1);
   assert.match(await page.locator('.active').innerText(),/2027年5月31日/);
   await tap('select1');assert.equal(await page.isChecked(fields('consent')),false);
   assert.equal(count('squareCheckout'),1);
  });
  await check('pending-next-and-order-paging',async({page,state,goto,tap,any,calls})=>{
   state.profile={...account,order,pendingPeriod:next};await goto();
   assert.equal(await any('select1'),0);assert.equal(await page.locator('.active').count(),1);
   state.items=[{ref:'sample-next',period:next,state:'squarePending',yen:1000,timestamp:fixed}];
   state.before=next;await tap('orders');
   assert.match(await page.locator('#panel').innerText(),/決済待ち/);
   state.items=[{ref:'sample-old',period,state:'refunded',yen:1000,timestamp:fixed}];
   state.before=null;await tap('more');assert.equal(calls.at(-1).d.before,next);
   assert.equal(await page.locator('.order').count(),2);
   assert.match(await page.locator('#panel').innerText(),/返金済み/);assert.equal(await any('more'),0);
   await tap('account');await tap('logout');await page.click('[data-confirm-logout]');assert.equal(await any('register'),1);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('session')),null);
  });
  await check('checkout-return-network-retry-preserves-session',async({state,page,goto,any,tap,calls})=>{
   state.expected=period;state.code='UNAVAILABLE';await goto();
   assert.equal(await page.getAttribute('#panel','data-screen'),'recover');
   assert.equal(await any('select0'),0);
   assert.equal(await page.locator('#install a[href]').count(),0);
   assert.ok(await page.evaluate(()=>sessionStorage.getItem('session')));
   state.code=null;state.profile={...account,order};await tap('refresh');
   assert.equal(calls.at(-1).d.reconcile,period);
   assert.equal(await page.locator('.active').count(),1);
   assert.equal(calls.filter(x=>x.a==='squareCheckout').length,0);
  });
  for(const enabled of [false,undefined])await check('closed-portal-'+enabled,async({state,any,goto,tap,count})=>{
   state.profile={...account,checkoutEnabled:enabled};await goto();
   assert.equal(await any('select0'),0);assert.equal(await any('select1'),0);
   assert.equal(count('squareCheckout'),0);await tap('orders');assert.equal(await any('account'),1);
  });
  await check('hold-blocks-retry',async({state,page,goto,tap,submit,any,count})=>{
   await goto();await tap('select0');await page.check(fields('consent'));state.attempt='REVIEW';await submit();
   assert.equal(await any('select0'),0);
   assert.equal(await page.locator('#plan a[href^="mailto:"]').count(),1);
   assert.equal(count('squareCheckout'),1);
  });
  for(const [key,bad] of [['period','2027-01'],['duration',6],['totalJPY',6000],['url','https://wrong.invalid/']]){
    await check('reject-checkout-'+key,async({state,goto,page,tap,submit,count,calls})=>{
      state.reply={period,duration:3,totalJPY:3000,url:'https://square.link/u/fixture',[key]:bad};
      await goto();await tap('select0');
      assert.match(await page.innerText('#panel'),/¥3,000/);
      await page.check(fields('consent'));await submit();
      assert.equal(count('squareCheckout'),1);assert.equal(state.outgoing||0,0);
      assert.deepEqual(calls.find(c=>c.a==='squareCheckout').d,{period,duration:3,accept:true});
      assert.equal(await page.locator('.active').count(),0);
      assert.equal(new URL(page.url()).origin,new URL(endpoint).origin);
      if(key!=='url')console.log('PORTAL DATA request=2026-12/3/3000 response '+key+'='+bad+' redirects=0');
    });
  }
  for(const err of ['REGISTER','LINK','AUTH','LIMIT'])await check('email-verification-'+err,async({state,goto,fill,submit,page,count})=>{
    state.session=false;state.verifyError=err;await goto();
    await fill('email',email);await submit();
    await fill('link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample');await submit();
    assert.equal(count('verify'),1);assert.equal(await page.locator('#install a[href]').count(),0);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('session')),null);
    assert.equal(await page.locator('[data-action=orders]').count(),0);
    assert.ok((await page.innerText('#status')).trim());
  });
  await check('retention-tab-only',async({state,goto,fill,submit,tap,page,count})=>{
    state.session=false;state.profile={...account,refreshToken:'rotation-fixture'};await goto();
    await fill('email',email);await submit();
    await fill('link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample');await submit();
    assert.equal(count('verify'),1);
    assert.equal(await page.evaluate(()=>JSON.stringify([sessionStorage,localStorage]).includes('rotation-fixture')),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('fixture')),false);
    assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage)),['session']);
    assert.ok(await page.evaluate(()=>Object.keys(localStorage).every(k=>k==='lang')));
    console.log('PORTAL DATA W01-15 session only in tab, no persistent identity');
    await page.reload();await page.waitForSelector('[data-action=orders]');
    const before=count('profile');
    const other=await page.context().newPage();
    await other.goto(endpoint);
    await other.waitForSelector('#panel[data-screen=login] input[name=email]');
    assert.equal(await other.evaluate(()=>sessionStorage.getItem('session')),null);
    assert.equal(await other.locator('[data-action=orders], [data-action=logout], #install a[href]').count(),0);
    assert.equal(await other.locator('#install').isVisible(),false);
    assert.equal(count('profile'),before);
    console.log('PORTAL DATA W01-14 independent login, no session, profile requests=0 install links=0');
    await other.close();
    await page.evaluate(()=>sessionStorage.setItem('period','2026-12'));
    assert.equal(await page.evaluate(()=>!!sessionStorage.getItem('session')&&sessionStorage.getItem('period')==='2026-12'),true);
    await tap('logout');await page.click('[data-confirm-logout]');await page.waitForSelector('[data-action=register]');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('period')),null);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('session')),null);
    assert.equal(await page.locator('#install a[href]').count(),0);
    console.log('PORTAL DATA W01-22 logout period=null session=null install links=0');
  });
  for(const mode of ['retry','limit','change'])await check('verify-back-'+mode,async({state,page,calls,goto,tap,fill,submit,count})=>{
    state.session=false;await goto();await fill('email',email);await submit();
    await tap('login');state.limited=mode==='limit';
    if(mode==='retry')await page.evaluate(()=>{const t=Date.now()+61000;Date.now=()=>t});
    const address=mode==='change'?'revised@example.invalid':email;
    await fill('email',address);await submit();
    assert.equal(count('send'),2);assert.equal(calls.at(-1).d.email,address);
    assert.equal(count('verify'),0);
    if(state.limited)assert.ok((await page.innerText('#status')).trim());
    else assert.equal(await page.innerText('.intro'),address);
    assert.equal(await page.locator('#install a[href]').count(),0);
  });
  await check('OP-12-idle-300s',async({page,calls,goto})=>{
    await page.clock.install({time:new Date(fixed)});
    await goto();const before=calls.length;
    await page.clock.fastForward(300000);
    assert.equal(calls.length,before);
  });
  await check('UI-17-18-nine-locales',async({page,goto})=>{
    await goto();
    for(const lang of ['zh','de','es','bn','ja','en','vi','th','ko']){
      await page.click('#lang');await page.click('[data-language="'+lang+'"]');
      await page.reload();await page.waitForSelector('[data-action=orders]');
      assert.equal(await page.getAttribute('html','lang'),lang);
      assert.match(await page.innerText('.month:visible .price'),/¥3,000/);
      const expected=await page.evaluate(language=>{
        if(['zh','ja'].includes(language))return '2026年12月31日 – 2027年2月28日';
        const dt=new Intl.DateTimeFormat(language,{calendar:'gregory',timeZone:'UTC',year:'numeric',month:'short',day:'numeric'});
        return dt.formatRange?dt.formatRange(new Date('2026-12-31'),new Date('2027-02-28')):'2026-12-31 – 2027-02-28';
      },lang);
      assert.equal((await page.textContent('.month:visible .dates span')).trim(),expected);
    }
  });
  await check('expired-session-while-refreshing',async({state,goto,tap,page,any})=>{
   await goto();state.code='AUTH';await tap('refresh');
   assert.equal(await any('orders'),0);assert.equal(await any('register'),1);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('session')),null);
  });
 }finally{await browser.close()}
 console.log('PORTAL TOTAL '+ok+' passed '+failed+' failed');if(failed)process.exitCode=1;
})().catch(e=>{console.error('PORTAL HARNESS '+e.name);process.exitCode=1});
