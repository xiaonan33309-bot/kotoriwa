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
   const line=String(e.stack).split('\n').find(l=>/portal-supplement\.cjs:\d+/.test(l))?.match(/cjs:(\d+)/)?.[1];
   console.log('PORTAL FAIL '+key+' '+e.name+' at '+line);
  }finally{await context.close()}
 }
 try{
// Reuses only the local route fixture; never opens an external page.
  await check('W04-10-14-japan-copy',async({page,goto,state})=>{
    state.profile={...account,billingMode:'production'};await goto();
    assert.equal(await page.getAttribute('#iphone','href'),'https://apps.apple.com/jp/app/id6850769887');
    assert.equal(await page.innerText('#availability'),'iPhone 版は日本の App Store で公開後にダウンロードできます。');
    assert.equal(await page.getAttribute('#iphone','aria-describedby'),'availability');
    assert.equal(await page.getAttribute('#download','href'),null);
    assert.equal(await page.getAttribute('#download','aria-disabled'),'true');
    assert.equal(await page.innerText('#download span'),'公開準備中');
  });
  await check('W02-12-W02-13-legal',async({page,goto,tap,count})=>{
    await goto();
    await page.click('[data-length="1"]');await tap('select0');
    assert.equal(await page.innerText('.review-price .price b'),'¥1,000');
    assert.equal(await page.innerText('.review-price .dates span'),'2026年12月31日 – 12月31日');
    const [newPage]=await Promise.all([page.context().waitForEvent('page',{timeout:6000}),page.click('#panel a[href="/terms.html"]')]);
    await newPage.waitForLoadState('domcontentloaded');
    assert.equal(await newPage.innerText('h1'),'特定商取引法に基づく表記');
    const terms=await newPage.innerText('main');assert.ok(terms.includes('12か月分')&&terms.includes('12,000円'));
    await newPage.close();await page.bringToFront();assert.equal(count('squareCheckout'),0);
    assert.equal(await page.getAttribute('#panel','data-screen'),'review');
  });
  for(const [width,height] of [[568,320],[956,440]])await check('UI-14-three-dialogs-'+width,async({page,state,goto,tap,calls})=>{
    state.items=[{period:'2026-12',duration:3,ref:'fixture',state:'paid',yen:3000,timestamp:fixed}];
    await page.setViewportSize({width,height});await goto();
    const dialog=async selector=>{
     const n=calls.length;await page.click(selector);
     const pane=page.locator('dialog[open]');await pane.waitFor();
     assert.ok(await pane.evaluate(v=>v.matches(':modal')));
     await page.evaluate(()=>document.querySelector('#panel button').focus());
     assert.ok(await pane.evaluate(v=>v.contains(document.activeElement)));
     const buttons=await pane.locator('button').all();assert.ok(buttons.length>1);
     for(const b of buttons)await b.click({trial:true});
     await pane.locator('[data-dismiss]').last().click();
     await pane.waitFor({state:'hidden'});assert.equal(n,calls.length);
    };
    await dialog('#lang');await dialog('[data-action=logout]');
    await tap('orders');await dialog('[data-detail="0"]');assert.equal(await page.getAttribute('#panel','data-screen'),'orders');
  });
  for(const error of ['REGISTER','AUTH'])await check('W01-16-18-'+error,async({page,state,goto,submit,fill,calls,count})=>{
    state.session=false;state.verifyError=error;await goto();
    await fill('email',email);await submit();
    await fill('link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample');await submit();
    assert.equal(await page.innerText('#status'),error==='AUTH'?'リンクが無効です。新しいメールをリクエストしてください':'登録済みのアカウントでログインしてください');
    assert.equal(calls.at(-1).d.register,false);assert.equal(count('profile'),0);
    assert.equal(await page.locator('[data-action=orders]').count(),0);
  });
  await check('W01-12-rate',async({page,state,goto,submit,tap,fill,count})=>{
    state.session=false;await goto();await fill('email',email);await submit();
    await tap('login');state.limited=true;await fill('email',email);await submit();
    assert.equal(count('send'),2);assert.equal(count('verify'),0);
    assert.equal(await page.getAttribute('#panel','data-screen'),'login');
    assert.equal(await page.innerText('#status'),'しばらくしてから再度お試しください');
  });
 }finally{await browser.close()}
 console.log('PORTAL TOTAL '+ok+' passed '+failed+' failed');if(failed)process.exitCode=1;
})().catch(e=>{console.error('PORTAL HARNESS '+e.name);process.exitCode=1});
