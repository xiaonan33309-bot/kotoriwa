// Tests the bundled app against a simulated native session store. No outbound requests.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
assert.ok(html.includes('data-project="demo-kotoriwa"')&&html.includes('https://provider.invalid'));
const engine=process.argv[2];
let stage='launch';
(async()=>{
 const browser=await require('playwright')[engine].launch(engine==='webkit'?{}:{channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
  p.setDefaultTimeout(6500);
  const url='https://kotoriwa.invalid/client.html';
  let errors=0,blocked=0,checks=0;
  p.on('pageerror',()=>errors++);
  await p.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:html}):(blocked++,r.abort()));
  let releaseRestore;
  let value='',status='ok',calls=[],writes=0,profileReads=0;
  const now=Date.now();
  const good=JSON.stringify({project:'demo-kotoriwa',refresh:'demo',deadline:now+900000,assignedLogin:true});
  await p.exposeFunction('testStore',async cmd=>{
    if(cmd==='read'){profileReads++;return value}
    value=cmd;writes++;return true;
  });
  await p.exposeFunction('fixtureReply',async ({action,data})=>{
    calls.push(action);
    if(status==='holding')await new Promise(resolve=>{releaseRestore=resolve});
    if(status==='outage')return {body:{code:'UNAVAILABLE'},status:503};
    if(status==='revoked')return {body:{code:'AUTH'},status:401};
    if(status==='closed')return {body:{code:'REGISTER'},status:409};
    if(status==='slow')return {body:{code:'LIMIT'},status:429};
    if(status==='unsupported')return {body:{code:'DENIED'},status:403};
    if(action!=='profile'||!['demo','newDemo'].includes(data.refreshToken)||data.audience!=='learner')return {body:{code:'AUTH'},status:401};
    return {body:{profile:{name:'Demo',nick:'Demo',email:'example@example.invalid'},authTime:now-3000,refreshed:{idToken:'demo',refreshToken:'newDemo'},windows:status==='refund'?[]:[{start:now-10000,end:now+3600000}],accessState:status==='refund'?'revoked':'active'},status:200};
  });
  await p.addInitScript(()=>{
    Object.defineProperty(window,'webkit',{value:{messageHandlers:{kotoriwaSession:{postMessage:async cmd=>{
      let res=await window.testStore(cmd);if(cmd==='read')setTimeout(()=>window.storeRead=true,40);return res
    }}}},configurable:true});
    window.fetch=async(_,options)=>{const res=await window.fixtureReply(JSON.parse(options.body));return Response.json(res.body,{status:res.status})};
  });
  const open=async()=>{await p.goto(url);await p.waitForFunction(()=>window.storeRead&&!!document.querySelector('.screen')&&!document.querySelector('[aria-busy=true]'))};
  const check=async(label,predicate)=>{stage=label;assert.ok(await predicate,label);checks++};
  const key=k=>p.locator('[data-go="'+k+'"]').first().click();
  const at=k=>p.locator('.screen[data-p="'+k+'"]').count();
  const lang=()=>p.getAttribute('html','lang');
  const wake=async()=>p.evaluate(()=>{for(let n=0;n<100;n++)window.kotoriwaResume()});
  stage='automatic device language';await open();
  await check('automatic phone language',(await lang())==='ja-JP'&&!calls.length);
  for(const tag of ['zh-CN','ja-JP','vi-VN','en-US','ko-KR','bn-BD','th-TH','es-ES','de-DE']){
   stage='select '+tag;await key('A06');await key('set-'+tag.slice(0,2));
   await check('switch '+tag,(await lang())===tag&&await at('A01'));
   await open();await check('manual selection across relaunch '+tag,(await lang())===tag&&await at('A01'));
   stage='first sign-in layout '+tag;
   const first=await p.evaluate(()=>{
    const surface=document.querySelector('main.view');
    document.querySelector('[data-go=A02]').click();
    const field=document.querySelector('[data-p=A02] input[name=email]');
    const send=document.querySelector('[data-go=send]');
    if(!field||!send||!surface.contains(field)||!surface.contains(send))return false;
    const box=field.getBoundingClientRect();
    field.focus();
    return document.activeElement===field && box.width>0 && box.height>=44 &&
     document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)===field &&
     [...surface.children].every(el=>getComputedStyle(el).animationName==='none');
   });
   await check(stage,first);
   await p.fill('[name=email]','reader@example.invalid');
   await key('A07');
   await check('email retained '+tag,await p.inputValue('[name=email]')==='reader@example.invalid');
   await p.fill('[name=password]','fixture');
   await key('back');
   await check('password removed '+tag,await at('A02') && !await p.locator('[name=password]').count());
   await key('back');
   await check('return without requests '+tag,await at('A01') && !calls.length);
  }
  console.log('CASE OBS-A02',engine,'9 languages, synchronous email input, focus, back and no requests PASS');
  await key('A06');await key('set-en');await check('English before language reset',(await lang())==='en-US');
  await key('A06');await key('set-auto');await open();
  await check('reset locale restores system language without requests',(await lang())==='ja-JP'&&!calls.length);
  for(const [name,invalid] of [['corrupt','{'],['wrong project',good.replace('demo-kotoriwa','another-demo')],['past deadline',JSON.stringify({...JSON.parse(good),deadline:now-1})],['missing refresh',JSON.stringify({...JSON.parse(good),refresh:''})]]){
   stage=name;value=invalid;await open();await check('clear '+name,await at('A01')&&!calls.length&&!value);
  }
  for(const failure of ['outage','slow','revoked','closed','unsupported']){
   stage=failure;value=good;status=failure;calls=[];await open();await wake();
   const transient=['outage','slow'].includes(failure);
   await check(failure+' held to one call',await at('A01')&&calls.join(',')==='profile');
   await check(failure+' restore policy',transient?value===good&&!!await p.locator('[role=alert]').count():value==='');
  }
  stage='pending restoration';value=good;status='holding';calls=[];
  await p.goto(url);
  await p.waitForSelector('[aria-busy=true] .hello5 [role=status]');
  await p.waitForFunction(()=>document.querySelector('.hello5 [role=status]')?.textContent.length>1);
  await wake();
  for(let i=0;!releaseRestore&&i<50;i++)await new Promise(r=>setTimeout(r,30));
  await check('pending restore keeps one request and a visible message',calls.join(',')==='profile'&&
    await p.isVisible('[role=status]')&&!!releaseRestore);
  status='outage';releaseRestore();await p.waitForSelector('[role=alert]');
  await check('restore failure removes progress and allows retry',await at('A01')&&
    !await p.locator('[role=status],[aria-busy=true]').count()&&value===good);
  stage='after outage';status='ok';calls=[];await open();
  await check('retry same saved identity after outage',await at('H01')&&calls.join(',')==='profile');
  stage='refund';value=good;status='refund';calls=[];await open();await wake();
  await check('refund returns to membership gate',await at('H02')&&calls.length===1&&!await p.locator('[data-go=liveCatalog]').count());
  stage='valid';value=good;status='ok';calls=[];await open();
  await check('valid restore',await at('H01')&&calls.join(',')==='profile'&&JSON.parse(value).refresh==='newDemo'&&JSON.parse(value).assignedLogin===true);
  await wake();await check('100 wakes after restore',calls.length===1);
  await key('U01');await key('D01');await key('back');await check('cancel keeps session',await at('U01')&&!!value);
  await key('D01');await key('logout');await p.waitForSelector('[data-p=A01]');await open();
  await check('logout persists after relaunch',await at('A01')&&!value&&calls.length===1);
  await check('no app exceptions or outbound requests',errors===0&&blocked===0);
  console.log('RESTORE PASS',engine,checks,'checks',profileReads,'launches',writes,'simulated writes');
 }finally{await browser.close()}
})().catch(e=>{console.error('RESTORE FAIL',engine,stage,e.name);process.exitCode=1});
