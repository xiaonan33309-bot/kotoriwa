// Synthetic accounts. Intercept all requests before loading the client bundle.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const engine=process.argv[2];
const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
const copy=JSON.parse(fs.readFileSync('src/locales/zh.json','utf8'));
const entry='https://kotoriwa.invalid/client.html',origin='https://provider.invalid';
const time=Date.parse('2026-12-30T12:00:00+09:00'),cut=Date.parse('2027-01-01T00:00:00+09:00');
const email='learner@example.invalid';
const link='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample';
assert.ok(html.includes('data-project="demo-kotoriwa"')&&html.includes(origin));
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 let failed=0,passed=0;
 async function run(id,f){
  const p=await browser.newPage({viewport:{width:390,height:844},locale:'zh-CN',timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
  p.setDefaultTimeout(5000);
  try{
   const calls=[],out=[];
   const d={authTime:time,until:cut,mode:'active',identity:email,code:'',delay:0,spent:false,href:origin+'/sso/login?ticket=sample',consent:false};
   await p.route('**/*',r=>{if(r.request().url()===entry)return r.fulfill({body:html,contentType:'text/html'});out.push('navigation');return r.abort()});
   const count=n=>calls.filter(c=>c.action===n).length;
   await p.exposeFunction('query',async ({action,data})=>{
    calls.push({action,data});
    const json=body=>({body,status:200});
    const fail=code=>({status:400,body:{code}});
    if(d.delay)await new Promise(r=>setTimeout(r,d.delay));
    if(d.code){const c=d.code;d.code='';return fail(c)}
    if(action==='send')return json({ok:true});
    if(action==='verify'||action==='profile'){
     if(d.spent)return fail('AUTH');
     const b=d.identity!==email;
     return json({profile:{email:d.identity,name:b?'SecondName':'FirstName',nick:b?'SecondNick':'FirstNick'},authTime:d.authTime,
      idToken:'local',refreshToken:'demo',dataConsent:d.consent,consented:false,accessState:d.mode,
      windows:d.mode==='active'?[{start:time-60000,end:d.until}]:[]});
    }
    if(action==='courses')return json({courses:[{id:1,name:d.identity===email?'FirstCourse':'SecondCourse',nameJa:'授業',count:1,parent:null}]});
    if(action==='course')return json({course:{id:1,name:'Course',count:1,parent:null,children:[],lessons:[{id:2,position:1,title:'Title'}]}});
    if(action==='study')return json({href:d.href,expiresAt:time+60000,until:cut,studyOrigin:origin});
    if(action==='dataConsent'){d.consent=data.value;return json({consent:d.consent})}
    if(action==='results')return json({results:{minutes:133,calculatedAt:time,prediction:{level:'N3',overall:60,vocabulary:70,reading:50,listening:65}}});
    if(action==='close')return json({requestId:'TEST-0001',providerPending:true});
    return fail('UNAVAILABLE');
   });
   await p.addInitScript(t=>{Date.now=()=>t;window.fetch=async(u,o)=>{
    const {status,body}=await window.query(JSON.parse(o.body));return Response.json(body,{status});
   }},time);
   const ready=()=>p.waitForFunction(()=>!!document.querySelector('.screen')&&!document.querySelector('[aria-busy=true]'));
   const k=async name=>{await p.locator('[data-go="'+name+'"]').first().click();await ready()};
   const back=async()=>{await p.evaluate(()=>window.kotoriwaBack());await ready()};
   const show=async name=>assert.equal(await p.getAttribute('.screen','data-p'),name);
   const has=async key=>await p.locator('[data-go="'+key+'"]').count()>0;
   const body=()=>p.innerText('body');
   const text=async s=>assert.ok(s&&(await body()).includes(s),'text assertion');
   const tap=async(t)=>{await p.evaluate(v=>{Date.now=()=>v;window.kotoriwaResume()},t);await ready()};
   const request=async()=>{await k('A02');await p.fill('[name=email]',d.identity);await k('send');await show('A04')};
   const verify=async(raw=link)=>{await p.fill('[name=authLink]',raw);await k('verified')};
   const login=async()=>{await request();await verify()};
   const logout=async()=>{await k('U01');await k('D01');await k('logout');await show('A01')};
   await p.goto(entry);await ready();await show('A01');
   await f({p,d,k,has,show,text,body,request,verify,login,logout,ready,tap,back,calls,count});
   assert.equal(out.length,0);
   console.log('CASE '+id+' PASS');passed++;
  }catch(e){console.log('CASE '+id+' FAIL '+e.name+' '+(String(e.stack).match(/boundaries.cjs:\d+/)?.[0]||''));failed++}
  finally{await p.close()}
 }
 await run('A03-05-A03-07-recheck',async({login,d,k,show,text,has})=>{
  d.mode='inactive';await login();
  for(const [mode,label] of [['revoked','accessRevoked'],['review','accessReview']]){
   d.mode=mode;await k('recheck');await show('H02');await text(copy[label]);
   assert.ok(await has('U11'));assert.ok(!await has('liveCatalog')&&!await has('hostedStudy'));
  }
 });
 await run('L06-01-A03-06-denied',async({login,d,k,count,show,text,has,back})=>{
  await login();await k('liveStats');await back();await k('hostedStudy');await show('D05');
  d.code='DENIED';await k('accept');await show('H02');await text(copy.accessDenied);
  assert.equal(count('results'),0);assert.equal(count('study'),1);assert.ok(!await has('liveCatalog'));
 });
 await run('A02-01',async({p,k,count})=>{
  await k('A02');await p.fill('[name=email]','abc');await k('send');
  assert.equal(count('send'),0);assert.ok(await p.locator('[role=alert]').count());
 });
 await run('A02-03',async({p,k,d,count,ready,show})=>{
  await k('A02');await p.fill('[name=email]',email);d.delay=1000;
  await p.evaluate(()=>{const b=document.querySelector('[data-go=send]');for(let i=0;i<6;i++)b.click()});
  await ready();await show('A04');assert.equal(count('send'),1);
 });
 await run('A02-04-A02-05-A02-07',async({k,request,d,verify,calls,count,show,text})=>{
  await request();await k('resend');await show('A04');
  assert.deepEqual(calls.filter(x=>x.action==='send').map(x=>x.data.email),[email,email]);
  d.code='LIMIT';await k('resend');await text(copy.retrylater);await show('A04');
  await verify(link.replace('demo-kotoriwa','other-demo'));await text(copy.pasteLink);assert.equal(count('verify'),0);
 });
 await run('A02-08',async({request,d,verify,show,text,calls})=>{
  await request();d.code='REGISTER';await verify();await show('A01');await text(copy.missingAccount);
  assert.equal(calls.at(-1).data.register,undefined);
 });
 await run('A02-10',async({request,d,verify,show,text})=>{
  await request();d.code='AUTH';await verify();await show('A04');await text(copy.pasteLink);
 });
 await run('A02-02-A02-11-A03-01',async({login,d,show,text,logout,has})=>{
  await login();await show('H01');
  for(const key of ['liveStats','liveCatalog','hostedStudy'])assert.ok(await has(key));
  await logout();d.spent=true;await login();await show('A04');await text(copy.pasteLink);
 });
 for(const [mode,id,label] of [['inactive','A03-02','accessInactive'],['revoked','A03-05','accessRevoked'],['denied','A03-06','accessDenied'],['review','A03-07','accessReview']]){
  await run(id,async({login,d,show,text,has})=>{
   d.mode=mode;await login();await show('H02');await text(copy[label]);assert.ok(await has('U11'));
   for(const key of ['liveStats','liveCatalog','hostedStudy'])assert.ok(!await has(key));
  });
 }
 for(const [id,long] of [['A04-03-A04-08-A04-11',false],['A04-09-A04-10',true]]){
  await run(id,async({login,d,show,tap,count})=>{
   if(long)d.until=time+40*86400000;
   const deadline=long?time+30*86400000:cut;
   await login();await show('H01');d.until=time+60*86400000;
   await tap(deadline-1000);await show('H01');
   await tap(deadline);await show('S02');assert.equal(count('profile'),0);
   d.authTime=deadline;await login();await show('H01');assert.equal(count('verify'),2);
  });
 }
 await run('D05-01-D05-02',async({k,login,text,show,count,back})=>{
  await login();await k('hostedStudy');await show('D05');
  for(const s of ['IPPO','邮箱','名字','显示名','排行'])await text(s);
  await back();await show('H01');assert.equal(count('study'),0);
 });
 for(const [id,href] of [['D05-10',origin+'/other?ticket=abc'],['D05-11',origin+'/sso/login?ticket=abc&extra=1']]){
  await run(id,async({k,login,d,show,text,count})=>{
   d.href=href;await login();await k('hostedStudy');await k('accept');
   await text(copy.again);assert.equal(count('study'),1);await show('D05');
  });
 }
 await run('C01-06',async({login,d,k,count,show,text})=>{
  await login();await k('liveCatalog');await k('node-1');await k('launchCourse');d.code='COURSE';await k('accept');
  await show('H01');await text(copy.courseUnavailable);await k('liveCatalog');assert.equal(count('courses'),2);
 });
 await run('U01-01-U01-02-U01-03-U01-04',async({p,login,k,text,back})=>{
  await login();await k('U01');for(const s of ['FirstName','FirstNick',email])await text(s);
  const pairs=await p.locator('.pair').evaluateAll(a=>a.map(x=>[x.querySelector('span').textContent,x.querySelector('b').textContent]));
  assert.deepEqual(pairs,[[copy.name,'FirstName'],[copy.nick,'FirstNick'],[copy.email,email]]);
  await k('U11');assert.match(await p.getAttribute('a[href^=mailto]','href'),/^mailto:[^?]+\?subject=Kotoriwa$/);
  await p.evaluate(()=>window.kotoriwaMailUnavailable());await text(copy.noMail);await back();await k('U12');await k('S01');await text(email);await text(copy.logouthelp);
 });
 await run('U01-07-L06-01-L06-04',async({login,logout,k,d,show,text,count,body,back,p})=>{
  await login();await k('liveCatalog');await text('FirstCourse');await back();
  await k('liveStats');assert.equal(count('results'),0);await k('allowStats');await text('N3');
  d.code='UNAVAILABLE';await k('liveRetry');await k('liveRetry');await text('N3');
  assert.equal(await p.locator('[role=alert]').count(),0);
  await back();await logout();d.identity='second@example.invalid';d.consent=false;
  await login();await k('U01');await text('SecondNick');await text('SecondName');await text(d.identity);
  for(const value of ['FirstName','FirstNick',email])assert.ok(!(await body()).includes(value));
  await k('home');await k('liveCatalog');await text('SecondCourse');assert.ok(!(await body()).includes('FirstCourse'));
  await back();await k('liveStats');await show('L06');assert.ok(!(await body()).includes('N3'));
 });
 await run('D02-01-D02-03-D02-04',async({login,k,d,count,back,show,text})=>{
  await login();await k('U01');await k('U12');await k('D02');await back();
  await show('U12');assert.equal(count('close'),0);await k('D02');d.code='SYNCING';await k('closeAccount');
  await text(copy.syncWait);await show('D02');await k('closeAccount');await show('D03');
  await text('TEST-0001');await text(copy.closePending);await k('home');await show('A01');
 });
 console.log('QA-BOUNDARY',engine,passed,failed);if(failed)process.exitCode=1;
 await browser.close();
})().catch(err=>{console.error(err.name);process.exitCode=1});
