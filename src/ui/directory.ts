import type {UI} from './components';
import type {CourseSummary} from '../contracts';
import {escapeText as esc} from '../safe-text';
import {ic} from '../graphics';

type DirectoryView=Pick<UI,'T'|'fmt'|'act'|'actions'|'pair'|'panel'|'count'|'head'|'note'|'date'|'time'> & {
  s:{live:UI['s']['live'];lang:UI['s']['lang'];target:{courseId?:number|undefined}}
};
export function directory(u:DirectoryView, page:string){
  const {s,T,fmt,act,actions,pair,panel,count,head,note,date,time}=u;
  const data=s.live!;
  const id=s.target.courseId;
  const summary=page==='C09' && data.courses.find(c=>c.id===id);
  const title=(c:CourseSummary)=>esc(s.lang.current==='ja' && c.nameJa || c.name || c.nameJa);
  const heading=page==='L06'?head('stats'):summary?'<h1 class="course-title">'+title(summary)+'</h1>':head('shortcourse');
  if(data.status==='loading') return heading+'<p class="sub" role="status">'+T('entering')+'…</p>';
  if(data.status==='error') return heading+note('deny',true)+actions(act('retry','liveRetry'));
  if(page==='L06'){
    if(!data.consent) return heading + (data.shared?'':note('share'))+
      '<p class="stat-agreement">'+T('statsConsent')+'</p>'+
      actions(act('agreeip','allowStats'),act('back','back','bare'));
    const r=data.results;
    if(!r) return heading+actions(act('recheck','liveRetry'),act('statsOff','withdrawStats','bare'));
    const p=r.prediction;
    const score=(key:string,n:number)=>'<div class="score-line"><div class="between"><span>'+T(key)+
      '</span><strong>'+fmt(n)+'%</strong></div><progress max="100" value="'+n+'"></progress></div>';
    const hours=Math.floor(r.minutes/60);
    const duration=(hours?'<b>'+fmt(hours)+'</b> '+T('hourUnit')+'　':'')+
      '<b>'+fmt(r.minutes%60)+'</b> '+T('minutes');
    return heading+'<div class="study-duration"><span>'+T('studyTime')+'</span><div>'+
      duration+'</div></div><h2 class="stat-title">'+T('estimate')+'</h2>'+
      (p?panel(pair('level',esc(p.level)),score('totalPred',p.overall),score('vocab',p.vocabulary),
        score('reading',p.reading),score('listen',p.listening))+note('predictionNote'):note('needPractice'))+
      '<p class="study-updated">'+T('updatedAt')+' '+date(r.calculatedAt)+' '+time(r.calculatedAt)+' JST</p>'+
      actions(act('openLearning','hostedStudy'),act('recheck','liveRetry','alt'),act('statsOff','withdrawStats','bare'));
  }
  const row=(c:CourseSummary)=>'<button class="course-row" data-go="node-'+c.id+'"><span class="fill">'+
    title(c)+'</span>'+(c.count?'<small>'+count(c.count)+'</small>':'')+ic('right',17)+'</button>';
  if(page==='C01'){
    const roots=data.courses.filter(c=>c.parent===null);
    return heading+(roots.length?roots.map(row).join(''):note('noCourses'));
  }
  const course=id && data.details.get(id);
  if(!course) return heading+actions(act('retry','liveRetry'));
  const children=data.courses.filter(c=>c.parent===id && course.children.includes(c.id));
  const list=course.lessons.map(l=>'<li><span>'+fmt(l.position,2)+'</span><b>'+
      esc(s.lang.current==='ja' && l.titleJa || l.title || l.titleJa)+'</b></li>').join('');
  return heading+(course.description?'<p class="course-intro">'+esc(course.description)+'</p>':'')+
    actions(act('courseLaunch','launchCourse','primary','go'))+
    children.map(row).join('')+(list?'<h2 class="stat-title">'+T('lessoninfo')+'</h2>'+
      '<p class="course-intro">'+T('pickOnIppo')+'</p><ol class="lesson-list">'+list+'</ol>':'');
}
