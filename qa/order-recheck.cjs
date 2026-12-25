// Run from the project root with Playwright. Every browser request is intercepted.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const engine=process.argv[2]||'chromium';
const fixed=Date.parse('2026-12-31T23:57:00+09:00');
const period='2026-12', next='2027-01';
const email='portal@example.invalid';
const account={profile:{email,name:'Sample',nick:'Sample'},idToken:'fixture',order:null,upcoming:null,checkoutEnabled:true};
const order={period, start:fixed, yen:1000};
const endpoint='https://demo.web.app/';
const action=k=>'[data-action="'+k+'"]';
const fields=k=>'[name="'+k+'"]';
const browserOptions={viewport:{width:320,height:568},locale:'ja-JP',isMobile:true,hasTouch:true,serviceWorkers:'block'};
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 let ok=0,failed=0;
 async function check(key,fn) {
  const context=await browser.newContext(browserOptions);
  context.setDefaultTimeout(4500);
  const page=await context.newPage();
  const calls=[],errors=[];
  const state={profile:account,items:[],attempt:'ALREADY',code:null,session:true,expected:null};
  context.on('weberror',()=>errors.push('pageerror'));
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.origin!=='https://demo.web.app'){state.outgoing=(state.outgoing||0)+1;return r.abort()}
   if(/^\/icons\/[\w-]+\.svg$/.test(u.pathname)||['/','/member.css','/member.js','/labels.js','/terms.html'].includes(u.pathname))return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
   if(u.pathname!=='/api')return r.abort();
   const {action:a,data:d}=r.request().postDataJSON(); calls.push({a,d});
   if(a==='send'&&state.limited)return r.fulfill({status:429,json:{code:'LIMIT'}});
   if(a==='send')return r.fulfill({json:{ok:true}});
   if(a==='verify'&&state.verifyError)return r.fulfill({status:400,json:{code:state.verifyError}});
   if(a==='verify')return r.fulfill({json:state.profile});
   if(a==='profile'){
    if(state.code)return r.fulfill({status:401,json:{code:state.code}});
    return r.fulfill({json:state.profile});
   }
   if(a==='orders'&&state.list){
    const response=await state.list(d.before);
    state.refs.push(response.items.map(o=>o.ref));
    state.amounts.push(...response.items.map(o=>o.yen));
    return r.fulfill({json:response});
   }
   if(a==='orders')return r.fulfill({json:{items:state.items,before:state.before||null}});
   if(a==='squareCheckout'&&state.reply)return r.fulfill({json:state.reply});
   if(a==='squareCheckout')return r.fulfill({status:409,json:{code:state.attempt}});
   return r.abort();
  });
  const idle=()=>page.waitForFunction(()=>!document.getElementById('panel').inert);
  const goto=async()=>{
   await page.addInitScript(({t,s,e})=>{
    Date.now=()=>t;
    if(s)sessionStorage.setItem('session','fixture');
    if(e)sessionStorage.setItem('period',e);
   },{t:state.time||fixed,s:state.session,e:state.expected});
   await page.goto(endpoint+(state.expected?'?return=1':''));
   await page.waitForSelector('#panel[data-screen]');
   await idle();
  };
  const press=async s=>{await page.locator(s).click();await idle()};
  const tap=a=>press(action(a)),submit=()=>press('[type=submit]');
  const fill=(k,v)=>page.fill(fields(k),v);
  const any=a=>page.locator(action(a)).count();
  const count=a=>calls.filter(e=>e.a===a).length;
  try{
   await fn({page,state,calls,goto,tap,submit,fill,any,count,idle});
   assert.deepEqual(errors,[]);
   console.log('PORTAL OK '+key);ok++;
  }catch(e){
   failed++;
   const line=String(e.stack).split('\n').find(l=>/order-recheck\.cjs:\d+/.test(l))?.match(/cjs:(\d+)/)?.[1];
   console.log('PORTAL FAIL '+key+' '+e.name+' at '+line);
  }finally{await context.close()}
 }
 try{
  // Only the existing mock data builders are reused from the API tests.
  const fs=require('node:fs');
  const baseline=fs.readFileSync('functions/test/learner-regression.test.mjs','utf8');
  const helpers=baseline.slice(0,baseline.indexOf("test('close accepts"))+
    baseline.slice(baseline.indexOf('function prepaidFixture()'),baseline.indexOf("test('stack",baseline.indexOf('function prepaidFixture()')));
  // Keep relative imports intact and isolate concurrent runs in this checkout.
  const tmp='functions/test/offline-receipts-'+require('node:crypto').randomUUID()+'.mjs';
  const fd=fs.openSync(tmp,'wx',0o600);
  let fixtures;
  try{
    try{
      fs.writeFileSync(fd,helpers+'\nexport {prepaidFixture,fixture,current,record,makeService,clock};\n');
    }finally{fs.closeSync(fd)}
    fixtures=await import('../'+tmp);
  }finally{fs.unlinkSync(tmp)}
  const {prepaidFixture,fixture,current,record,makeService,clock}=fixtures;
  const title=m=>m.slice(0,4)+' 年 '+Number(m.slice(-2))+' 月';
  for(const id of ['W04-17','W04-18','W04-19'])await check(id,async({page,state,calls,goto,tap,count})=>{
    let expected=[],periods=[],sizes=[];
    const yen=id==='W04-18'?[6000,1000,3000,3000]:id==='W04-19'?[3000,3000]:null;
    state.refs=[];state.amounts=[];
    const prices=[];
    const checkAmounts=async rows=>{
      if(!yen)return;
      assert.deepEqual(state.amounts,yen.slice(0,rows));
      for(let i=0;i<rows;i++){
        const cell=page.locator('[data-detail="'+i+'"] > span:last-child > b');
        assert.ok(await cell.isVisible());
        prices[i]=await cell.innerText();
        assert.equal(prices[i],'¥'+yen[i].toLocaleString('ja-JP'));
      }
    };
    if(id==='W04-17'){
      const {db,gate,rows}=fixture();
      rows.get('profiles/fixture').hasOrderHistory=true;
      rows.set(current,record());expected=['example'];
      for(let i=14;i>=1;i--){
        const ref='X'+String(i).padStart(2,'0');
        rows.set('memberships/fixture/history/2026-12.1700000000000.'+ref,{period:'2026-12',state:'refunded',orderId:ref});
        expected.push(ref);
      }
      const api=gate(makeService(db,{},()=>clock));
      state.list=before=>api({action:'orders',token:'fixture',data:{before}});
      sizes=[12,3];periods=Array(15).fill(title(period));
    }else{
      const {buy,refund,list}=prepaidFixture();state.list=list;
      await buy(period,3);
      if(id==='W04-18'){
        await buy('2027-03',3);await buy('2027-06',1);await buy('2027-07',6);
        sizes=[3,1];expected=['P4','P3','P2','P1'];
        periods=[['2027-07','2027-12'],['2027-06'],['2027-03','2027-05'],[period,'2027-02']].map(d=>d.map(title).join(' – '));
      }else{
        await refund(1);await buy(period,3);
        sizes=[2];expected=['P2','P1'];periods=Array(2).fill(title(period)+' – '+title('2027-02'));
      }
    }
    await goto();await tap('orders');
    if(id==='W04-19'){
     assert.equal(await page.locator('.order').count(),2);
     await checkAmounts(2);
     state.refs=[];state.amounts=[];await tap('refresh');
    }
    let rows=0;
    for(let n=0;n<sizes.length;n++){
     if(n)await tap('more');
     rows+=sizes[n];assert.equal(await page.locator('.order').count(),rows);
     assert.equal(state.refs[n].length,sizes[n]);
     await checkAmounts(rows);
    }
    assert.equal(await page.locator(action('more')).count(),0);
    assert.deepEqual(state.refs.flat(),expected);
    const seen=[];
    for(let i=0;i<rows;i++){
      const b=page.locator('[data-detail="'+i+'"]');
      assert.equal(await b.locator('b').first().innerText(),periods[i]);
      const status=(id==='W04-18'||i===0)?'支払い済み':'返金済み';
      assert.equal((await b.locator('.state').innerText()).trim(),status);
      await b.click();
      const pane=page.locator('dialog[open]');await pane.waitFor();
      const dd=await pane.locator('dd').allInnerTexts();
      assert.equal(dd[0],status);assert.equal(dd[1],periods[i]);seen.push(dd.at(-1));
      if(yen)assert.equal(dd[3],prices[i]+' 税込');
      await pane.locator('[data-dismiss]').last().click();await pane.waitFor({state:'hidden'});
    }
    assert.deepEqual(seen,expected);assert.equal(new Set(seen).size,rows);
    assert.equal(count('squareCheckout'),0);
    assert.equal(count('orders'),2);
    console.log('CASE '+id+' H5 API pages '+sizes.join('+')+' matching list and detail status, month and unique references='+rows+' requests='+count('orders')+
      (yen?' matching API/list/detail amounts rows='+rows:''));
  });
  for(const id of ['W02-13','W02-16','W02-18'])await check(id,async({page,state,goto,tap,count})=>{
    const renewal=id==='W02-16',single=id==='W02-13';
    if(renewal)state.profile={...account,order,paidThrough:'2027-02'};
    if(!single)state.time=Date.parse('2026-12-25T12:00:00+09:00');
    await goto();
    if(single)await page.click('[data-length="1"]');
    await tap(renewal?'select1':'select0');
    const block=page.locator('.review-price');await block.waitFor();
    const price=single?'¥1,000':'¥3,000';
    assert.equal(await block.locator('.price b').innerText(),price);
    assert.equal(await block.locator('.price span').innerText(),'税込');
    assert.ok(await block.locator('.price span').isVisible());
    if(renewal)assert.deepEqual(await block.locator('.expiry b').allInnerTexts(),['2027年2月28日','2027年5月31日']);
    if(single)assert.equal(await block.locator('.dates span').innerText(),'2026年12月31日 – 12月31日');
    assert.equal(count('squareCheckout'),0);
    console.log('CASE '+id+' H5 final confirmation visible '+price+' 税込');
  });
  for(const [width,height] of [[568,320],[956,440]])await check('UI-14-3-real-backdrop-taps-zero-background-actions-'+width,async({page,state,goto,tap,calls})=>{
    state.items=[{period:'2026-12',duration:3,ref:'fixture',state:'paid',yen:3000,timestamp:fixed}];
    await page.setViewportSize({width,height});await goto();
    const dialog=async selector=>{
     const n=calls.length;await page.click(selector);
     const pane=page.locator('dialog[open]');await pane.waitFor();
     assert.ok(await pane.evaluate(v=>v.matches(':modal')));
     await page.evaluate(()=>document.querySelector('#panel button').focus());
     assert.ok(await pane.evaluate(v=>v.contains(document.activeElement)));
     const xy=await page.evaluate(()=>{
      const top=document.querySelector('dialog[open]').getBoundingClientRect();
      const btn=document.querySelector('#panel button');
      btn.scrollIntoView({block:'start',behavior:'instant'});
      const box=btn.getBoundingClientRect();
      const x=Math.round(box.x+box.width/2),y=Math.ceil(box.y)+4;
      if(y<0||y>=box.bottom||y>=top.top&&y<=top.bottom&&x>=top.left&&x<=top.right)return null;
      window.bgHits=0;window.modalHits=0;
      document.addEventListener('click',e=>{
       if(e.target.closest('main, header'))window.bgHits++;
       if(e.target===document.querySelector('dialog')&&e.isTrusted)window.modalHits++;
      },{capture:true,once:true});
      return [x,y];
     });
     assert.ok(xy);await page.touchscreen.tap(xy[0],xy[1]);
     await page.waitForFunction(()=>window.bgHits+window.modalHits>0);
     assert.deepEqual(await page.evaluate(()=>[window.bgHits,window.modalHits]),[0,1]);
     assert.equal(calls.length,n);assert.ok(await pane.isVisible());
     const buttons=await pane.locator('button').all();assert.ok(buttons.length>1);
     for(const b of buttons)await b.click({trial:true});
     await pane.locator('[data-dismiss]').last().click();
     await pane.waitFor({state:'hidden'});assert.equal(n,calls.length);
    };
    await dialog('#lang');await dialog('[data-action=logout]');
    await tap('orders');await dialog('[data-detail="0"]');assert.equal(await page.getAttribute('#panel','data-screen'),'orders');
  });
 }finally{await browser.close()}
 console.log('PORTAL TOTAL '+ok+' passed '+failed+' failed');if(failed)process.exitCode=1;
})().catch(e=>{console.error('PORTAL HARNESS '+e.name);process.exitCode=1});
