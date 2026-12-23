const {locales,resolveLocale}=require("./policies");
const {names,codes,appNames,text}=require("./learner-text.json");
const key='kotoriwa.locale';
const valid=v=>v==='auto'||locales.includes(v);
class Language {
  constructor(){
    this.preference='auto';
    try{const v=localStorage.getItem(key);if(valid(v))this.preference=v}catch{}
  }
  get system(){return resolveLocale('auto',navigator.languages?.length?navigator.languages:[navigator.language])}
  get current(){return this.preference==='auto'?this.system:this.preference}
  get code(){return codes[this.current]}
  get appName(){return appNames[this.current]}
  set(v){
    if(!valid(v))return;
    this.preference=v;
    try{if(v==='auto')localStorage.removeItem(key);else localStorage.setItem(key,v)}catch{}
  }
  t=k=>text[this.current][k]??k;
  number=(n,digits=1)=>new Intl.NumberFormat(this.code,{useGrouping:false,minimumIntegerDigits:digits}).format(n);
  date=n=>new Intl.DateTimeFormat(this.code,{timeZone:'Asia/Tokyo',calendar:'gregory',year:'numeric',month:'short',day:'numeric'}).format(n);
  time=n=>new Intl.DateTimeFormat(this.code,{timeZone:'Asia/Tokyo',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(n);
}
module.exports={Language,names,codes,locales};
