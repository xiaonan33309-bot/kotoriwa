import type { CourseSummary, LearningData } from '../contracts';
import type { Locale } from '../policies';
import {escapeText as esc} from '../safe-text';
import {ic} from '../graphics';

type DirectoryView = {
  s: { live: LearningData; lang: { current: Locale }; target: { courseId?: number } };
  T: (key: string) => string;
  fmt: (value: number, digits?: number) => string;
  act: (label: string, action: string, style?: string, icon?: string) => string;
  actions: (...buttons: string[]) => string;
  pair: (label: string, value: string) => string;
  panel: (...rows: string[]) => string;
  head: (key: string) => string;
  note: (key: string) => string;
  date: (timestamp: number) => string;
  time: (timestamp: number) => string;
};
export function directory(u:DirectoryView, page:string){
  const {s,T,fmt,act,actions,pair,panel,head,note,date,time}=u;
  const data=s.live;
  const id=s.target.courseId;
  const summary=page==='C09' && data.courses.find(c=>c.id===id);
  const title=(c:CourseSummary)=>esc(s.lang.current==='ja' && c.nameJa || c.name || c.nameJa);
  const heading=page==='L06'?head('stats'):summary?'<h1 class="course-title">'+title(summary)+'</h1>':head('shortcourse');
  if(data.status==='loading') return heading+'<p class="sub" role="status">'+T('entering')+'…</p>';
  if(data.status==='error') return heading+note('deny')+actions(act('retry','liveRetry'));
  if(page==='L06'){
    if(!data.consent) return heading + (data.shared?'':note('share'))+
      '<p class="stat-agreement">'+T('statsConsent')+'</p>'+
      actions(act('agreeip','allowStats'),act('back','back','bare'));
    const r=data.results;
    if(!r) return heading+actions(act('recheck','liveRetry'),act('statsOff','withdrawStats','bare'));
    const p=r.prediction;
    const score=(key:'totalPred'|'vocab'|'reading'|'listen',n:number)=>{
      const labelId='l06-score-'+key;
      return '<div class="score-line"><div class="between"><span id="'+labelId+'">'+T(key)+
        '</span><strong>'+fmt(n)+'%</strong></div><progress max="100" value="'+n+
        '" aria-labelledby="'+labelId+'"></progress></div>';
    };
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
    title(c)+'</span>'+(c.count?'<small>'+fmt(c.count)+'</small>':'')+ic('right',17)+'</button>';
  if(page==='C01'){
    const roots=data.courses.filter(c=>c.parent===null);
    return heading+(roots.length?roots.map(row).join(''):note('noCourses'));
  }
  const course=id && data.details.get(id);
  if(!course) return heading+actions(act('retry','liveRetry'));
  const children=data.courses.filter(c=>c.parent===id && course.children.includes(c.id));
  const list=course.lessons.map(l=>'<li><span>'+fmt(l.position,2)+'</span><b>'+
      esc(s.lang.current==='ja' && l.titleJa || l.title || l.titleJa)+'</b></li>').join('');
  // IPPO accepts a course ID. Lesson titles are a read-only outline.
  const intro=course.description?'<p class="course-intro">'+esc(course.description)+'</p>':'';
  const outline=list?'<h2 class="stat-title">'+T('lessoninfo')+'</h2><ol class="lesson-list">'+list+'</ol>':'';
  // A category is navigation only. IPPO selects a lesson after entry.
  if(!list) return heading+intro+(children.length?children.map(row).join(''):note('noCourses'));
  return heading+intro+
    '<div class="course-entry"><p id="course-hint">'+T('pickOnIppo')+'</p>'+
    act('courseLaunch','launchCourse','primary','go').replace('<button ','<button aria-describedby="course-hint" ')+'</div>'+
    children.map(row).join('')+outline;
}
