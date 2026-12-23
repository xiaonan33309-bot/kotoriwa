// Isolated orientation test. Exercise the actual client and block network access.
const {chromium,webkit}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const body=fs.readFileSync('android/app/src/main/assets/client.html');
const sizes={normal:[375,667],portrait:[375,387],large:[440,550],landscape:[568,165],se:[667,169],max:[832,215]};
const cases=[
  ['portrait','landscape'],['large','landscape'],['portrait','se'],['large','max'],['large','landscape','center-control'],
  ['large','landscape','user-scroll'],['portrait','se','user-scroll'],['large','max','user-scroll']
];
const settle=p=>p.evaluate(async()=>{
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
});
async function run(engine,name){
  const browser=await engine.launch({headless:true,...(name==='chromium'?{channel:'chrome'}:{})});
  try{
    let count=0;
    for(const [start,end,control] of cases){
      const p=await browser.newPage({locale:'ja-JP',isMobile:true,hasTouch:true,viewport:{width:375,height:667},serviceWorkers:'block'});
      p.setDefaultTimeout(4500);
      await p.route('**/*',r=>r.request().url()==='https://kotoriwa.invalid/client.html'?r.fulfill({body,contentType:'text/html'}):r.abort());
      await p.addInitScript(()=>{window.fetch=async(_,o)=>{
        const {action}=JSON.parse(o.body);
        if(action!=='send')throw Error('Unexpected action');
        return new Response('{"ok":true}',{headers:{'content-type':'application/json'}});
      }});
      const size=async label=>{
        const [width,height]=sizes[label];await p.setViewportSize({width,height});await settle(p);
      };
      await p.goto('https://kotoriwa.invalid/client.html');
      await p.click('[data-go=A02]');
      await p.fill('input[name=email]','fixture@example.invalid');await p.click('[data-go=send]');
      await p.waitForSelector('[name=authLink]');
      await p.waitForFunction(()=>document.documentElement.lang.startsWith('ja'));
      await p.waitForTimeout(280);
      await size(start);await p.focus('[name=authLink]');await settle(p);
      if(control==='center-control')await p.evaluate(()=>document.querySelector('[name=authLink]').scrollIntoView({block:'center'}));
      if(control==='user-scroll')await p.evaluate(()=>{document.querySelector('.view').scrollTop=1000});
      const before=await p.evaluate(()=>document.querySelector('.view').scrollTop);
      await size(end);await p.focus('[name=authLink]');await settle(p);
      const measures=await p.evaluate(()=>{
        const box=sel=>{
          const el=document.querySelector(sel);const r=el.getBoundingClientRect();
          return {top:Math.round(r.top),bottom:Math.round(r.bottom),fits:r.top>=0&&r.bottom<=innerHeight,
            hit:el.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
        };
        return {height:innerHeight,scroll:document.querySelector('.view').scrollTop,field:box('[name=authLink]'),send:box('[data-go=verified]')};
      });
      console.log('FOCUS',name,start,end,control||'untouched','before',before,JSON.stringify(measures));
      assert.ok(measures.field.fits&&measures.field.hit&&measures.send.fits&&measures.send.hit);
      count++;
      await p.close();
    }
    console.log('FOCUS all rotations passed',name,count);
  }finally{await browser.close()}
}
(async()=>{
  for(const [browser,name] of [[chromium,'chromium'],[webkit,'webkit']]){
    if(process.argv[2] && name!==process.argv[2])continue;
    try{await run(browser,name)}
    catch(e){console.error('FOCUS failure',name,e.name);process.exitCode=1}
  }
})();
