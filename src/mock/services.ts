import { fixtures } from './catalog';
import type {
  Learner,
  Order,
  Profile,
  AccountPort,
  BillingPort,
  IppoPort,
  Offer,
  MobileAdapter,
} from '../contracts';
import type { Screen } from '../screens';
import { DAY, membership, mockOffer, refreshDeadline, saveLocal, readLocal, wait } from '../domain';

export const sample: Profile = { nick: 'Rafi', name: 'Rafi', email: 'rafi@example.com' };
function exampleOrder(now: number, offset = 0): Order {
  const period = mockOffer(now, offset);
  return {
    ...period,
    id: offset === 0 ? 'JP-261218-0842' : offset === 1 ? 'JP-270101-0842' : 'JP-261101-0516',
    status: 'paid',
    stage: 'enabled',
    renewal: false,
  };
}
export function seed(screen: Screen, now = Date.now()): Learner {
  const current = exampleOrder(now),
    previous = exampleOrder(now, -1),
    next = exampleOrder(now, 1);
  const u: Learner = {
    profile: { ...sample },
    orders: [current, { ...previous, status: 'refunded', stage: 'revoked' }],
    signedIn: true,
    authTime: now,
    sessionUntil: now + 30 * DAY,
    blocked: false,
    closure: '',
    level: 4,
    intro: 'ready',
  };
  if (['A01', 'A02', 'A03', 'A04', 'A05', 'D06', 'D09', 'D10', 'S02'].includes(screen))
    u.signedIn = false;
  if (['H02', 'U04', 'M01', 'M02', 'M03', 'D05', 'P01'].includes(screen)) u.orders = [];
  if (screen === 'H03') u.orders = [previous];
  if (['M04', 'D04', 'M05', 'M06', 'P04'].includes(screen)) {
    u.orders = [current];
    current.stage = 'waiting';
    current.status =
      screen === 'M05'
        ? 'pending'
        : screen === 'M06'
          ? 'failed'
          : screen === 'P04'
            ? 'cancelled'
            : 'checkout';
  }
  if (['H05', 'M09', 'P05'].includes(screen)) {
    u.orders = [current];
    current.stage = screen === 'M09' ? 'review' : 'syncing';
  }
  if (['H04', 'M08'].includes(screen)) u.orders = [next];
  if (['M12', 'D15'].includes(screen)) {
    next.renewal = true;
    u.orders.unshift(next);
  }
  if (screen === 'U05') u.orders = [{ ...previous, status: 'refunding' }, current];
  if (screen === 'U06') u.orders.reverse();
  if (screen === 'S03') u.blocked = true;
  if (screen === 'D03') u.closure = 'S-0027';
  if (['D12', 'D13', 'L04', 'H02', 'M01', 'M07'].includes(screen))
    u.intro = screen === 'D13' ? 'terms' : screen === 'L04' ? 'level' : 'share';
  refreshDeadline(u, now);
  return u;
}

type Store = {
  u: Learner;
  profiles: Record<string, Learner>;
  done: string[];
  asked: number;
  seq: number;
};
// An isolated, tab-scoped stand-in. No credentials, external payments or live requests.
export class LocalServices implements MobileAdapter {
  private store: Store;
  private challenge: { profile: Profile; register: boolean; sent: number } | undefined;
  private get byEmail() {
    return this.store.profiles;
  }
  get user() {
    return this.store.u;
  }
  get finished() {
    return this.store.done;
  }
  readonly catalog;
  constructor(
    readonly key: string,
    scenario: Screen,
    resume: boolean,
    readonly fault = '',
  ) {
    const start = { u: seed(scenario), profiles: {}, done: [], asked: 0, seq: 0 };
    this.store = resume ? readLocal<Store>(key, start) : start;
    this.catalog = fixtures(scenario === 'F09');
    if (['A04', 'D06', 'D09'].includes(scenario))
      this.challenge = { profile: sample, register: false, sent: Date.now() };
    this.save();
  }
  private save() {
    saveLocal(this.key, this.store);
  }
  account: AccountPort = {
    requestLink: async (profile, register) => {
      await wait();
      if (
        this.challenge &&
        Date.now() - this.challenge.sent < 30000 &&
        profile.email === this.challenge.profile.email
      )
        return 'limited';
      this.challenge = { profile: { ...profile }, register, sent: Date.now() };
      return 'accepted';
    },
    verify: async (email) => {
      await wait();
      if (!this.challenge || Date.now() - this.challenge.sent >= 15 * 60_000) return 'expired';
      if (this.challenge.profile.email !== email) return 'mismatch';
      const prev = this.byEmail[email];
      const now = Date.now();
      const person =
        prev ?? seed(!this.challenge.register && email === sample.email ? 'H01' : 'H02', now);
      if (!prev) person.profile = { ...this.challenge.profile };
      person.authTime = now;
      person.sessionUntil = now + 30 * DAY;
      person.signedIn = true;
      refreshDeadline(person, now);
      this.store.u = person;
      this.store.done = [];
      this.challenge = undefined;
      this.save();
      return person;
    },
    saveName: async (nick) => {
      await wait();
      this.user.profile.nick = nick;
      this.save();
      return { ...this.user.profile };
    },
    requestClosure: async () => {
      await wait();
      this.user.closure ||= 'S-0027';
      this.save();
      return this.user.closure;
    },
    signOut: async () => {
      await wait(40);
      this.user.signedIn = false;
      this.byEmail[this.user.profile.email] = this.user;
      this.challenge = undefined;
      this.store.u = seed('A01');
      this.store.done = [];
      this.save();
    },
  };
  private order(id: string) {
    const o = this.user.orders.find((v) => v.id === id);
    if (!o) throw Error('ORDER_NOT_FOUND');
    return o;
  }
  private newOrder(p: Offer): Order {
    const found = this.user.orders.find(
      (o) => o.period === p.period && !['failed', 'cancelled', 'refunded'].includes(o.status),
    );
    if (found) return found;
    const actual = this.billing.offers().find((o) => o.period === p.period);
    if (!actual || actual.start !== p.start || actual.yen !== p.yen) throw Error('OFFER_CHANGED');
    const renewal = membership(this.user).state === 'active';
    const order: Order = {
      ...actual,
      id: 'JP-' + p.period.replace('-', '') + '-' + String(++this.store.seq).padStart(4, '0'),
      status: 'checkout',
      stage: 'waiting',
      renewal,
    };
    this.user.orders.unshift(order);
    this.save();
    return order;
  }
  billing: BillingPort = {
    offers: () => [mockOffer(Date.now(), 0), mockOffer(Date.now(), 1)],
    create: async (p) => {
      await wait();
      return this.newOrder(p);
    },
    checkout: async (id) => {
      await wait(200);
      const o = this.order(id);
      if (o.status === 'checkout') o.status = this.fault === 'failed' ? 'failed' : 'pending';
      this.save();
      return o;
    },
    cancel: async (id) => {
      await wait();
      const o = this.order(id);
      if (o.status === 'checkout') o.status = 'cancelled';
      this.save();
      return o;
    },
    recheck: async (id) => {
      await wait(260);
      const o = this.order(id);
      if (o.status === 'pending') {
        o.status = 'paid';
        o.stage = o.start > Date.now() ? 'enabled' : this.fault === 'conflict' ? 'review' : 'syncing';
      } else if (o.status === 'paid' && o.stage === 'syncing' && this.fault !== 'delayed')
        o.stage = 'enabled';
      refreshDeadline(this.user);
      this.save();
      return o;
    },
  };
  ippo: IppoPort = {
    open: async () => {
      await wait(420);
      if (
        !this.user.signedIn ||
        this.user.sessionUntil <= Date.now() ||
        membership(this.user).state !== 'active'
      )
        return { kind: 'denied' };
      if (this.fault === 'ticket' || this.fault === 'error')
        return { kind: this.fault === 'ticket' ? 'expired' : 'error' };
      return { kind: 'session', catalog: this.catalog };
    },
    accept: async (request) => {
      await wait();
      if (this.user.intro !== request) throw Error('WRONG_STEP');
      this.user.intro = request === 'share' ? 'terms' : 'level';
      this.save();
    },
    chooseLevel: async (level) => {
      await wait();
      this.user.level = level;
      this.user.intro = 'ready';
      this.save();
    },
    complete: async (lesson) => {
      if (!lesson.completeAllowed) throw Error('DENIED');
      await wait();
      if (!this.finished.includes(lesson.id)) this.finished.push(lesson.id);
      this.save();
    },
    ask: async (_type, body, _context) => {
      if (!body.trim()) throw Error('REQUIRED');
      await wait(230);
      this.store.asked++;
      this.save();
    },
  };
}
