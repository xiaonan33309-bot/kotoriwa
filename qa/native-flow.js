// Runs only inside a disposable simulator build after native bridge verification.
async function runIsolatedFlows(){
  if(project!=='demo-kotoriwa')throw Error('Wrong target');
  const probe={active:false,allowed:false,blocked:false,emails:0,results:0,closed:0,issued:0};
  const original=window.fetch;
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
    for(let i=0;i<150&&document.querySelector('[aria-busy=true]');i++)await new Promise(r=>setTimeout(r,8));
    requireState(!document.querySelector('[aria-busy=true]'),'busy');
    screen(s);
  };
  const today=Date.now();
  window.fetch=async(url,opt)=>{
    const {action,data}=JSON.parse(opt.body);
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
      requireState(data.courseId===1&&data.acceptSharing===true,'target');
      return fail('EXPIRED');
    }
    if(action==='dataConsent'){probe.allowed=data.value;return ok({consent:data.value})}
    if(action==='results'){
      probe.results++;
      return ok({results:{minutes:125,calculatedAt:today,prediction:{level:'N3',overall:60,vocabulary:70,reading:50,listening:65}}});
    }
    if(action==='close'){probe.closed++;return ok({providerPending:true,authPending:false,requestId:'QA-01'})}
    return fail('UNAVAILABLE');
  };
  try{
    screen('A01');
    await press('A06','A06');await press('set-auto','A01');await press('P01','P01');await press('back','A01');
    await press('A02','A02');input('email','native@example.invalid');await press('send','A04');
    input('authLink','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=sample');
    await press('verified','H02');requireState(!document.querySelector('[data-go=liveCatalog]'),'inactive');
    probe.active=true;await press('recheck','H01');
    await press('hostedStudy','D05');await press('back','H01');
    requireState(!probe.issued,'ticket');
    await press('liveCatalog','C01');await press('node-1','C09');
    requireState(document.querySelectorAll('.lesson-list li').length===1&&!document.querySelector('.lesson-list button,.lesson-list a'),'lessons');
    await press('launchCourse','D05');await press('accept','D05');
    requireState(probe.issued===1&&document.querySelector('.dialog [role=alert]'),'expired');
    await press('back','C09');await press('back','C01');await press('back','H01');
    await press('liveStats','L06');requireState(!probe.results,'statistics');
    await press('allowStats','L06');requireState(probe.results===1&&document.querySelectorAll('progress').length===4,'scores');
    await press('withdrawStats','L06');requireState(!probe.allowed&&!document.querySelector('progress'),'withdraw');
    await press('back','H01');await press('U01','U01');requireState(document.body.textContent.includes('NativeQA'),'profile');
    await press('U11','U11');await press('back','U01');await press('U12','U12');
    await press('S01','S01');await press('D01','D01');await press('back','S01');await press('back','U12');
    await press('D02','D02');await press('back','U12');requireState(probe.closed===0,'cancel');
    await press('back','U01');await press('D01','D01');await press('logout','A01');
    await press('A02','A02');await press('A07','A07');input('email','native@example.invalid');
    input('password','simulator');await press('passwordSignIn','H01');requireState(probe.emails===1,'no extra email');
    await press('U01','U01');await press('U12','U12');await press('D02','D02');await press('closeAccount','D03');
    requireState(document.body.innerText.includes('QA-01')&&probe.closed===1,'request');
    await press('home','A01');
    await press('A02','A02');input('email','native@example.invalid');await press('send','A04');
    input('authLink','https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=expiring');
    await press('verified','H01');
    const now=Date.now;
    try{Date.now=()=>today+7200000;window.kotoriwaResume();screen('S02')}
    finally{Date.now=now}
    await press('A02','A02');await press('back','A01');
    requireState(seen.size===20,'count');
    evidence.flow='passed';
  }finally{window.fetch=original}
}
