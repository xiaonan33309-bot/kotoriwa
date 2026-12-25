async function selectPortalLanguage(page,locale){
  await page.click('#lang');
  await page.click('[data-language="'+locale+'"]');
}
const {chromium,webkit}=require('playwright');
const fs=require('node:fs');
const opt={"base":"3053c05b9dff86a0aa74b6f5b8c068438dca669d","screens":[["xs",320,568],["sm",360,640],["se",375,667],["mid",390,844],["plus",412,915],["max",430,932],["xl",440,956],["wide",480,1040],["xsr",568,320],["xlr",956,440]],"keyboard":[["xsKey",320,270],["xlKey",440,550],["rotKey",568,165]],"languages":["ja","zh","en","de","vi","ko","bn","th","es"]};
const browserName=process.argv[2]||'chromium';
const folder='evidence';
fs.mkdirSync(folder,{recursive:true});
const measurements=[],exceptions=[];
const copy=Object.fromEntries(['ja','en','zh','bn','vi','ko','th','es','de'].map(l=>[l,require('../src/locales/'+l+'.json')]));
const viewport=([label,width,height])=>({width,height});
const device={viewport:{width:390,height:844},locale:'ja-JP',isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'};
function inspect(){
  const $=selector=>document.querySelector(selector);
  const modal=$('.dialog');
  const root=modal||document;
  const scroller=modal||$('.view')||document.scrollingElement;
  const matters=n=>n.getClientRects().length>0&&!n.closest('[inert]');
  const buttons=[...root.querySelectorAll('button,select,a[href],input')].filter(matters);
  const id=n=>n.dataset.go||n.dataset.action||n.id||n.name||(n.type==='submit'?'submit':n.tagName.toLowerCase());
  const issue=(p,arr)=>[...new Set(arr.map(v=>p+id(v)))];
  const box=n=>n.getBoundingClientRect();
  const under=n=>n.localName==='input'&&n.type==='checkbox'?n.closest('label')||n:n;
  const clip=buttons.filter(n=>!['INPUT','SELECT'].includes(n.tagName)&&n.clientWidth>0&&(n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2));
  const across=[document.documentElement,scroller,...root.querySelectorAll('.screen, .appbar, .nav, form, .actions, .head, .panel, .note, .pair, .sub, section, .stat-agreement, .lesson-list, label, .between, main, footer, h1')].filter(n=>n&&n.clientWidth&&n.scrollWidth>n.clientWidth+2);
  const horizontal=buttons.filter(n=>box(n).left< -2||box(n).right>innerWidth+2);
  const visibleAtFirst=buttons.filter(n=>{
    const b=box(n);return b.top>=0&&b.bottom<=innerHeight&&n.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))
  }).map(id);
  const small=buttons.filter(n=>box(under(n)).height<43.5).map(id);
  const misses=[];
  for(const n of buttons){
    n.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    const b=box(n),cx=b.left+b.width/2,cy=b.top+b.height/2;
    const hit=document.elementFromPoint(cx,cy);
    if(!hit||!n.contains(hit))misses.push(id(n));
  }
  scroller.scrollTop=0;scroller.scrollLeft=0;
  window.scrollTo(0,0);
  const lang=document.documentElement.lang;
  return {lang,w:innerWidth,h:innerHeight,modal:!!modal,clip:issue('',clip),across:issue('',across),horizontal:issue('',horizontal),
    misses,scroll:scroller.scrollHeight>scroller.clientHeight+2,visibleAtFirst,small,n:buttons.length,
    mainWidth:Math.round(box($('.screen')||$('main')||$('body')).width)};
}
function simulate(){
  const now=Date.now();
  const profile={name:'山田 ことり',nick:'StudySample',email:'sample.learner.2026.sizecheck@example.invalid'};
  const courses=[
    {id:1,parent:null,name:'日本語会話 · Everyday Japanese for beginners',nameJa:'日本語会話・生活の中でよく使う表現を覚えましょう',count:29},
    {id:2,parent:null,name:'JLPT N4',nameJa:'JLPT N4',count:12},
    {id:3,parent:null,name:'Listening · 聴解',nameJa:'聞き取り練習',count:24}
  ];
  let consent=false;
  window.fetch=async(url,options)=>{
    const {action,data}=JSON.parse(options.body);
    const status={profile,idToken:'fixture',refreshToken:'fixture',authTime:now,windows:action==='verify'?[]:[{start:now-1000,end:now+3600000}],consented:false,dataConsent:consent};
    const reply=v=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}});
    if(action==='send')return reply({ok:true});
    if(action==='verify'||action==='profile')return reply(status);
    if(action==='courses')return reply({courses});
    if(action==='course')return reply({course:{id:data.courseId,children:[],description:'練習用の例文 · Sample classroom',lessons:[1,2,3,4,5].map(i=>({id:i,position:i,title:'Lesson '+i+' · Notes and everyday exercises for conversation',titleJa:'第'+i+'課　日常の会話と練習問題'}))}});
    if(action==='dataConsent'){consent=data.value;return reply({consent})}
    if(action==='results')return reply({results:{minutes:12345,calculatedAt:now,prediction:{level:'N3',overall:57,vocabulary:84,reading:52,listening:45}}});
    if(action==='close')return reply({requestId:'display-only',providerPending:!!window.pendingFixture,authPending:false});
    throw Error('Unexpected fixture action');
  };
}

const show=new Set(['A01','A02','A07','A04','A06','H01','H02','C01','C09','D05','L06','L06-results','U01','U11','U12','S01','S02','D01','D02','D03','P01','W01','W02','W03','W04','W05','W06','W07','W08','W09','W10']);
async function observe(p,key,locale){
  if(key==='L06-results'){
    for(const [k,v] of [['totalPred',57],['vocab',84],['reading',52],['listen',45]]){
      const bar=p.getByRole('progressbar',{name:copy[locale][k],exact:true});
      if(await bar.count()!==1||await bar.getAttribute('max')!=='100'||Number(await bar.getAttribute('value'))!==v)
        throw Error('L06-02 '+locale+' '+k+' accessible name or value');
    }
    console.log('CASE L06-02 progressbar accessible names, values and max PASS',locale);
  }
  {
    const text=await p.locator('body').innerText();
    if(key==='A02'&&!text.includes(copy[locale].emailhint))throw Error('Missing email guidance');
    if(key==='S02'&&!text.includes(copy[locale].verifyagain))throw Error('Incorrect expiry copy');
    if(key==='D03'&&(!text.includes(copy[locale].requestNumber)||!text.includes('display-only')))throw Error('Missing reference');
    if(key.startsWith('W')&&key!=='W10'){
      const signedIn=['W04','W06','W07','W08'].includes(key);
      if(await p.locator('#install').isVisible()!==signedIn)throw Error('Wrong install panel state');
      const ios=await p.getAttribute('#iphone','href');
      if(ios!==(signedIn?'https://apps.apple.com/jp/app/id6850769887':null))throw Error('Wrong App Store destination');
      if(await p.getAttribute('#download','href'))throw Error('Test download exposed');
    }
  }
  const hasInput=['A02','A04','W01','W02','W03'].includes(key);
  const live=hasInput?[...opt.screens,...opt.keyboard]:opt.screens;
  const base=p.viewportSize();
  const selector={A02:'email',A04:'authLink',W01:'email',W02:'nick',W03:'link'}[key];
  for(const entry of live){
    const [size,width,height]=entry;
    await p.setViewportSize(viewport(entry));
    if(size.endsWith('Key'))await p.locator('[name="'+selector+'"]').focus();
    const metrics=await p.evaluate(inspect);
    measurements.push({key,size,locale,width,height,...metrics});
    if(['A02','A04','W06'].includes(key)){
      const action={A02:'send',A04:'verified',W06:'refresh'}[key];
      if(!metrics.visibleAtFirst.includes(action)){
        if(key==='W06')throw Error('Payment refresh below the first viewport');
        console.log('SIZES primary-control',key,size,locale);
      }
    }
    const primary=locale==='ja'&&['xs','xl'].includes(size)&&show.has(key);
    const extra=locale==='de'&&['xs','xl'].includes(size)&&['H01','D02','W05'].includes(key);
    const rotation=locale==='ja'&&['xsr','xlr'].includes(size)&&['A01','D02','W02','W05','W06'].includes(key);
    const keyboard=locale==='ja'&&['xsKey','xlKey','rotKey'].includes(size)&&['A02','A04','W02'].includes(key);
    if(primary||extra||rotation||keyboard){
      // Do not center the focused control for a screenshot. That changes
      // the next viewport's initial scroll position, especially after rotation.
      const id=key+'-'+locale+'-'+size;
      await p.screenshot({path:folder+'/'+id+'.png',animations:'disabled',timeout:7000});
    }
  }
  await p.setViewportSize(base);
  if(hasInput)await p.evaluate(()=>document.activeElement.blur());
}
const wait=(p,s)=>p.waitForSelector(s,{state:'attached'});
const go=(p,key)=>p.locator('[data-go="'+key+'"]').first().click();
const submit=p=>p.locator('[type=submit]').click();
const field=(p,k,v)=>p.fill('[name='+k+']',v);
async function learner(p,l){
  await p.route('https://kotoriwa.invalid/client.html',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync('android/app/src/main/assets/client.html')}));
  await p.addInitScript(simulate);
  await p.goto('https://kotoriwa.invalid/client.html');
  const inspectState=async(name,key=name)=>{
    await wait(p,'.screen[data-p='+name+']');
    await p.waitForFunction(()=>!document.querySelector('[aria-busy=true]'));
    await observe(p,key,l);
  };
  await go(p,'A06');await go(p,'set-'+l);await inspectState('A01');
  await go(p,'A06');await inspectState('A06');await go(p,'back');
  await go(p,'P01');await inspectState('P01');await go(p,'back');
  await go(p,'A02');await inspectState('A02');await go(p,'A07');await inspectState('A07');await go(p,'back');await field(p,'email','sample.learner.2026.sizecheck@example.invalid');await go(p,'send');
  await inspectState('A04');await field(p,'authLink','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');
  await go(p,'verified');await inspectState('H02');await go(p,'recheck');await inspectState('H01');
  await go(p,'liveCatalog');await wait(p,'[data-go=node-1]');await inspectState('C01');await go(p,'node-1');await wait(p,'[data-go=launchCourse]');await inspectState('C09');
  await go(p,'launchCourse');await inspectState('D05');await p.locator('.dialog [data-go=back]').click();await go(p,'back');await go(p,'back');
  await go(p,'liveStats');await wait(p,'[data-go=allowStats]');await inspectState('L06');
  await go(p,'allowStats');await wait(p,'progress');await inspectState('L06','L06-results');await go(p,'back');
  await go(p,'U01');await inspectState('U01');await go(p,'U11');await inspectState('U11');await go(p,'back');
  await go(p,'U12');await inspectState('U12');await go(p,'S01');await inspectState('S01');await go(p,'D01');await inspectState('D01');
  await p.locator('.dialog [data-go=back]').click();await go(p,'back');await go(p,'D02');await inspectState('D02');
  await p.evaluate(()=>{window.pendingFixture=true});
  await go(p,'closeAccount');await inspectState('D03');
  // No service is called. D03 is only a visual state.
  await p.reload();await go(p,'A02');await field(p,'email','test@example.invalid');await go(p,'send');await wait(p,'[name=authLink]');
  await field(p,'authLink','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');await go(p,'verified');
  await wait(p,'[data-go=recheck]');await go(p,'recheck');await wait(p,'[data-go=hostedStudy]');
  await p.evaluate(()=>{const future=Date.now()+3700000;Date.now=()=>future;window.kotoriwaResume()});
  await inspectState('S02');
}
async function portal(p,l){
  let order,chosen;
  await p.route('https://demo.web.app/**',async r=>{
    const path=new URL(r.request().url()).pathname;
    if(/^\/icons\/[\w-]+\.svg$/.test(path)||['/','/member.css','/member.js','/labels.js','/terms.html'].includes(path))return r.fulfill({path:'member'+(path==='/'?'/index.html':path)});
    if(path!=='/api')return r.abort();
    const {action,data}=r.request().postDataJSON();
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(['profile','verify'].includes(action))return r.fulfill({json:{profile:{name:'Test',nick:'Test',email:'test@example.invalid'},idToken:'fixture',order,upcoming:null,checkoutEnabled:true}});
    if(action==='squareCheckout'){chosen=data.period;return r.fulfill({json:{url:'https://square.link/u/fixture',duration:data.duration,period:data.period,totalJPY:1000*data.duration}})}
    if(action==='orders')return r.fulfill({json:{items:['paid','refunded','review'].map((state,i)=>({period:['2026-12','2026-11','2026-10'][i],ref:'demo-'+i,state,yen:1000,timestamp:Date.now()}))}});
    return r.abort();
  });
  await p.route('https://square.link/**',r=>r.fulfill({body:'Offline fixture'}));
  await p.goto('https://demo.web.app/');
  const step=async (name,selector)=>{
    await wait(p,selector);
    await p.waitForFunction(()=>!document.querySelector('form[inert]'));
    await observe(p,name,l);
  };
  const web=k=>p.locator('[data-action='+k+']').click();
  await selectPortalLanguage(p,l);await step('W01','[data-action=register]');
  await web('register');await field(p,'email','sample.learner.2026.sizecheck@example.invalid');await field(p,'name','Test');await field(p,'nick','StudySample');
  await p.check('[name=consent]');await step('W02','[name=nick]');await submit(p);
  await step('W03','[name=link]');await field(p,'link','https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture');await submit(p);
  await step('W04','[data-action=select0]');await p.click('[data-length="1"]:visible');await web('select0');await step('W05','[name=consent]');
  await p.check('[name=consent]');await submit(p);await p.waitForURL('https://square.link/**');
  await p.goto('https://demo.web.app/?return=1');await step('W06','[data-action=refresh]');
  order={period:chosen,start:Date.now(),yen:1000};await web('refresh');await step('W07','.active');
  await web('orders');await step('W08','.order [data-detail="0"]');
  await web('account');await web('select1');await step('W09','[name=consent]');if(l==='ja'){await p.goto('https://demo.web.app/terms.html');await observe(p,'W10',l)}
}
function output(){
  fs.writeFileSync(folder+'/screens.json',JSON.stringify(measurements));
  const uniq=xs=>[...new Set(xs)];
  const tally=(rows,k)=>rows.filter(x=>x[k].length).length;
  const summary=rows=>({count:rows.length,controls:rows.reduce((n,x)=>n+x.n,0),overflow:tally(rows,'across'),offscreen:tally(rows,'horizontal'),clip:tally(rows,'clip'),missing:tally(rows,'misses'),dimensionMismatch:rows.filter(x=>x.width!==x.w||x.height!==x.h).length,localeMismatch:rows.filter(x=>x.lang.split('-')[0]!==x.locale).length});
  const aggregate={states:uniq(measurements.map(x=>x.key)),languages:uniq(measurements.map(x=>x.locale)),...summary(measurements),exceptions};
  console.log('SIZES totals',JSON.stringify(aggregate));
  for(const [name] of [...opt.screens,...opt.keyboard]){
    const rows=measurements.filter(r=>r.size===name);
    console.log('SIZES',name,JSON.stringify(summary(rows)));
  }
  for(const k of ['across','clip','misses','horizontal']){
    const bad=measurements.filter(r=>r[k].length);
    console.log('SIZES',k,JSON.stringify(uniq(bad.map(r=>r.key+'-'+r.locale+' '+r[k].join(','))).slice(0,24)));
  }
  for(const [key,button] of [['A01','A02'],['A02','send'],['A04','verified'],['D01','logout'],['D02','closeAccount'],['D05','accept'],['W02','submit'],['W05','submit'],['W06','refresh']]){
    const stats=opt.screens.concat(opt.keyboard).map(([s])=>{const r=measurements.filter(x=>x.key===key&&x.size===s);if(r.length===0)return null;return [s,r.filter(x=>x.visibleAtFirst.includes(button)).length]});
    console.log('SIZES firstView',key,JSON.stringify(stats.filter(Boolean)));
  }
  fs.writeFileSync(folder+'/summary.json',JSON.stringify(aggregate,null,2));
}
async function downloadVisibility(browser){
  // Offline origins and account fixtures only. No live traffic.
  const staged='kotoriwa-staging.web.app';
  const cases=[[staged,'Android',true],[staged,'iPhone',true],['kotoriwa-staging.firebaseapp.com','iPhone',true],
    ['demo.web.app','Android',false],[staged+'.invalid','iPhone',false],
    [staged,'Android',false,'production'],[staged,'iPhone',false,null]];
  for(const [host,platform,beta,billingMode='sandbox'] of cases){
    const p=await browser.newPage({...device,userAgent:'Mozilla/5.0 ('+platform+')'});
    try{
      p.setDefaultTimeout(4000);
      await p.route('**/*',r=>{
        const url=new URL(r.request().url());
        if(url.hostname!==host)return r.abort();
        if(url.pathname==='/api'&&r.request().postDataJSON().action==='profile')
          return r.fulfill({json:{billingMode,profile:{email:'test@example.invalid'}}});
        if(!/^\/icons\/[\w-]+\.svg$/.test(url.pathname)&&!['/','/member.css','/member.js','/labels.js'].includes(url.pathname))return r.abort();
        return r.fulfill({path:'member'+(url.pathname==='/'?'/index.html':url.pathname)});
      });
      await p.goto('https://'+host+'/');
      await p.waitForSelector('[data-action=register]');
      const hidden=async()=>{
        if(await p.locator('#install').isVisible()||await p.locator('#install a[href]').count())
          throw Error('App links exposed before authentication');
      };
      await hidden();
      await p.evaluate(()=>sessionStorage.setItem('session','fixture'));
      await p.reload();
      await p.waitForSelector('[data-action=logout]');
      if(await p.getAttribute('#iphone','href')!=='https://apps.apple.com/jp/app/id6850769887')throw Error('Wrong App Store link');
      const apk=await p.getAttribute('#download','href');
      if(beta ? !apk?.endsWith('.apk') : apk!==null)throw Error('Wrong APK channel');
      await p.click('[data-action=logout]');await p.click('[data-confirm-logout]');
      await p.waitForSelector('[data-action=register]');
      await hidden();
    }finally{await p.close()}
  }
  console.log('MEASURE download-visibility',cases.length);
}
(async()=>{
  const browser=await (browserName==='webkit'?webkit:chromium).launch({...(browserName==='webkit'?{}:{channel:'chrome'}),headless:true});
  try{
    await downloadVisibility(browser);
    for(const locale of opt.languages){
      for(const fn of (process.argv.includes('--portal-only')?[portal]:[learner,portal])){
        const p=await browser.newPage(device);p.setDefaultTimeout(5000);
        await p.route('**/*',r=>r.abort());
        try{await fn(p,locale)}
        catch(err){let x={locale,area:fn.name,kind:err.name,last:measurements.at(-1)?.key,line:String(err.stack).split('\n').filter(s=>s.includes('screens.cjs')).map(s=>s.split('screens.cjs:').at(-1)).join(' ').slice(0,85)};exceptions.push(x);console.log('SIZES skipped',JSON.stringify(x))}
        finally{await p.close()}
      }
    }
  }finally{await browser.close();output()}
  if(exceptions.length||!measurements.length)process.exitCode=1;
  {
    const issues=measurements.filter(x=>x.across.length||x.horizontal.length||x.misses.length||x.clip.length||
      x.width!==x.w||x.height!==x.h||x.lang.split('-')[0]!==x.locale);
    if(issues.length||measurements.length!==(process.argv.includes('--portal-only')?(9*9+1)*10+3*9*3:((show.size-1)*9+1)*10+5*9*3))process.exitCode=1;
  }
})().catch(e=>{console.error('Harness failed',e.name);process.exitCode=1});

