async function selectPortalLanguage(page,locale){
  await page.click('#lang');
  await page.click('[data-language="'+locale+'"]');
}
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:790},locale:'ja-JP'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let order,request,redirect=false;
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.href==='https://kotoriwa.invalid/client.html')
      return r.fulfill({contentType:'text/html',body:fs.readFileSync('android/app/src/main/assets/client.html')});
    if(u.hostname==='square.link'){redirect=true;return r.fulfill({body:'sandbox fixture'})}
    if(u.hostname==='demo.web.app'&&u.pathname!=='/api'){
      if(!/^\/icons\/[\w-]+\.svg$/.test(u.pathname)&&!['/','/member.js','/member.css','/labels.js'].includes(u.pathname))return r.abort();
      return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
    }
    if(u.hostname!=='demo.web.app'&&!u.hostname.endsWith('.cloudfunctions.net'))return r.abort();
    const {action,data}=r.request().postDataJSON();
    const auth={profile:{name:'Test',nick:'Test',email:'test@example.invalid'},idToken:'fixture',
      refreshToken:'fixture',authTime:Date.now(),order,upcoming:null,consented:false,dataConsent:false};
    if(action==='orders')return r.fulfill({json:{items:[{period:'2026-12',ref:'demo-ref',state:'paid',yen:1000,timestamp:Date.now()}],before:null}});
    if(action==='squareCheckout'){request=data;return r.fulfill({json:{url:'https://square.link/u/fixture',duration:data.duration,period:data.period,totalJPY:1000*data.duration}})}
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(action==='verify'||action==='profile')return r.fulfill({json:auth});
    return r.abort();
  });
  const checkAppLinks=async visible=>{
    assert.equal(await page.locator('#install').isVisible(),visible);
    assert.equal(await page.getAttribute('#iphone','href'),visible?'https://apps.apple.com/jp/app/id6850769887':null);
    assert.equal(await page.getAttribute('#open','href'),visible?'kotoriwa://open':null);
    assert.equal(await page.getAttribute('#download','href'),null);
  };
  await page.goto('https://demo.web.app/');
  await checkAppLinks(false);
  for(const locale of ['zh','en','de','bn','vi','ko','es','th','ja']){
    await selectPortalLanguage(page,locale);
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.click('[data-action=register]');
  await checkAppLinks(false);
  await page.fill('[name=email]','test@example.invalid');
  await page.fill('[name=name]','Test');await page.fill('[name=nick]','Test');
  await page.check('[name=consent]');await page.click('[type=submit]');
  await checkAppLinks(false);
  await page.fill('[name=link]','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=demo');
  await page.click('[type=submit]');
  await page.waitForSelector('[data-action=select0]');
  await checkAppLinks(true);
  assert.equal(await page.locator('section').count(),2);
  assert.match(await page.locator('section').first().innerText(),/¥3,000\s*税込/);
  await page.click('[data-length="1"]:visible');
  assert.match(await page.locator('section').first().innerText(),/¥1,000\s*税込/);
  await page.click('[data-action=select0]');await page.check('[name=consent]');
  await page.click('[type=submit]');await page.waitForURL('https://square.link/**');
  assert(redirect&&request.accept);assert.equal(request.duration,1);
  assert.equal(request.period,new Date(Date.now()+32400000).toISOString().slice(0,7));
  await page.goto('https://demo.web.app/?return=1');await page.waitForSelector('[data-action=refresh]');
  assert.equal(await page.locator('.active').count(),0);
  order={period:request.period,start:Date.now(),yen:1000};
  await page.click('[data-action=refresh]');await page.waitForSelector('.active');
  assert.equal(await page.locator('[data-action=select0]').count(),0);
  await page.click('[data-action=orders]');
  await page.click('.order [data-detail="0"]');
  assert.match(await page.locator('#sheet').innerText(),/demo-ref/);
  await page.click('#sheet .primary');
  await checkAppLinks(true);
  await page.click('[data-action=account]');
  await page.click('[data-tab="1"]');await page.click('[data-action=select1]');await page.waitForSelector('[name=consent]');
  console.log('H5: nine languages, registration, confirmation, return without grant, refresh and renewal OK');
  await page.addInitScript(()=>{
    if(location.hostname!=='kotoriwa.invalid')return;
    window.calls=[];
    window.webkit={messageHandlers:{kotoriwaStore:{postMessage(){window.calls.push('store');throw Error('disabled')}}}};
    window.fetch=async(url,opts)=>{
      const {action,data}=JSON.parse(opts.body);
      window.calls.push(action);
      if(action==='send')return Response.json({ok:true});
      if(action==='verify'&&data.register)throw Error('unexpected registration');
      if(!['verify','profile'].includes(action))throw Error('unexpected call');
      const now=Date.now();
      const order=action==='profile'?{id:'test',start:now-1000,end:now+7200000,
        period:new Date(now+32400000).toISOString().slice(0,7),yen:1000,days:1,daysInMonth:31}:null;
      return Response.json({profile:{email:'test@example.invalid',name:'Test',nick:'Test'},
        idToken:'fixture',refreshToken:'fixture',authTime:now,windows:order?[{start:order.start,end:order.end}]:[],consented:false,dataConsent:false});
    };
  });
  await page.goto('https://kotoriwa.invalid/client.html');
  await page.waitForSelector('[data-go=A02]');
  assert.equal(await page.locator('[data-go=A03]').count(),0);
  await page.click('[data-go=A02]');
  assert.equal(await page.locator('[data-go=A03],[data-go=membership],[data-go=storePay]').count(),0);
  await page.fill('[name=email]','test@example.invalid');
  await page.click('[data-go=send]');
  await page.fill('[name=authLink]','https://'+(process.env.KOTORIWA_PROJECT||'demo-kotoriwa')+'.firebaseapp.com/__/auth/action?mode=signIn&oobCode=demo');
  await page.click('[data-go=verified]');
  await page.waitForSelector('.screen[data-p=H02]');
  const commerce='[data-go=membership],[data-go=storePay],[data-go=restoreStore],[data-go=A03],[data-go=M01],[data-go=U02]';
  assert.equal(await page.locator(commerce+', [data-go=hostedStudy]').count(),0);
  await page.click('[data-go=recheck]');
  await page.waitForSelector('[data-go=hostedStudy]');
  assert.equal(await page.locator(commerce).count(),0);
  assert.equal(await page.locator('.pass4,.myplan,.receipt,.plans4').count(),0);
  assert.equal(await page.locator('.nav .tab').count(),2);
  await page.evaluate(()=>{for(let i=0;i<35;i++){window.kotoriwaResume()}});
  await page.click('[data-go=U01]');
  await page.waitForSelector('[data-go=U12]');
  assert.equal(await page.locator(commerce).count(),0);
  await page.click('[data-go=U12]');
  await page.click('[data-go=S01]');
  await page.waitForSelector('.screen[data-p=S01]');
  assert.equal(await page.locator('.pass4,.myplan,.receipt,.plans4,[data-go=P02]').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.calls),['send','verify','profile']);
  assert.deepEqual(errors,[]);
  console.log('App: no commerce, active and inactive users, 35 resumes, privacy and session OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
