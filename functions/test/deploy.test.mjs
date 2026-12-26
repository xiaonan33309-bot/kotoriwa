import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

for (const enabled of [false,true]) {
  test('deployment discovery binds Square secrets only when enabled: '+enabled,()=>{
    const script=`
      import {declaredParams} from 'firebase-functions/params';
      import * as functions from './index.mjs';
      const manifest = Object.entries(functions).map(([name,fn])=>{
        const e=fn.__endpoint;
        return [name,e.minInstances,e.maxInstances,e.secretEnvironmentVariables.map(x=>x.key).sort()];
      });
      console.log(JSON.stringify([declaredParams.map(x=>x.name),manifest]));
    `;
    const out=execFileSync(process.execPath,['--input-type=module','-e',script],{
      cwd:new URL('../',import.meta.url),encoding:'utf8',
      env:{...process.env,GCLOUD_PROJECT:'demo-kotoriwa',KOTORIWA_ENABLE_SQUARE:String(enabled)}
    });
    const [params,manifest]=JSON.parse(out.trim().split('\n').at(-1));
    const extra=['SQUARE_ACCESS_TOKEN','SQUARE_SIGNATURE_KEY'];
    const all=[...extra,'SQUARE_MODE','SQUARE_MERCHANT_ID','SQUARE_LOCATION_ID','SQUARE_NOTIFICATION_URL'];
    assert.deepEqual(params.filter(k=>k.startsWith('SQUARE_')).sort(),enabled?all.sort():[]);
    const ippo='IPPO_API_TOKEN';
    assert.deepEqual(manifest,[
      ['kotoriwa',0,1,[ippo,'KOTORIWA_AUTH_API_KEY',...(enabled?extra:[])]],
      ['midnightIppo',0,1,[ippo]],
      ['syncIppo',0,1,[ippo]]
    ]);
  });
}


for(const enabled of [false,true])test('webhook admission and JST job definition enabled='+enabled,async()=>{
 const program=`
  import {createServer} from 'node:http';
  import {kotoriwa,midnightIppo} from './index.mjs';
  const s=createServer((req,res)=>{
   req.path='/square/webhook';req.is=()=>true;req.get=k=>req.headers[k];
   req.rawBody=Buffer.from('{}');req.body={};
   res.set=(k,v)=>{res.setHeader(k,v);return res};res.status=n=>{res.statusCode=n;return res};
   kotoriwa(req,res);
  });
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  try{
    const r=await fetch('http://127.0.0.1:'+s.address().port+'/square/webhook',{method:'POST',body:'{}',signal:AbortSignal.timeout(3000)});
    const job=midnightIppo.__endpoint.scheduleTrigger;
    console.log(JSON.stringify([r.status,job.schedule,job.timeZone]));
  }finally{s.close()}
 `;
 const text=execFileSync(process.execPath,['--input-type=module','-e',program],{
  cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:10000,
  env:{...process.env,GCLOUD_PROJECT:'demo-kotoriwa',KOTORIWA_ENABLE_SQUARE:String(enabled),
    SQUARE_SIGNATURE_KEY:'test-fixture',SQUARE_NOTIFICATION_URL:'https://fake.invalid/square/webhook'}
 });
 assert.deepEqual(JSON.parse(text.trim().split('\n').at(-1)),[enabled?403:503,'0 0,23 * * *','Asia/Tokyo']);
});
