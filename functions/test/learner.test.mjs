import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gateway,learningView} from '../gateway.mjs';
test('learning client receives only verified access intervals, never transaction details',()=>{
  const value=learningView({order:{id:'hidden',start:1,end:10,yen:1000},upcoming:{start:10,end:25,id:'secret'}});
  assert.deepEqual(value.windows,[{start:1,end:10},{start:10,end:25}]);
  assert.equal(JSON.stringify(value),'{"windows":[{"start":1,"end":10},{"start":10,"end":25}]}');
  assert.deepEqual(learningView({order:null}).windows,[]);
});
test('history is scoped by principal, never browser UID, with no credentials in rows',async()=>{
  const db={
    doc:path=>({get:async()=>({data:()=>({email:'one@example.invalid'})})}),
    collection(path){
      assert.equal(path,'memberships/one/months');
      return {orderBy(){return this},limit(n){assert.equal(n,13);return this},
        get:async()=>({size:1,docs:[{id:'2026-12',data:()=>({orderId:'test',amountJPY:1000,state:'paid',url:'private',key:'private'})}]})};
    }
  };
  const auth={verifyIdToken:async()=>({uid:'one',email_verified:true,email:'one@example.invalid',auth_time:Math.floor(Date.now()/1000)})};
  const run=gateway({db,auth});
  await assert.rejects(run({action:'orders',ip:'test'}),/AUTH/);
  const out=await run({action:'orders',token:'fixture',data:{uid:'other'},ip:'test'});
  assert.equal(out.items[0].yen,1000);
  assert(!JSON.stringify(out).includes('private'));
});
