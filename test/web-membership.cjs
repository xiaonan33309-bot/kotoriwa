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
    if(u.hostname==='square.link'){redirect=true;return r.fulfill({body:'sandbox fixture'})}
    if(u.hostname==='demo.web.app'&&u.pathname!=='/api'){
      if(!['/','/member.js','/member.css','/labels.js'].includes(u.pathname))return r.abort();
      return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
    }
    if(u.hostname!=='demo.web.app'&&!u.hostname.endsWith('.cloudfunctions.net'))return r.abort();
    const {action,data}=r.request().postDataJSON();
    const auth={profile:{name:'Test',nick:'Test',email:'test@example.invalid'},idToken:'fixture',
      refreshToken:'fixture',authTime:Date.now(),order,upcoming:null,consented:false,dataConsent:false};
    if(action==='squareCheckout'){request=data;return r.fulfill({json:{url:'https://square.link/u/fixture'}})}
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(action==='verify'||action==='profile')return r.fulfill({json:auth});
    return r.abort();
  });
  await page.goto('https://demo.web.app/');
  for(const locale of ['zh','en','de','bn','vi','ko','es','th','ja']){
    await page.selectOption('select',locale);
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.click('[data-action=register]');
  await page.fill('[name=email]','test@example.invalid');
  await page.fill('[name=name]','Test');await page.fill('[name=nick]','Test');
  await page.check('[name=consent]');await page.click('[type=submit]');
  await page.fill('[name=link]','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=demo');
  await page.click('[type=submit]');
  await page.waitForSelector('[data-action=select0]');
  assert.equal(await page.locator('section').count(),2);
  assert.match(await page.locator('section').first().innerText(),/1,000.*税込/);
  await page.click('[data-action=select0]');await page.check('[name=consent]');
  await page.click('[type=submit]');await page.waitForURL('https://square.link/**');
  assert(redirect&&request.accept);
  assert.equal(request.period,new Date(Date.now()+32400000).toISOString().slice(0,7));
  await page.goto('https://demo.web.app/?return=1');await page.waitForSelector('[data-action=refresh]');
  assert.equal(await page.locator('.active').count(),0);
  order={period:request.period,start:Date.now(),yen:1000};
  await page.click('[data-action=refresh]');await page.waitForSelector('.active');
  assert.equal(await page.locator('[data-action=select0]').count(),0);
  await page.click('[data-action=select1]');await page.waitForSelector('[name=consent]');
  console.log('H5: nine languages, registration, confirmation, return without grant, refresh and renewal OK');
  await page.goto('file://'+process.cwd()+'/android/app/src/main/assets/client.html');
  await page.waitForSelector('[data-go=A02]');
  assert.equal(await page.locator('[data-go=A03]').count(),0);
  await page.click('[data-go=A02]');
  assert.equal(await page.locator('[data-go=A03],[data-go=membership],[data-go=storePay]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('App: connected learning bundle, login only OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
