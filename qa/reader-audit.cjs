async function selectPortalLanguage(page,locale){
  await page.click('#lang');
  await page.click('[data-language="'+locale+'"]');
}
// Synthetic fixtures only. Never use this helper to sign in to a real service.
const {chromium,webkit}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
assert.ok(html.includes('data-project="demo-kotoriwa"')&&html.includes('https://provider.invalid'));
const engine=process.argv[2]||'chromium',before=process.argv.includes('--baseline');
const device={viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'zh-CN',timezoneId:'Asia/Tokyo',serviceWorkers:'block'};
const address='demo@example.invalid';
let last='initial',count=0,checks=0;
const misses=[];
const go=(p,k)=>p.locator('[data-go="'+k+'"]').first().click();
const wait=(p,s)=>p.waitForSelector(s,{state:'attached'});
const field=(p,k,v)=>p.fill('[name='+k+']',v);
const submit=p=>p.locator('[type=submit]').click();
function check(ok,what){
  ++checks;
  if(!ok){misses.push(what);console.log('PROBE FAIL',what)}
}
async function picture(p,k){
  last=k;
  if(before||engine!=='chromium')return;
  await p.evaluate(()=>document.fonts.ready);
  const data=await p.screenshot({type:'jpeg',quality:91,animations:'disabled',timeout:8500});
  const b=data.toString('base64');
  for(let j=0;j<b.length;j+=2000)console.log('KWT'+k+'_'+j+'='+b.slice(j,j+2000));
  ++count;
}
async function app(browser){
 const p=await browser.newPage(device);p.setDefaultTimeout(5000);
 const calls=[], blocked=[];
 await p.route('**/*',async r=>{
   const u=r.request().url();
   if(u==='https://kotoriwa.invalid/client.html')return r.fulfill({contentType:'text/html',body:html});
   blocked.push('blocked');return r.abort();
 });
 const now=Date.now(), start=now-2000;
 const courses=[
 {id:1,name:'日语基础',nameJa:'日本語の基礎',parent:null,count:0},
 {id:2,name:'日常会话',nameJa:'日常会話',parent:1,count:8},
 {id:3,name:'平假名与片假名',nameJa:'ひらがな・カタカナ',parent:1,count:4},
 {id:4,name:'考试准备',nameJa:'試験対策',parent:null,count:18},
 {id:5,name:'生活与工作',nameJa:'生活と仕事',parent:null,count:26},
 {id:6,name:'专项练习',nameJa:'分野別練習',parent:null,count:6},
 {id:7,name:'听力训练',nameJa:'聴解トレーニング',parent:null,count:16},
 {id:8,name:'空目录',nameJa:'空のコース',parent:null,count:0}];
 const titles=['初次见面','介绍自己','学校与工作','问路','购物与结账','乘坐地铁','预约时间','表达感谢'];
 let shared=false,granted=false,mode='inactive',nextError='',empty=false,pending=false,noData=false,defer=null;
 await p.exposeFunction('offline',async ({action,data})=>{
   calls.push(action);
   const ok=value=>({value,status:200});
   if(defer){const waiting=defer;defer=null;await waiting}
   if(nextError==='partial'){nextError='';return ok({idToken:'fixture',refreshToken:'fixture',authTime:start})}
   if(nextError){const code=nextError;nextError='';return {status:400,value:{code}}}
   if(action==='send')return ok({ok:true});
   if(['profile','verify','password'].includes(action))return ok({
     profile:{email:address,name:'小羽',nick:'Kotori'},refreshed:{idToken:'fixture',refreshToken:'fixture'},idToken:'fixture',refreshToken:'fixture',authTime:start,
     consented:shared,dataConsent:granted,accessState:mode,
     windows:mode==='later'?[{start:now+3*86400000,end:now+8*86400000}]:mode==='laterActive'?[{start:now+3*86400000,end:now+8*86400000}]:mode==='active'?[{start,end:now+3600000}]:mode==='future'?[{start:now+600000,end:now+3600000}]:[]
   });
   if(action==='courses')return ok({courses:empty?[]:courses});
   if(action==='course'){
     const id=data.courseId,node=courses.find(c=>c.id===id);
     return ok({course:{...node,description:id===2?'练习在日常生活中介绍自己、提问和表达感谢。':null,
       children:courses.filter(c=>c.parent===id).map(c=>c.id),
       lessons:titles.slice(0,node.count).map((title,i)=>({position:i+1,id:100+i,title}))}});
   }
   if(action==='results')return ok({results:{minutes:noData?0:125,calculatedAt:now,prediction:noData?null:{level:'N3',overall:60,vocabulary:70,reading:50,listening:65}}});
   if(action==='dataConsent'){if(data.value&&data.acceptSharing)shared=true;granted=data.value;return ok({consent:granted})}
   if(action==='close')return ok({requestId:'DEMO-0001',providerPending:pending,authPending:false});
   if(action==='study')return ok({href:'https://provider.invalid/sso/login?ticket=fixture',studyOrigin:'https://provider.invalid',expiresAt:now-1,until:now+60000});
   throw Error('unexpected fixture');
 });
 await p.addInitScript(()=>{
   window.fetch=async (url,opt)=>{
     const r=await window.offline(JSON.parse(opt.body));return Response.json(r.value,{status:r.status});
   };
 });
 const ready=()=>p.waitForFunction(()=>!!document.querySelector('.screen')&&!document.querySelector('[aria-busy=true]'));
 const key=async k=>{last=k;await go(p,k);await ready()};
 const state=async (id,k=id)=>{
   last=k; await ready();await wait(p,'.screen[data-p="'+id+'"]');
   const issues=await p.evaluate(()=>{
    const m=document.querySelector('.dialog'),r=m||document;
    const nodes=[...r.querySelectorAll('button,a,input')].filter(n=>n.getClientRects().length);
    const clipped=nodes.filter(n=>n.getBoundingClientRect().left< -1||n.getBoundingClientRect().right>innerWidth+1||(n.tagName==='BUTTON'&&n.scrollWidth>n.clientWidth+2));
    return [document.documentElement.scrollWidth>innerWidth+2,clipped.length,m?!!document.querySelector('.screen>[inert]'):true];
   });
   check(!issues[0]&&!issues[1]&&issues[2],k+' geometry and modal background');
   await picture(p,k);
 };
 const screen=()=>p.getAttribute('.screen','data-p');
 const back=async()=>{await p.evaluate(()=>window.kotoriwaBack());await ready()};
 const login=async()=>{await key('A02');await key('A07');await field(p,'email',address);await field(p,'password',randomUUID());await key('passwordSignIn')};
 const exists=async k=>await p.locator('[data-go='+k+']').count()>0;
 const assertAlert=async id=>{await wait(p,'[role=alert]');await state(await screen(),id)};
 const logout=async()=>{await key('U01');await key('D01');await key('logout');check(await screen()==='A01','logout')};
 try{
   await p.goto('https://kotoriwa.invalid/client.html');await state('A01');
   check(!await p.locator('[data-go=liveCatalog],[data-go=hostedStudy],[data-go=register],[data-go=purchase]').count(),'A01-02 no unverified entries');
   await key('A06');await state('A06');await key('set-ja');await state('A01','JA01');
   await key('A02');await state('A02','JA02');await key('A07');await state('A07','JA07');await back();await back();
   await key('A06');await key('set-zh');await key('P01');await state('P01');
   await p.evaluate(()=>{const v=document.querySelector('.view');v.scrollTop=v.scrollHeight});await state('P01','P01-end');
   check((await p.innerText('.view')).length>100,'A01-03 bundled notice');
   await back();check(await screen()==='A01','A01-03 returns to start');await key('A02');await state('A02');
   const colors=await p.evaluate(()=>['.screen','[name=email]'].map(selector=>{
     const [r,g,b]=getComputedStyle(document.querySelector(selector)).backgroundColor.match(/\d+/g).map(Number);
     return Math.round(.2126*r+.7152*g+.0722*b);
   }));
   const isField=grey=>require('./visible.cjs').loginFieldVisible(new Uint8Array(2000).fill(grey),100,
     {field:[0,20,true,0,100],webX:0,webY:0},1,1);
   check(!isField(colors[0])&&isField(colors[1])&&!isField(255),'simulator detects field, rejects page and blank frame');
   const pixels=Buffer.alloc(100*20*3);
   const painted=()=>require('./visible.cjs').buttonVisible(pixels,100,{x1:0,x2:100,y1:0,y2:20}).pass;
   check(!painted(),'black keyboard frame cannot pass as a dark button');
   pixels.fill(Buffer.from([11,65,53]));check(!painted(),'caption required on green button');
   pixels.fill(255,1030*3,1060*3);check(painted(),'green button with bright caption accepted');
   await key('send');await assertAlert('E-email');check(!calls.length,'invalid address stays local');
   await field(p,'email',address);await key('A06');await key('set-zh');
   check(await p.inputValue('[name=email]')===address,'email retained across language change');
   await key('send');await state('A04');
   await field(p,'authLink','discard');await key('resend');await wait(p,'[role=status]');await state('A04','E-resend');
   check(!await p.locator('[role=alert]').count(),'resend confirms without an error');
   check(await p.inputValue('[name=authLink]')==='','resend removes previous link');
   nextError='LIMIT';await key('resend');await assertAlert('E-limit');
   await field(p,'authLink','invalid');await key('verified');await assertAlert('E-link');
   check(!calls.includes('verify'),'bad link stays local');
   await key('A02');await field(p,'email','change@example.invalid');await key('send');
   check((await p.innerText('.view')).includes('change@example.invalid'),'A02-06 changed address');
   const link='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=example';
   const wrapper='https://demo-kotoriwa.firebaseapp.com/__/auth/links?link='+encodeURIComponent(link);
   for(const ambiguous of [link+'&oobCode=other',link+'&mode=signIn',wrapper+'&link='+encodeURIComponent(link)]){
     await field(p,'authLink',ambiguous);await key('verified');
     check(await screen()==='A04'&&await p.inputValue('[name=authLink]')===''&&!calls.includes('verify'),'ambiguous link cleared locally');
   }
   await field(p,'authLink',wrapper);nextError='AUTH';await key('verified');
   check(calls.at(-1)==='verify'&&await screen()==='A04'&&await p.inputValue('[name=authLink]')==='','expired wrapped link removed');
   await field(p,'authLink',link);
   check(!await p.locator('.feedback').count(),'editing clears stale validation feedback');
   nextError='partial';await key('verified');await p.evaluate(()=>window.kotoriwaResume());
   check(await screen()==='A04'&&!await exists('U01'),'incomplete verify cannot create an app session');
   await field(p,'authLink',link);nextError='REGISTER';await key('verified');await assertAlert('E-register');
   await key('A02');await field(p,'email',address);await key('send');
   await field(p,'authLink',link);await key('verified');await state('H02');
   for(const status of ['future','revoked','review','active']){
     mode=status;await key('recheck');if(status!=='active')await state('H02','H02-'+status);
   }
   await state('H01');const first=calls.length;
   await p.evaluate(()=>{for(let i=0;i<100;i++)window.kotoriwaResume()});
   check(calls.length===first,'100 wakes offline');
   await key('hostedStudy');await state('D05','D05-home');await p.keyboard.press('Escape');await ready();
   check(await screen()==='H01'&&!calls.includes('study'),'cancel sends no ticket');
   check(await p.evaluate(()=>document.activeElement?.dataset.go==='hostedStudy'),'dialog restores focus');
   let release;defer=new Promise(r=>release=r);
   await go(p,'liveCatalog');await wait(p,'[role=status]');await picture(p,'C-loading');
   await p.evaluate(()=>window.kotoriwaBack());check(await screen()==='C01','back locked while loading');
   release();await ready();await state('C01');
   await key('node-1');await state('C09','C-parent');
   check(!await exists('launchCourse')&&await exists('node-2'),'no launch on category');
   nextError='UNAVAILABLE';await key('node-2');await state('C09','C-error');
   await back();check(await exists('node-2'),'restore parent after nested error');
   if(!await exists('node-2'))await key('liveRetry');
   await state('C09','C-return');await key('node-2');await state('C09');
   await back();
   const priorCalls=calls.length;
   const warm=await p.evaluate(()=>{
     const root=document.getElementById('app');
     const observer=new MutationObserver(()=>{});
     observer.observe(root,{childList:true});
     root.querySelector('[data-go="node-2"]').click();
     const screens=observer.takeRecords().flatMap(r=>[...r.addedNodes]).filter(n=>n.matches?.('.screen'));
     observer.disconnect();
     return screens.length===1&&!screens[0].querySelector('[role=status]')&&!!screens[0].querySelector('.lesson-list');
   });
   await ready();check(warm&&calls.length===priorCalls,'cached course renders once without loading or fetching');
   check(await p.locator('.lesson-list li').count()===8&&!await p.locator('.lesson-list a,.lesson-list button').count(),'course only no fake lesson targets');
   await p.evaluate(()=>{const v=document.querySelector('.view');v.scrollTop=v.scrollHeight});await state('C09','C-end');
   const documentCheck=await p.locator('.lesson-list li').allTextContents();check(titles.every((t,i)=>documentCheck[i]?.includes(t)),'C01-02 lesson order and titles');
   await key('launchCourse');await state('D05');await key('accept');await assertAlert('E-ticket');
   const words=require('../src/locales/zh.json');
   check((await p.innerText('[role=alert]')).includes(words.again),'D05-04 expiry copy');
   await back();
   check(await screen()==='C09','cancel from detail');
   await p.evaluate(()=>window.kotoriwaStudyUnavailable?.());
   check(!!await p.locator('[role=alert]').count(),'native network failure reaches user');
   if(!before)await assertAlert('E-native');
   check((await p.innerText('[role=alert]')).includes(words.unavailable),'D05-06 native error');
   await back();await back();await key('node-8');await state('C09','C-empty');check(!await exists('launchCourse'),'no launch empty leaf');
   await back();await back();await key('liveCatalog');await key('node-1');await key('node-2');
   check(calls.filter(c=>c==='courses').length===1&&calls.filter(c=>c==='course').length===4,'cache nested course after retry');
   await key('launchCourse');nextError='COURSE';await key('accept');await assertAlert('E-course');
   await key('liveStats');await state('L06');
   check(!calls.includes('results'),'L06-01 no stats request until consent');
   await key('allowStats');await state('L06','L-results');
   check(granted&&shared&&await p.locator('progress').count()===4,'optional statistics');
   const labels=await p.locator('progress').evaluateAll(bars=>bars.map(b=>{
    const reference=b.getAttribute('aria-labelledby');
    const match=document.getElementById(reference);
    return !!reference&&match?.textContent.trim()&&match.closest('.score-line')===b.closest('.score-line')&&document.querySelectorAll('[id="'+reference+'"]').length===1?reference:null;
   }));
   check(labels.every(Boolean)&&new Set(labels).size===4,'L06-02 four labelled progress indicators');
   console.log('CASE L06-02 unique translated names for all four indicators PASS');
   check((await p.locator('progress').evaluateAll(ps=>ps.map(p=>p.value))).join(',')==='60,70,50,65','L06-02 predicted scores');
   check((await p.innerText('.view')).includes('N3')&&/2\s*小时\s*5\s*分/.test(await p.innerText('.view')),'L06-02 125 minutes N3');
   noData=true;await key('liveRetry');await state('L06','L-nodata');check(!await p.locator('progress').count(),'no stale prediction');
   check((await p.innerText('body')).includes(words.needPractice),'L06-03 practice hint');
   nextError='UNAVAILABLE';await key('liveRetry');await state('L06','L-error');
   await key('liveRetry');await key('withdrawStats');await state('L06','L-off');
   check(!granted&&!await p.locator('progress').count(),'withdraw clears chart');
   await key('allowStats');await back();await key('U01');await state('U01');
   await key('U11');await state('U11');await p.evaluate(()=>window.kotoriwaMailUnavailable());await assertAlert('E-mailapp');await back();
   await key('U12');await state('U12');
   await key('S01');await state('S01');await key('D01');await state('D01');await back();check(await screen()==='S01','cancel logout');
   await back();await key('D02');await state('D02');nextError='SYNCING';await key('closeAccount');await assertAlert('E-sync');await back();
   check(await screen()==='U12','cancel deletion');
   await back();await key('home');nextError='DENIED';await key('hostedStudy');await state('H02','H02-denied');
   check(!await exists('liveCatalog'),'denied hides courses');await key('U01');await key('U12');
   check(await exists('withdrawStats'),'withdrawal after suspension');
   if(await exists('withdrawStats'))await key('withdrawStats');
   await state('U12','U12-off');await key('D02');pending=true;await key('closeAccount');await state('D03','D-pending');
   await key('home');await key('A02');await key('A07');await state('A07');
   await field(p,'email',address);await field(p,'password',randomUUID());
   nextError='AUTH';await key('passwordSignIn');await assertAlert('E-password');check(!await p.inputValue('[name=password]'),'password erased after failed attempt');
   await field(p,'password',randomUUID());await key('passwordSignIn');
   await p.evaluate(()=>{const n=Date.now()+3610000;Date.now=()=>n;window.kotoriwaResume()});
   await state('S02');await key('A02');check(await screen()==='A07','assigned expiry returns to password');
   await p.reload();await ready();await login();empty=true;await key('liveCatalog');await state('C01','C-none');await back();
   await logout();await login();await key('U01');await key('U12');await key('D02');pending=false;await key('closeAccount');await state('D03');
   await key('home');check(await screen()==='A01','completed deletion ends at login');
   if(!before){
    await p.reload();await ready();mode='later';await login();
    const n=calls.length;
    const shift=ms=>p.evaluate(t=>{Date.now=()=>t;window.kotoriwaResume()},now+ms);
    await shift(2*86400000);
    check(await screen()==='H02'&&calls.length===n,'future membership idle for two days');
    mode='laterActive';nextError='UNAVAILABLE';await shift(3*86400000+500);
    await wait(p,'[role=alert]');await picture(p,'E-activation');
    await shift(3*86400000+800);check(calls.length===n+1,'failed activation not retried on every resume');
    await key('recheck');check(await screen()==='H01','activation manual recovery');
    check(calls.length===n+2,'A03-04 only one extra manual request');
    await shift(8*86400000+100);check(await screen()==='S02','deadline after delayed activation');
    await p.reload();await ready();mode='active';
    await key('A02');await key('A07');
    await field(p,'email',address);await field(p,'password',randomUUID());
    await p.focus('[data-go=passwordSignIn]');await p.keyboard.press('Enter');await ready();
    check(await screen()==='H01','keyboard activates focused password submit');
    const beforeCache=calls.filter(x=>x==='courses').length;
    await p.evaluate(t=>{Date.now=()=>t},now);
    await key('liveCatalog');await back();
    await p.evaluate(t=>{Date.now=()=>t},now+899000);
    await key('liveCatalog');await back();
    check(calls.filter(x=>x==='courses').length===beforeCache+1,'C01-07 899s cache hit');
    await p.evaluate(t=>{Date.now=()=>t},now+900000);
    await key('liveCatalog');await back();
    check(calls.filter(x=>x==='courses').length===beforeCache+2,'C01-07 900s cache miss');
    await p.evaluate(t=>{Date.now=()=>t},now);
    await logout();await key('A02');await field(p,'email',address);
    let done;defer=new Promise(r=>done=r);
    const sends=calls.filter(a=>a==='send').length;
    await p.evaluate(()=>{const b=document.querySelector('[data-go=send]');for(let i=0;i<6;i++)b.click()});
    done();await ready();check(calls.filter(a=>a==='send').length===sends+1,'repeated send is collapsed');
   }
   check(!blocked.length,'no external traffic');console.log('PROBE app finished',checks,JSON.stringify(misses));
 }finally{await p.close()}
}
async function portal(p,l){
  let order,chosen;
  await p.route('https://demo.web.app/**',async r=>{
    const path=new URL(r.request().url()).pathname;
    if(/^\/icons\/[\w-]+\.svg$/.test(path)||['/','/member.css','/member.js','/labels.js','/terms.html'].includes(path))return r.fulfill({path:'member'+(path==='/'?'/index.html':path)});
    if(path!=='/api')return r.abort();
    const {action,data}=r.request().postDataJSON();
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(['profile','verify'].includes(action))return r.fulfill({json:{profile:{name:'Test',nick:'Test',email:'test@example.invalid'},idToken:'fixture',order,upcoming:null,checkoutEnabled:true}});
    if(action==='squareCheckout'){chosen=data.period;return r.fulfill({json:{url:'https://square.link/u/fixture',duration:data.duration,period:data.period,totalJPY:1000*data.duration}})}
    if(action==='orders')return r.fulfill({json:{items:['paid','refunded','review'].map((state,i)=>({period:['2026-12','2026-11','2026-10'][i],ref:'demo-'+i,state,yen:1000,timestamp:Date.now()}))}});
    return r.abort();
  });
  await p.route('https://square.link/**',r=>r.fulfill({body:'Offline fixture'}));
  await p.goto('https://demo.web.app/');
  const step=async (name,selector)=>{
    await wait(p,selector);
    await p.waitForFunction(()=>!document.querySelector('form[inert]'));
    await picture(p,name);
  };
  const web=k=>p.locator('[data-action='+k+']').click();
  await selectPortalLanguage(p,l);await step('W01','[data-action=register]');
  await web('register');await field(p,'email','demo@example.invalid');await field(p,'name','Test');await field(p,'nick','StudySample');
  await p.check('[name=consent]');await step('W02','[name=nick]');await submit(p);
  await step('W03','[name=link]');await field(p,'link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');await submit(p);
  await step('W04','[data-action=select0]');await p.click('[data-length="1"]:visible');await web('select0');await step('W05','[name=consent]');
  await p.check('[name=consent]');await submit(p);await p.waitForURL('https://square.link/**');
  await p.goto('https://demo.web.app/?return=1');await step('W06','[data-action=refresh]');
  order={period:chosen,start:Date.now(),yen:1000};await web('refresh');await step('W07','.active');
  await web('orders');await step('W08','.order [data-detail="0"]');
  await web('account');await web('select1');await step('W09','[name=consent]');if(l==='zh'){await p.goto('https://demo.web.app/terms.html');await picture(p,'W10')}
}

(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 try{
  await app(browser);
  if(!before){
   const p=await browser.newPage(device);p.setDefaultTimeout(5000);await p.route('**/*',r=>r.abort());
   await portal(p,'zh');await p.close();
  }
  console.log('PROBE complete',engine,{before,count,checks,misses:misses.length});
  if(misses.length&&!before)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{
 console.error('PROBE unexpected error',last,e.name,String(e.stack).split('\n').filter(x=>x.includes('reader-audit.cjs:')).join(' ').slice(0,160));
 process.exitCode=1;
});
