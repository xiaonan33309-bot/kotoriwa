import type { AccountPort, Learner, MobileAdapter, Offer, Profile, ProviderEntry, StudyCatalog } from './contracts';
import type { Screen } from './screens';
import type {LearningData,CourseSummary,CourseDetail,StudyResults} from './contracts';
import { membership, mockOffer, refreshDeadline, DAY } from './domain';
import {appleStore,type Delivery,type Prepared} from './apple';
import { fixtures } from './mock/catalog';

export type CloudConfig = { endpoint: string; host: string; authHost: string; studyPreview?: boolean };
export function configuration(): CloudConfig | undefined {
  const el = document.querySelector<HTMLMetaElement>('meta[name="kotoriwa-cloud"]');
  if (!el) return;
  const host = el.content,
    project = el.dataset.project || '';
  if (
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    !/^https:\/\/[A-Za-z0-9.-]+$/.test(host) ||
    new URL(host).origin !== host
  )
    throw Error('Invalid cloud configuration');
  return {
    host,
    endpoint: 'https://asia-northeast1-' + project + '.cloudfunctions.net/kotoriwa',
    authHost: project + '.firebaseapp.com',
    studyPreview: project==='kotoriwa-staging' && typeof fixtures==='function' &&
      !!document.querySelector('meta[name="kotoriwa-study-preview"][content="local"]'),
  };
}
export function codeFromLink(raw: string, domain: string): string {
  try {
    const link = new URL(raw.trim());
    if (link.origin !== 'https://' + domain || link.username || link.password) return '';
    if (link.pathname === '/__/auth/links' && link.searchParams.get('link')) {
      const inner = new URL(link.searchParams.get('link')!);
      if (inner.pathname === '/__/auth/action') return codeFromLink(inner.href, domain);
    }
    if (link.pathname !== '/__/auth/action' || link.searchParams.get('mode') !== 'signIn') return '';
    return link.searchParams.get('oobCode') ?? '';
  } catch {
    return '';
  }
}
class Reject extends Error {}
type AuthResult = {
  profile: Profile;
  order: (Offer & { id: string }) | null;
  upcoming?: (Offer & { id: string }) | null;
  authTime: number;
  consented: boolean;
  dataConsent?: boolean;
  idToken: string;
  refreshToken: string;
};
export class CloudServices implements MobileAdapter {
  // Never seed the connected client with a demo learner or course content.
  private idToken = '';
  private refresh = '';
  private renewAt = 0;
  private pending: Profile | undefined;
  readonly live: LearningData = {
    shared:false, consent:false, courses:[], details:new Map(), results:null, status:'ready'
  };
  private coursesUntil=0;
  private retryPurchase?: Prepared | undefined;
  private inFlight: Promise<ProviderEntry> | undefined;
  user: Learner;
  readonly connected = true;
  readonly studyPreview: boolean;
  readonly catalog: StudyCatalog = {
    categories: [], languages: [], radio: [], guide: [], lessonList: () => [],
    practice: { questions: 0, minutes: 0 }, words: () => ({ review: null, newWords: null }),
  };
  readonly finished: string[] = [];
  constructor(
    private cfg: CloudConfig,
    private request: typeof fetch = fetch,
    private store = appleStore(),
  ) {
    this.studyPreview=cfg.studyPreview===true && cfg.authHost==='kotoriwa-staging.firebaseapp.com'
      && typeof fixtures==='function';
    if(this.studyPreview) this.catalog=fixtures(false);
    this.user = {
      authTime: 0, sessionUntil: 0, blocked: false, closure: '', level: 4, intro: 'ready',
      profile: { name: '', email: '', nick: '' },
      orders: [],
      signedIn: false,
    };
  }
  private async post<T>(action: string, data: object = {}, authorized = false): Promise<T> {
    if (authorized && (!this.idToken || this.user.sessionUntil <= Date.now())) throw new Reject('AUTH');
    const renew = authorized && Date.now() >= this.renewAt;
    const owner = this.idToken;
    const response = await this.request(this.cfg.endpoint, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: {
        'Content-Type': 'application/json',
        ...(authorized && !renew ? { Authorization: 'Bearer ' + owner } : {}),
      },
      body: JSON.stringify({ action, data: renew ? { ...data, refreshToken: this.refresh } : data }),
      signal: AbortSignal.timeout(24000),
    });
    if (!response.ok) throw new Reject((await response.json()).code || 'ERROR');
    const result = await response.json();
    if (authorized && (owner !== this.idToken || this.user.sessionUntil <= Date.now()))
      throw new Reject('AUTH');
    if (renew) this.tokens(result.refreshed);
    return result;
  }
  private tokens(value: { idToken: string; refreshToken: string }) {
    this.idToken = value.idToken;
    this.refresh = value.refreshToken;
    this.renewAt = Date.now() + 50 * 60000;
  }
  clear() {
    this.finished.length=0;
    this.idToken = this.refresh = '';
    this.pending = undefined;
    this.retryPurchase = undefined;
    this.live.shared=this.live.consent=false;
    this.live.courses=[];
    this.live.details.clear();
    this.live.status='ready';
    this.live.results=null;
    this.coursesUntil=0;
    this.user.signedIn = false;
    this.user.authTime = this.user.sessionUntil = 0;
    this.user.blocked = false;
    this.user.closure = '';
    this.user.closurePending = false;
    this.user.orders = [];
    this.user.profile = { email: '', name: '', nick: '' };
  }
  private snapshot(value: Omit<AuthResult, 'idToken' | 'refreshToken'>) {
    const u = this.user;
    this.live.shared = value.consented;
    this.live.consent = value.dataConsent===true;
    if(!this.live.consent) this.live.results=null;
    u.profile = value.profile;
    u.signedIn = true;
    u.authTime = value.authTime;
    u.orders = [value.order, value.upcoming].flatMap(o=>o
      ? [{...o,stage:'enabled' as const,status:'paid' as const,renewal:false}]
      : []);
    u.sessionUntil = u.authTime + 30 * DAY;
    refreshDeadline(u);
    return u;
  }
  async reload() {
    this.snapshot(await this.post('profile', {}, true));
  }
  private async deliver(row: Delivery) {
    const result=await this.post<AuthResult & {payment:{status:string;transactionId:string}}>(
      'appleVerify',{signedTransaction:row.signedTransaction},true);
    const payment=result.payment;
    if(payment?.transactionId!==row.transactionId || !['paid','refunded','review'].includes(payment.status))
      throw new Reject('TRANSACTION');
    this.snapshot(result);
    if(payment.status==='review') throw new Reject('REVIEW');
    // Never acknowledge an uncredited payment on a network error.
    await this.store.finish(row.transactionId);
    if(payment.status==='refunded')throw new Reject('REFUNDED');
    return this.user.orders.find(o=>o.id===row.transactionId);
  }
  async buy(offer:Offer) {
    if (!this.store.available) throw new Reject('UNAVAILABLE');
    if (!this.user.signedIn || this.user.sessionUntil<=Date.now()) throw new Reject('AUTH');
    if (this.user.orders.some(o=>o.period===offer.period && o.status==='paid'))
      throw new Reject('ALREADY');
    const pending=this.retryPurchase?.period===offer.period ? this.retryPurchase :
      (await this.post<{payment:Prepared}>('applePrepare',{period:offer.period},true)).payment;
    if (pending?.period!==offer.period) throw new Reject('PERIOD');
    this.retryPurchase=undefined;
    const row=await this.store.buy(pending);
    if(row.status==='cancelled') {
      this.retryPurchase=pending;
      throw new Reject('CANCELLED');
    }
    if(row.status!=='signed') throw new Reject('PENDING');
    const order=await this.deliver(row);
    if(!order || order.period!==offer.period)throw new Reject('REVIEW');
    return order;
  }
  async recover(explicit=false) {
    if(!this.store.available || !this.user.signedIn) return false;
    const rows=await this.store.recover(explicit);
    let changed=false;
    for(const row of rows) {
      try { await this.deliver(row); changed=true; }
      catch(err) {
        // A shared device can have an unfinished purchase from a different app account.
        if(!(err instanceof Reject && err.message==='DENIED')) throw err;
      }
    }
    if(explicit && !changed) await this.reload();
    return changed;
  }
  get needsConsent() {
    return !this.live.shared;
  }
  private requireMember(){
    if(!this.user.signedIn || this.user.sessionUntil<=Date.now()) throw new Reject('AUTH');
    if(membership(this.user).state!=='active') throw new Reject('DENIED');
  }
  async directory(id?:number) {
    this.requireMember();
    if(Date.now()>=this.coursesUntil) {
      const reply=await this.post<{courses:CourseSummary[]}>('courses',{},true);
      if(!Array.isArray(reply.courses)) throw new Reject('UNAVAILABLE');
      this.live.courses=reply.courses;
      this.live.details.clear();
      this.coursesUntil=Date.now()+900000;
    }
    if(id===undefined || this.live.details.has(id)) return;
    if(!this.live.courses.some(c=>c.id===id)) throw new Reject('COURSE');
    const {course}=await this.post<{course:CourseDetail}>('course',{courseId:id},true);
    if(course?.id!==id || !Array.isArray(course.lessons)) throw new Reject('UNAVAILABLE');
    this.live.details.set(id,course);
  }
  async setDataConsent(value:boolean) {
    if(value) this.requireMember();
    const r=await this.post<{consent:boolean}>('dataConsent',
      {value,...(value && this.needsConsent ? {acceptSharing:true} : {})},true);
    if(r.consent!==value) throw new Reject('UNAVAILABLE');
    if(value) this.live.shared=true;
    this.live.consent=value;
    this.live.results=null;
  }
  async loadResults(){
    this.requireMember();
    this.live.results=null;
    if(!this.live.consent) return;
    try {
      const {results}=await this.post<{results:StudyResults}>('results',{},true);
      if(!results || !Number.isSafeInteger(results.minutes))throw new Reject('UNAVAILABLE');
      this.live.results=results;
    } catch(e){
      if(!(e instanceof Reject) || e.message!=='CONSENT') throw e;
      this.live.consent=false;
    }
  }
  account: AccountPort = {
    requestLink: async (p, registration) => {
      this.pending = registration ? p : undefined;
      try {
        await this.post('send', {
          email: p.email,
          locale: document.documentElement.lang.replace(/-.+/, '').replace(/^zh$/, 'zh-CN'),
        });
        return 'accepted';
      } catch (e) {
        if (e instanceof Reject && e.message === 'LIMIT') return 'limited';
        throw e;
      }
    },
    verify: async (email, link) => {
      const code = codeFromLink(link ?? '', this.cfg.authHost);
      if (!code) return 'expired';
      if (this.pending && email !== this.pending.email) return 'mismatch';
      try {
        const result = await this.post<AuthResult>('verify', {
          email,
          code,
          register: !!this.pending,
          name: this.pending?.name,
          nick: this.pending?.nick,
          locale: typeof document==='undefined'?'en':document.documentElement.lang.split('-')[0],
        });
        this.tokens(result);
        this.pending = undefined;
        return this.snapshot(result);
      } catch (e) {
        if (e instanceof Reject && e.message === 'AUTH') return 'expired';
        throw e;
      }
    },
    signOut: async () => {
      this.clear();
    },
    saveName: async () => {
      throw new Reject('UNAVAILABLE');
    },
    requestClosure: async () => {
      const res = await this.post<{requestId:string;providerPending:boolean;authPending:boolean}>(
        'close', {confirm:'DELETE'}, true,
      );
      if (!/^[0-9a-f-]{36}$/i.test(res.requestId) || typeof res.providerPending !== 'boolean'
        || typeof res.authPending !== 'boolean') throw new Reject('UNAVAILABLE');
      this.clear();
      this.user.closure = res.requestId;
      this.user.closurePending = res.providerPending || res.authPending;
      return res.requestId;
    },
  };
  private unavailable = async (): Promise<never> => {
    throw new Reject('UNAVAILABLE');
  };
  billing = {
    offers: () => {
      const now = Date.now();
      return [mockOffer(now, 0), mockOffer(now, 1)] as const;
    },
    create: async (offer: Offer) => this.buy(offer),
    checkout: this.unavailable,
    cancel: this.unavailable,
    recheck: this.unavailable,
  };
  private async launch(acceptSharing: boolean, courseId?:number): Promise<ProviderEntry> {
    if (!this.user.signedIn || this.user.sessionUntil <= Date.now()) return { kind: 'reauth' };
    if (membership(this.user).state !== 'active' || (!this.live.shared && !acceptSharing))
      return { kind: 'denied' };
    try {
      const grant = await this.post<{ href: string; expiresAt: number; until: number }>(
        'study',
        { ...(acceptSharing ? { acceptSharing: true } : {}), courseId },
        true,
      );
      const dest = new URL(grant.href);
      if (
        dest.origin !== this.cfg.host ||
        dest.pathname !== '/sso/login' ||
        dest.username ||
        dest.password ||
        dest.hash ||
        !dest.searchParams.get('ticket') ||
        Array.from(dest.searchParams.keys()).length !== 1
      )
        return { kind: 'error' };
      if (!Number.isFinite(grant.expiresAt) || !Number.isFinite(grant.until) ||
        !(grant.expiresAt > Date.now()) || !(grant.until > Date.now())) return { kind: 'expired' };
      this.live.shared = true;
      return { kind: 'hosted', href: dest.href, until: Math.min(grant.until, this.user.sessionUntil) };
    } catch (e) {
      if (e instanceof Reject) {
        if (e.message === 'AUTH') return { kind: 'reauth' };
        if (e.message === 'LIMIT') throw e;
        if (e.message === 'EXPIRED') return { kind: 'expired' };
        if (e.message === 'CONFLICT') return { kind: 'conflict' };
        if (['DENIED', 'DISABLED', 'UNBOUND'].includes(e.message)) {
          this.user.blocked = true;
          return { kind: 'denied' };
        }
      }
      return { kind: 'error' };
    }
  }
  ippo = {
    open: (_destination: Screen, acceptSharing = false, courseId?:number) =>
      (this.inFlight ??= this.launch(acceptSharing,courseId).finally(() => {
        this.inFlight = undefined;
      })),
    accept: this.unavailable,
    chooseLevel: this.unavailable,
    complete: async (lesson:import('./contracts').Lesson) => {
      if(!this.studyPreview || !this.user.signedIn || this.user.sessionUntil<=Date.now()
          || membership(this.user).state!=='active' || !lesson.completeAllowed) throw new Reject('DENIED');
      if(!this.finished.includes(lesson.id)) this.finished.push(lesson.id);
    },
    ask: async (_type:string, text:string) => {
      if (!this.studyPreview || !this.user.signedIn || this.user.sessionUntil<=Date.now()
          || membership(this.user).state!=='active' || !text.trim()) throw new Reject('DENIED');
      // A study preview never submits questions or learner data to the provider.
    },
  };
}
