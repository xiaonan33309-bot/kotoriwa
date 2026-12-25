// Boundary checks with injected clocks and no calls to identity providers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {gateway} from '../gateway.mjs';
const initial=Date.parse('2026-12-01T00:00:00+09:00');
const identity={uid:'demo',email:'qa@example.invalid',email_verified:true,auth_time:initial/1000};
function model(age,subject=identity) {
  let closed=0,reads=0;
  const call=gateway({
    now:()=>initial+age,burst:()=>{},auth:{verifyIdToken:async()=>subject},
    service:{
      close:async()=>{closed++;return {accepted:true}},
      profile:async()=>{reads++;return {profile:{},authTime:initial,accessState:'active'}}
    }
  });
  return {
    invoke:(action,payload={})=>call({action,token:'fixture',data:{audience:'learner',...payload}}),
    writes:()=>closed,reads:()=>reads
  };
}
for(const [age,confirm,error] of [[300000,'DELETE',null],[300001,'DELETE','AUTH'],[299999,undefined,'ACTION']]){
  test('closure age '+age+' ms with '+(confirm?'confirmation':'no confirmation'),async()=>{
    const m=model(age);
    if(error)await assert.rejects(m.invoke('close',{confirm}),new RegExp(error));
    else assert.ok((await m.invoke('close',{confirm})).accepted);
    assert.equal(m.writes(),error?0:1);
  });
}
for(const age of [2591999999,2592000000]){
  test('profile at authentication age '+age+' ms',async()=>{
    const m=model(age);
    if(age===2592000000)await assert.rejects(m.invoke('profile'),/AUTH/);
    else await m.invoke('profile');
    assert.equal(m.reads(),age===2592000000?0:1);
  });
}
test('mismatched assigned project fails before reading profile',async()=>{
  const m=model(100,{...identity,kwSeat:{origin:'https://other.invalid'}});
  await assert.rejects(m.invoke('profile'),/AUTH/);
  assert.equal(m.reads(),0);
});
