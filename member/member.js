import { languages,portal,appHint,downloads,memberCopy } from './labels.js';
const tax={ja:'税込',zh:'含税',en:'Tax included',ko:'세금 포함',vi:'Đã gồm thuế',bn:'করসহ',th:'รวมภาษี',es:'Impuestos incluidos',de:'inkl. MwSt.'};
const $=id=>document.getElementById(id);
const form=$('panel'), status=$('status'), picker=$('lang');
const auto=(navigator.languages?.length?navigator.languages:[navigator.language||'en']).map(l=>l.toLowerCase().split(/[-_]/)[0]).find(l=>Object.hasOwn(languages,l))||'en';
// Private browsers may disable storage. The current tab still works in memory.
function stored(scope,key,value){
  try{
    const store=window[scope];
    if(value===undefined)return store.getItem(key);
    if(value===null)store.removeItem(key);else store.setItem(key,value);
  }catch{return null}
}
const pref=stored('localStorage','lang');
let locale=Object.hasOwn(languages,pref)?pref:auto;
let orders,links,copy,confirmed;
const durations=[1,3,6,12];
let duration=3;
const sheet=$('sheet');
const sessionActions=$('session-actions');
let t, busy=false, user, details, chosen, screen='login';
let token=stored('sessionStorage','session')||'';
const returning=new URLSearchParams(location.search).has('return');
let expected=stored('sessionStorage','period');
let openCheck;
// Set a verified production APK and remove the iPhone availability notice at launch.
const androidRelease='';
const iosListed=false;
const testSite=['https://kotoriwa-staging.web.app','https://kotoriwa-staging.firebaseapp.com'].includes(location.origin);
const previewAPK='https://github.com/xiaonan33309-bot/kotoriwa/releases/download/android-1.0-9/Kotoriwa-Android-1.0-9.apk';
function renderDownloads(view){
  const visible=!!token&&!!user?.profile&&(view==='account'||view==='orders');
  if(visible&&$('install').hidden)window.scrollTo(0,0);
  $('install').hidden=!visible;
  sessionActions.hidden=!visible;
  sessionActions.innerHTML=visible?
    ((view==='account'&&expected)?'':button(copy.refresh,'refresh'))+button(t[13],'logout'):'';
  if(!visible){
    clearTimeout(openCheck);
    $('app-hint').textContent='';
    for(const id of ['open','download','iphone'])$(id).removeAttribute('href');
    return;
  }
  const {waiting,availability}=downloads[locale];
  $('open').href='kotoriwa://open';
  $('iphone').href='https://apps.apple.com/jp/app/id6850769887';
  $('open').textContent=links[6];
  const android=$('download');
  // The same Hosting project also serves production. The URL alone must
  // never opt a production session into a beta APK.
  const androidUrl=androidRelease||(testSite&&user.billingMode==='sandbox'?previewAPK:'');
  android.removeAttribute('href');
  android.removeAttribute('aria-disabled');
  android.removeAttribute('role');
  android.querySelector('span').textContent=androidRelease?'APK':androidUrl?links[7]:waiting;
  if(androidUrl)android.href=androidUrl;
  else{
    android.setAttribute('role','link');
    android.setAttribute('aria-disabled','true');
  }
  if(!iosListed){
    $('availability').textContent=availability;
    $('availability').hidden=false;
    $('iphone').setAttribute('aria-describedby','availability');
  }
}
$('open').addEventListener('click',()=>{
  clearTimeout(openCheck);
  openCheck=setTimeout(()=>{if(!document.hidden)$('app-hint').textContent=appHint[locale]},1600);
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(openCheck);$('app-hint').textContent=''}
});
history.replaceState(null,'','/');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const legal={ja:'特定商取引法に基づく表記',zh:'特商法声明',en:'Commercial disclosures (Japanese)',ko:'특정상거래법에 따른 표시 (일본어)',vi:'Thông tin giao dịch theo luật Nhật Bản (tiếng Nhật)',bn:'জাপানের বাণিজ্যিক তথ্য (জাপানি)',th:'ข้อมูลตามกฎหมายการค้าญี่ปุ่น (ภาษาญี่ปุ่น)',es:'Información comercial (en japonés)',de:'Gesetzliche Anbieterangaben (Japanisch)'};
const automatic={ja:'自動',zh:'自动',en:'Auto',ko:'자동',vi:'Tự động',bn:'স্বয়ংক্রিয়',th:'อัตโนมัติ',es:'Automático',de:'Automatisch'};
function chooseLanguage(language){
  const selected=Object.hasOwn(languages,language)?language:'';
  stored('localStorage','lang',selected);
  locale=selected||auto;
  const keep=['email','name','nick'].map(k=>[k,form.elements.namedItem(k)?.value]);
  render(screen);
  for(const [key,value] of keep)if(value!==undefined&&form.elements.namedItem(key))form.elements.namedItem(key).value=value;
  // Consent must be reviewed in the new language. Never carry a sign-in link across renders.
  $('app-hint').textContent='';
}
function reset(){
  duration=3;
  if(sheet.open)sheet.close();
  token=''; user=details=chosen=orders=expected=confirmed=undefined;
  stored('sessionStorage','period',null);
  stored('sessionStorage','session',null);
  render('login');
}
async function api(action,data={}){
  const res=await fetch('/api',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify({action,data}),signal:AbortSignal.timeout(25000)});
  const result=await res.json();
  if(!res.ok)throw Error(result.code);
  return result;
}
function readCode(raw){
  try {
    const project=location.hostname.split('.')[0];
    let u=new URL(raw.trim());
    for(let i=0;i<2;i++){
      if(u.origin!=='https://'+project+'.firebaseapp.com'||u.username||u.password)break;
      const params=u.searchParams,codes=params.getAll('oobCode'),modes=params.getAll('mode');
      if(u.pathname==='/__/auth/action'&&modes.length===1&&modes[0]==='signIn'&&
          codes.length===1&&codes[0].trim()&&!params.has('link'))return codes[0];
      if(i||u.pathname!=='/__/auth/links'||params.getAll('link').length!==1||codes.length||modes.length)break;
      u=new URL(params.get('link'));
    }
  } catch { /* malformed or incomplete email URL */ }
  throw Error('LINK');
}
const icon=name=>'<i aria-hidden="true" class="icon '+name+'"></i>';
const field=(name,label,type='text',autocomplete='off')=>'<label class="field">'+t[label]+
  '<span class="input">'+icon(name)+'<input required maxlength="'+(type==='password'?8192:type==='email'?254:40)+
  '" name="'+name+'" type="'+type+'" autocomplete="'+autocomplete+'"'+(type==='email'?' placeholder="name@example.com" autocapitalize="none" spellcheck="false"':'')+'></span></label>';
const button=(text,action,cls='')=>'<button type="button" class="'+cls+'" data-action="'+action+'">'+text+'</button>';
const primary=text=>'<button class="primary" type="submit">'+text+icon('next')+'</button>';
const agree=id=>{
  let caption=t[id];
  if(id===12){
    const policy=locale==='de'?'Datenschutzerklärung':t[11];
    caption=caption.replace(policy,'<a href="'+$('privacy').href+'" target="_blank" rel="noreferrer">'+policy+'</a>');
  }
  return '<label class="agree"><input name="consent" required type="checkbox"><span>'+caption+'</span></label>';
};
const amount=yen=>'¥'+Number(yen).toLocaleString('ja-JP');
const term=n=>n+(copy.unit.split('|')[n===1?0:1]||copy.unit);
const total=m=>'<div class="price"><b>'+amount(m.total)+'</b><span>'+tax[locale]+'</span></div>';
const dateISO=ms=>new Date(ms+32400000).toISOString().slice(0,10);
function endDay(period,n){
  const [y,m]=period.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+n,0)).toISOString().slice(0,10);
}
function range(a,b){
  if(locale==='zh'||locale==='ja'){
    const [y,m,d]=a.split('-').map(Number),[yy,mm,dd]=b.split('-').map(Number);
    return y+'年'+m+'月'+d+'日 – '+(yy===y?'':yy+'年')+mm+'月'+dd+'日';
  }
  const format=new Intl.DateTimeFormat(locale,{calendar:'gregory',timeZone:'UTC',year:'numeric',month:'short',day:'numeric'});
  return format.formatRange?format.formatRange(new Date(a),new Date(b)):a+' – '+b;
}
const periodOK=p=>typeof p==='string'&&/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(p);
function currentThrough(){
  const period=dateISO(Date.now()).slice(0,7);
  const current=[user?.order,user?.upcoming].find(x=>x?.period===period);
  if(!current)return null;
  if(periodOK(user?.paidThrough)&&user.paidThrough>=period)return user.paidThrough;
  // An older server may only know the current term and the following month.
  const next=user?.upcoming?.period===endDay(period,2).slice(0,7)?user.upcoming:null;
  return [period,current.termEnd,next?.termEnd,next?.period].filter(periodOK).sort().at(-1);
}
function months(){
  const today=dateISO(Date.now()), through=currentThrough();
  return [0,1].map(i=>{
    const period=i?endDay(through||today.slice(0,7),2).slice(0,7):today.slice(0,7);
    const order=[user?.order,user?.upcoming].find(x=>x?.period===period);
    const review=user?.reviewPeriods?.includes(period)||(i===0&&user?.accessState==='review'&&!user?.reviewPeriods?.length);
    const pendingPlan=user?.pendingPlans?.find(x=>x.period===period);
    const retry=!order&&!review&&!expected&&user?.checkoutState==='open'&&pendingPlan?.termStart===period;
    const pending=!retry&&!order&&(review||expected===period||!!pendingPlan);
    const data=order||pendingPlan;
    const first=data?.termStart||period;
    const n=data?.duration||(pending?1:duration);
    const start=order?dateISO(order.termSince??order.start):first===today.slice(0,7)?today:first+'-01';
    const end=endDay(first,n);
    return {i,period,paid:!!order,pending,review,retry,n,start,end,previous:i&&through?endDay(through,1):null,total:data?.totalJPY??order?.yen??n*1000};
  });
}
function overlaps(m,plans){
  return !m.paid&&!m.pending&&!m.retry&&plans.some(x=>x.period!==m.period&&x.period>=m.period&&x.period<=m.end.slice(0,7)&&(x.paid||x.pending));
}
const dateLine=m=>'<div class="dates">'+icon('calendar')+'<span>'+range(m.start,m.end)+'</span></div>';
const termsLine=m=>'<div class="unit">'+amount(1000)+' × '+term(m.n)+'</div>';
function localDay(iso){
  if(locale==='ja'||locale==='zh'){
    const [y,m,d]=iso.split('-').map(Number);
    return y+'年'+m+'月'+d+'日';
  }
  return new Intl.DateTimeFormat(locale,{calendar:'gregory',timeZone:'UTC',dateStyle:'medium'}).format(new Date(iso));
}
const expiry=(label,day)=>'<div class="expiry"><span>'+label+'</span><b>'+localDay(day)+'</b></div>';
function planCard(){
  const plans=months(),current=plans[0],next=plans[1];
  // Always start today for a new member. Renew only after existing paid coverage.
  const m=current.paid?next:current;
  const active=current.paid?'<div class="active"><span class="settled">'+icon('tick')+copy.until+'</span><b>'+localDay(next.previous)+'</b></div>':'';
  if(user?.checkoutEnabled!==true||user.accountHold)
    return active+'<section class="month"><p>'+ (user.accountHold?copy.hold:copy.closed)+
      '</p><a href="mailto:info@mbtix-g.com">info@mbtix-g.com</a></section>';
  if(current.paid&&confirmed&&!m.pending&&!m.retry)
    return active+button(copy.renew+icon('next'),'extend','primary extend');
  const locked=m.pending||m.retry;
  const selector=locked?'':'<div class="lengths" role="group" aria-label="'+copy.duration+'">'+durations.map(n=>
    '<button type="button" data-length="'+n+'" aria-pressed="'+(m.n===n)+'">'+term(n)+'</button>').join('')+'</div>';
  const action=(m.review||(m.pending&&user?.checkoutState==='review'))?
    '<p class="warning" role="status">'+copy.needsReview+'<br><a href="mailto:info@mbtix-g.com">info@mbtix-g.com</a></p>':
    m.pending?'<b role="status">'+links[5]+'</b>':
    overlaps(m,plans)?'<p role="status" class="warning">'+copy.overlap+'</p>':
    button((m.retry?copy.retry:m.i?t[25]:t[18])+icon('next'),'select'+m.i,'primary');
  return active+'<section class="month" data-period="'+m.period+'" data-start="'+m.start+'">'+
    selector+(m.previous?expiry(copy.after,m.end):dateLine(m))+'<div class="sum">'+total(m)+(m.total===m.n*1000?termsLine(m):'')+'</div>'+action+'</section>';
}
const orderState=row=>({paid:copy.paid,refunded:links[4],pending:links[3],squarePending:links[3],cancelled:links[9]})[row.state]||links[5];
function periodTitle(row){
  const format=period=>{
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))return '—';
    if(locale==='zh'||locale==='ja')return period.slice(0,4)+' 年 '+Number(period.slice(5))+' 月';
    return new Intl.DateTimeFormat(locale,{calendar:'gregory',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(period+'-01'));
  };
  return format(row.period)+(row.duration>1?' – '+format(endDay(row.period,row.duration).slice(0,7)):'');
}
function orderLine(row,i){
  const when=row.timestamp?dateISO(row.timestamp).replaceAll('-','.'):'';
  const price=row.yen==null?'':amount(row.yen);
  return '<section class="order"><button type="button" data-detail="'+i+'" aria-haspopup="dialog">'+
    '<span><b>'+periodTitle(row)+'</b><small>'+when+'</small></span>'+
    '<span><b>'+price+'</b><small class="state">'+(row.state==='paid'?icon('tick'):'')+esc(orderState(row))+'</small></span></button></section>';
}
function modal(title,html){
  sheet.innerHTML='<div class="modal-title"><h2 id="sheet-title">'+title+'</h2><button type="button" aria-label="'+copy.close+'" data-dismiss>'+icon('close')+'</button></div>'+html;
  sheet.showModal();sheet.scrollTop=0;
}
function orderDetail(row){
  const line=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>';
  modal(copy.order,'<dl>'+line(copy.state,orderState(row))+line(copy.dates,periodTitle(row))+
    line(copy.duration,term(row.duration||1))+line(copy.amount,row.yen==null?'—':amount(row.yen)+' '+tax[locale])+
    (row.ref?line(copy.reference,row.ref):'')+'</dl><button class="primary" data-dismiss>'+copy.close+'</button>');
}
picker.onclick=()=>{
  const saved=stored('localStorage','lang');
  const selected=Object.hasOwn(languages,saved)?saved:'';
  modal(copy.language,'<div class="options">'+[['',automatic[locale]],...Object.entries(languages)].map(([key,label])=>
    '<button type="button" data-language="'+key+'" lang="'+(key||locale)+'" aria-pressed="'+(selected===key)+'">'+label.split('|')[0]+
    (selected===key?icon('tick'):'')+'</button>').join('')+'</div>');
};
sheet.onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  sheet.close();
  if(b.hasAttribute('data-language'))chooseLanguage(b.dataset.language);
  if(b.hasAttribute('data-confirm-logout'))reset();
};
sheet.addEventListener('close',()=>{if(!sheet.open)sheet.replaceChildren()});
function render(view){
  const changed=screen!==view;
  if(view!=='account')confirmed=undefined;
  copy=memberCopy[locale];
  t=languages[locale].split('|');
  links=portal[locale].split('|');
  renderDownloads(view);
  picker.innerHTML=icon('world')+'<span>'+t[0]+'</span>'+icon('expand');
  picker.setAttribute('aria-label',copy.language+' · '+t[0]);
  document.querySelector('footer a[href="/terms.html"]').textContent=legal[locale];
  document.documentElement.lang=locale;
  document.title='Kotoriwa · '+t[1];
  $('privacy').textContent=t[11];
  $('privacy').href='https://xiaonan33309-bot.github.io/kotoriwa/privacy/'+(locale==='ja'?'':locale+'/');
  status.dataset.tone='';
  screen=view;
  form.dataset.screen=view;
  status.textContent=view==='account'&&expected?t[21]:'';
  const head=text=>'<h1>'+text+'</h1>';
  const register=view==='register';
  if(view==='login'||register){
    const address=form.elements.namedItem('email')?.value;
    form.innerHTML=head(t[register?3:2])+(register?'':'<p class="intro">'+copy.signInHelp+'</p>')+
      field('email',4,'email','email')+(register?field('name',5,'text','given-name')+field('nick',6,'text','nickname')+agree(12):'')+
      primary(register?t[7]:copy.sendLink)+
      '<div class="switch-auth"><span>'+(register?copy.returning:copy.newHere)+'</span>'+button(t[register?2:3],register?'login':'register')+'</div>';
    // Go back to correct a typo without replaying consent or a sign-in link.
    if(details?.register===register){
      for(const name of register?['email','name','nick']:['email'])form.elements.namedItem(name).value=details[name];
      details=undefined;
    }else if(address)form.elements.namedItem('email').value=address;
  }
  if(view==='recover')form.innerHTML=head(t[1])+'<p class="intro">'+copy.offline+'</p>'+
    button(t[20],'refresh','primary')+button(t[13],'logout','back');
  if(view==='verify')
    form.innerHTML=head(t[9])+'<p class="intro">'+esc(details.email)+'</p>'+field('link',8,'password')+
      primary(t[9])+button(t[10],details.register?'register':'login','back');
  if(view==='orders')
    form.innerHTML=button(icon('previous')+t[1],'account','back')+head(links[0])+
      (orders.items.map(orderLine).join('')||'<p class="empty">'+links[1]+'</p>')+
      (orders.before?button(links[2]+icon('next'),'more','more'):'');
  if(view==='account'){
    form.innerHTML=(expected?button(t[20],'refresh','primary pending-refresh'):'')+
      '<div class="between">'+head(t[1])+button(links[0]+icon('next'),'orders','orders-link')+'</div>'+
      '<p class="note">'+(user.checkoutEnabled!==true||user.accountHold?'':currentThrough()?(confirmed?'':copy.extend):t[17])+'</p><div id="plan">'+planCard()+'</div>';
  }
  if(view==='review')
    form.innerHTML=button(icon('previous')+copy.edit,'account','back')+head(chosen.i?t[25]:t[18])+
      '<p>'+esc(user.profile.email)+'</p><section class="review-price">'+termsLine(chosen)+
      (chosen.previous?expiry(copy.until,chosen.previous)+expiry(copy.after,chosen.end):dateLine(chosen))+total(chosen)+'</section>'+
      '<p>'+(chosen.i?copy.extend:t[17])+'</p><p>MBTIX株式会社 · Square · JPY</p><a href="/terms.html" target="_blank" rel="noreferrer">'+legal[locale]+'</a>'+
      agree(23)+primary(t[19]);
  if(changed)window.scrollTo(0,0);
}
async function refresh(manual=false){
  const probe=expected||user?.pendingPeriod;
  const period=periodOK(probe)&&probe>=dateISO(Date.now()).slice(0,7)?probe:undefined;
  user=await api('profile',period?{reconcile:period}:{});
  const active=!!period && !!currentThrough() && period<=currentThrough();
  confirmed=active?(user.lastPurchase?.period===period?user.lastPurchase:
    [user.order,user.upcoming].find(r=>r&&(r.termStart||r.period)===period)):undefined;
  if(probe && (active||!period||(manual&&user.checkoutState==='open')||['cancelled','refunded','empty'].includes(user.checkoutState))){
    expected=undefined;stored('sessionStorage','period',null);
  }
  if(period && !active && ['checking','review'].includes(user.checkoutState))expected=period;
  if((!probe||!expected)&&user.pendingPeriod&&probe!==user.pendingPeriod)expected=user.pendingPeriod;

  render('account');
  status.dataset.tone=active?'good':'';
  const price=confirmed?.totalJPY??confirmed?.yen;
  if(probe)status.textContent=active?t[16]+(price?' · '+amount(price):''):user.checkoutState==='cancelled'?links[9]:user.checkoutState==='refunded'?links[4]:!expected||user.checkoutState==='review'?'':t[21];
}
async function run(fn){
  if(busy)return;
  busy=true;picker.disabled=true;form.inert=true;sessionActions.inert=true;
  form.setAttribute('aria-busy','true');
  try{await fn()}
  catch(e){
    status.dataset.tone='';
    const verify=screen==='verify';
    if(['DENIED','REGISTER'].includes(e.message)||(!verify&&e.message==='AUTH'))reset();
    if(token&&!user){
      render('recover');
      if(e.message==='LIMIT')status.textContent=t[27];
      return;
    }
    if(screen==='review'&&['DISABLED','CONFIG','REVIEW'].includes(e.message)){
      if(e.message==='REVIEW')user.accountHold=true;
      else user.checkoutEnabled=false;
      render('account');status.textContent='';return;
    }
    if(screen==='review' && ['OVERLAP','PERIOD'].includes(e.message)){
      try { await refresh(); }
      catch(err) {
        if(['AUTH','DENIED','REGISTER'].includes(err.message)){reset();status.textContent=t[24];return}
        render('account');
      }
      if(!form.querySelector('.warning'))status.textContent=e.message==='PERIOD'?copy.check:copy.overlap;
      return;
    }
    if(screen==='review' && ['PENDING','ALREADY'].includes(e.message)){
      expected=chosen.period;
      stored('sessionStorage','period',expected);
      try { await refresh();return; }
      catch(err) {
        if(['AUTH','DENIED','REGISTER'].includes(err.message)){reset();status.textContent=t[24];return}
        render('account');status.textContent=t[21];return;
      }
    }
    status.textContent=t[({REGISTER:24,AUTH:verify?26:24,LINK:26,LIMIT:27,PENDING:21,ALREADY:21,PERIOD:20})[e.message]??22];
    if(e.name==='TimeoutError'||e instanceof TypeError)status.textContent=copy.offline;
    if(e.message==='OVERLAP')status.textContent=copy.overlap;
    if(e.message==='PENDING')status.textContent=copy.check;
    status.scrollIntoView({block:'nearest'});
  }finally{
    busy=false;picker.disabled=false;form.inert=false;sessionActions.inert=false;
    form.removeAttribute('aria-busy');
  }
}
document.querySelector('main').onclick=e=>{
  const b=e.target.closest('button');
  if(!b||busy)return;
  const {action,length,detail}=b.dataset;
  if(length!==undefined&&durations.includes(Number(length))){
    duration=Number(length);
    $('plan').innerHTML=planCard();
    $('plan').querySelector('[data-length="'+length+'"]').focus({preventScroll:true});
    return;
  }
  if(detail!==undefined)return orderDetail(orders.items[Number(detail)]);
  if(!action)return;
  if(action==='extend'){
    confirmed=undefined;
    render('account');
    form.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(action==='logout'){
    modal(copy.logout,'<p>'+copy.signOutHelp+'</p><button class="primary" data-confirm-logout>'+t[13]+'</button><button class="cancel" data-dismiss>'+copy.cancel+'</button>');
    return;
  }
  const a=action==='refresh'&&screen==='orders'?'orders':action;
  run(async()=>{
    if(a==='refresh')return refresh(true);
    if(a==='orders'||a==='more'){
      const next=await api('orders',a==='more'?{before:orders.before}:{});
      const previous=a==='more'?orders.items:[];
      orders={...next,items:[...previous,...next.items]};
      return render('orders');
    }
    if(a.startsWith('select')){
      const plans=months(),i=Number(a.at(-1));
      const preview=b.closest('.month').dataset;
      if(preview.period!==plans[i].period||preview.start!==plans[i].start)return refresh();
      if(i!==(plans[0].paid?1:0)||plans[i].paid||plans[i].pending||overlaps(plans[i],plans))return;
      chosen=plans[i];
      render('review');
      return;
    }
    render(a);
  });
};
form.addEventListener('input',e=>{
  if(screen==='verify'&&e.target.name==='link')status.textContent='';
});
form.onsubmit=e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(form));
  run(async()=>{
    if(screen==='login'||screen==='register'){
      const email=values.email.trim().toLowerCase();
      if(screen==='register'&&(!values.name?.trim()||!values.nick?.trim())){
        const invalid=form.elements.namedItem(!values.name?.trim()?'name':'nick');
        invalid.value='';status.textContent=t[22];
        requestAnimationFrame(()=>invalid.focus());
        return;
      }
      await api('send',{email,locale:locale==='zh'?'zh-CN':locale});
      details={email,name:values.name?.trim(),nick:values.nick?.trim(),register:screen==='register',locale};
      render('verify');
    }else if(screen==='verify'){
      form.elements.namedItem('link').value='';
      const result=await api('verify',{...details,code:readCode(values.link)});
      if(typeof result?.idToken!=='string'||!result.idToken.trim()||
          typeof result.profile?.email!=='string'||!result.profile.email.trim())throw Error('AUTH');
      token=result.idToken;
      stored('sessionStorage','session',token);
      user={profile:result.profile,order:result.order,upcoming:result.upcoming,pendingPeriod:result.pendingPeriod,accessState:result.accessState,reviewPeriods:result.reviewPeriods};
      user.checkoutEnabled=result.checkoutEnabled===true;
      user.billingMode=result.billingMode;
      user.paidThrough=result.paidThrough;
      user.lastPurchase=result.lastPurchase;
      if(result.pendingPlans)user.pendingPlans=result.pendingPlans;
      expected=result.pendingPeriod;

      stored('sessionStorage','period',null);
      details=undefined;
      render('account');
    }else if(screen==='review'){
      const plans=months();
      if(!plans.some(m=>m.start===chosen.start&&m.end===chosen.end&&m.n===chosen.n&&m.period===chosen.period&&!m.paid&&!m.pending&&!overlaps(m,plans)))return refresh();
      const result=await api('squareCheckout',{period:chosen.period,duration:chosen.n,accept:values.consent==='on'});
      if(result.duration!==chosen.n||result.totalJPY!==chosen.total||result.period!==chosen.period)throw Error('PENDING');
      const u=new URL(result.url);
      if(u.protocol!=='https:'||u.port||u.username||u.password||
         !['square.link','sandbox.square.link','checkout.square.site','checkout.squareupsandbox.com'].includes(u.hostname))throw Error();
      expected=chosen.period;
      stored('sessionStorage','period',expected);
      stored('sessionStorage','session',token);
      location.assign(u.href);
    }
  });
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
render('login');
if(token)run(()=>refresh());
else if(returning)status.textContent=t[21];
