import type { Level, StudyCatalog, Order, Learner, Offer, Gateways } from './contracts';
import { Language } from './i18n';
import { homeFor, membership, backgrounds } from './domain';
import type { Screen } from './screens';
import type { MobileAdapter } from './contracts';
export type Target = {
  courseId?:number;
  page: Screen;
  scroll: number;
  topic: string;
  lesson: number;
  word: Level;
  subject: string;
  kind: string;
  episode: number;
  orderId: string;
  future: boolean;
};
export function initialTarget(page: Screen): Target {
  return {
    page,
    scroll: 0,
    topic: page === 'C11' ? 'JLPT N4' : 'ori',
    lesson: 1,
    word: 4,
    subject: 'vocab',
    kind: 'level',
    episode: 1,
    orderId: '',
    future: ['M02', 'M08', 'M11', 'M12', 'H04', 'D15'].includes(page),
  };
}
export interface ViewState {
  readonly live: MobileAdapter['live'];
  readonly connected: boolean;
  readonly studyPreview: boolean;
  lang: Language;
  screen: Screen;
  target: Target;
  user: Learner;
  selected?: Order | undefined;
  offers: readonly [Offer, Offer];
  catalog: StudyCatalog;
  done: string[];
  fields: Record<string, string>;
  agreed: boolean;
  level: Level;
  playing: boolean;
  position: number;
  origin: Screen;
  busy: boolean;
}
export class AppState implements ViewState {
  lang = new Language();
  history: Target[] = [];
  target = initialTarget('H01');
  destination: Screen = 'L05';
  fields: Record<string, string> = {};
  agreed = false;
  register = false;
  level: Level = 4;
  playing = false;
  position = 0;
  busy = false;
  studyActive = false;
  overlayBase: Screen | undefined;
  readonly api: Gateways;
  private adapter: MobileAdapter;
  get live(){ return this.adapter.live; }
  get connected() {
    return this.adapter.connected === true;
  }
  get studyPreview() {
    return this.adapter.studyPreview === true;
  }
  catalog: StudyCatalog;
  get done() {
    return this.adapter.finished;
  }
  get user() {
    return this.adapter.user;
  }
  get screen() {
    return this.target.page;
  }
  get offers() {
    return this.api.billing.offers();
  }
  get member() {
    return membership(this.user);
  }
  get home() {
    return homeFor[this.member.state];
  }
  get selected() {
    return this.user.orders.find((o) => o.id === this.target.orderId) ?? this.user.orders[0];
  }
  get origin(): Screen {
    return (
      this.overlayBase ??
      (this.screen in backgrounds ? backgrounds[this.screen as keyof typeof backgrounds] : this.screen)
    );
  }
  constructor(id: Screen, adapter: MobileAdapter) {
    this.adapter = adapter;
    this.api = adapter;
    this.catalog = adapter.catalog;
    const sample = adapter.user.profile;
    this.level = this.user.level;
    this.target = initialTarget(id);
    this.target.orderId = this.user.orders[0]?.id ?? '';
    this.studyActive = /^([CF]|L0[3-6])/.test(id);
    this.fields = {
      email: id === 'D10' ? 'rafi@' : sample.email,
      name: sample.name,
      nick: sample.nick,
      display: this.user.profile.nick,
      cross: '',
      question: '',
      support: '',
    };
    if (id === 'D07') this.fields.display += ' K.';
  }
}
