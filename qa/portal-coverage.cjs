// Isolated mobile portal origins, no external browser traffic.
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const engine = process.argv[2];
const site = 'https://demo.web.app', production = 'https://download.invalid/release.apk';
const now = Date.parse('2026-12-25T12:00:00+09:00');
const portal = fs.readFileSync('member/member.js','utf8');
const link = 'https://demo.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample';
(async()=>{
 const browser = await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{channel:'chrome'});
 try {
  const links=[];
  for(const app of [false,true]){
   const p=await browser.newPage({locale:'fr-FR',serviceWorkers:'block'});
   p.setDefaultTimeout(4000);
   const src=app?'ios/Kotoriwa/Resources/client.html':'member/index.html';
   await p.addInitScript(()=>Object.defineProperty(navigator,'languages',{get:()=>['fr-FR']}));
   await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==site)return r.abort();
    if(u.pathname==='/')return r.fulfill({path:src});
    if(!app&&/^\/(member\.js|labels\.js|member\.css|icons\/[\w-]+\.svg)$/.test(u.pathname))return r.fulfill({path:'member'+u.pathname});
    return r.abort();
   });
   await p.goto(site);await p.waitForSelector(app?'.screen':'#panel[data-screen=login]');
   assert.equal(await p.getAttribute('html','lang'),app?'en-US':'en');
   await p.close();
  }
  console.log('CASE UI-02 unsupported locale fallback in both clients PASS');
  for(const identity of ['one','two','release']){
   const page = await browser.newPage({locale:'ja-JP',viewport:{width:320,height:568},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   page.setDefaultTimeout(5000);
   const email=identity+'@example.invalid';
   let logins=0,profiles=0,attempt=0,temporary=false;
   const member={profile:{email},billingMode:'production',checkoutEnabled:true,idToken:'local-'+identity,order:null,upcoming:null};
   await page.addInitScript(t=>{Date.now=()=>t},now);
   await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==site)return r.abort();
    if(u.pathname==='/member.js'&&identity==='release'){
     return r.fulfill({contentType:'text/javascript',body:portal.replace("const androidRelease='';","const androidRelease='"+production+"';")});
    }
    if(u.pathname==='/'||/^\/(labels\.js|member\.css|member\.js|terms\.html|icons\/[\w-]+\.svg)$/.test(u.pathname))return r.fulfill({path:'member'+(u.pathname==='/'?'/index.html':u.pathname)});
    if(u.pathname!=='/api')return r.abort();
    const {action}=r.request().postDataJSON();
    if(action==='send')return r.fulfill({json:{ok:true}});
    if(action==='verify'){
     logins++;if(logins>1)return r.fulfill({status:400,json:{code:'AUTH'}});
     return r.fulfill({json:member});
    }
    if(action==='orders')return r.fulfill({json:{items:[]}});
    if(action==='profile'){profiles++;return temporary?r.abort():r.fulfill({json:member})}
    attempt++;return r.abort();
   });
   const tap=k=>page.click('[data-action="'+k+'"]');
   const view=v=>page.waitForSelector('#panel[data-screen="'+v+'"]:not([inert])');
   const submit=()=>page.click('[type=submit]');
   const auth=async()=>{
    await page.fill('[name=email]',email);await submit();await view('verify');
    await page.fill('[name=link]','not-a-link');await submit();await view('verify');
    assert.ok((await page.innerText('#status')).trim());
    await page.fill('[name=link]',link);await submit();
   };
   await page.goto(site);await view('login');assert.equal(await page.getAttribute('html','lang'),'ja');
   await auth();await view('account');
   const read=async()=>page.locator('#install a[href]').evaluateAll(a=>a.map(x=>x.getAttribute('href')).sort());
   const first=await read();
   assert.ok(first.includes('kotoriwa://open'));assert.ok(first.includes('https://apps.apple.com/jp/app/id6850769887'));
   if(identity==='release')assert.deepEqual(first,[production,'kotoriwa://open','https://apps.apple.com/jp/app/id6850769887'].sort());
   else{
    links.push(first);assert.equal(first.length,2);
    assert.equal(await page.getAttribute('#download','aria-disabled'),'true');
    assert.ok((await page.innerText('#download span')).trim());
   }
   await tap('orders');await view('orders');assert.deepEqual(await read(),first);
   await tap('account');await view('account');
   await page.reload();await view('account');assert.equal(profiles,1);
   temporary=true;await page.reload();await view('recover');temporary=false;
   await tap('refresh');await view('account');
   await tap('logout');await page.click('[data-confirm-logout]');await view('login');
   await page.reload();await view('login');assert.equal((await read()).length,0);
   await auth();await view('verify');
   assert.equal(logins,2);assert.ok((await page.innerText('#status')).trim());
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('session')),null);
   assert.equal(attempt,0);
   await page.close();
  }
  assert.deepEqual(links[0],links[1]);
  console.log('CASE UI-01 UI-20 W01-09 W01-13 W01-19 W04-06 W04-14 W04-15 W04-16 PASS');
 }finally{await browser.close()}
})().catch(e=>{console.log('CASE portal coverage FAIL '+e.name+' '+(String(e.stack).match(/coverage.cjs:\d+/)?.[0]||''));process.exitCode=1});
