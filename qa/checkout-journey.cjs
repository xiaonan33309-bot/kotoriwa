// Both delivered clients use one isolated gateway. There is no network fallback.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {EventEmitter,once}=require('node:events');

module.exports=async function journey({gateway,db,service,shop,now,advance,orders,settle,tickets}){
 let stage='setup',browser;
 try{
  assert.equal(process.env.GCLOUD_PROJECT,'demo-kotoriwa');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8387');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9399');
  const site='https://demo-kotoriwa.web.app',mobile='https://kotoriwa.invalid';
  const endpoint='https://asia-northeast1-demo-kotoriwa.cloudfunctions.net/kotoriwa';
  const provider='https://provider.invalid';
  const bundle=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
  assert.ok(bundle.includes("connect-src "+new URL(endpoint).origin+";"));
  const user={uid:randomUUID(),email:'flow@example.invalid',email_verified:true};
  const base=orders.size,prior=tickets.length;
  const issued=()=>tickets.length-prior;
  const sessions=new Map();
  const auth={verifyIdToken:async token=>{
   assert.ok(sessions.has(token));
   return {...user,auth_time:sessions.get(token)};
  }};
  const identity={send:async()=>({ok:true}),verify:async(email,code)=>{
   assert.equal(email,user.email);
   assert.ok(['web','app'].includes(code)&&!sessions.has(code));
   sessions.set(code,Math.floor(now()/1000));
   return {idToken:code,refreshToken:'offline'};
  }};
  const handle=gateway({db,service,identity,auth,checkout:()=>shop,now});
  const calls=[],visits=[],intercepts=new EventEmitter();
  // Both clients use the purchase time. The server reserves the preceding
  // minute for H5 registration so the second send honors its rate limit.
  const signInGap=61000,checkoutTime=now()+signInGap;
  assert.equal(checkoutTime,Date.parse('2026-12-25T12:00:00+09:00'));
  let errors=0;
  async function api(client,body,authorization){
   const {action,data}=JSON.parse(body);
   const token=authorization?.replace(/^Bearer /,'');
   if(!['send','verify'].includes(action))assert.equal(token,client);
   if(client==='app')assert.equal(data.audience,'learner');
   const record={client,action,at:now(),reconcile:data.reconcile};
   calls.push(record);
   try{
    const json=await handle({action,data,token,ip:'127.0.0.1'});
    record.windows=json.windows?.length;
    record.active=!!json.order;
    record.through=json.paidThrough;
    record.items=json.items?.map(({period,duration,yen,state})=>({period,duration,yen,state}));
    record.success=true;
    return {status:200,json};
   }catch(e){
    record.denied=e.message==='DENIED';
    if(!record.denied)errors++;
    return {status:400,json:{code:record.denied?'DENIED':'ERROR'}};
   }
  }
  browser=await chromium.launch({channel:'chrome'});
  const open=async client=>{
   const isApp=client==='app',origin=isApp?mobile:site;
   const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
   context.setDefaultTimeout(10000);
   context.on('weberror',()=>errors++);
   const page=await context.newPage();
   await page.addInitScript(t=>{Date.now=()=>t},checkoutTime);
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    try{
     if(isApp&&req.isNavigationRequest()&&u.origin===provider&&u.pathname==='/sso/login'&&
        u.search==='?ticket=fixture'){
      visits.push(now());
      // Absorb the navigation as the iOS host does, retaining the old learner session.
      await route.fulfill({status:204});
      intercepts.emit('study');
      return;
     }
     if(!isApp&&u.origin==='https://square.link'&&/^\/u\/\d+$/.test(u.pathname))
      return await route.fulfill({contentType:'text/html',body:'Isolated checkout'});
     if(u.origin===origin){
      if(isApp&&u.pathname==='/')return await route.fulfill({body:bundle,contentType:'text/html'});
      if(!isApp&&u.pathname==='/api'&&req.method()==='POST')
       return await route.fulfill(await api(client,req.postData(),req.headers().authorization));
      if(!isApp&&(u.pathname==='/'||/^\/(labels\.js|member\.css|member\.js|icons\/[\w-]+\.svg)$/.test(u.pathname)))
       return await route.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
     }
     return await route.abort();
    }catch{errors++;await route.abort().catch(()=>{})}
   });
   if(isApp){
    await page.exposeFunction('offlineGateway',(body,authorization)=>api(client,body,authorization));
    await page.addInitScript(({endpoint,mobile})=>{
     if(location.origin!==mobile)return;
     window.webkit={messageHandlers:{kotoriwaSession:{postMessage:async value=>{
      if(value==='read')return '';
      if(value.startsWith('study:'))return value==='study:provider.invalid';
      return true;
     }}}};
     window.fetch=async(url,opts)=>{
      if(url!==endpoint||opts.method!=='POST')throw Error('Offline');
      const {status,json}=await window.offlineGateway(opts.body,opts.headers.Authorization);
      return Response.json(json,{status});
     };
    },{endpoint,mobile});
   }
   await page.goto(origin+'/');
   return page;
  };
  const web=await open('web'),app=await open('app');
  const submit=()=>web.click('button[type=submit]');
  const w=action=>web.click('[data-action="'+action+'"]');
  const a=action=>app.click('[data-go="'+action+'"]');
  const link='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=';
  const gate=async screen=>{
   await app.waitForSelector('[data-p='+screen+']');
   await app.waitForSelector('#app[aria-busy=true]',{state:'detached'});
  };
  const stamp=t=>new Date(t+32400000).toISOString().slice(0,19)+'+09:00';
  stage='register-web';
  await w('register');
  for(const [field,val] of Object.entries({email:user.email,name:'Test',nick:'Demo'}))await web.fill('[name='+field+']',val);
  await web.check('[name=consent]');await submit();await web.fill('[name=link]',link+'web');await submit();
  await web.waitForSelector('[data-action=select0]');
  stage='login-app';
  advance(signInGap);
  await a('A02');await app.fill('[name=email]',user.email);await a('send');await app.fill('[name=authLink]',link+'app');await a('verified');
  await gate('H02');
  assert.equal(sessions.size,2);
  const pending=async()=>{
   stage='unpaid-return';
   await web.goto(site+'/?return=1');
   await web.waitForSelector('#panel[data-screen=account] .pending-refresh');
   assert.equal(await web.locator('.active').count(),0);
   const h5=calls.at(-1);
   assert.ok(h5.action==='profile'&&h5.client==='web'&&h5.reconcile==='2026-12'&&h5.success&&!h5.active&&!h5.through);
   const n=calls.length;
   await a('recheck');await gate('H02');
   assert.equal(calls.length,n+1);
   assert.ok(calls[n].client==='app'&&calls[n].action==='profile'&&calls[n].windows===0);
   assert.equal(await app.locator('[data-go=hostedStudy]').count(),0);
   // H02 exposes no entry control. Also prove the server rejects a direct request.
   const refusal=await app.evaluate(()=>window.offlineGateway(JSON.stringify({
    action:'study',data:{audience:'learner',acceptSharing:true}
   }),'Bearer app'));
   assert.equal(refusal.json.code,'DENIED');
   assert.equal(issued(),0);assert.equal(visits.length,0);
   console.log('QA-CROSS W03-16 H5 unpaid, App H02 windows=0, direct study DENIED, tickets=0 visits=0');
  };
  const enter=async paidAt=>{
   stage='app-refresh';
   const n=calls.length;
   await a('recheck');await gate('H01');
   assert.equal(calls.length,n+1);
   assert.ok(calls[n].client==='app'&&calls[n].action==='profile'&&calls[n].windows>0);
   stage='app-study';
   await a('hostedStudy');
   assert.equal(issued(),0);
   await Promise.all([
    once(intercepts,'study',{signal:AbortSignal.timeout(10000)}),
    app.click('[data-go=accept]',{noWaitAfter:true})
   ]);
   await gate('H01');
   assert.equal(issued(),1);assert.equal(visits.length,1);
   assert.ok(tickets[prior]>=paidAt&&tickets[prior]===visits[0]);
   console.log('QA-CROSS W02-18 simulated JST verified='+stamp(paidAt)+' issued='+stamp(tickets[prior])+' tickets=1 intercepted=1');
  };
  const plans=[
   ['2026-12',3,3000,'2027-02','2027年2月28日','W02-18'],
   ['2027-03',3,3000,'2027-05','2027年5月31日','W02-07 W02-17'],
   ['2027-06',1,1000,'2027-06','2027年6月30日','W02-08']
  ];
  const ledger=[];
  for(const [i,[period,duration,yen,through,expiry,id]] of plans.entries()){
   stage='checkout-'+(i+1);
   const price='¥'+yen.toLocaleString('ja-JP');
   await web.click('[data-length="'+duration+'"]');
   assert.equal(await web.getAttribute('.month','data-period'),period);
   await w(i?'select1':'select0');
   assert.equal(await web.innerText('.review-price .price b'),price);
   await web.check('[name=consent]');await submit();await web.waitForURL('https://square.link/**');
   assert.equal(orders.size,base+i+1);
   assert.deepEqual([...orders.values()][base+i].total,{amount:yen,currency:'JPY'});
   if(i===0)await pending();
   stage='settle-'+(i+1);
   await settle(base+i);
   const paidAt=now();
   await web.goto(site+'/?return=1');
   await web.waitForSelector('#status[data-tone=good]');
   const confirmation=calls.at(-1);
   assert.ok(confirmation.client==='web'&&confirmation.action==='profile'&&confirmation.reconcile===period&&confirmation.active);
   assert.equal(confirmation.through,through);
   assert.ok((await web.innerText('#status')).includes(price));
   assert.equal(await web.innerText('.active b'),expiry);
   if(i===0)await enter(paidAt);
   stage='orders-'+(i+1);
   await w('orders');await web.waitForSelector('.order');
   ledger.unshift({period,duration,yen,state:'paid'});
   assert.deepEqual(calls.at(-1).items,ledger);
   assert.deepEqual(await web.locator('.order button > span:last-child b').allInnerTexts(),
    ledger.map(r=>'¥'+r.yen.toLocaleString('ja-JP')));
   console.log('QA-CROSS '+id+' orders='+ledger.length+' from='+period+' months='+duration+' JPY='+yen+' through='+through+' expiry='+expiry);
   await w('account');
  }
  stage='refund';
  for(let i=2;i>=0;i--)await settle(base+i,plans[i][2]);
  await w('orders');await web.waitForSelector('.order');
  assert.deepEqual(calls.at(-1).items,ledger.map(r=>({...r,state:'refunded'})));
  advance(15000);
  await app.evaluate(t=>{Date.now=()=>t},now());
  stage='stale-app-entry';
  await gate('H01');
  const n=calls.length;
  await a('hostedStudy');await gate('H02');
  assert.equal(calls.length,n+1);
  assert.ok(calls[n].client==='app'&&calls[n].action==='study'&&calls[n].denied);
  assert.equal(issued(),1);assert.equal(visits.length,1);
  assert.equal(await app.locator('[data-go=hostedStudy],[data-go=liveCatalog]').count(),0);
  assert.equal(errors,0);
  console.log('QA-CROSS D05-12 refunded=3 stale App study DENIED H02 new tickets=0 new visits=0');
 }catch(e){
  const line=String(e.stack).match(/checkout-journey\.cjs:(\d+)/)?.[1]||'unknown';
  console.log('QA-CROSS FAIL stage='+stage+' line='+line);
  process.exitCode=1;
 }finally{if(browser)await browser.close()}
};
