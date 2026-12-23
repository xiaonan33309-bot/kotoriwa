import assert from 'node:assert/strict';
import test from 'node:test';
import {ippo,mailLanguage} from '../ippo.mjs';
import {randomUUID} from 'node:crypto';

const now=Date.parse('2026-12-23T09:00:00+09:00');
const origin='https://provider.invalid';
const sample={course_id:1,parent_course_id:null,depth:1,name:'Level',name_ja:null,description:null,lesson_count:1};
const make=fn=>ippo({origin,token:randomUUID(),now:()=>now,request:async(url,o)=>{
  assert.equal(o.redirect,'error');
  assert.equal(o.method,o.body?'POST':'GET');
  const data=await fn(url.slice(origin.length),o.body&&JSON.parse(o.body));
  return data instanceof Response?data:Response.json({status:200,data});
}});
test('v2 provisioning binds the stable external ID, not a duplicate email',async()=>{
  const input={email:'learner@example.com',nick:'T',name:'Test',externalId:randomUUID(),locale:'zh'};
  const client=make((path,b)=>{
    assert.equal(path,'/api/learners');
    assert.equal(b.mail_language,'zh-CN');
    assert.equal(b.learning_data_consent,undefined);
    return {learner_id:56,external_user_id:b.external_user_id,email:b.email,status:'suspended',created:false};
  });
  assert.deepEqual(await client.create(input),{id:56,status:'suspended',created:false});
  assert.equal(mailLanguage('de'),'en');
  await assert.rejects(make(()=>({learner_id:56,external_user_id:'other',email:input.email,status:'active',created:false})).create(input),/UNCERTAIN/);
});
test('course tree, lesson metadata, visibility reset and course-level launch',async()=>{
  let count=0;
  const c=make((path,b)=>{
    count++;
    if(path==='/api/courses')return {courses:[sample]};
    if(path==='/api/courses/1')return {...sample,child_course_ids:[],lessons:[{lesson_id:3,position:1,title:'A',title_ja:null,private:'no'}]};
    if(path==='/api/learners/9/courses'){assert.equal(b.visible_course_ids,null);return {learner_id:9,visible_course_ids:[1]}}
    assert.deepEqual(b,{learner_id:9,course_id:1});
    return {ticket:'example',expires_at:new Date(now+60000).toISOString()};
  });
  await c.courses();await c.courses();
  assert.deepEqual((await c.detail(1)).lessons,[{id:3,position:1,title:'A',titleJa:null}]);
  await c.detail(1);
  await c.setCourses(9,null);await c.enter(9,1);
  await assert.rejects(c.setCourses(9,[]),/ACTION/);
  await assert.rejects(c.enter(9,0),/ACTION/);
  assert.equal(count,4);
});
test('status events, paginated audit and provider delete validate identities',async()=>{
  const e={status:'suspended',eventId:randomUUID(),occurredAt:now};
  const c=make((path,b)=>{
    if(path.endsWith('/status')){
      assert.equal(b.event_id,e.eventId);assert.equal(Date.parse(b.occurred_at),now);assert.equal(b.send_mail,false);
      return {learner_id:7,status:'active',result:'stale'};
    }
    if(path.endsWith('/delete')){assert.deepEqual(b,{});return {learner_id:7,status:'deleted',result:'duplicate'};}
    const params=new URL(origin+path).searchParams;
    assert.equal(params.get('cursor'),'x+y/=');
    assert.equal(Date.parse(params.get('changed_since')),now);
    return {learners:[{learner_id:7,status:'active',status_changed_at:new Date(now).toISOString()}],next_cursor:null};
  });
  assert.equal((await c.setStatus(7,e)).status,'active');
  assert.equal((await c.changes(now,'x+y/=')).learners[0].id,7);
  await c.remove(7);
  await assert.rejects(make(()=>({learner_id:9,status:'deleted',result:'applied'})).remove(7),/UNCERTAIN/);
});
test('consent is reversible, results are optional and scoped to the learner',async()=>{
  const c=make((path,b)=>path.endsWith('/consent')?
    {learner_id:8,learning_data_consent:b.learning_data_consent,consented_at:b.learning_data_consent?new Date(now).toISOString():null}:
    {learner_id:8,total_study_minutes:0,jlpt_pass_prediction:null,calculated_at:new Date(now).toISOString()});
  assert.equal((await c.consent(8,true)).at,now);
  assert.deepEqual(await c.results(8),{minutes:0,prediction:null,calculatedAt:now});
  await c.consent(8,false);
  await assert.rejects(c.results(6),/UNCERTAIN/);
  await assert.rejects(make(()=>new Response('',{status:403})).results(8),/CONSENT/);
});
