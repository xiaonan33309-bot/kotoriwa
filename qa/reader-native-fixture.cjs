// Runs only inside the throwaway simulator build. No server calls or real identities.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert.equal(fs.realpathSync('.'),fs.realpathSync(path.join(process.env.RUNNER_TEMP,'bridge-test')));
assert.equal(process.env.KOTORIWA_PROJECT,'demo-kotoriwa');
function exercise(){
 let shared=false,stats=false;
 window.fetch=async (_,options)=>{
   const {action,data}=JSON.parse(options.body);
   const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
   const now=Date.now();
   if(action==='password')return reply({profile:{email:'example@example.invalid',name:'Demo',nick:'Kotori'},authTime:now,idToken:'simulation',refreshToken:'simulation',windows:[{start:now-1000,end:now+3600000}],consented:shared,dataConsent:stats});
   if(action==='courses')return reply({courses:[{id:1,parent:null,name:'Japanese basics',count:0},{id:2,parent:1,name:'Everyday conversation',count:2}]});
   if(action==='course')return reply({course:{id:data.courseId,children:data.courseId===1?[2]:[],lessons:data.courseId===2?[{title:'Greetings',position:1},{title:'At the station',position:2}]:[]}});
   if(action==='study')return reply({code:'EXPIRED'},410);
   if(action==='dataConsent'){shared=true;stats=data.value;return reply({consent:stats})}
   if(action==='results')return reply({results:{minutes:48,calculatedAt:now,prediction:null}});
   if(action==='close')return reply({requestId:'simulated',providerPending:true,authPending:false});
   return reply({code:'UNAVAILABLE'},503);
 };
 const click=k=>document.querySelector('[data-go="'+k+'"]')?.click();
 window.nativeStep=step=>{
  if(step==='pw')click('A07');
  if(step==='bad')click('passwordSignIn');
  if(step==='ok'){
    document.querySelector('[name=email]').value='example@example.invalid';
    document.querySelector('[name=password]').value=String(Date.now());
    click('passwordSignIn');
  }
  if(step.startsWith('cancel'))window.kotoriwaBack();
  if(step==='root'){window.kotoriwaBack();window.kotoriwaBack();window.kotoriwaBack();window.kotoriwaBack()}
  if(step.startsWith('tap-'))click(step.slice(4));
 };
}
fs.appendFileSync('scripts/learner.cjs','\n;('+exercise.toString()+')();\n');
