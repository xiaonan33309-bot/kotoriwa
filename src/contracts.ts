export type CourseSummary = {
  id:number; parent:number|null; depth:number; name:string; nameJa:string|null;
  description:string|null; count:number;
};
export type CourseDetail = CourseSummary & {
  children:number[];
  lessons:{id:number;position:number;title:string;titleJa:string|null}[];
};
export type StudyResults = {
  minutes:number; calculatedAt:number;
  prediction:null|{level:string;overall:number;vocabulary:number;reading:number;listening:number};
};
export type LearningData = {
  consent:boolean; shared:boolean; courses:CourseSummary[]; details:Map<number,CourseDetail>;
  results:StudyResults|null; status:'ready'|'loading'|'error';
};
