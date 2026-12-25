async function selectPortalLanguage(page,locale){
  await page.click('#lang');
  await page.click('[data-language="'+locale+'"]');
}
// Fixture-driven UI acceptance. Network isolation is mandatory.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const out='evidence';
fs.mkdirSync(out,{recursive:true});
const marks=[];
const locales=['zh','en','ja','ko','vi','bn','de','es','th'];
const device={viewport:{width:390,height:844},locale:'ja-JP',isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'};
const note=(key,info)=>{console.log('MEASURE',key,JSON.stringify(info));marks.push({key,info})};
const fill=(p,k,v)=>p.fill('[name='+k+']',v);
const go=(p,k)=>p.locator('[data-go="'+k+'"]').first().click();
const web=(p,k)=>p.click('[data-action='+k+']');
const state=(p,s)=>p.waitForSelector('.screen[data-p='+s+']');
const shot=async(p,k)=>{
  await p.evaluate(()=>document.fonts.ready);
  await p.screenshot({path:out+'/'+k+'.png',animations:'disabled'});
};
async function measure(p,k){
  return p.evaluate(k=>{
    const a=[...document.querySelectorAll('button,select,a,input:not([type=checkbox])')].filter(n=>n.offsetWidth);
    const sizes=a.map(n=>Math.round(n.getBoundingClientRect().height));
    const clip=a.filter(n=>n.scrollWidth>n.clientWidth+2&&n.clientWidth>0).map(n=>n.dataset.go||n.name||n.tagName);
    return {k,lang:document.documentElement.lang,px:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
      clip,minHeight:Math.min(...sizes),small:sizes.filter(h=>h<44).length};
  },k);
}
async function matrix(p,k,select){
  const rows=[];
  for(const l of locales){
    await select(l);
    for(const w of [320,390,430]){
      await p.setViewportSize({width:w,height:w===320?568:w===390?844:932});
      rows.push(await measure(p,k+'-'+l));
      if(w===320&&['de','bn','zh'].includes(l))await shot(p,k+'-'+l+'-320');
    }
  }
  await p.setViewportSize(device.viewport);
  await select('ja');
  fs.writeFileSync(out+'/'+k+'-sizes.json',JSON.stringify(rows,null,2));
  note(k+'-matrix',{n:rows.length,langs:[...new Set(rows.map(x=>x.lang))],overflow:rows.filter(x=>x.overflow>1).length,clip:rows.filter(x=>x.clip.length).length,small:rows.filter(x=>x.small).length,minHeight:Math.min(...rows.map(x=>x.minHeight))});
}
async function newPage(browser){
  const p=await browser.newPage(device);
  p.setDefaultTimeout(4500);
  p.on('pageerror',e=>note('render-error',e.name));
  await p.route('**/*',r=>r.abort());
  return p;
}
async function portal(browser){
  const p=await newPage(browser);
  let order,chosen;
  await p.route('https://demo.web.app/**',async r=>{
    const path=new URL(r.request().url()).pathname;
    if(/^\/icons\/[\w-]+\.svg$/.test(path)||['/','/member.css','/member.js','/labels.js','/terms.html'].includes(path))return r.fulfill({path:'member'+(path==='/'?'/index.html':path)});
    if(path!=='/api')return r.abort();
    const {action,data}=r.request().postDataJSON();
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(['profile','verify'].includes(action))return r.fulfill({json:{profile:{name:'Test',nick:'Test',email:'test@example.invalid'},idToken:'fixture',order,upcoming:null}});
    if(action==='squareCheckout'){chosen=data.period;return r.fulfill({json:{url:'https://square.link/u/fixture',duration:data.duration,period:data.period,totalJPY:1000*data.duration}})}
    if(action==='orders')return r.fulfill({json:{items:['paid','refunded','review'].map((state,i)=>({period:['2026-12','2026-11','2026-10'][i],ref:'demo-'+i,state,yen:1000,timestamp:Date.now()}))}});
    return r.abort();
  });
  await p.route('https://square.link/**',r=>r.fulfill({body:'Offline fixture'}));
  await p.goto('https://demo.web.app/');
  await p.waitForSelector('[data-action=register]');
  assert.equal(await p.locator('#download').isVisible(),false);
  assert.equal(await p.getAttribute('#download','href'),null);
  await shot(p,'W01-Login');
  const change=l=>selectPortalLanguage(p,l);
  await matrix(p,'portal',change);
  await web(p,'register');
  await fill(p,'email','test@example.invalid');await fill(p,'name','Test');await fill(p,'nick','Test');
  await p.check('[name=consent]');await shot(p,'W02-Register');await change('de');
  note('signup-switch',{emailRetained:!!await p.inputValue('[name=email]'),nameRetained:!!await p.inputValue('[name=name]'),consentRetained:await p.isChecked('[name=consent]')});
  assert.equal(await p.inputValue('[name=email]'),'test@example.invalid');
  assert.equal(await p.inputValue('[name=name]'),'Test');
  assert.equal(await p.isChecked('[name=consent]'),false);
  await change('ja');
  await fill(p,'email','test@example.invalid');await fill(p,'name','Test');await fill(p,'nick','Test');
  const submit=()=>p.click('[type=submit]');
  await p.check('[name=consent]');await submit();await p.waitForSelector('[name=link]');await shot(p,'W03-Verify');
  await fill(p,'link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');
  await submit();await p.waitForSelector('[data-action=select0]');await shot(p,'W04-Months');
  await matrix(p,'months',change);
  await p.click('[data-length="1"]:visible');await web(p,'select0');await shot(p,'W05-Confirm');await p.check('[name=consent]');await submit();
  await p.waitForURL('https://square.link/**');
  await p.goto('https://demo.web.app/?return=1');await p.waitForSelector('[data-action=refresh]');
  assert.equal(await p.locator('[data-action=select0]').count(),0);
  await shot(p,'W06-Pending');note('return-before-confirmation',{active:await p.locator('.active').count()});
  order={period:chosen,start:Date.now(),yen:1000};
  await web(p,'refresh');await p.waitForSelector('.active');await shot(p,'W07-Confirmed');
  await web(p,'orders');await p.waitForSelector('.order [data-detail="0"]');await shot(p,'W08-Orders');
  note('orders',{items:await p.locator('section').count(),open:await p.getAttribute('#open','href')});
  await web(p,'account');await p.click('[data-tab="1"]');await web(p,'select1');await shot(p,'W09-Renewal');
  await p.reload();await p.waitForSelector('[data-action=logout]');
  assert.equal(await p.locator('[data-action=register]').count(),0);
  note('portal-after-reload',{newLoginVisible:await p.locator('[data-action=register]').count()});
  await web(p,'logout');await p.click('[data-confirm-logout]');
  await p.fill('[name=email]','test@example.invalid');await submit();await p.waitForSelector('[name=link]');
  await fill(p,'link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');
  await submit();await p.waitForSelector('[data-action=logout]');await web(p,'logout');await p.click('[data-confirm-logout]');
  await p.waitForSelector('[data-action=register]');note('web-login-logout','finished');
  await p.close();
}
async function client(browser,mode){
  const {gateway}=await import('../functions/gateway.mjs');
  const p=await newPage(browser),calls=[];
  let available=mode!=='full',closed=false,shared=false,consent=false;
  const start=Date.now(),email='test@example.invalid';
  const user={uid:'test',email,email_verified:true,auth_time:Math.floor(start/1000)};
  const now=()=>Date.now();
  const profile=()=>({profile:{email,name:'学習 テスト',nick:'Test'},authTime:user.auth_time*1000,
    order:available?{start:start-1000,end:start+7200000}:null,
    upcoming:mode==='renew'?{start:start+7200000,end:start+86400000}:null,consented:shared,dataConsent:consent});
  const service={
    profile,
    close:async()=>{closed=true;return{requestId:'fixture'}},
    catalog:async(who,id)=>id?{course:{id,description:'サンプルコース',children:[],lessons:[1,2].map(i=>({id:i,title:'Lesson '+i,titleJa:'レッスン '+i,position:i}))}}:
      {courses:[{id:1,parent:null,name:'Japanese conversation',nameJa:'日本語会話',count:2}]},
    dataConsent:async(who,v,accept)=>{consent=v;shared=shared||accept;return {consent:v}},
    results:async()=>({results:{minutes:123,calculatedAt:start,prediction:{level:'N3',overall:60,vocabulary:70,reading:50,listening:60}}}),
    enter:async(who,accept,id)=>{shared=shared||accept;return {href:'https://provider.invalid/sso/login?ticket=fixture',expiresAt:Date.now()+(mode==='full'?-5000:60000),until:start+7200000}}
  };
  const gate=gateway({auth:{verifyIdToken:async()=>user},service,identity:{renew:async()=>({idToken:'fixture',refreshToken:'fixture'}),verify:async()=>({idToken:'fixture',refreshToken:'fixture'})},now});
  if(mode==='restart'||mode==='moved'||mode==='handoff')await p.addInitScript(()=>{
    const simulated={postMessage:async value=>{
      if(value.startsWith('study:'))return value==='study:learn.invalid'||value==='study:provider.invalid';
      if(value==='read')return sessionStorage.getItem('mock-vault');
      if(value)sessionStorage.setItem('mock-vault',value);else sessionStorage.removeItem('mock-vault');
      return true;
    }};
    Object.defineProperty(window,'webkit',{value:{messageHandlers:{kotoriwaSession:simulated}}});
  });
  await p.route('https://kotoriwa.invalid/client.html',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync('android/app/src/main/assets/client.html')}));
  await p.route('https://provider.invalid/**',r=>r.fulfill({body:'Provider stand-in'}));
  await p.route('https://learn.invalid/**',r=>r.fulfill({body:'New course site fixture'}));
  await p.exposeFunction('offlineCall',async(body,token)=>{
    const {action,data}=body;
    calls.push(action);
    if(action==='send')return {status:200,value:{ok:true}};
    if(action==='study'&&(mode==='moved'||mode==='mismatch')){
      assert.equal(data.courseId,1);
      assert.equal('lessonId' in data,false);
      return {status:200,value:{studyOrigin:mode==='moved'?'https://learn.invalid':'https://provider.invalid',
        href:'https://learn.invalid/sso/login?ticket=fixture',expiresAt:Date.now()+60000,until:start+7200000}};
    }
    if(action==='study'&&mode==='denied')return {status:403,value:{code:'DENIED'}};
    if(action==='close')note('close-contract',{fields:Object.keys(data).sort(),registered:!!token,recent:Date.now()-user.auth_time*1000<300000});
    try{
      const value=await gate({action,data,token,ip:'127.0.0.1'});
      if(action==='close')note('close-result',{closed,result:'ok'});
      return {status:200,value};
    }catch(e){
      note(action+'-result',{closed,code:/^[A-Z_]+$/.test(e.message)?e.message:e.name});
      return {status:400,value:{code:e.message}};
    }
  });
  await p.addInitScript(()=>{window.fetch=async(url,o)=>{
    const r=await window.offlineCall(JSON.parse(o.body),o.headers.Authorization?.slice(7));
    return Response.json(r.value,{status:r.status});
  }});
  await p.goto('https://kotoriwa.invalid/client.html');
  await state(p,'A01');
  if(mode==='full'){
    await shot(p,'A01-Welcome');
    await go(p,'A06');await shot(p,'A06-Languages');await go(p,'set-ja');
    await go(p,'P01');await shot(p,'P01-Privacy');await go(p,'back');
  }
  await go(p,'A02');if(mode==='full')await shot(p,'A02-Login');
  await fill(p,'email',email);if(mode==='restart')await p.press('[name=email]','Enter');else await go(p,'send');await state(p,'A04');
  if(mode==='full')await shot(p,'A04-Link');
  if(mode==='full'){
    await fill(p,'authLink','https://wrong.invalid/__/auth/action?mode=signIn&oobCode=fixture');
    await go(p,'verified');await p.waitForSelector('[role=alert]');assert.equal(calls.includes('verify'),false);
  }
  await fill(p,'authLink','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');
  await go(p,'verified');
  if(mode==='full'){
    await state(p,'H02');await shot(p,'H02-Inactive');
    note('inactive-learning-controls',await p.locator('[data-go=hostedStudy],[data-go=liveStats],[data-go=liveCatalog]').count());
    available=true;await go(p,'recheck');
  }
  await state(p,'H01');
  const jump=ms=>p.evaluate(ms=>{const stamp=Date.now()+ms;Date.now=()=>stamp;window.kotoriwaResume()},ms);
  const screen=()=>p.getAttribute('.screen','data-p');
  if(mode==='renew'||mode==='expiry'){
    await jump(7300000);note(mode+'-resume',{screen:await screen(),calls});
    assert.equal(await screen(),mode==='renew'?'H01':'S02');
    if(mode==='expiry')await shot(p,'S02-Expired');
  }else if(mode==='close'){
    await go(p,'U01');await go(p,'U12');await go(p,'D02');await go(p,'closeAccount');
    await p.waitForSelector('.screen[data-p=D03],[role=alert]');note('close-only',{screen:await screen(),closed});
    await shot(p,'D02-Check');
    assert.equal(closed,true);assert.equal(await screen(),'D03');
  }else if(mode==='restart'){
    const before=calls.length;
    await p.reload();await state(p,'H01');note('client-reload',{screen:await screen(),calls});
    assert.deepEqual(calls.slice(before),['profile']);
    await go(p,'U01');await go(p,'D01');await go(p,'logout');await state(p,'A01');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('mock-vault')),null);
    await p.reload();await state(p,'A01');assert.equal(calls.length,before+1);
  }else if(mode==='denied'){
    await go(p,'hostedStudy');await go(p,'accept');await state(p,'H02');note('study-denial',{screen:await screen(),calls});
  }else if(mode==='moved'||mode==='mismatch'){
    await go(p,'liveCatalog');await go(p,'node-1');await p.waitForSelector('[data-go=launchCourse]');
    assert.equal(await p.locator('.course-entry button').count(),1);
    assert.equal(await p.locator('.lesson-list li').count(),2);
    assert.equal(await p.locator('.lesson-list :is(button,a,[data-go])').count(),0);
    await go(p,'launchCourse');await go(p,'accept');
    if(mode==='moved'){
      await p.waitForURL('https://learn.invalid/**');assert.equal(new URL(p.url()).pathname,'/sso/login');
    }else{
      await p.waitForSelector('[role=alert]');assert.equal(await screen(),'D05');
    }
  }else if(mode==='handoff'){
    await go(p,'hostedStudy');await go(p,'accept');await p.waitForURL('https://provider.invalid/**');
    const u=new URL(p.url());note('mock-handoff',{path:u.pathname,hasDeadline:!!u.hash,calls});
  }else{
    await shot(p,'H01-Learn');
    const n=calls.length;
    await p.evaluate(()=>{for(let i=0;i<35;i++){window.kotoriwaResume()}});
    assert.equal(calls.length,n);
    note('35-resumes',{extraRequests:calls.length-n});
    await matrix(p,'app',async l=>{await go(p,'A06');await go(p,'set-'+l)});
    await go(p,'liveCatalog');await p.waitForSelector('[data-go=node-1]');await shot(p,'C01-Catalog');
    await go(p,'node-1');await p.waitForSelector('[data-go=launchCourse]');await shot(p,'C09-Lessons');
    await go(p,'launchCourse');await shot(p,'D05-Share');
    note('modal-name',await p.locator('[role=dialog]').evaluate(e=>!!(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby'))));
    await go(p,'accept');await p.waitForSelector('[role=alert]');note('expired-ticket',{stayedInApp:await screen()==='D05'});
    await p.locator('.dialog [data-go=back]').click();await go(p,'back');await go(p,'back');await state(p,'H01');
    await go(p,'liveCatalog');await p.waitForSelector('[data-go=node-1]');await go(p,'back');
    assert.equal(calls.filter(a=>a==='courses').length,1);
    note('two-catalog-visits',calls.filter(a=>a==='courses').length);
    await go(p,'liveStats');await p.waitForSelector('[data-go=allowStats]');await shot(p,'L06-Consent');
    await go(p,'allowStats');await p.waitForSelector('progress');await shot(p,'L06-Stats');
    await go(p,'withdrawStats');await p.waitForSelector('[data-go=allowStats]');
    assert.equal(consent,false);
    assert.equal(await p.locator('progress').count(),0);
    note('withdrawal',{consent,charts:await p.locator('progress').count()});
    await go(p,'back');await go(p,'U01');await shot(p,'U01-Profile');
    await go(p,'U11');await shot(p,'U11-Contact');await go(p,'back');
    await go(p,'U12');await shot(p,'U12-Privacy');await go(p,'S01');await shot(p,'S01-Session');
    await go(p,'D01');await shot(p,'D01-Logout');await p.locator('.dialog [data-go=back]').click();
    await go(p,'back');await go(p,'D02');await shot(p,'D02-Close');await go(p,'closeAccount');
    await p.waitForSelector('.screen[data-p=D03],[role=alert]');await shot(p,'D02-Result');
    note('close-UI',{screen:await screen(),closed,calls});
    assert.equal(closed,true);assert.equal(await screen(),'D03');
  }
  await p.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    for(const mode of ['full','portal','close','restart','expiry','renew','denied','handoff','moved','mismatch']){
      try{if(mode==='portal')await portal(browser);else await client(browser,mode);note(mode,'finished')}
      catch(e){note(mode+'-exception',e.name+' '+String(e.stack).split('\n').filter(s=>s.includes('accept.cjs')).join(' ').slice(0,170));process.exitCode=1}
    }
  }finally{fs.writeFileSync(out+'/observations.json',JSON.stringify(marks,null,2));await browser.close()}
})().catch(e=>{console.error(e.name);process.exitCode=1});

