// Runs only inside the throwaway simulator build. No server calls or real identities.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert.equal(fs.realpathSync('.'),fs.realpathSync(path.join(process.env.RUNNER_TEMP,'bridge-test')));
assert.equal(process.env.KOTORIWA_PROJECT,'demo-kotoriwa');
require('./restart-mail.cjs');
function exercise(){
 const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
 const sel=s=>document.querySelector(s);
 const go=async k=>{
  await check(()=>!sel('[aria-busy=true]')&&!!sel('[data-go="'+k+'"]'));
  sel('[data-go="'+k+'"]').click();
  await check(()=>!sel('[aria-busy=true]'));
 };
 const at=page=>!!sel('[data-p="'+page+'"]');
 const fail=i=>{console.log('KW-FAIL-'+i+'-ERR');throw Error('fixture')};
 let calls=0,release;
 const phase=localStorage.getItem('simulationStage');
 window.fetch=async(_,options)=>{
  const {action}=JSON.parse(options.body);calls++;
  const now=Date.now();
  if(action==='profile'&&phase==='recover')await new Promise(ok=>{release=ok});
  else if(action!=='password'||phase)fail(98);
  const fake={idToken:'simulation',refreshToken:'simulation'};
  return new Response(JSON.stringify({...fake,profile:{email:'demo@example.invalid',name:'Demo',nick:'Kotori'},authTime:now,windows:[{start:now-100,end:now+7200000}],refreshed:fake,consented:false,dataConsent:false}));
 };
 const pass=(i,page,ok)=>{
  if(!ok||!at(page))fail(i);
  console.log('KW-PASS-'+i+'-'+page);
 };
 const check=async cb=>{for(let i=0;i<100;i++){if(cb())return;await pause(120)}fail(97)};
 async function run(){
  await check(()=>document.documentElement.dataset.checked==='yes');
  if(!phase){
   await go('A02');await go('A07');
   sel('[name=email]').value='demo@example.invalid';
   sel('[name=password]').value=String(Date.now());
   await go('passwordSignIn');await check(()=>at('H01'));
   await go('U01');await go('U11');await check(()=>at('U11'));
   const link=sel('a[href^="mailto:"]');
   link.scrollIntoView({block:'center',behavior:'instant'});
   await pause(500);
   const b=link.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
   if(!link.contains(document.elementFromPoint(x,y)))fail(70);
   console.log('KW-MAIL-'+Math.round(x/innerWidth*10000)+'-'+Math.round(y/innerHeight*10000));
   await check(()=>window.qaMailCancelled===true&&document.visibilityState==='visible');
   if(!at('U11')||calls!==1)fail(73);
   await go('back');await check(()=>at('U01'));
   await go('home');await check(()=>at('H01'));
   pass(74,'H01',calls===1);
   localStorage.setItem('simulationStage','recover');
   pass(0,'H01',calls===1);
  }else if(phase==='recover'){
   await check(()=>!!release);
   for(let i=0;i<100;i++)window.kotoriwaResume();
   pass(1,'A01',!!sel('[aria-busy=true] .hello5 [role=status]')&&calls===1);
   await pause(6800);release();await check(()=>at('H01'));
   for(let i=0;i<100;i++)window.kotoriwaResume();
   pass(2,'H01',calls===1&&!sel('[role=status]'));
   await pause(5200);
   await go('U01');await go('D01');
   pass(3,'D01',!!sel('[role=dialog]'));
   await pause(5200);await go('logout');await check(()=>at('A01'));
   localStorage.setItem('simulationStage','logout');
   pass(4,'A01',calls===1);
  }else{
   await pause(1200);
   localStorage.removeItem('simulationStage');pass(5,'A01',!calls&&!sel('[aria-busy=true]'));
  }
 }
 run().catch(()=>console.log('KW-FAIL-99-ERR'));
}
fs.appendFileSync('scripts/learner.cjs','\n;('+exercise.toString()+')();\n');
