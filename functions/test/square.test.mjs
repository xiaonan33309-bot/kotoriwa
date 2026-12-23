import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { square, authenticated, checkoutURL } from '../square.mjs';
import { receipt } from '../access.mjs';
const who={uid:'demo',email:'demo@example.invalid'};
const time=Date.parse('2026-12-31T14:57:00Z');
const cfg={site:'https://demo.web.app',mode:'sandbox',token:'fixture',merchant:'demo',location:'shop'};
function fixture(){
  const rows=new Map([['profiles/demo',{email:who.email}]]);
  const tx={getAll:async(...refs)=>refs.map(key=>({exists:rows.has(key),data:()=>rows.get(key)})),
    set:(key,x)=>rows.set(key,x),update:(key,x)=>rows.set(key,{...rows.get(key),...x})};
  const db={doc:key=>key,runTransaction:f=>f(tx)};
  const payment={id:'P1',location_id:'shop',order_id:'O1',status:'COMPLETED',amount_money:{amount:1000,currency:'JPY'},
    created_at:new Date(time).toISOString(),updated_at:new Date(time).toISOString()};
  const calls=[];
  const backend=square(db,cfg,()=>time,async(url,options)=>{
    assert(url.startsWith('https://connect.squareupsandbox.com/v2/'));
    calls.push(url);
    if(options.method==='GET')return Response.json({payment});
    const b=JSON.parse(options.body);
    assert.equal(b.idempotency_key,b.order.reference_id);
    assert.deepEqual(b.order.line_items[0].base_price_money,{amount:1000,currency:'JPY'});
    return Response.json({payment_link:{url:'https://square.link/u/demo',order_id:'O1',id:'link'}});
  });
  const notify=()=>backend.notify({type:'payment.updated',merchant_id:'demo',data:{object:{payment:{id:'P1'}}}});
  return {rows,payment,notify,checkout:period=>backend.prepare(who,period),calls,
    record:(period='2026-12')=>rows.get('memberships/demo/months/'+period)};
}
test('signature binds the exact body and URL',()=>{
  const raw=Buffer.from('{"id":1}'),key='test',url='https://example.invalid/square/webhook';
  const h=createHmac('sha256',key).update(url).update(raw).digest('base64');
  assert(authenticated(raw,h,key,url));
  assert(!authenticated(raw,h,key,url+'/'));
  assert(!authenticated(Buffer.from('{}'),h,key,url));
  assert(!authenticated(raw,'',key,url));
  assert.throws(()=>checkoutURL('https://square.link.invalid/'));
});
test('current month, duplicate checkout, replay and refund',async()=>{
  const f=fixture();
  await assert.rejects(f.checkout('2027-02'),/PERIOD/);
  await f.checkout('2026-12'); await f.checkout('2026-12');
  assert.equal(f.calls.length,1);
  assert.equal(receipt(f.record(),time),null);
  await f.notify();await f.notify();
  assert.equal(receipt(f.record(),time).yen,1000);
  await assert.rejects(f.checkout('2026-12'),/ALREADY/);
  f.payment.refunded_money={amount:1000,currency:'JPY'};
  await f.notify();delete f.payment.refunded_money;await f.notify();
  assert.equal(f.record().state,'refunded');
  assert.equal(receipt(f.record(),time),null);
});
test('next month stays locked until Tokyo midnight',async()=>{
  const f=fixture();await f.checkout('2027-01');await f.notify();
  assert.equal(f.rows.get('profiles/demo').nextPeriod,'2027-01');
  assert.equal(receipt(f.record('2027-01'),time),null);
  assert.equal(receipt(f.record('2027-01'),time+180000).period,'2027-01');
});
test('old price must never grant a new Square membership',async()=>{
  const f=fixture();await f.checkout('2026-12');
  f.payment.amount_money.amount=2000;
  await f.notify();
  assert.equal(f.record().state,'review');
  assert.equal(receipt(f.record(),time),null);
});
for(const [label,patch] of Object.entries({amount:{amount_money:{amount:2,currency:'JPY'}},
  currency:{amount_money:{amount:1000,currency:'USD'}},shop:{location_id:'other'},order:{order_id:'other'},
  pending:{status:'APPROVED'},partial:{refunded_money:{amount:10,currency:'JPY'}},
  late:{created_at:'2026-12-31T15:01:00Z'}})){
  test('no grant for '+label,async()=>{
    const f=fixture();await f.checkout('2026-12');Object.assign(f.payment,patch);await f.notify();
    assert.equal(receipt(f.record(),time),null);
    assert.notEqual(f.record().state,'paid');
  });
}
