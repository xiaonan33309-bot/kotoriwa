// Product HTML only. No live requests or external handlers.
const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const engine=process.argv[2],fixed=Date.parse('2026-12-25T12:00:00+09:00');
const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
const entry='https://app.invalid/client.html',portal='https://demo.web.app/';
assert.ok(['chromium','webkit'].includes(engine)&&html.includes('data-project="demo-kotoriwa"'));
const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const permitted=new Set(('A02 A06 A07 P01 back send verified resend passwordSignIn liveCatalog hostedStudy liveStats home U01 U11 U12 S01 D01 D02 recheck liveRetry node-1 launchCourse accept logout closeAccount allowStats withdrawStats').split(' '));
const options=['auto','en','ja','zh','bn','vi','th','ko','de','es'];
for(const lang of options)permitted.add('set-'+lang);
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 let failures=0;
 async function check(id,fn,{width=390,height=844,h5=false}={}){
  const ctx=await browser.newContext({locale:h5?'ja-JP':'en-US',timezoneId:'Asia/Tokyo',serviceWorkers:'block',
    viewport:{width,height},isMobile:true,hasTouch:true,...(h5?{userAgent:iphone}:{})});
  ctx.setDefaultTimeout(5000);
  const p=await ctx.newPage(),calls=[],errors=[],visited=new Set();
  const user={id:'Alpha',enabled:true,consent:false,creates:0};
  const address=()=>user.id.toLowerCase()+'@example.invalid';
  ctx.on('weberror',()=>errors.push('page'));
  await ctx.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(!h5&&url.href===entry)return r.fulfill({body:html,contentType:'text/html'});
   if(h5&&url.origin===new URL(portal).origin){
    const path=url.pathname;
    if(['/', '/member.css','/labels.js','/member.js','/terms.html'].includes(path)||/^\/icons\/[\w-]+\.svg$/.test(path))
      return r.fulfill({path:'member'+(path==='/'?'/index.html':path)});
    if(path==='/api'){
     const {action}=r.request().postDataJSON();calls.push(action);
     if(action==='profile')return r.fulfill({json:{profile:{email:address(),name:'QA',nick:'QA'},idToken:'demo',
       order:null,upcoming:null,checkoutEnabled:true,billingMode:'production'}});
    }
   }
   errors.push('unexpected');return r.abort();
  });
  await p.exposeFunction('offline',({action,data,auth})=>{
   calls.push(action);
   if(data.register||['create','study','register'].includes(action))user.creates++;
   if(action==='send')return {ok:true};
   if(['password','verify','profile'].includes(action)){
    if(action!=='profile'&&data.email!==address())errors.push('wrong account');
    return {profile:{email:address(),name:user.id+'Name',nick:user.id+'Nick'},authTime:fixed,
      dataConsent:user.consent,consented:false,idToken:'mock'+user.id,refreshToken:'local'+user.id,
      accessState:user.enabled?'active':'inactive',windows:user.enabled?[{start:fixed-1,end:fixed+600000}]:[]};
   }
   if(auth!=='Bearer mock'+user.id)errors.push('stale identity');
   const course={name:user.id+'Course',nameJa:user.id+'Course',id:1,count:1,parent:null};
   if(action==='courses')return {courses:[course]};
   if(action==='course')return {course:{...course,children:[],lessons:[{id:2,position:1,title:user.id+'Unit'}]}};
   if(action==='dataConsent'){user.consent=data.value;return {consent:user.consent}}
   if(action==='results'){
    if(!user.consent)errors.push('missing consent');
    const a=user.id==='Alpha';
    return {results:{minutes:a?125:50,calculatedAt:fixed,prediction:{level:a?'N3':'N1',overall:a?60:91,vocabulary:70,reading:50,listening:65}}};
   }
   if(action==='close')return {requestId:'offline',providerPending:true};
   errors.push('unexpected action');return {};
  });
  await p.addInitScript(({fixed,h5})=>{
   Date.now=()=>fixed;
   if(h5){sessionStorage.setItem('session','fixture');return}
   window.fetch=async(u,o)=>Response.json(await window.offline({...JSON.parse(o.body),auth:o.headers.Authorization||''}));
   window.safeLinks=0;
   document.addEventListener('click',e=>{if(e.target.closest('a')){e.preventDefault();window.safeLinks++}},true);
  },{fixed,h5});
  const inspect=async(expected)=>{
   await p.waitForFunction(()=>document.querySelector('.screen')&&!document.querySelector('[aria-busy=true]'));
   const state=await p.evaluate(()=>({id:document.querySelector('.screen').dataset.p,
    buttons:[...document.querySelectorAll('button')].map(x=>x.dataset.go),
    links:[...document.querySelectorAll('a')].map(a=>a.getAttribute('href')),
    forms:document.querySelectorAll('form,iframe,[formaction]').length,
    labels:[...document.querySelectorAll('a,button')].map(x=>x.textContent+' '+(x.getAttribute('aria-label')||'')).join(' ')}));
   if(expected)assert.equal(state.id,expected);
   visited.add(state.id);
   assert.equal(state.forms,0);
   for(const action of state.buttons)assert.ok(permitted.has(action),'unrecognized action');
   for(const href of state.links)assert.ok(/^mailto:[^?]+\?subject=Kotoriwa$|^https:\/\/xiaonan33309-bot\.github\.io\/kotoriwa\/privacy\/(?:(?:en|zh|vi|ko|bn|th|es|de)\/)?$/.test(href));
   assert.doesNotMatch(state.labels,/\b(register|purchase|checkout|renew|subscribe|buy|pay|sign up)\b|新規登録|購入|決済|課金|注册|续费|付款|支付|購買/i);
   return state;
  };
  const k=async(key,page)=>{await p.locator('.screen [data-go="'+key+'"]:not([inert] *)').first().click();return inspect(page)};
  const login=async()=>{
   await k('A02','A02');await k('A07','A07');
   await p.fill('[name=email]',address());await p.fill('[name=password]','fictional');
   await k('passwordSignIn',user.enabled?'H01':'H02');
  };
  const text=()=>p.innerText('body');
  try{
   await p.goto(h5?portal:entry);
   if(h5)await p.waitForFunction(()=>document.querySelector('#panel[data-screen]')&&!document.querySelector('#panel').inert);
   else await inspect('A01');
   await fn({p,inspect,k,login,calls,user,visited,text,address,ctx});
   assert.deepEqual(errors,[]);
   console.log('CASE',id,'PASS',engine,width+'x'+height,'screens',visited.size,'API',JSON.stringify(calls));
  }catch(e){
   console.log('CASE',id,'FAIL',engine,width+'x'+height,e.name,String(e.stack).match(/customer-paths\.cjs:\d+/)?.[0]||'',Array.from(visited).join(','));
   failures++;
  }finally{await ctx.close()}
 }
 try{
  await check('A01-02',async({p,k,inspect,calls,user,address})=>{
   assert.deepEqual((await inspect()).buttons.sort(),['A02','A06','P01']);
   for(const l of options){await k('A06','A06');await k('set-'+l,'A01')}
   await k('P01','P01');
   const links=await p.locator('a').all();assert.equal(links.length,2);
   for(const a of links)await a.click();
   assert.equal(await p.evaluate(()=>window.safeLinks),2);await k('back','A01');
   await k('A02','A02');await k('A07','A07');await k('passwordSignIn','A07');await k('back','A02');
   await k('send','A02');assert.deepEqual(calls,[]);
   await p.fill('[name=email]',address());await k('send','A04');await k('verified','A04');
   await k('resend','A04');await k('A02','A02');await k('back','A01');
   assert.deepEqual(calls,['send','send']);assert.equal(user.creates,0);
  });
  await check('PR-02',async({p,k,inspect,calls,user,visited,address,login})=>{
   assert.doesNotMatch(html,/squareCheckout|appleVerify|purchaseProduct|paymentLink|square\.link\/|itms-apps:|play\.google\.com\/store/i);
   await k('A06');await k('back');await k('P01');await k('back');
   await k('A02');await p.fill('[name=email]',address());await k('send','A04');
   user.enabled=false;await p.fill('[name=authLink]','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample');
   await k('verified','H02');user.enabled=true;await k('recheck','H01');
   for(const key of ['liveCatalog','node-1','launchCourse','back','back','back','liveStats','allowStats','withdrawStats','back','U01','U11','back','U12','S01','D01','back','back','D02','closeAccount','home'])await k(key);
   await login();
   await p.evaluate(t=>{Date.now=()=>t;window.kotoriwaResume()},fixed+600000);
   await inspect('S02');
   assert.deepEqual([...visited].sort(),'A01 A02 A04 A06 A07 C01 C09 D01 D02 D03 D05 H01 H02 L06 P01 S01 S02 U01 U11 U12'.split(' '));
   assert.ok(calls.every(v=>['send','verify','password','profile','courses','course','results','dataConsent','close'].includes(v)));
   assert.equal(user.creates,0);
  });
  await check('U01-07',async({p,k,calls,user,login,text})=>{
   for(const id of ['Alpha','Beta']){
    user.id=id;user.consent=false;const start=calls.length;
    await login();await k('U01');const info=await text();
    for(const s of [id+'Nick',id+'Name',id.toLowerCase()+'@example.invalid'])assert.ok(info.includes(s));
    await k('home');await k('liveCatalog');const list=await text();assert.ok(list.includes(id+'Course'));
    await k('node-1');const detail=await text();assert.ok(detail.includes(id+'Unit'));
    await k('back');await k('back');await k('liveStats');const before=await text();
    assert.equal(await p.locator('progress').count(),0);
    await k('allowStats');const after=await text();
    assert.ok(after.includes(id==='Alpha'?'N3':'N1'));
    assert.equal(await p.locator('progress').first().getAttribute('value'),id==='Alpha'?'60':'91');
    if(id==='Beta')assert.doesNotMatch([info,list,detail,before,after].join(' '),/alpha|N3/i);
    assert.deepEqual(calls.slice(start),['password','courses','course','dataConsent','results']);
    await k('back');await k('U01');await k('D01');await k('logout','A01');
   }
  });
  await check('D05-14',async({k,calls,user,login})=>{
   await login();await k('hostedStudy','D05');await k('back','H01');
   assert.deepEqual(calls,['password']);assert.equal(user.creates,0);
  });
  for(const [width,height] of [[568,320],[956,440]])await check('UI-14',async({p,k,calls,login,inspect})=>{
   await login();
   async function dialog(key,id,after){
    const n=calls.length;await k(key,id);
    const dlg=p.locator('[role=dialog]');await dlg.waitFor();
    const xy=await p.evaluate(()=>{
     const bg=document.querySelector('.screen > [inert]'),b=bg.querySelector('[data-go=A06]');
     window.hits=0;bg.addEventListener('click',()=>window.hits++,true);b.focus();
     const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
     return [x,y,bg.contains(document.activeElement),!!document.elementFromPoint(x,y)?.closest('button')];
    });
    assert.deepEqual(xy.slice(2),[false,false]);await p.mouse.click(xy[0],xy[1]);await inspect(id);
    assert.equal(await p.evaluate(()=>window.hits),0);
    const buttons=await dlg.locator('button').all();assert.equal(buttons.length,2);
    for(const b of buttons){await b.scrollIntoViewIfNeeded();await b.click({trial:true})}
    await k('back',after);assert.equal(calls.length,n);
   }
   await dialog('hostedStudy','D05','H01');await k('U01');await dialog('D01','D01','U01');
   await k('U12');await dialog('D02','D02','U12');
  },{width,height});
  await check('W02-12',async({p,calls,ctx})=>{
   assert.equal(await p.evaluate(()=>Date.now()),fixed);
   await p.click('[data-action=select0]');await p.waitForSelector('#panel[data-screen=review]');
   const [tab]=await Promise.all([ctx.waitForEvent('page'),p.click('#panel a[href="/terms.html"]')]);
   assert.equal(await tab.innerText('h1'),'特定商取引法に基づく表記');
   const terms=await tab.innerText('main');assert.ok(terms.includes('12か月分')&&terms.includes('12,000円'));
   await tab.close();await p.bringToFront();assert.equal(await p.getAttribute('#panel','data-screen'),'review');
   assert.ok(!calls.includes('squareCheckout'));
  },{h5:true});
  await check('W04-10',async({p,calls})=>{
   assert.match(await p.evaluate(()=>navigator.userAgent),/iPhone/);
   for(let i=0;i<2;i++){
    if(i)await p.reload();
    await p.locator('#iphone').waitFor({state:'visible'});
    assert.equal(await p.getAttribute('#iphone','href'),'https://apps.apple.com/jp/app/id6850769887');
    assert.equal(await p.getAttribute('#iphone','aria-describedby'),'availability');
    assert.equal(await p.innerText('#availability'),'iPhone 版は日本の App Store で公開後にダウンロードできます。');
   }
   assert.ok(!calls.includes('squareCheckout'));
  },{h5:true});
 }finally{await browser.close()}
 if(failures)process.exitCode=1;
})().catch(e=>{console.error('CASE customer-paths HARNESS',e.name);process.exitCode=1});
