import type { Screen } from './screens';
export type Level = 1 | 2 | 3 | 4 | 5;
export const levels: Level[] = [5, 4, 3, 2, 1];
export type Profile = { name: string; nick: string; email: string };
export type Offer = {
  period: string;
  start: number;
  end: number;
  yen: number;
  days: number;
  daysInMonth: number;
};
export type Order = Offer & {
  id: string;
  status: 'checkout' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunding' | 'refunded';
  stage: 'waiting' | 'syncing' | 'enabled' | 'review' | 'revoked';
  renewal: boolean;
};
export type MemberStatus =
  | 'active'
  | 'free'
  | 'expired'
  | 'scheduled'
  | 'pending'
  | 'conflict'
  | 'paused';
export type Membership = { state: MemberStatus; from: number; until: number; next: boolean };
export type Learner = {
  profile: Profile;
  orders: Order[];
  authTime: number;
  sessionUntil: number;
  signedIn: boolean;
  blocked: boolean;
  closure: string;
  closurePending?: boolean;
  level: Level;
  intro: 'share' | 'terms' | 'level' | 'ready';
};
export type AccountPort = {
  requestLink(profile: Profile, registration: boolean): Promise<'accepted' | 'limited'>;
  verify(email: string, link?: string): Promise<Learner | 'expired' | 'mismatch'>;
  saveName(name: string): Promise<Profile>;
  requestClosure(): Promise<string>;
  signOut(): Promise<void>;
};
export type BillingPort = {
  offers(): readonly [Offer, Offer];
  create(offer: Offer): Promise<Order>;
  checkout(id: string): Promise<Order>;
  cancel(id: string): Promise<Order>;
  recheck(id: string): Promise<Order>;
};
export type CourseNode = {
  title: string;
  target?: Screen;
  icon?: string;
  subtitle?: string;
  badge?: number;
};
export type Category = {
  key: string;
  route: Screen;
  glyph: string;
  sub: string[];
  items: CourseNode[];
};
export type Lesson = {
  id: string;
  number: number;
  duration?: number;
  stream?: string;
  completeAllowed: boolean;
};
export type Episode = { number: number; duration: number; stream?: string };
export type StudyCatalog = {
  categories: readonly Category[];
  lessonList: (topic: string) => Lesson[];
  practice: { questions: number; minutes: number };
  words: (l: Level) => { review: number | null; newWords: number | null };
  radio: Episode[];
  certificate?: { milestone: string; file?: string };
  languages: { label: string; id: string }[];
  guide: { label: string; id: string }[];
};
export type ProviderEntry =
  | { kind: 'session'; catalog: StudyCatalog }
  | { kind: 'denied' | 'expired' | 'error' | 'conflict' | 'reauth' }
  | { kind: 'hosted'; href: string; until: number };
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
export type IppoPort = {
  open(destination: Screen): Promise<ProviderEntry>;
  accept(request: 'share' | 'terms'): Promise<void>;
  chooseLevel(value: Level): Promise<void>;
  complete(lesson: Lesson): Promise<void>;
  ask(type: string, text: string, context: string): Promise<void>;
};
export type Gateways = { account: AccountPort; billing: BillingPort; ippo: IppoPort };

// Display snapshots. Reading these properties must never trigger a network request.
export interface MobileAdapter extends Gateways {
  readonly live?: LearningData;
  readonly connected?: boolean;
  readonly studyPreview?: boolean;
  readonly user: Learner;
  readonly catalog: StudyCatalog;
  readonly finished: string[];
}
