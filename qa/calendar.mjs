// In-memory renewal and scheduled batch observations; no network or credentials.
import {lifecycle} from '../functions/lifecycle.mjs';
import {Failure} from '../functions/ippo.mjs';
import {month,receipt} from '../functions/access.mjs';
import {writeFileSync,readFileSync} from 'node:fs';
const t=Date.parse('2027-01-01T00:00:00+09:00');
async function run(failure){
  const due=Array.from({length:51},(_,i)=>({id:String(i),row:{state:'enabled',learnerId:i+1,providerStatus:'active',nextAt:{toMillis:()=>t}}}));
  const docs=uid=>{
    const v=due[+uid];
    return {profile:{data:()=>({})},paid:{id:month(t),get:async()=>({data:()=>null}),data:()=>null},
      link:{data:()=>v.row,update:values=>Object.assign(v.row,values)}};
  };
  let count=0;
  const provider={changes:async()=>({learners:[],cursor:null}),setStatus:async id=>{
    count++;if(failure&&id===1)throw new Failure('LIMIT');return {status:'suspended'};
  }};
  const query={where(){return this},orderBy(){return this},limit(){return this},async get(){
    const list=due.filter(v=>v.row.nextAt&&v.row.nextAt.toMillis()<=t).slice(0,50);
    return {docs:list.map(v=>({id:v.id,data:()=>v.row})),empty:!list.length};
  }};
  const db={collection:n=>n==='ippoBindings'?query:{where:()=>({get:async()=>({docs:[]})})},
    doc:()=>({get:async()=>({exists:true,data:()=>({})}),set:async()=>{}}),
    runTransaction:fn=>fn({getAll:async(...refs)=>refs,get:async ref=>ref,update:(ref,v)=>ref.update(v)})};
  const service=lifecycle(db,provider,()=>t,docs,receipt,month,()=>[t]);
  let result='ok';
  try{await service.midnight()}catch(e){if(e.message!=='SYNCING')throw e;result=e.message}
  return {result,count,suspended:due.filter(v=>v.row.providerStatus==='suspended').length,untouched:due.filter(v=>v.row.nextAt?.toMillis()===t).length};
}
console.log('MEASURE scheduled-batch',JSON.stringify({normal:await run(false),oneDeferred:await run(true)}));
const src=readFileSync('functions/test/square.test.mjs','utf8').split("test('signature")[0];
if(!src.includes('function fixture()'))throw Error('fixture not found');
const extension=[
"const f=fixture();await f.checkout('2026-12');await f.notify();",
"f.payment.refunded_money={amount:1000,currency:'JPY'};await f.notify();",
"const before=f.record().state;await f.checkout('2026-12');",
"console.log('MEASURE same-period-rebuy',JSON.stringify({before,after:f.record().state,monthlyRows:[...f.rows.keys()].filter(k=>k.startsWith('memberships/')).length}));",
"const x=fixture();await x.checkout('2026-12');x.payment.status='CANCELED';await x.notify();",
"const n=x.calls.length;await x.checkout('2026-12');",
"console.log('MEASURE checkout-after-cancel',JSON.stringify({state:x.record().state,newRequests:x.calls.length-n}));"
].join('\n');
writeFileSync('functions/test/qa-portal.mjs',src.replace("order_id:'O1',id:'link'","order_id:'O'+calls.length,id:'link'")+extension);
await import('../functions/test/qa-portal.mjs');
