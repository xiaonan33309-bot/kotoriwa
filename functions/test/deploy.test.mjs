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
