// Network-isolated mobile password form checks. Never use real accounts here.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
assert.ok(html.includes('data-project="demo-kotoriwa"'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  for (const language of ['ja','zh-CN','vi','ko','en','es','de','bn','th']){
   const p=await browser.newPage({viewport:{width:320,height:568},locale:language,isMobile:true,serviceWorkers:'block'});
   p.setDefaultTimeout(5000);
   const pass=randomUUID(), address='learner@example.invalid', calls=[];
   await p.route('**/*',async r=>{
     if(r.request().url()==='https://kotoriwa.invalid/client.html')return r.fulfill({contentType:'text/html',body:html});
     if(!r.request().url().startsWith('https://asia-northeast1-demo-kotoriwa.cloudfunctions.net/'))return r.abort();
     const {action,data}=r.request().postDataJSON();
     calls.push(action);
     if(action!=='password'||data.email!==address||data.audience!=='learner')return r.abort();
     if(pass!==data.password)return r.fulfill({status:401,json:{code:'AUTH'}});
     const t=Date.now();
     return r.fulfill({json:{profile:{name:'Test',nick:'Fixture',email:address},refreshToken:'fixture',idToken:'fixture',
       authTime:t-1000,windows:[{start:t-1000,end:t+300000}],consented:false}});
   });
   const go=k=>p.click('[data-go="'+k+'"]');
   await p.goto('https://kotoriwa.invalid/client.html');
   await go('A02');await go('A03');
   for(const [width,height] of [[320,568],[440,956],[667,260]]){
     await p.setViewportSize({width,height});
     const fit=await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
       [...document.querySelectorAll('input,button')].every(el=>el.scrollWidth<=el.clientWidth+2));
     assert.ok(fit,'layout '+language+' '+width);
   }
   await p.setViewportSize({width:320,height:568});
   await p.fill('[name=email]',address);
   await p.press('[name=email]','Enter');
   assert.equal(await p.evaluate(()=>document.activeElement.name),'password');
   await p.fill('[name=password]',randomUUID());
   await go('passwordSignIn');
   await p.waitForSelector('[role=alert]');
   assert.ok(await p.inputValue('[name=password]')==='');
   await p.fill('[name=password]',pass);
   await p.press('[name=password]','Enter');
   await p.waitForSelector('[data-p=H01]');
   assert.deepEqual(calls,['password','password']);
   assert.equal(await p.evaluate(pwd=>document.body.innerHTML.includes(pwd)||
     [localStorage,sessionStorage].some(s=>JSON.stringify(s).includes(pwd)),pass),false);
   await p.close();
  }
  console.log('Assigned password sign-in, retry, keyboard, no mail and 27 localized layouts OK.');
 } finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.code||'UI regression',e.message?.startsWith('layout ')?e.message:'');process.exitCode=1});
