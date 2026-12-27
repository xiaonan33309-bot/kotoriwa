// Exercise the actual exported callback, replacing only the service factory.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {getApp,deleteApp} from 'firebase-admin/app';
assert.equal(process.env.KOTORIWA_PROJECT,'demo-kotoriwa');
assert.equal(process.env.IPPO_ORIGIN,'https://provider.invalid');
Object.assign(process.env,{GCLOUD_PROJECT:'demo-kotoriwa',IPPO_API_TOKEN:'fixture',KOTORIWA_ENABLE_SQUARE:'false'});
const index=new URL('../index.mjs',import.meta.url).href;
const access=new URL('../access.mjs',import.meta.url).href;
const stub='data:text/javascript,'+encodeURIComponent(
  'export * from '+JSON.stringify(access)+';'+
  'export function makeService(){return globalThis.calendarService()}');
const hooks=registerHooks({resolve(id,ctx,next){
  return ctx.parentURL===index && id==='./access.mjs'?{shortCircuit:true,url:stub}:next(id,ctx);
}});
const events=[];
globalThis.calendarService=()=>({
  midnight:async()=>events.push('day'),
  monthEnd:async()=>events.push('month')
});
const {midnightIppo}=await import(index);
hooks.deregister();
const original=Date.now;
try{
  for(const [time,target] of [
    ['2027-01-30T23:00:00+09:00','none'],
    ['2027-01-31T23:00:00+09:00','month'],
    ['2027-02-01T00:00:00+09:00','day'],
    ['2027-02-28T23:00:00+09:00','month'],
    ['2028-02-28T23:00:00+09:00','none'],
    ['2028-02-29T23:00:00+09:00','month'],
    ['2028-02-29T15:00:00Z','day'],
    ['invalid','reject']
  ]){
    events.length=0;
    Date.now=()=>Date.parse('2028-03-02T00:15:00+09:00');
    const invoke=()=>midnightIppo.run({scheduleTime:time});
    if(target==='reject')await assert.rejects(invoke,/reconciliation pending/);
    else await invoke();
    assert.deepEqual(events,['day','month'].includes(target)?[target]:[]);
    console.log('CASE F03',time,target,'operations='+events.length,'PASS');
  }
}finally{
  Date.now=original;
  delete globalThis.calendarService;
  await deleteApp(getApp());
}
