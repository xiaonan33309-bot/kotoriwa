// Use the client bundle and gateway with an isolated clock and in-memory rows.
// No account credentials, external browser requests or provider calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Timestamp} from 'firebase-admin/firestore';
import {chromium,webkit} from 'playwright';
import {makeService,trackedKey} from '../access.mjs';
import {gateway} from '../gateway.mjs';

const engine=process.argv[2];
const html=readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
assert.ok(html.includes('data-project="demo-kotoriwa"')&&html.includes('https://provider.invalid'));
assert.equal(html,readFileSync('android/app/src/main/assets/client.html','utf8'));
const browser=await ({chromium,webkit})[engine].launch(engine==='webkit'?{}:{channel:'chrome'});
const day=86400000;
const uid='calendar',email='calendar@example.invalid';
const at=t=>Timestamp.fromMillis(t);
async function scenario(year,mode) {
  const jan=Date.parse(year+'-01-31T12:00:00+09:00');
  const feb=Date.parse(year+'-02-01T00:00:00+09:00');
  const mar=Date.parse(year+'-03-01T00:00:00+09:00');
  const cap=jan+30*day;
  const clock={now:jan};
  const who={uid,email,authTime:jan};
  const origin='https://provider.invalid';
  const profile={email,name:'Demo',nick:'Offline',sharingAt:at(jan-1),[trackedKey()]:year+'-03'};
  const bind={providerOrigin:origin,email,learnerId:17,state:'enabled',providerStatus:'active',nextAt:at(cap+day)};
  const rows=new Map([['profiles/'+uid,profile],['ippoBindings/'+uid,bind]]);
  const monthKey=m=>'memberships/'+uid+'/months/'+year+'-'+m;
  for(const m of ['01','02','03']){
    const row={state:'paid',store:'square',mode:'sandbox',currency:'JPY',orderId:'test-'+m,
      amountJPY:1000,paymentVerified:true,period:year+'-'+m,paidAt:at(jan-1)};
    if(m==='03'){
      if(mode==='gap')continue;
      if(mode==='refund')Object.assign(row,{state:'refunded',revoked:true});
      if(mode==='review')Object.assign(row,{state:'review',paymentVerified:false});
      if(mode==='scope')row.visibleCourseIds=[13];
    }
    rows.set(monthKey(m),row);
  }
  const doc=path=>({path,id:path.split('/').at(-1),get exists(){return rows.has(path)},
    data:()=>rows.get(path),get:async()=>doc(path),update:v=>Object.assign(rows.get(path),v)});
  const db={doc,getAll:async(...rr)=>rr,runTransaction:fn=>fn({
    getAll:async(...rr)=>rr,get:async r=>r,update:(r,v)=>r.update(v),
    set:(r,v)=>rows.set(r.path,v),delete:r=>rows.delete(r.path)})};
  const provider={origin,enter:async()=>({expiresAt:clock.now+60000})};
  const service=makeService(db,provider,()=>clock.now);
  const auth={verifyIdToken:async()=>({uid,email,email_verified:true,auth_time:jan/1000})};
  const call=gateway({db,service,auth,now:()=>clock.now,burst:()=>{}});
  const view=await call({token:'fixture',action:'profile',data:{audience:'learner'}});
  assert.equal(view.order,undefined);
  assert.equal(view.paidThrough,undefined);
  const grant=await service.enter(who);
  const valid=mode==='continuous'||mode==='scope';
  const expected=valid?cap:mar;
  const p=await browser.newPage({locale:'ja-JP',isMobile:true,viewport:{width:375,height:667},serviceWorkers:'block'});
  let blocked=0;
  const url='https://device.invalid/client.html';
  await p.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:html}):(blocked++,r.abort()));
  await p.addInitScript(({view,jan})=>{
    window.time=jan;
    Date.now=()=>window.time;
    window.requests=[];
    Object.defineProperty(window,'webkit',{value:{messageHandlers:{kotoriwaSession:{postMessage:async cmd=>{
      if(cmd==='read')return JSON.stringify({project:'demo-kotoriwa',refresh:'fixture',deadline:jan+60000});
      window.saved=cmd?JSON.parse(cmd).deadline:0;
    }}}},configurable:true});
    window.fetch=async(_,opts)=>{
      window.requests.push(JSON.parse(opts.body).action);
      return Response.json({...view,refreshed:{idToken:'demo',refreshToken:'fixture'}});
    };
  },{view,jan});
  await p.goto(url);
  await p.waitForSelector('[data-p="H01"]',{timeout:10000});
  const result=await p.evaluate(({mar,expected})=>{
    const saved=window.saved;
    const restored=window.requests.splice(0);
    function wake(ms){
      window.time=ms; window.kotoriwaResume();
      return document.querySelector('.screen').dataset.p;
    }
    const pages=[wake(mar-1),wake(mar)];
    if(expected>mar)pages.push(wake(expected-1),wake(expected));
    return {saved,restored,pages,calls:window.requests.length};
  },{mar,expected});
  await p.close();
  assert.deepEqual(result.restored,['profile']);
  assert.equal(blocked,0);
  // Independently re-evaluate the account as of March, without navigating the viewer.
  clock.now=mar;
  const march=await service.profile(who,{},false);
  const active=march.accessState==='active';
  const ok=result.saved===expected && result.calls===0 && active===valid &&
    result.pages.join(',')===(valid?'H01,H01,H01,S02':'H01,S02') &&
    grant.until===(mode==='continuous'?cap:mar);
  console.log('CASE',mode==='continuous'?'F01':'F02',engine,year,mode,
    'extraCalls='+result.calls,'pages='+result.pages.join('/'),'march='+active,
    'sessionHoursAfterMarch='+(result.saved-mar)/3600000,
    'viewerHoursAfterMarch='+(grant.until-mar)/3600000,'expectedHours='+(expected-mar)/3600000,ok?'PASS':'FAIL');
  return ok;
}
try{
  const outcomes=[];
  for(const year of [2027,2028])for(const mode of ['continuous','gap','refund','review','scope']){
    outcomes.push(await scenario(year,mode));
  }
  if(!outcomes.every(Boolean))process.exitCode=1;
}finally{await browser.close()}
