// Exercises both delivered interfaces against the same gateway and isolated Firestore.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
module.exports=async function journey({gateway,db,service,shop,now,advance,orders,settle}){
 assert.equal(process.env.GCLOUD_PROJECT,'demo-kotoriwa');
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8387');
 const site='https://demo-kotoriwa.web.app';
 const user={uid:randomUUID(),email:'flow@example.invalid',email_verified:true};
 const base=orders.size;
 const auth={verifyIdToken:async t=>{assert.equal(t,'demo');return {...user,auth_time:Math.floor(now()/1000)}}};
 const identity={send:async()=>({ok:true}),verify:async()=>({idToken:'demo',refreshToken:'demo'})};
 const handle=gateway({db,service,identity,auth,checkout:()=>shop,now});
 const browser=await chromium.launch({channel:'chrome'});
 const bundle=fs.readFileSync('ios/Kotoriwa/Resources/client.html','utf8');
 const track=[];
 try{
  const [web,app]=await Promise.all([site,'https://kotoriwa.invalid'].map(async origin=>{
   const page=await browser.newPage({viewport:{width:390,height:844},locale:'zh-CN',timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
   page.setDefaultTimeout(8000);
   await page.addInitScript(t=>{Date.now=()=>t},now());
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin==='https://square.link')return route.fulfill({body:'Isolated provider'});
    if(u.origin!==origin)return route.abort();
    if(u.pathname==='/api'){
     const {action,data}=route.request().postDataJSON();
     const token=route.request().headers().authorization?.slice(7);
     try{
      const result=await handle({action,data,token,ip:'127.0.0.1'});
      track.push([action,result.windows?.length??null]);
      return route.fulfill({json:result});
     }catch(e){console.log('QA-CROSS gateway',action,/^[A-Z_]+$/.test(e.message)?e.message:'error');return route.fulfill({status:400,json:{code:e.message}})}
    }
    if(origin!==site&&u.pathname==='/')return route.fulfill({body:bundle,contentType:'text/html'});
    if(u.pathname==='/'||/^\/(labels.js|member.css|member.js|icons\/[\w-]+.svg)$/.test(u.pathname))
      return route.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
    return route.abort();
   });
   // Preserve the client API payload. Only redirect its destination inside the offline harness.
   await page.addInitScript(()=>{const send=window.fetch.bind(window);window.fetch=(url,opts)=>send(String(url).includes('cloudfunctions.net')?'/api':url,opts)});
   await page.goto(origin+'/');return page;
  }));
  const submit=()=>web.click('button[type=submit]');
  const w=action=>web.click('[data-action="'+action+'"]');
  const a=action=>app.click('[data-go="'+action+'"]');
  const link='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture';
  await w('register');
  for(const [field,val] of Object.entries({email:user.email,name:'Test',nick:'Demo'}))await web.fill('[name='+field+']',val);
  await web.check('[name=consent]');await submit();await web.fill('[name=link]',link);await submit();
  await web.waitForSelector('[data-action=select0]');
  advance(61000);
  await a('A02');await app.fill('[name=email]',user.email);await a('send');await app.fill('[name=authLink]',link);await a('verified');
  await app.waitForSelector('[data-p=H02]');
  const purchase=async(button,index)=>{
   if(index>0)await w('extend');
   await w(button);await web.check('[name=consent]');await submit();await web.waitForURL('https://square.link/**');
   assert.equal(orders.size,base+index+1);
   assert.equal([...orders.values()][base+index].total.amount,3000);
   if(!index){
    await a('recheck');await app.waitForFunction(()=>document.querySelector('[data-p=H02]')&&!document.querySelector('[aria-busy=true]'));
    assert.equal(track.at(-1)[1],0);
    const before=await handle({action:'profile',token:'demo',data:{}});
    assert.ok(!before.order&&!before.paidThrough);
    console.log('QA-CROSS W03-16 no activation in either client before payment');
   }
   await settle(base+index);
   await web.goto(site+'/?return=1');await web.waitForSelector('.active');
  };
  await purchase('select0',0);
  assert.match(await web.innerText('.active'),/2027年2月28日/);
  await a('recheck');await app.waitForSelector('[data-p=H01]');
  await w('orders');await web.waitForSelector('.order');assert.equal(await web.locator('.order').count(),1);
  assert.match(await web.innerText('.order'),/3,000/);await w('account');
  console.log('QA-CROSS W02-18 H5 registered, one paid order, app activated on refresh');
  await purchase('select1',1);
  assert.match(await web.innerText('.active'),/2027年5月31日/);
  await w('orders');await web.waitForSelector('.order');assert.equal(await web.locator('.order').count(),2);
  console.log('QA-CROSS W02-17 renewal February to May, two verified orders');
  await settle(base+1,3000);await settle(base,3000);
  await a('hostedStudy');await a('accept');await app.waitForSelector('[data-p=H02]');
  assert.equal(await app.locator('[data-go=liveCatalog]').count(),0);
  console.log('QA-CROSS refunded membership cannot obtain new entry');
 }finally{await browser.close()}
};
