import type { AccountPort, Learner, MobileAdapter, Offer, Profile, ProviderEntry } from './contracts';
import type { Screen } from './screens';
import { refreshDeadline, DAY } from './domain';
import { LocalServices } from './mock/services';

export type CloudConfig = { endpoint: string; host: string; authHost: string };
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
  authTime: number;
  consented: boolean;
  idToken: string;
  refreshToken: string;
};
export class CloudServices implements MobileAdapter {
  // Auth state is memory-only. Preview storage never supplies identity or an entitlement.
  private local = new LocalServices('kw.cloud.placeholders', 'A01', false);
  private idToken = '';
  private refresh = '';
  private renewAt = 0;
  private pending: Profile | undefined;
  private audience = false;
  private inFlight: Promise<ProviderEntry> | undefined;
  user: Learner;
  readonly connected = true;
  readonly catalog = this.local.catalog;
  readonly finished: string[] = [];
  constructor(
    private cfg: CloudConfig,
    private request: typeof fetch = fetch,
  ) {
    this.user = {
      ...this.local.user,
      profile: { name: '', email: '', nick: '' },
      orders: [],
      signedIn: false,
    };
  }
  private async post<T>(action: string, data: object = {}, authorized = false): Promise<T> {
    if (authorized && (!this.idToken || this.user.sessionUntil <= Date.now())) throw new Reject('AUTH');
    if (authorized && Date.now() >= this.renewAt) {
      this.tokens(await this.post('renew', { refreshToken: this.refresh }));
    }
    const response = await this.request(this.cfg.endpoint, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: {
        'Content-Type': 'application/json',
        ...(authorized ? { Authorization: 'Bearer ' + this.idToken } : {}),
      },
      body: JSON.stringify({ action, data }),
      signal: AbortSignal.timeout(24000),
    });
    if (!response.ok) throw new Reject((await response.json()).code || 'ERROR');
    return response.json();
  }
  private tokens(value: { idToken: string; refreshToken: string }) {
    this.idToken = value.idToken;
    this.refresh = value.refreshToken;
    this.renewAt = Date.now() + 50 * 60000;
  }
  clear() {
    this.idToken = this.refresh = '';
    this.pending = undefined;
    this.audience = false;
    this.user.signedIn = false;
    this.user.orders = [];
    this.user.profile = { email: '', name: '', nick: '' };
  }
  private snapshot(value: Omit<AuthResult, 'idToken' | 'refreshToken'>) {
    const u = this.user;
    this.audience = value.consented;
    u.profile = value.profile;
    u.signedIn = true;
    u.authTime = value.authTime;
    u.orders = value.order
      ? [{ ...value.order, stage: 'enabled', status: 'paid', renewal: false }]
      : [];
    u.sessionUntil = u.authTime + 30 * DAY;
    refreshDeadline(u);
    return u;
  }
  async reload() {
    this.snapshot(await this.post('profile', {}, true));
  }
  async consent() {
    await this.post('consent', {}, true);
    this.audience = true;
  }
  get needsConsent() {
    return !this.audience;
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
          name: this.pending?.name,
          nick: this.pending?.nick,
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
      throw new Reject('UNAVAILABLE');
    },
  };
  private unavailable = async (): Promise<never> => {
    throw new Reject('UNAVAILABLE');
  };
  billing = {
    offers: () => this.local.billing.offers(),
    create: this.unavailable,
    checkout: this.unavailable,
    cancel: this.unavailable,
    recheck: this.unavailable,
  };
  private async launch(): Promise<ProviderEntry> {
    try {
      const grant = await this.post<{ href: string; expiresAt: number; until: number }>(
        'study',
        {},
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
      if (!(grant.expiresAt > Date.now()) || !(grant.until > Date.now())) return { kind: 'expired' };
      return { kind: 'hosted', href: dest.href, until: Math.min(grant.until, this.user.sessionUntil) };
    } catch (e) {
      if (e instanceof Reject) {
        if (e.message === 'AUTH') return { kind: 'reauth' };
        if (e.message === 'EXPIRED') return { kind: 'expired' };
        if (e.message === 'CONFLICT') return { kind: 'conflict' };
        if (['DENIED', 'DISABLED', 'UNBOUND'].includes(e.message)) return { kind: 'denied' };
      }
      return { kind: 'error' };
    }
  }
  ippo = {
    open: (_destination: Screen) =>
      (this.inFlight ??= this.launch().finally(() => {
        this.inFlight = undefined;
      })),
    accept: this.unavailable,
    chooseLevel: this.unavailable,
    complete: this.unavailable,
    ask: this.unavailable,
  };
}
