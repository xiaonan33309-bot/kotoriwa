// Production mobile entry. The public web portal is a separate application.
const {Language,names,codes,locales}=require("./i18n");
const {brandLogo,ic}=require("./graphics");
const {directory}=require("./ui/directory");
const {privacyText}=require("./ui/privacy");
const {escapeText:esc}=require("./safe-text");
const {supportEmail}=require("./notices/index");
const cfg=document.querySelector('meta[name="kotoriwa-cloud"]');
const project=cfg.dataset.project, origin=cfg.content;
const endpoint='https://asia-northeast1-'+project+'.cloudfunctions.net/kotoriwa';
const host=document.getElementById('app'),lang=new Language(),T=lang.t;
const fresh=()=>({shared:false,consent:false,status:'ready',courses:[],details:new Map(),results:null});
let live=fresh(), email='', profile, token='', refresh='', renewAt=0, until=0, deadline=0, timer, cacheUntil=0;
let current={page:'A01'},history=[],busy=false,epoch=0;
let assignedLogin=false, port, queuedSave, accessState='inactive', activationAt=0;
const vault=window.webkit?.messageHandlers?.kotoriwaSession;
if(vault)host.setAttribute('data-ios','');
const loginScreens=new Set(['A01','A02','A04','A07']);
function remember(){
  const value=refresh&&deadline>Date.now()?JSON.stringify({project,refresh,deadline,assignedLogin}):'';
  try{
    if(vault)Promise.resolve(vault.postMessage(value)).catch(()=>{});
    else if(port)port.postMessage(value);
    else queuedSave=value;
  }catch{/* A locked device can still run the current in-memory session. */}
}
async function restore(value){
  if(!value||token||busy||current.page!=='A01')return;
  let saved;
  try{saved=JSON.parse(value)}catch{return remember()}
  if(saved?.project!==project||typeof saved.refresh!=='string'||!saved.refresh||saved.refresh.length>4096||
      !Number.isFinite(saved.deadline)||saved.deadline<=Date.now())return remember();
  busy=true;host.setAttribute('aria-busy','true');
  const hint=host.querySelector('.hello5 .sub');
  if(hint){hint.setAttribute('role','status');hint.textContent=T('entering')+'…'}
  refresh=saved.refresh;deadline=saved.deadline;renewAt=0;assignedLogin=saved.assignedLogin===true;
  try{
    const response=await api('profile');
    snapshot(response);
  }catch(e){
    token=refresh='';deadline=0;assignedLogin=false;
    if(['AUTH','REGISTER','DENIED'].includes(e.message))remember();
    else message(T('unavailable'));
  }finally{
    if(hint?.isConnected){hint.removeAttribute('role');hint.textContent=T('intro')}
    busy=false;host.removeAttribute('aria-busy');
  }
}
function connectVault(){
  if(vault){
    Promise.resolve(vault.postMessage('read')).then(restore).catch(()=>{});
    return;
  }
  window.addEventListener('message',e=>{
    if(!e.isTrusted||e.source||port||e.ports.length!==1||typeof e.data!=='string')return;
    port=e.ports[0];
    if(queuedSave!==undefined){port.postMessage(queuedSave);queuedSave=undefined}
    else void restore(e.data);
  });
}
async function checkActivation(){
  if(busy||!activationAt||Date.now()<activationAt)return;
  activationAt=0;busy=true;
  try{snapshot(await api('profile'))}
  catch(e){
    if(e.message==='AUTH')clear('S02');
    else if(!guard()){accessState='inactive';render();message(T('unavailable'))}
  }
  finally{busy=false}
}
const active=()=>!!token && Date.now()<until && Date.now()<deadline;
const home=()=>!token?'A01':active()?'H01':'H02';
const act=(label,key,cls='primary',icon='')=>'<button type="button" data-go="'+key+'" class="'+cls+'"'+
  (cls==='tab on'?' aria-current="page"':'')+'>'+T(label)+(icon?ic(icon,18):'')+'</button>';
const actions=(...a)=>'<div class="actions v">'+a.join('')+'</div>';
const pair=(a,b)=>'<div class="pair"><span>'+T(a)+'</span><b>'+b+'</b></div>';
const panel=(...a)=>'<div class="panel">'+a.join('')+'</div>';
const head=(a,b)=>'<div class="head"><h1>'+T(a)+'</h1>'+(b?'<p class="sub">'+T(b)+'</p>':'')+'</div>';
const note=k=>'<div class="note">'+ic('info',18)+'<span>'+T(k)+'</span></div>';
const item=(a,k,i)=>'<button class="item" data-go="'+k+'">'+ic(i,20)+'<b class="fill">'+T(a)+'</b>'+ic('right',17)+'</button>';
function input(label,name,autocomplete='off'){
  const address=name==='email',limit=address?254:name==='password'?256:8192;
  return '<label class="field">'+T(label)+'<span class="field-control">'+ic(address?'mail':'shield',19)+
    '<input type="'+(address?'email':'password')+'" name="'+name+'" autocomplete="'+autocomplete+
    '" autocapitalize="none" spellcheck="false" maxlength="'+limit+'" enterkeyhint="'+(autocomplete==='username'?'next':'go')+
    '" value="'+(address?esc(email):'')+'"></span></label>';
}
function page(id){
  switch(id){
    case 'A01':return '<div class="hello5">'+head('welcome','intro')+'</div>'+actions(act('login','A02','primary','go'),act('terms','P01','bare'));
    case 'A02':return head('login','emailhint')+input('email','email','email')+actions(act('send','send','primary','go'),act('passwordLogin','A07','bare'));
    case 'A07':return head('passwordLogin','passwordHint')+
      input('email','email','username')+input('passwordLabel','password','current-password')+
      actions(act('login','passwordSignIn','primary','go'));
    case 'A04':return head('check','pasteLink')+panel(pair('sent',esc(email)))+input('signInLink','authLink')+
      actions(act('verificationText','verified'),act('resend','resend','alt'),act('newmail','A02','bare'));
    case 'A06':return head('lang','changehelp')+['auto',...locales].map(v=>
      '<button class="item" data-go="set-'+v+'" aria-pressed="'+(lang.preference===v)+'" lang="'+(codes[v]||lang.code)+'"><b class="fill">'+
      (v==='auto'?T('auto')+' · '+names[lang.system]:names[v])+'</b>'+(v===lang.preference?ic('ok'):ic('lang'))+'</button>').join('');
    case 'H01':return head('materials5','content')+actions(act('openLearning','hostedStudy','primary','go'))+
      '<div class="study-tools">'+item('shortcourse','liveCatalog','book')+item('stats','liveStats','clock')+'</div>';
    case 'H02':{
      const reason=({future:'accessFuture',revoked:'accessRevoked',denied:'accessDenied',review:'accessReview'})[accessState]||'accessInactive';
      return head('accessTitle')+'<p class="access-hint">'+esc(T(reason))+'</p>'+actions(act('accessRetry','recheck'),act('contact','U11','alt'),act('logout','D01','bare'));
    }
    case 'U01':return head('me')+panel(pair('name',esc(profile.name)),pair('nick',esc(profile.nick)),pair('email',esc(profile.email)))+
      item('lang','A06','lang')+item('contact','U11','mail')+item('privacy','U12','shield')+act('logout','D01','bare red');
    case 'U12':return head('privacy')+note('share')+(live.consent?item('statsOff','withdrawStats','shield'):'')+
      item('session','S01','clock')+item('terms','P01','shield')+actions(act('delete','D02','bare red'));
    case 'U11':return head('contact')+note('nosensitive')+'<a class="item" href="mailto:'+supportEmail+'?subject=Kotoriwa">'+supportEmail+'</a>';
    case 'P01':return head('terms')+privacyText(lang.current)+act('back','back','alt');
    case 'S01':return head('session')+panel(pair('email',esc(profile.email)))+note('logouthelp')+actions(act('logout','D01','alt'));
    case 'S02':return head('relogin','verifyagain')+actions(act('login','A02'));
    case 'D03':return head('requested',current.pending?'closePending':'closeDone')+
      (current.pending?panel(pair('requestNumber',esc(current.reference))):'')+act('done','home');
    case 'C01':case 'C09':case 'L06':return directory({s:{lang,live,target:current},T,fmt:lang.number,act,actions,pair,panel,
      head,note,date:lang.date,time:lang.time},id);
    default:return '';
  }
}
function render(){
  const dialog=['D01','D02','D05'].includes(current.page);
  const base=dialog?history.at(-1)?.page:current.page;
  const root=['A01','H01','H02','U01','S02','D03'].includes(base);
  const menu=token&&root?'<nav class="nav" style="grid-template-columns:1fr 1fr">'+
    act('front5','home',base==='U01'?'tab':'tab on','home')+act('me','U01',base==='U01'?'tab on':'tab','me')+'</nav>':'';
  const start=root?'<div class="brand">'+brandLogo(lang.appName)+'</div>':act('back','back','cap','left');
  let modal='';
  if(dialog){
    const [title,body,yes,go]=current.page==='D05'?['shareTitle','share','agreeip','accept']:
      current.page==='D01'?['logout','logouthelp','logout','logout']:['askDelete','closeImpact','deleteAction','closeAccount'];
    modal='<div class="veil"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-heading" tabindex="-1"><div class="modal-copy">'+
      head(title,body).replace('<h1>','<h1 id="dialog-heading">')+
      (current.page==='D02'?note('freshAuth'):'')+'</div>'+actions(act(yes,go,current.page==='D02'?'primary danger':'primary'),act('cancel','back','alt'))+'</div></div>';
  }
  document.documentElement.lang=lang.code;document.title=lang.appName;
  const bar=start+(base==='A06'?'':act(names[lang.current],'A06','cap','globe'));
  const content=page(base);
  const screen=vault && !token && loginScreens.has(current.page) && host.firstElementChild;
  if(screen && loginScreens.has(screen.dataset.p)){
    // Keep WebKit's scrolling surface attached across sign-in steps. Replace
    // the field nodes themselves so no credentials survive a page change.
    screen.lang=lang.code;
    screen.dataset.p=current.page;
    screen.querySelector('.topbar').innerHTML=bar;
    screen.querySelector('.view').innerHTML=content;
  }else{
    const bg=dialog?'<div inert style="display:contents">':'';
    host.innerHTML='<div class="screen" lang="'+lang.code+'" data-p="'+current.page+'">'+bg+
      '<div class="appbar topbar">'+bar+'</div>'+
      '<main class="view">'+content+'</main>'+menu+(dialog?'</div>':'')+modal+'</div>';
  }
  host.querySelector('.view').scrollTop=(dialog?history.at(-1):current)?.scroll||0;
  host.querySelector('.dialog')?.focus();
}
function message(label,role='alert'){
  host.querySelector('.feedback')?.remove();
  const el=document.createElement('p');el.setAttribute('role',role);el.className='feedback';el.textContent=label;
  (host.querySelector('.modal-copy')||host.querySelector('.view')).append(el);
  el.scrollIntoView({block:'nearest'});
}
function go(page,extra={},reset=false){
  if(reset)history=[];
  else history.push({...current,scroll:host.querySelector('.view')?.scrollTop||0});
  current={page,...extra};render();
}
function clear(id='A01'){
  epoch++;clearTimeout(timer);token=refresh=email='';profile=undefined;
  live=fresh();deadline=until=cacheUntil=activationAt=0;accessState='inactive';
  const assigned=assignedLogin;assignedLogin=false;
  remember();go(id,id==='S02'?{assigned}:{},true);
}
function guard(){
  if(!token)return false;
  if(Date.now()>=deadline){clear('S02');return true}
  if(activationAt && Date.now()>=activationAt && !busy){void checkActivation();return true}
  clearTimeout(timer);
  const checkpoint=activationAt && activationAt>Date.now()?Math.min(activationAt,deadline):deadline;
  timer=setTimeout(guard,Math.min(2000000000,Math.max(1,checkpoint-Date.now())));
  return false;
}
function back(){
  if(busy||guard())return true;
  if(!history.length)return false;
  const opener=current.page==='D05'?(current.courseId?'launchCourse':'hostedStudy'):
    ['D01','D02'].includes(current.page)?current.page:null;
  current=history.pop();
  if(live.status==='error'&&((current.page==='C01'&&live.courses.length)||
     (current.page==='C09'&&live.details.has(current.courseId))))live.status='ready';
  render();
  if(opener)host.querySelector('[data-go="'+opener+'"]')?.focus({preventScroll:true});
  return true;
}
function tokens(r){
  if(typeof r?.idToken!=='string'||!r.idToken.trim()||typeof r.refreshToken!=='string'||!r.refreshToken.trim())throw Error('AUTH');
  token=r.idToken;refresh=r.refreshToken;renewAt=Date.now()+3000000;
}
async function api(action,data={},auth=true){
  const stamp=epoch,renew=auth&&Date.now()>=renewAt;
  if(auth&&(!(renew?refresh:token)||Date.now()>=deadline))throw Error('AUTH');
  const response=await fetch(endpoint,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json',...(auth&&!renew?{Authorization:'Bearer '+token}:{})},
    signal:AbortSignal.timeout(24000),body:JSON.stringify({action,data:{...data,...(action==='close'?{}:{audience:'learner'}),...(renew?{refreshToken:refresh}:{})}})});
  const result=await response.json();
  if(stamp!==epoch)throw Error('STALE');
  if(!response.ok)throw Error(result.code||'ERROR');
  if(auth&&Date.now()>=deadline)throw Error('AUTH');
  if(renew && action!=='close'){tokens(result.refreshed);remember()}
  return result;
}
function snapshot(r,signInMethod){
  if(typeof r?.profile?.email!=='string'||!r.profile.email.trim()||!Number.isFinite(r.authTime)||
      (r.windows!==undefined&&!Array.isArray(r.windows)))throw Error('AUTH');
  if(signInMethod){tokens(r);assignedLogin=signInMethod==='password'}
  profile=r.profile;live=fresh();cacheUntil=0;
  live.shared=r.consented===true;live.consent=r.dataConsent===true;
  const now=Date.now();
  // Legacy test gateway compatibility. Only consume start/end, never cache the response.
  const windows=r.windows??[r.order,r.upcoming];
  until=activationAt=0;accessState=r.accessState||'inactive';
  let futureEnd=0;
  for(const w of windows){
    if(Number.isFinite(w?.start)&&Number.isFinite(w.end)&&w.start>now&&w.end>w.start&&(!activationAt||w.start<activationAt)){
      activationAt=w.start;futureEnd=w.end;
    }
    if(Number.isFinite(w?.start)&&Number.isFinite(w.end)&&w.start<=(until||now)&&w.end>now)until=Math.max(until,w.end);
  }
  if(until)activationAt=0;
  if(activationAt)accessState='future';
  deadline=Math.min(r.authTime+30*86400000,until||futureEnd||now+86400000);
  remember();
  if(!guard())go(home(),{},true);
}
function code(raw){
  let u=new URL(raw);
  for(let i=0;i<2;i++){
    if(u.origin!=='https://'+project+'.firebaseapp.com'||u.username||u.password)break;
    const params=u.searchParams,codes=params.getAll('oobCode'),modes=params.getAll('mode');
    if(u.pathname==='/__/auth/action'&&modes.length===1&&modes[0]==='signIn'&&
        codes.length===1&&codes[0].trim()&&!params.has('link'))return codes[0];
    if(i||u.pathname!=='/__/auth/links'||params.getAll('link').length!==1||codes.length||modes.length)break;
    u=new URL(params.get('link'));
  }
  throw Error('LINK');
}
async function loadStudy(page,extra={}){
  if(!active())return go(home(),{},true);
  // Resolve the destination before painting. A warm directory needs only one render.
  const next=page?{page,...extra}:current;
  const ready=next.page==='L06'?!live.consent:
    Date.now()<cacheUntil&&(!next.courseId||live.details.has(next.courseId));
  if(!live.consent)live.results=null;
  live.status=ready?'ready':'loading';
  if(page)go(page,extra);else render();
  if(ready)return;
  try{
    if(current.page==='L06'){
      live.results=(await api('results')).results;
    }else{
      if(Date.now()>=cacheUntil){
        const {courses}=await api('courses');
        if(!Array.isArray(courses))throw Error();
        live.courses=courses;live.details.clear();cacheUntil=Date.now()+900000;
      }
      const id=current.courseId;
      if(id&&!live.details.has(id)){
        if(!live.courses.some(x=>x.id===id))throw Error();
        const {course}=await api('course',{courseId:id});
        if(course?.id!==id||!Array.isArray(course.lessons))throw Error();
        live.details.set(id,course);
      }
    }
    live.status='ready';
  }catch(e){
    live.status='error';
    if(e.message==='CONSENT'){live.consent=false;live.results=null;live.status='ready'}
    else throw e;
  }finally{if(active())render()}
}
// The trusted gateway supplies the configured IPPO origin with an issued ticket.
// The embedded value is only a fallback for earlier gateways. Never derive trust
// from the redirect destination or from a link the user opened.
async function authorizeStudy(site){
  const host=new URL(site).hostname;
  if(site!=='https://'+host || host.length>253 ||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))throw Error('EXPIRED');
  const command='study:'+host;
  if(vault){
    if(await vault.postMessage(command)!==true)throw Error('EXPIRED');
  }else if(port){
    await new Promise((resolve,reject)=>{
      const listener=e=>{if(e.data===command){stop();resolve()}};
      const stop=()=>{clearTimeout(timer);port.removeEventListener('message',listener)};
      const timer=setTimeout(()=>{stop();reject(Error('EXPIRED'))},3000);
      port.addEventListener('message',listener);port.start();port.postMessage(command);
    });
  }else throw Error('EXPIRED');
}
async function openStudy(courseId,acceptSharing=false){
  if(!active())return go(home(),{},true);
  if(!live.shared&&!acceptSharing)return go('D05',{courseId});
  const grant=await api('study',{courseId,acceptSharing});
  const dest=new URL(grant.href);
  const site=grant.studyOrigin??origin;
  if(dest.origin!==site||dest.pathname!=='/sso/login'||dest.username||dest.password||dest.hash||
    !dest.searchParams.get('ticket')||[...dest.searchParams.keys()].length!==1||
    !Number.isFinite(grant.expiresAt)||grant.expiresAt<=Date.now()||
    !Number.isFinite(grant.until)||grant.until<=Date.now()||!active())throw Error('EXPIRED');
  await authorizeStudy(site);
  if(!active()||Date.now()>=Math.min(grant.until,grant.expiresAt))throw Error('EXPIRED');
  live.shared=true;
  // Native viewers intercept the login. Keep the underlying course and scroll position.
  if(current.page==='D05'){
    current=history.pop()||{page:'H01'};
    render();
  }
  location.assign(dest.href+'#'+Math.min(until,deadline,grant.until));
}
async function action(k){
  if(k==='home'||k==='U01')return go(token&&k==='U01'?'U01':home(),{},true);
  if(k==='logout'&&current.page==='D01')return clear();
  if(k==='closeAccount'&&current.page==='D02'){
    const result=await api('close',{confirm:'DELETE'});
    if(!result.requestId)throw Error();
    clear();return go('D03',{pending:result.providerPending||result.authPending,reference:result.requestId},true);
  }
  if(k==='A02'){
    const assigned=current.page==='S02'&&current.assigned;
    if(current.page!=='A01')go('A01',{},true);
    go('A02');
    if(assigned)go('A07');
    return;
  }
  if(k==='A07'&&current.page==='A02'){
    email=host.querySelector('[name=email]').value.trim();
    return go('A07');
  }
  if(k==='A06'){
    if(current.page==='A02'||current.page==='A07')email=host.querySelector('[name=email]').value.trim();
    return go(k);
  }
  if(k==='P01'||(token&&['U11','U12','S01','D01','D02'].includes(k)))return go(k);
  if(k==='send'||k==='resend'){
    if(k==='send')email=host.querySelector('[name=email]').value.trim().toLowerCase();
    else host.querySelector('[name=authLink]').value='';
    if(!/^\S+@\S+\.\S+$/.test(email))return message(T('badinput'));
    await api('send',{email,locale:lang.current==='zh'?'zh-CN':lang.current},false);
    return k==='resend'?message(T('check'),'status'):go('A04');
  }
  if(k==='passwordSignIn'&&current.page==='A07'){
    const field=host.querySelector('[name=password]');
    const address=host.querySelector('[name=email]').value.trim().toLowerCase();
    if(!/^\S+@\S+\.\S+$/.test(address)||!field.value)return message(T('checkCredentials'));
    const password=field.value;
    field.value='';
    const r=await api('password',{email:address,password},false);
    return snapshot(r,'password');
  }
  if(k==='verified'){
    const field=host.querySelector('[name=authLink]'),raw=field.value.trim();
    field.value='';
    let value;
    try{value=code(raw)}catch{return message(T('pasteLink'))}
    const r=await api('verify',{email,code:value,locale:lang.current},false);
    return snapshot(r,'email');
  }
  if(k==='recheck')return snapshot(await api('profile'));
  if(k==='withdrawStats'||k==='allowStats'){
    const value=k==='allowStats';
    if(value&&!active())return go(home(),{},true);
    const r=await api('dataConsent',{value,acceptSharing:value&&!live.shared});
    if(r.consent!==value)throw Error();
    live.consent=value;live.results=null;if(value)live.shared=true;
    if(value)return loadStudy();
    return render();
  }
  if(!active())return;
  if(k==='hostedStudy')return openStudy();
  if(k==='accept'&&current.page==='D05')return openStudy(current.courseId,true);
  if(k==='launchCourse'&&live.details.get(current.courseId)?.lessons.length)return openStudy(current.courseId);
  if(k==='liveRetry')return loadStudy();
  if(k==='liveCatalog'||k==='liveStats')return loadStudy(k==='liveCatalog'?'C01':'L06');
  if(/^node-\d+$/.test(k))return loadStudy('C09',{courseId:Number(k.slice(5))});
}
host.addEventListener('click',async e=>{
  const k=e.target.closest('[data-go]')?.dataset.go;
  if(!k||busy||guard())return;
  if(k==='back')return back();
  if(k.startsWith('set-')){lang.set(k.slice(4));return back()}
  busy=true;host.setAttribute('aria-busy','true');
  try{await action(k)}
  catch(e){
    if(e.message==='STALE')return;
    if(current.page==='A07'&&['PROFILE','AUTH','DENIED','REGISTER'].includes(e.message))
      return message(T('checkCredentials'));
    if(e.message==='AUTH'&&current.page==='A04')return message(T('pasteLink'));
    if(e.message==='AUTH')return clear('S02');
    if(e.message==='REGISTER'){clear();return message(T('missingAccount'))}
    if(e.message==='COURSE'){
      cacheUntil=0;live.details.clear();live.courses=[];
      go('H01',{},true);return message(T('courseUnavailable'));
    }
    if(e.message==='SYNCING')return message(T('syncWait'));
    if(['DISABLED','DENIED','UNBOUND','CONFLICT','REVIEW'].includes(e.message)&&token){
      accessState=['CONFLICT','REVIEW','UNBOUND'].includes(e.message)?'review':'denied';
      live={...fresh(),consent:live.consent,shared:live.shared};until=cacheUntil=0;
      return go('H02',{},true);
    }
    message(T(e.message==='LIMIT'?'retrylater':e.message==='EXPIRED'?'again':'unavailable'));
  }finally{busy=false;host.removeAttribute('aria-busy')}
});
host.addEventListener('input',e=>{
  if(e.target.matches('.field input'))host.querySelector('.feedback')?.remove();
});
host.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.isComposing&&host.querySelector('[role=dialog]')){
    e.preventDefault();back();return;
  }
  if(e.key!=='Enter'||e.isComposing||e.repeat||busy)return;
  if(current.page==='A07'&&['email','password'].includes(e.target.name)){
    e.preventDefault();
    if(e.target.name==='email')host.querySelector('[name=password]').focus();
    else if(e.target.name==='password')host.querySelector('[data-go=passwordSignIn]').click();
    return;
  }
  const key=e.target.name==='email'?'send':e.target.name==='authLink'?'verified':null;
  if(!key)return;
  e.preventDefault();host.querySelector('[data-go="'+key+'"]')?.click();
});
// A scrolled portrait form can carry its old offset into a much shorter
// landscape viewport. Restore the focused link and its primary button together.
function fitVerification(){
  if(current.page!=='A04'||innerWidth<390||innerHeight>245||
      document.activeElement?.name!=='authLink')return;
  const view=host.querySelector('.view');
  if(!view?.scrollTop)return;
  const top=view.getBoundingClientRect().top;
  const visible=el=>{
    const r=el.getBoundingClientRect();
    return r.top>=top-0.5&&r.bottom<=innerHeight+0.5;
  };
  if(!visible(document.activeElement)||!visible(view.querySelector('[data-go=verified]')))view.scrollTop=0;
}
window.addEventListener('resize',()=>requestAnimationFrame(fitVerification));
host.addEventListener('focusin',()=>requestAnimationFrame(fitVerification));
window.kotoriwaBack=back;
window.kotoriwaResume=guard;
window.kotoriwaStudyUnavailable=()=>{
  if(active()&&!guard())message(T('unavailable'));
};
window.kotoriwaMailUnavailable=()=>message(T('noMail'));
render();
connectVault();
