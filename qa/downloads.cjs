const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chromium';
const origin='https://kotoriwa-staging.web.app';
const languages=['ja','zh','en','de','ko','vi','th','bn','es'];
const sizes=[[320,568],[390,844],[440,956],[568,320],[1366,900]];
const ios='https://apps.apple.com/jp/app/id6850769887',apk='https://github.com/xiaonan33309-bot/kotoriwa/releases/download/android-1.0-8/Kotoriwa-Android-1.0-8.apk';
(async()=>{
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 let cases=0;
 try{
 const errors=[];
 for(const desktop of [false,true]){
  const context=await browser.newContext({locale:'ja-JP',isMobile:!desktop,hasTouch:!desktop,serviceWorkers:'block',viewport:desktop?{width:1366,height:900}:{width:390,height:844}});
  let expired=false;
  const destinations=[];
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.href===ios||u.href===apk){
      assert(!req.headers().authorization&&!req.headers().referer);
      destinations.push(u.href);
      return route.fulfill({body:'Offline navigation check'});
    }
    if(u.origin!==origin){errors.push('unexpected host');return route.abort()}
    if(['/','/labels.js','/member.css','/member.js'].includes(u.pathname))
      return route.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
    if(u.pathname==='/api'){
      const a=req.postDataJSON().action;
      if(a==='send')return route.fulfill({json:{ok:true}});
      if(a==='orders')return route.fulfill({json:{items:[]}});
      if(a==='profile'&&expired)return route.fulfill({status:401,json:{code:'AUTH'}});
      if(['verify','profile'].includes(a))return route.fulfill({json:{profile:{email:'sample@example.invalid'},idToken:'fixture'}});
    }
    errors.push('unexpected path');return route.abort();
  });
  const p=await context.newPage();
  p.setDefaultTimeout(6500);
  p.on('pageerror',err=>errors.push(err.message));
  p.on('console',m=>{if(m.type()==='error'&&!expired)errors.push(m.text().slice(0,100))});
  const state=async name=>{
    await p.waitForSelector('form[data-screen="'+name+'"]:not([inert])');
    assert.ok((await p.textContent('h1')).trim());
    assert.equal(await p.locator('vite-error-overlay,nextjs-portal,[data-error-overlay]').count(),0);
    const shown=['account','orders'].includes(name);
    assert.equal(await p.locator('#install').isVisible(),shown);
    assert.equal(await p.locator('#install a[href]').count(),shown?3:0);
    if(shown){
      assert.equal(await p.getAttribute('#iphone','href'),ios);
      assert.equal(await p.getAttribute('#download','href'),apk);
      assert.equal(await p.getAttribute('#open','href'),'kotoriwa://open');
      assert(!/TestFlight|undefined/.test(await p.innerText('#install')));
      assert((await p.innerText('#availability')).includes('App Store'));
    }
  };
  const shot=async(name,mode='full')=>{
    await p.evaluate(()=>document.fonts.ready);
    const bytes=await (mode==='area'?p.locator('#install'):p).screenshot({type:'jpeg',quality:86,...(mode==='full'?{fullPage:true}:{})});
    const chunks=bytes.toString('base64').match(/.{1,4900}/g);
    chunks.forEach((s,i)=>console.log('KWT'+name+'_'+i+'='+s));
  };
  await p.goto(origin+'/?return=1');
  await state('login');
  if(!desktop){
    await p.click('[data-action=register]');await state('register');
    await shot('Register');
    await p.fill('[name=name]','Sample');await p.fill('[name=nick]','Sample');await p.check('[name=consent]');
  }
  await p.fill('[name=email]','sample@example.invalid');
  await p.click('[type=submit]');await state('verify');
  await p.fill('[name=link]','https://kotoriwa-staging.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');
  await p.click('[type=submit]');await state('account');
  if(!desktop)await shot('First','first');
  for(const lang of languages){
    await p.selectOption('select',lang);
    assert.equal(await p.getAttribute('html','lang'),lang);
    await state('account');
    for(const [width,height] of sizes.filter(([w])=>desktop?w>1000:w<1000)){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>document.fonts.ready);
      const issues=await p.evaluate(()=>{
        window.scrollTo(0,0);
        const result=[];
        if(document.documentElement.scrollWidth>innerWidth+1)result.push('horizontal');
        const links=Array.from(document.querySelectorAll('#install a'));
        for(const link of links){
          if(link.getBoundingClientRect().bottom>innerHeight)result.push(link.id+' below fold');
          link.scrollIntoView({block:'center'});
          const r=link.getBoundingClientRect();
          if(r.width<44||r.height<44||r.right>innerWidth+1||r.left<0||link.scrollWidth>link.clientWidth+1||!link.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))result.push(link.id);
        }
        if(links[1].getBoundingClientRect().right>links[2].getBoundingClientRect().left)result.push('overlap');
        return result;
      });
      assert.deepEqual(issues,[],lang+' '+width+': '+issues.join(','));
      if(lang==='zh'&&width===390)await shot('SignedIn');
      if(lang==='ja'&&width===320)await shot('Small','area');
      if(lang==='de'&&width===320)await shot('German','area');
      if(lang==='ja'&&desktop)await shot('Desktop');
      cases++;
    }
  }
  await p.setViewportSize({width:390,height:844});
  await p.selectOption('select','zh');
  await p.click('[data-action=orders]');await state('orders');
  if(!desktop)await shot('Orders');
  for(const target of ['#iphone','#download']){
    const [popup]=await Promise.all([context.waitForEvent('page',{timeout:6000}),p.click(target)]);
    await popup.waitForLoadState();await popup.close();
    await state('orders');
  }
  assert.deepEqual(destinations,[ios,apk]);
  await p.click('[data-action=account]');await state('account');
  await p.click('[data-action=select0]');await state('review');
  await p.click('[data-action=account]');await state('account');
  await p.reload();await state('account');
  if(!desktop){
    await p.evaluate(()=>sessionStorage.setItem('period',new Date(Date.now()+32400000).toISOString().slice(0,7)));
    await p.setViewportSize({width:568,height:320});
    await p.goto(origin+'/?return=1');
    await state('account');
    for(const lang of languages){
      await p.selectOption('select',lang);
      const button=await p.locator('[data-action=refresh]').boundingBox();
      assert(button.y>=0&&button.y+button.height<=320,'Checkout refresh below fold: '+lang);
      if(lang==='zh')await shot('PaymentReturn','first');
    }
  }
  if(desktop){expired=true;await p.click('[data-action=refresh]')}
  else await p.click('[data-action=logout]');
  await state('login');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('session')),null);
  await context.close();
 }
 assert.deepEqual(errors,[]);
 console.log('PROBE',engine,cases,'language/size checks, login, sign-up, order history, both link clicks, destination isolation, refresh, sign-out and expired session OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});