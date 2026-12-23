// Verify the shared HTML in WebKit independently from the iPhone simulator compositor.
const fs=require('node:fs'), crypto=require('node:crypto'), {webkit}=require('playwright');
const action="(()=>{\nif(document.querySelector('[name=kotoriwa-cloud]').dataset.project!=='demo-kotoriwa')return;\nconst stamp=Date.now(),night=stamp+3600000;\nconst classes=['日常の日本語','仕事で使う日本語','日本語能力試験 N5','日本語能力試験 N4','日本語能力試験 N3','日本語能力試験 N2'];\nconst lessons=['はじめまして','一日のあいさつ','家族を紹介する','今、何時ですか','買い物をする','駅で道を聞く','食事に誘う','予定を話す'];\nconst courses=classes.map((name,i)=>({id:i+1,name,nameJa:name,parent:null,count:[8,12,15,15,20,20][i]}));\nconst profile={name:'青木 さくら',nick:'さくら',email:'sample@example.invalid'};\nconst reply=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});\nwindow.fetch=async (url,opts)=>{\nconst {action}=JSON.parse(opts.body);\nif(action==='send')return reply({ok:true});\nif(action==='verify')return reply({profile,idToken:'fixture',refreshToken:'fixture',authTime:stamp,windows:[{start:stamp-10000,end:night}],consented:true,dataConsent:true});\nif(action==='courses')return reply({courses});\nif(action==='course')return reply({course:{id:1,children:[],description:'あいさつや買い物など、身近な場面で使う表現を学びます。',lessons:lessons.map((title,i)=>({id:i+1,position:i+1,title,titleJa:title}))}});\nif(action==='results')return reply({results:{minutes:1115,calculatedAt:stamp,prediction:{level:'N3',overall:72,vocabulary:80,reading:68,listening:71}}});\nthrow Error('Offline only');\n};\nconst pause=()=>new Promise(r=>setTimeout(r,140));\nconst pick=async selector=>{for(let i=0;i<50;i++){let e=document.querySelector(selector);if(e&&!document.querySelector('[aria-busy=true]'))return e;await pause()}throw Error('wait')};\nwindow.actStore=async key=>{(await pick('[data-go=\"'+key+'\"]')).click();await pause()};\nwindow.beginStore=async()=>{\nconst go=window.actStore;\nawait go('A06');await go('set-ja');await go('A02');\n(await pick('[name=email]')).value=profile.email;await go('send');\n(await pick('[name=authLink]')).value='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture';await go('verified');\n};\nvoid window.beginStore()\n})()";
(async()=>{
const b=await webkit.launch({headless:true});
try{
 const p=await b.newPage({locale:'ja-JP',viewport:{width:440,height:956},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const uri='https://kotoriwa.invalid/client.html';
 const html=fs.readFileSync('ios/Kotoriwa/Resources/client.html');
 await p.route('**/*',route=>route.request().url()===uri?route.fulfill({body:html,contentType:'text/html'}):route.abort());
 await p.goto(uri);await p.evaluate(action);
 await p.waitForSelector('[data-go=liveCatalog]');
 for(const [name,control,target,total] of [['02-course','liveCatalog','.course-row',6],['03-outline','node-1','.lesson-list li',8]]){
   await p.locator('[data-go='+control+']').click();
   await p.waitForFunction(([sel,n])=>document.querySelectorAll(sel).length===n&&!document.querySelector('[aria-busy]'),[target,total]);
   await p.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled(document.getAnimations().map(a=>a.finished))});
   const count=await p.locator(target).count();
   if(count!==total)throw Error('Missing course data');
   const image=await p.screenshot({type:'png',animations:'disabled'});
   console.log('JPSCREEN',name,image.length,crypto.createHash('sha256').update(image).digest('hex'));
   let encoded=image.toString('base64');for(let n=0;n<encoded.length;n+=4800)console.log('JPPNG_'+name+'_'+(n/4800)+'='+encoded.slice(n,n+4800))
   console.log('VIEW',name,count,'WebKit rendered',image.readUInt32BE(16),image.readUInt32BE(20));
 }
}finally{await b.close()}
})().catch(e=>{console.log('QA issue',e.name,String(e.message).slice(0,80));process.exitCode=1});