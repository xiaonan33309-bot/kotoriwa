const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const name=process.argv[2];
const url='https://kotoriwa-staging.web.app';
const address='study@example.invalid', now=Date.parse('2026-12-25T12:00:00+09:00');
const sample={profile:{email:address},billingMode:'sandbox',checkoutEnabled:true,idToken:'fixture',order:null,upcoming:null};
const dates=['2026-11','2026-10','2026-09'];
const items=dates.map((period,i)=>({period,ref:'KT-2026-'+(11-i)+'-035',state:'paid',yen:1000,timestamp:Date.parse(period+'-01T00:00:00+09:00')}));
const states={items};
const paid={period:'2026-12',start:now,end:now+10,termStart:'2026-12',termSince:now,duration:3,totalJPY:3000,yen:1000};
const pendingPlans=[{period:'2026-12',termStart:'2026-12',duration:3,totalJPY:3000},{period:'2027-01',termStart:'2026-12',duration:3,totalJPY:3000}];
(async()=>{
 const browser=await (name==='webkit'?webkit:chromium).launch(name==='webkit'?{}:{channel:'chrome'});
 try{
 const p=await browser.newPage({viewport:{width:369,height:622},locale:'zh-CN',isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
 p.setDefaultTimeout(5500);
 await p.addInitScript(t=>{Date.now=()=>t},now);
  let profile=sample,orders=states,error='',checkout,awaiting=false;
 const errors=[],calls=[];
 p.on('pageerror',err=>errors.push(err.message));p.on('console',m=>{if(m.type()==='error'&&!error&&!/Failed to load resource/.test(m.text()))errors.push(m.text().slice(0,120))});
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='square.link')return r.fulfill({body:'Test payment provider'});
  if(u.origin!==url){errors.push('Unexpected host');return r.abort()}
  if(/^\/icons\/[\w-]+\.svg$/.test(u.pathname)||['/','/labels.js','/member.css','/member.js','/terms.html'].includes(u.pathname))
    return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
  if(u.pathname!=='/api')return r.abort();
  const {action,data}=r.request().postDataJSON();calls.push(action);
  if(error==='offline')return r.abort();
  if(error)return r.fulfill({status:400,json:{code:error}});
  if(action==='send')return r.fulfill({json:{ok:true}});
  if(action==='verify'||action==='profile')return r.fulfill({json:profile});
  if(action==='orders')return r.fulfill({json:typeof orders==='function'?orders(data):orders});
  if(action==='squareCheckout'){
    checkout=data;
    assert(!Object.hasOwn(data,'amount'));
    return r.fulfill({json:{period:data.period,duration:data.duration,totalJPY:data.duration*1000,url:'https://square.link/u/fixture'}});
  }
  errors.push(action);return r.abort();
 });
 const click=s=>p.click(s),act=n=>click('[data-action="'+n+'"]'),fill=(k,v)=>p.fill('[name='+k+']',v);
 const submit=()=>click('[type=submit]');
 const state=async v=>{
   await p.waitForSelector('#panel[data-screen="'+v+'"]:not([inert])');
   const show=['account','orders'].includes(v);
   assert.equal(await p.locator('#install').isVisible(),show);
   assert.equal(await p.locator('#install a[href]').count(),show?3:0);
   if(show){
    assert.equal(await p.getAttribute('#iphone','href'),'https://apps.apple.com/jp/app/id6850769887');
    assert.equal(await p.getAttribute('#download','href'),'https://github.com/xiaonan33309-bot/kotoriwa/releases/download/android-1.0-8/Kotoriwa-Android-1.0-8.apk');
   }
 };
 const size=(width,height)=>p.setViewportSize({width,height});
 const shot=async(id,full=true)=>{
   await p.evaluate(async()=>{window.scrollTo(0,0);await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   const issues=await p.evaluate(()=>[...document.querySelectorAll('body,h1,form,header,.month,.downloads,.switch,.lengths,a,button,dialog[open]')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.id||n.className||n.tagName));
   if(issues.length){errors.push(id+' overflow '+issues.join(','));console.log('PROBE',id,'overflow',issues.join(','))}
   const b=await p.screenshot({type:'jpeg',quality:92,fullPage:full});
   b.toString('base64').match(/.{1,4800}/g).forEach((s,i)=>console.log('KWT'+id+'_'+i+'='+s));
 };
 const dismiss=()=>click('dialog [data-dismiss]');
 const language=async l=>{await click('#lang');await click('[data-language="'+l+'"]')};
 const go=async()=>{await p.goto(url);await p.waitForSelector('#panel[data-screen]:not([inert])')};
 await go();await state('login');await shot('Login');await act('register');await state('register');await shot('Register');
 await size(390,844);await click('#lang');await shot('Language',false);await dismiss();
 await fill('email',address);await fill('name','林');await fill('nick','小林');await p.check('[name=consent]');
 await language('ja');assert.equal(await p.inputValue('[name=nick]'),'小林');assert.equal(await p.isChecked('[name=consent]'),false);
 await language('zh');await submit();await state('register');assert.equal(calls.length,0);
 console.log('CASE W01-02 required registration consent: 0 requests');
 await p.check('[name=consent]');await submit();await state('verify');await shot('Verify');
 await fill('link','bad');await submit();await state('verify');assert.equal(calls.includes('verify'),false);await p.fill('[name=link]','');await shot('BadLink');
 await fill('link','https://kotoriwa-staging.firebaseapp.com/__/auth/action?mode=signIn&oobCode=demo');await submit();
 await state('account');await size(369,622);await shot('Account');
 await size(390,844);await shot('Three');
 assert.match(await p.innerText('.month:visible .price'),/3,000/);
 const length=n=>click('.month:visible [data-length="'+n+'"]');
 assert.equal(await p.locator('[data-tab], [data-action=select1]').count(),0);
 for(const n of [1,3,6,12]){
  await length(n);assert.match(await p.innerText('.month:visible .price'),new RegExp(n+',000'));
  assert.match(await p.innerText('.month:visible .dates'),new RegExp(({1:'12月31日',3:'2月28日',6:'5月31日',12:'11月30日'})[n]));
  if(n===1)await shot('One');
  if(n===12)await shot('Year');
  if(n===6)await shot('Six');
 }
 assert.deepEqual(calls,['send','verify']);
 for(const n of [3,6,12,1,3,6,1,3,12,1])await length(n);
 assert.deepEqual(calls,['send','verify']);
 console.log('CASE OP-10 changes 10 requests 0');
 assert.ok(await p.isVisible('#availability'));assert.ok((await p.innerText('#availability')).trim().length);
 console.log('CASE W04-10 JP storefront URL + availability text');
 await length(3);await act('select0');await state('review');await shot('Review');await submit();assert.equal(calls.includes('squareCheckout'),false);await state('review');
 assert.equal(await p.getAttribute('#panel a[href="/terms.html"]','target'),'_blank');
 console.log('CASE W02-11 confirmation unchecked: no purchase call');
 await p.check('[name=consent]');await shot('Accepted');await submit();await p.waitForURL('https://square.link/**');
 assert.deepEqual(checkout,{period:'2026-12',duration:3,accept:true});
 profile={...sample,checkoutState:'checking',pendingPeriod:'2026-12',pendingPlans};
 await p.goto(url+'/?return=1');await state('account');await shot('Waiting');
 assert.equal(await p.locator('[data-action^=select]').count(),0);
 await size(568,320);await shot('Landscape',false);await size(390,844);
 profile={...sample,order:paid,upcoming:{...paid,period:'2027-01'},paidThrough:'2027-02',lastPurchase:{period:'2026-12',duration:3,totalJPY:3000}};
 await act('refresh');await state('account');await shot('Paid');
 await p.evaluate(()=>document.querySelector('#open').addEventListener('click',e=>e.preventDefault(),{once:true}));
 await click('#open');await p.waitForFunction(()=>document.querySelector('#app-hint').textContent.length>0);await shot('Hint');await p.evaluate(()=>document.querySelector('#app-hint').textContent='');
 await act('extend');await state('account');
 assert.match(await p.innerText('.active'),/2027年2月28日/);
 assert.match(await p.innerText('.expiry'),/2027年5月31日/);
 await shot('Stack');
 await length(12);assert.match(await p.innerText('.expiry'),/2028年2月29日/);await shot('StackYear');
 await length(3);await act('select1');await state('review');await shot('StackReview');
 assert.equal(await p.locator('.expiry').count(),2);await p.check('[name=consent]');await submit();
 await p.waitForURL('https://square.link/**');assert.deepEqual(checkout,{period:'2027-03',duration:3,accept:true});
 const basePaid=profile;
 profile={...basePaid,checkoutState:'checking',pendingPeriod:'2027-03',pendingPlans:[{period:'2027-03',termStart:'2027-03',duration:3,totalJPY:3000}]};
 await p.goto(url+'/?return=1');await state('account');
 assert.equal(await p.locator('[data-action^=select]').count(),0);await shot('StackWaiting');
 profile={...basePaid,paidThrough:'2027-05',lastPurchase:{period:'2027-03',duration:3,totalJPY:3000}};
 await act('refresh');await state('account');assert.match(await p.innerText('.active'),/2027年5月31日/);
 await shot('StackPaid');await act('extend');await length(1);assert.match(await p.innerText('.expiry'),/2027年6月30日/);
 await shot('StackAgain');await act('select1');await state('review');await p.check('[name=consent]');await submit();
 await p.waitForURL('https://square.link/**');assert.deepEqual(checkout,{period:'2027-06',duration:1,accept:true});
 profile={...basePaid,paidThrough:'2027-06',lastPurchase:{period:'2027-06',duration:1,totalJPY:1000}};
 await p.goto(url+'/?return=1');await state('account');assert.match(await p.innerText('.active'),/2027年6月30日/);
 assert.match(await p.innerText('#status'),/1,000/);await shot('StackDone');
 orders={items:[{period:'2027-06',duration:1,ref:'KT-2612-0537',state:'paid',yen:1000,timestamp:now},
   {period:'2027-03',duration:3,ref:'KT-2612-0536',state:'paid',yen:3000,timestamp:now},
   {period:'2026-12',duration:3,ref:'KT-2612-0535',state:'paid',yen:3000,timestamp:now}]};
 await act('orders');await state('orders');await shot('StackOrders');orders=states;await act('refresh');await state('orders');await size(369,622);await shot('Orders');
 await size(390,844);
 orders={items:[{period:'2026-12',duration:3,ref:'KT-2612-0535',state:'paid',yen:3000,timestamp:now},...items.map((x,i)=>({...x,state:['refunded','cancelled','squarePending'][i]}))]};
 await act('refresh');await state('orders');await shot('Mixed');await click('[data-detail="0"]');await shot('Detail',false);await dismiss();
 assert.equal(await p.locator('.order').count(),4);
 await click('[data-detail="0"]');
 const detail=await p.innerText('dialog[open]');
 for(const str of ['3,000','2026','12','2027','KT-2612-0535','已支付'])assert.ok(detail.includes(str),str);
 await dismiss();await state('orders');assert.equal(await p.locator('.order').count(),4);
 console.log('CASE W04-02 W04-03 single order details, paid amount, period, reference, list retained');
 const many=Array.from({length:13},(_,i)=>({...items[0],period:new Date(Date.UTC(2026,11-i,1)).toISOString().slice(0,7),ref:'fixture-'+i}));
 orders=data=>data.before==='cursor-12'?{items:many.slice(12)}:{items:many.slice(0,12),before:'cursor-12'};
 await act('refresh');await state('orders');assert.equal(await p.locator('.order').count(),12);
 const original=await p.locator('.order').allTextContents();
 await act('more');await state('orders');await p.waitForSelector('[data-detail="12"]');
 const appended=await p.locator('.order').allTextContents();
 assert.deepEqual(appended.slice(0,12),original);assert.equal(appended.length,13);
 assert.equal(new Set(appended).size,13);assert.equal(await p.locator('[data-action=more]').count(),0);
 console.log('CASE W04-04 orders 12+1=13 distinct retained');
 orders={items:[]};await act('refresh');await state('orders');await shot('Empty');
 assert.ok((await p.innerText('.empty')).trim());assert.equal(await p.locator('.order').count(),0);
 console.log('CASE W04-01 empty state and no orders');
 await act('account');
 await act('logout');await shot('Logout',false);await dismiss();await state('account');
 for(const reason of ['cancelled','refunded','review']){
  profile={...sample,checkoutState:reason,...(reason==='review'?{reviewPeriods:['2026-12','2027-01'],pendingPlans}: {})};
  await p.evaluate(()=>sessionStorage.setItem('period','2026-12'));await go();await state('account');await shot('State'+reason);
 }
 await p.evaluate(()=>sessionStorage.removeItem('period'));
 profile={...sample,upcoming:{...paid,period:'2027-01',duration:1,termStart:'2027-01',termSince:now+7*86400000,totalJPY:1000}};
 await go();await state('account');await shot('Overlap');assert.match(await p.innerText('.warning'),/调整时长/);assert.equal(await p.locator('[data-action=select0]').count(),0);
 await length(1);assert.equal(await p.locator('[data-action=select0]').count(),1);
 profile={...sample,order:{...paid,termStart:'2026-12',duration:1,totalJPY:1000}};
 await go();await state('account');await shot('Renew');await act('select1');await state('review');await shot('RenewReview');await act('account');
 profile={...sample,checkoutState:'open',pendingPeriod:'2026-12',pendingPlans};
 await go();await state('account');await act('refresh');await state('account');await shot('Resume');
 profile={...sample,checkoutEnabled:false};await go();await state('account');await shot('Closed');
 profile=sample;await go();await state('account');await act('select0');await state('review');await p.check('[name=consent]');
 error='REVIEW';await submit();await state('account');await shot('Hold');
 profile=sample;error='offline';await go();await state('recover');await shot('NetworkReturn');
 error='';await act('refresh');await state('account');await language('ja');await shot('Japan');
 await size(320,568);await shot('Small');await size(1280,850);await shot('Desktop');
 await size(390,844);await language('zh');
 await act('select0');await state('review');await p.check('[name=consent]');error='OVERLAP';
 await p.route('**/api', async r=>{if(r.request().postDataJSON().action==='profile')return r.fulfill({status:401,json:{code:'AUTH'}});return r.fallback()});
 await submit();await state('login');await shot('Expired');await p.unroute('**/api');
 await fill('email',address);error='offline';await submit();await state('login');await shot('Offline');
 error='LIMIT';await submit();await state('login');await shot('Limit');error='';
 await p.goto(url+'/terms.html');await shot('Terms');
 assert.match(await p.innerText('main'),/特定商取引法/);assert.match(await p.innerText('main'),/12,000/);
 console.log('CASE W02-12 readable Japanese terms and 12-month price');
 assert.deepEqual(errors,[]);
 console.log('PROBE',name,'member states, all durations with immediate start, receipts, downloads, dialogs, negative paths and recovery OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
