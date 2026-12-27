// Runs only inside a disposable simulator build after native bridge verification.
async function runIsolatedFlows(){
  if(project!=='demo-kotoriwa')throw Error('Wrong target');
  const probe={active:false,allowed:false,blocked:false,emails:0,results:0,closed:0,issued:0};
  const original=window.fetch;
  let stats=0;
  const seen=new Set();
  const evidence=document.documentElement.dataset;
  const requireState=(ok,label)=>{if(!ok)throw Error(label)};
  const screen=s=>{
    evidence.flow=s;
    requireState(document.querySelector('.screen')?.dataset.p===s,s);
    if(['D01','D02','D05'].includes(s)){
      requireState(document.querySelector('[role=dialog]')&&document.querySelector('.screen > [inert]'),s);
    }
    seen.add(s);
  };
  const input=(field,value)=>{document.querySelector('input[name="'+field+'"]').value=value};
  const press=async(k,s)=>{
    const dom=document.querySelector('.dialog')||document;
    const node=dom.querySelector('[data-go="'+k+'"]');
    requireState(node&&!node.disabled,k);
    node.click();
    // Authorizing a viewer crosses the native bridge. A 1.2 s polling
    // budget could expire before its own three-second acknowledgement.
    const stop=performance.now()+10000;
    while(document.querySelector('[aria-busy=true]')&&performance.now()<stop){
      await new Promise(r=>setTimeout(r,25));
    }
    requireState(!document.querySelector('[aria-busy=true]'),'busy');
    screen(s);
  };
  const today=Date.now();
  window.fetch=async(url,opt)=>{
    const {action,data}=JSON.parse(opt.body);
    if(action==='results'||action==='dataConsent')stats++;
    const ok=v=>Response.json(v);
    const fail=code=>Response.json({code},{status:400});
    if(action==='send'){probe.emails++;return ok({ok:true})}
    if(['verify','password','profile'].includes(action))return ok({
      profile:{email:'native@example.invalid',name:'Example',nick:'NativeQA'},idToken:'demo',refreshToken:'demo',authTime:today,
      accessState:probe.active?'active':'inactive',windows:probe.active?[{start:today-1000,end:today+7200000}]:[],
      dataConsent:probe.allowed,consented:false});
    if(action==='courses')return ok({courses:[{id:1,name:'CourseQA',nameJa:'CourseQA',count:1,parent:null}]});
    if(action==='course')return ok({course:{id:1,name:'CourseQA',count:1,parent:null,children:[],lessons:[{position:1,id:1,title:'NativeUnit'}]}});
    if(action==='study'){
      probe.issued++;
      requireState(data.courseId===1&&probe.issued<=3,'target');
      const t=Date.now(),site='https://course.invalid';
      return ok({studyOrigin:site,href:site+'/sso/login?ticket=qa'+probe.issued,expiresAt:t+70000,until:t+(probe.issued===2?(vault?20000:8000):120000)});
    }
    return fail('UNAVAILABLE');
  };
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const next=async (i,tag)=>{
   let resolve,timeout;
   const reply=new Promise((yes,no)=>{resolve=yes;timeout=setTimeout(()=>no(Error('No dismissal')),130000)});
   window.qaSignal=resolve;
   evidence.hostProbe='ready'+i;
   try{
    if(i===1){await press('launchCourse','D05');await press('accept','C09')}
    else await press('launchCourse','C09');
    requireState((await reply)===tag,'signal');
    requireState(probe.issued===i,'count');screen('C09');
    if(i!==3)requireState(!document.querySelector('[role=alert]'),'unexpected error');
    else{
      for(let j=0;j<100&&!document.querySelector('[role=alert]');j++)await wait(100);
      requireState(document.querySelector('[role=alert]')?.textContent.trim(),'error missing');
    }
   }finally{
    clearTimeout(timeout);window.qaSignal=undefined;
   }
   await wait(1000);
  };
  try{
    screen('A01');probe.active=true;
    await press('A02','A02');await press('A07','A07');input('email','native@example.invalid');
    input('password','simulator');await press('passwordSignIn','H01');
    await press('liveStats','L06');await press('back','H01');
    await press('liveCatalog','C01');await press('node-1','C09');
    await next(1,'close');await next(2,'expire');await next(3,'error');
    requireState(stats===0,'unexpected stats');
    evidence.hostProbe='done';
    await press('back','C01');await press('back','H01');await press('U01','U01');await press('D01','D01');await press('logout','A01');
    evidence.flow='passed';
  }finally{window.fetch=original}
}
