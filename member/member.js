import { languages,portal,appHint,downloads } from './labels.js';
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
let orders, links;
let t, busy=false, user, details, chosen, screen='login';
let token=stored('sessionStorage','session')||'';
const returning=new URLSearchParams(location.search).has('return');
let expected=stored('sessionStorage','period');
let openCheck;
// Set a verified production APK and remove the iPhone availability notice at launch.
const androidRelease='';
const iosListed=false;
const testSite=['https://kotoriwa-staging.web.app','https://kotoriwa-staging.firebaseapp.com'].includes(location.origin);
const androidUrl=androidRelease||(testSite?'https://github.com/xiaonan33309-bot/kotoriwa/releases/download/android-1.0-8/Kotoriwa-Android-1.0-8.apk':'');
function renderDownloads(view){
  const visible=!!token&&!!user?.profile&&(view==='account'||view==='orders');
  if(visible&&$('install').hidden)window.scrollTo(0,0);
  $('install').hidden=!visible;
  if(!visible){
    clearTimeout(openCheck);
    $('app-hint').textContent='';
    for(const id of ['open','download','iphone'])$(id).removeAttribute('href');
    return;
  }
  // Keep the pending payment message and its refresh button together, even in landscape.
  if(view==='account'&&expected)form.after($('install'));
  else form.before($('install'));
  const {title,waiting,availability}=downloads[locale];
  $('open').href='kotoriwa://open';
  $('iphone').href='https://apps.apple.com/jp/app/id6850769887';
  $('get-app').textContent=title;
  $('open').textContent=links[6];
  const android=$('download');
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
const legal={ja:'特定商取引法に基づく表記',zh:'日本《特定商取引法》公示（日文）',en:'Commercial disclosures (Japanese)',ko:'특정상거래법에 따른 표시 (일본어)',vi:'Thông tin giao dịch theo luật Nhật Bản (tiếng Nhật)',bn:'জাপানের বাণিজ্যিক তথ্য (জাপানি)',th:'ข้อมูลตามกฎหมายการค้าญี่ปุ่น (ภาษาญี่ปุ่น)',es:'Información comercial (en japonés)',de:'Gesetzliche Anbieterangaben (Japanisch)'};
const automatic={ja:'自動',zh:'自动',en:'Auto',ko:'자동',vi:'Tự động',bn:'স্বয়ংক্রিয়',th:'อัตโนมัติ',es:'Automático',de:'Automatisch'};
picker.add(new Option(automatic[locale],''));
for(const [code,row] of Object.entries(languages)) picker.add(new Option(row.split('|')[0],code));
picker.value=pref===locale?locale:'';
picker.onchange=()=>{
  stored('localStorage','lang',picker.value);
  locale=picker.value||auto;
  const keep=['email','name','nick'].map(k=>[k,form.elements.namedItem(k)?.value]);
  render(screen);
  for(const [key,value] of keep)if(value!==undefined && form.elements.namedItem(key))form.elements.namedItem(key).value=value;
  // A translated agreement is deliberately left unchecked.
  $('app-hint').textContent='';
};
function reset(){
  token=''; user=details=chosen=orders=expected=undefined;
  stored('sessionStorage','period',null);
  stored('sessionStorage','session',null);
  render('login');
}
async function api(action,data={}){
  const res=await fetch('/api',{method:'POST',cache:'no-store',redirect:'error',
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
    if(u.origin!=='https://'+project+'.firebaseapp.com'||u.username||u.password) break;
    if(u.pathname==='/__/auth/action' && u.searchParams.get('mode')==='signIn' && u.searchParams.get('oobCode'))
      return u.searchParams.get('oobCode');
    if(u.pathname!=='/__/auth/links')break;
    u=new URL(u.searchParams.get('link'));
  }
  } catch { /* malformed or incomplete email URL */ }
  throw Error('LINK');
}
const field=(name,label,type='text',autocomplete='off')=>'<label>'+t[label]+'<input required maxlength="'+(type==='password'?8192:type==='email'?254:40)+'" name="'+name+'" type="'+type+'" autocomplete="'+autocomplete+'"></label>';
const button=(id,action)=>'<button type="button" data-action="'+action+'">'+t[id]+'</button>';
const submit=id=>'<button type="submit">'+t[id]+'</button>';
const agree=id=>'<label><input name="consent" required type="checkbox">'+t[id]+'</label>';
function months(){
  const d=new Date(Date.now()+32400000);
  return [0,1].map(i=>{
    const y=d.getUTCFullYear(),m=d.getUTCMonth()+i;
    const day=(month,n)=>new Date(Date.UTC(y,month,n)).toISOString().slice(0,10);
    const period=day(m,1).slice(0,7);
    const paid=[user?.order,user?.upcoming].find(x=>x?.period===period);
    const start=paid?new Date(paid.start+32400000).toISOString().slice(0,10):day(m,i?1:d.getUTCDate());
    const review=user?.reviewPeriods?.includes(period)||(i===0&&user?.accessState==='review'&&!user?.reviewPeriods?.length);
    return {period,pending:!paid&&(review||expected===period),yen:paid?.yen,paid:!!paid,dates:start+' – '+day(m+1,0)+' JST',i};
  });
}
function card(m,review=false){
  return '<section class="'+(m.paid?'active':'')+'"><div class="between"><b>'+t[14+m.i]+'</b><b>¥'+(m.yen===2000?'2,000':'1,000')+' <small>'+tax[locale]+'</small></b></div><p>'+m.dates+'</p>'+
   (m.paid?'<b>'+t[16]+'</b>':m.pending?'<b role="status">'+links[5]+'</b>':review?'':button(m.i&&user.order?25:18,'select'+m.i))+'</section>';
}
function render(view){
  links=portal[locale].split('|');
  renderDownloads(view);
  picker.options[0].text=automatic[locale];
  document.querySelector('footer a[href="/terms.html"]').textContent=legal[locale];
  t=languages[locale].split('|');
  document.documentElement.lang=locale;
  document.title='Kotoriwa · '+t[1];
  $('privacy').textContent=t[11];
  $('privacy').href='https://xiaonan33309-bot.github.io/kotoriwa/privacy/'+(locale==='ja'?'':locale+'/');
  screen=view;
  form.dataset.screen=view;
  status.textContent=view==='account'&&expected?t[21]:'';
  const head=i=>'<div class="tag">'+t[1]+'</div><h1>'+t[i]+'</h1>';
  const register=view==='register';
  if(view==='login'||register)
    form.innerHTML=head(register?3:2)+field('email',4,'email','email')+
      (register?field('name',5,'text','given-name')+field('nick',6,'text','nickname')+agree(12):'')+
      submit(7)+button(register?2:3,register?'login':'register');
  if(view==='verify')
    form.innerHTML=head(9)+'<p>'+esc(details.email)+'</p>'+field('link',8,'password')+submit(9)+button(10,details.register?'register':'login');
  if(view==='orders'){
    const states={paid:t[16],refunded:links[4],pending:links[3],squarePending:links[3],cancelled:links[9]};
    form.innerHTML='<h1>'+links[0]+'</h1>'+(orders.items.map(row=>{
      const when=row.timestamp?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'Asia/Tokyo'}).format(row.timestamp):'';
      return '<section><div class="between"><b>'+esc(row.period)+'</b><b>'+esc(states[row.state]||links[5])+'</b></div>'+
        (row.yen==null?'':'<p>¥'+Number(row.yen).toLocaleString('ja-JP')+' '+tax[locale]+'</p>')+
        '<small>'+esc(when)+' JST</small><small>'+esc(row.ref)+'</small></section>';
    }).join('')||'<p>'+links[1]+'</p>')+(orders.before?'<button type="button" data-action="more">'+links[2]+'</button>':'')+button(10,'account');
  }
  if(view==='account')
    form.innerHTML=(expected?button(20,'refresh'):'')+
      '<div class="tag">'+esc(user.profile.email)+'</div><h1>'+t[1]+'</h1><p>'+t[17]+'</p>'+
      months().map(m=>card(m)).join('')+'<button type="button" data-action="orders">'+links[0]+'</button>'+
      (expected?'':button(20,'refresh'))+button(13,'logout');
  if(view==='review') 
    form.innerHTML=head(18)+'<p>'+esc(user.profile.email)+'</p>'+card(chosen,true)+'<p>'+t[17]+'</p>'+
      '<p>MBTIX株式会社 · Square · JPY</p><a href="/terms.html" target="_blank" rel="noreferrer">'+legal[locale]+'</a>'+agree(23)+submit(19)+button(10,'account');
}
async function refresh(manual=false){
  const probe=expected||user?.pendingPeriod;
  const period=months().some(m=>m.period===probe)?probe:undefined;
  user=await api('profile',period?{reconcile:period}:{});
  const active=!!period && months().some(m=>m.period===period&&m.paid);
  if(probe && (active||!period||(manual&&user.checkoutState==='open')||['cancelled','refunded','empty'].includes(user.checkoutState))){
    expected=undefined;stored('sessionStorage','period',null);
  }
  if(period && !active && ['checking','review'].includes(user.checkoutState))expected=period;
  if((!probe||!expected)&&user.pendingPeriod&&probe!==user.pendingPeriod)expected=user.pendingPeriod;
  render('account');
  if(probe)status.textContent=active?t[16]:user.checkoutState==='cancelled'?links[9]:user.checkoutState==='refunded'?links[4]:!expected?'':t[21];
}
async function run(fn){
  if(busy)return;
  busy=true; picker.disabled=true; form.inert=true; status.textContent='…';
  try{await fn();if(status.textContent==='…')status.textContent='';}
  catch(e){
    const verify=screen==='verify';
    if(['DENIED','REGISTER'].includes(e.message)||(!verify&&e.message==='AUTH'))reset();
    if(screen==='review' && ['PENDING','ALREADY','PERIOD'].includes(e.message)){
      expected=chosen.period;
      stored('sessionStorage','period',expected);
      try { await refresh();return; }
      catch(err) {
        if(['AUTH','DENIED','REGISTER'].includes(err.message)){reset();status.textContent=t[24];return}
        render('account');status.textContent=t[21];return;
      }
    }
    status.textContent=t[({REGISTER:24,AUTH:verify?26:24,LINK:26,LIMIT:27,PENDING:21,ALREADY:21,PERIOD:20})[e.message]??22];
  }finally{busy=false;picker.disabled=false;form.inert=false;}
}
form.onclick=e=>{
  const a=e.target.dataset.action;
  if(!a)return;
  run(async()=>{
    if(a==='logout')return reset();
    if(a==='refresh')return refresh(true);
    if(a==='orders'||a==='more'){
      orders=await api('orders',a==='more'?{before:orders.before}:{});
      return render('orders');
    }
    if(a.startsWith('select')){
      chosen=months()[Number(a.at(-1))];
      if(!chosen.paid&&!chosen.pending)render('review');
      return;
    }
    render(a);
  });
};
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
      const result=await api('verify',{...details,code:readCode(values.link)});
      token=result.idToken;
      stored('sessionStorage','session',token);
      user={profile:result.profile,order:result.order,upcoming:result.upcoming,pendingPeriod:result.pendingPeriod,accessState:result.accessState,reviewPeriods:result.reviewPeriods};
      expected=result.pendingPeriod;
      stored('sessionStorage','period',null);
      details=undefined;
      render('account');
    }else if(screen==='review'){
      if(!months().some(m=>m.dates===chosen.dates && m.period===chosen.period && !m.paid && !m.pending))return refresh();
      const result=await api('squareCheckout',{period:chosen.period,accept:values.consent==='on'});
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
if(token)run(async()=>{try{await refresh()}catch(e){reset();throw e}});
else if(returning)status.textContent=t[21];
