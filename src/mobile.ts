import { readerMode, hiddenCommerce, missingAccount } from './reader';
import { AppState, initialTarget, type Target } from './state';
import { LocalServices, sample } from './mock/services';
import { isScreen, screens, type Screen } from './screens';
import { isPreference } from './i18n';
import { supportEmail } from './notices/index';
import { backgrounds, connectedScreen, protectedStudy, wait, escapeText as esc } from './domain';
import { renderPage } from './ui/shell';
import { clock } from './ui/study';
import { levels, type Order } from './contracts';
import { ic } from './graphics';
import { CloudServices, configuration } from './firebase';

declare global {
  interface Window {
    kotoriwaBack: () => boolean;
    kotoriwaResume: () => void;
    kotoriwaPause: () => void;
    kotoriwaMailUnavailable: () => void;
    kotoriwaStoreUpdated: () => void;
  }
}
const host = document.getElementById('app')!;
// Keep earlier discounted demo orders out of the fixed-price preview.
const simulationKey = 'kw.sim.3';
const find = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const child = (node: EventTarget | null) =>
  node instanceof HTMLElement || node instanceof SVGElement ? node : null;
const dialogs = (id: Screen) => id.startsWith('D');
const roots = new Set(['H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'U01', 'M10', 'M01', 'M02', 'A01']);
const fallbacks: Partial<Record<Screen, Screen>> = {
  A02: 'A01',
  A03: 'A01',
  A04: 'A02',
  A05: 'A02',
  U03: 'U02',
  U08: 'U07',
  U09: 'U07',
  S01: 'U12',
  S02: 'A01',
  C07: 'C04',
  C08: 'C07',
  C09: 'C08',
  C10: 'C03',
  C11: 'C10',
  C12: 'C05',
  F02: 'F01',
  F03: 'F04',
  F06: 'F05',
  F12: 'F11',
  M03: 'M01',
  M11: 'M10',
  P01: 'A03',
  P03: 'U01',
  P06: 'U11',
};
const validTargets = (input: string): Screen => (isScreen(input) ? input : 'H01');
const mapOrder = (o: Order): Screen =>
  (
    ({
      checkout: 'M04',
      pending: 'M05',
      refunding: 'U05',
      refunded: 'U06',
      failed: 'M06',
      cancelled: 'P04',
      paid: 'U03',
    }) as const
  )[o.status];

class MobileApp {
  private readonly cloud?: CloudServices;
  private confirmingStudy = false;
  private courseToLaunch: number | undefined;
  state: AppState;
  private timer = 0;
  private toastTimer = 0;
  private generation = 0;
  private started = 0;
  private expiry = 0;
  private busy = false;
  private focusBefore: HTMLElement | null = null;
  constructor() {
    const config = configuration();
    if (config) this.cloud = new CloudServices(config);
    const scenario = config ? 'A01' : location.hash.slice(1);
    const explicit = isScreen(scenario);
    const first = explicit ? scenario : 'H01';
    this.state = new AppState(first, this.cloud ?? new LocalServices(simulationKey, first, !explicit));
    if (!explicit) {
      this.state.target = initialTarget(this.state.user.signedIn ? this.state.home : 'A01');
    }
    host.addEventListener('input', (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
      if (t instanceof HTMLInputElement && t.type === 'checkbox') {
        this.state.agreed = t.checked;
        return;
      }
      if (t.classList.contains('scrub')) {
        this.state.position = Number(t.value);
        this.started = performance.now() - 1000 * this.state.position;
        this.timeUpdate();
        return;
      }
      if (t.name && t.name !== 'authLink') this.state.fields[t.name] = t.value;
      t.classList.remove('err');
      t.removeAttribute('aria-invalid');
      t.parentElement?.querySelector('.error')?.remove();
    });
    host.addEventListener('click', (e) => {
      const el = child(e.target);
      if (el?.classList.contains('veil')) {
        this.back();
        return;
      }
      const button = el?.closest<HTMLElement>('[data-go]');
      if (!button) return;
      e.preventDefault();
      void this.handle(button.dataset.go ?? '');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.back();
        return;
      }
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') {
        e.preventDefault();
        find<HTMLButtonElement>('.dialog .primary, .view:not([inert]) .primary')?.click();
      }
      if (e.key === 'Tab' && find('[role=dialog]')) {
        const focusable = [
          ...host.querySelectorAll<HTMLElement>('[role=dialog] button,[role=dialog] input'),
        ];
        const first = focusable.at(0),
          last = focusable.at(-1);
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
    });
    window.addEventListener('languagechange', () => {
      if (this.state.lang.preference === 'auto') this.repaint();
    });
    window.kotoriwaBack = () => this.back();
    window.kotoriwaResume = () => this.guard();
    window.kotoriwaPause = () => this.pause();
    window.kotoriwaMailUnavailable = () => this.toast(this.state.lang.t('noMail'));
    window.kotoriwaStoreUpdated = () => {
      if(this.cloud && !this.busy && this.state.user.signedIn) void this.handle('storeUpdate');
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
      else this.guard();
    });
    window.addEventListener('pageshow', () => this.guard());
    this.draw();
  }
  private guard() {
    const s = this.state;
    if (s.user.signedIn && Date.now() >= s.user.sessionUntil) {
      this.cloud?.clear();
      s.user.signedIn = false;
      s.studyActive = false;
      this.go('S02', 'reset');
    } else if (protectedStudy(s.screen) && s.member.state !== 'active') {
      s.studyActive = false;
      this.go(s.home, 'reset');
    }
  }
  private armExpiry() {
    clearTimeout(this.expiry);
    const s = this.state;
    if (!s.user.signedIn) return;
    const remaining = s.user.sessionUntil - Date.now();
    this.expiry = window.setTimeout(
      () => {
        this.guard();
        this.armExpiry();
      },
      Math.max(10, Math.min(remaining, 2_000_000_000)),
    );
  }
  private screenScroll() {
    return find('.view')?.scrollTop ?? 0;
  }
  private repaint() {
    this.state.target.scroll = this.screenScroll();
    this.draw();
  }
  private draw() {
    const s = this.state;
    if (this.cloud) {
      const requested = readerMode && hiddenCommerce.test(s.screen) ? (s.user.signedIn ? s.home : 'A01') : s.screen;
      const page = connectedScreen(requested, s.user, Date.now(), s.studyPreview, !!s.live);
      if (page !== s.screen) {
        if (page === 'S02') this.cloud.clear();
        s.history = [];
        s.studyActive = false;
        s.overlayBase = undefined;
        s.target = initialTarget(page);
      }
    }
    document.documentElement.lang = s.lang.code;
    document.title = s.lang.appName + (s.connected ? '' : ' · ' + s.lang.t('mock'));
    host.innerHTML = renderPage(s);
    const main = find('.view');
    if (main) main.scrollTop = s.target.scroll;
    const modal = find('.dialog');
    if (modal) {
      modal.tabIndex = -1;
      modal.focus({ preventScroll: true });
    }
    if (s.screen === 'D10') find('input')?.focus();
    this.armExpiry();
  }
  private stop() {
    clearInterval(this.timer);
    this.state.playing = false;
  }
  private pause() {
    if (this.state.playing) {
      this.stop();
      this.repaint();
    }
  }
  private timeUpdate() {
    const bar = find<HTMLInputElement>('.scrub'),
      label = find('#elapsed'),
      s = this.state;
    if (!bar || !label) return;
    if (s.playing)
      s.position = Math.min(Number(bar.max), Math.floor((performance.now() - this.started) / 1000));
    label.textContent = clock(s.position);
    bar.value = String(s.position);
    if (s.playing && s.position >= Number(bar.max)) this.pause();
  }
  private play() {
    const s = this.state,
      track = find<HTMLInputElement>('.scrub');
    if (!track) return;
    if (s.playing) {
      this.pause();
      return;
    }
    if (s.position >= Number(track.max)) s.position = 0;
    this.started = performance.now() - s.position * 1000;
    s.playing = true;
    this.repaint();
    this.timer = window.setInterval(() => this.timeUpdate(), 250);
  }
  private go(page: Screen, mode: 'push' | 'reset' | 'replace' = 'push', patch: Partial<Target> = {}) {
    const s = this.state,
      prev = s.screen;
    this.stop();
    this.generation++;
    if (page === 'U02' && !s.user.orders.length) page = 'U04';
    if (page === 'F08' && s.catalog.certificate) page = 'F09';
    const before = { ...s.target, scroll: this.screenScroll() };
    if (mode === 'reset') s.history = [];
    else if (mode === 'push' && (prev !== page || (page==='C09' && patch.courseId !== before.courseId))) s.history.push(before);
    if (page === 'U08' && prev === 'U07') s.fields.display = s.user.profile.nick;
    if (page === 'M01') patch.future = false;
    if (page === 'M02' || page === 'M11') patch.future = true;
    if (page === 'C11' && !patch.topic) patch.topic = 'JLPT N4';
    if (page === 'C08') patch.topic = 'ori';
    if (page === 'F11' && prev !== 'C09') patch.topic = '';
    if (page === 'F10') patch.topic = '';
    if (page === 'C09' || page === 'F07') s.position = 0;
    s.overlayBase =
      dialogs(page) &&
      mode === 'push' &&
      !dialogs(prev) &&
      !['D12', 'D13', 'D14', 'D08', 'D10'].includes(page)
        ? prev
        : undefined;
    s.target = { ...s.target, page, scroll: dialogs(page) ? before.scroll : 0, ...patch };
    this.draw();
  }
  private home() {
    const s = this.state;
    const id = s.user.signedIn ? s.home : 'A01';
    const current = s.user.orders.find(
      (o) =>
        o.status === 'paid' &&
        o.end > Date.now() &&
        (id === 'H04' ? o.start > Date.now() : o.start <= Date.now()),
    );
    this.go(id, 'reset', { orderId: current?.id ?? s.user.orders[0]?.id ?? '', future: id === 'H04' });
  }
  private membership() {
    const s = this.state;
    if (['H04', 'H05', 'M09', 'S03'].includes(s.home)) {
      this.home();
      if (s.home === 'H04') this.go('M08');
      return;
    }
    this.go(s.home === 'H01' ? 'M10' : 'M01', 'reset');
  }
  private previous() {
    const s = this.state,
      from = s.screen,
      prior = s.history.pop();
    if (prior) {
      this.stop();
      s.overlayBase = undefined;
      s.target = prior;
      this.draw();
      return;
    }
    const fallback =
      fallbacks[from] ??
      backgrounds[from as keyof typeof backgrounds] ??
      (from.startsWith('U')
        ? 'U01'
        : from.startsWith('C') && from !== 'C01'
          ? 'C01'
          : from.startsWith('F')
            ? 'L03'
            : undefined);
    if (fallback && from !== fallback) this.go(fallback, 'replace');
    else this.home();
  }
  back() {
    if (this.busy) return true;
    if (find('.inspector')) {
      this.hideIndex();
      return true;
    }
    const s = this.state,
      id = s.screen;
    if (id === 'M04') {
      this.go('D04');
      return true;
    }
    if (id === 'U08' && s.fields.display !== s.user.profile.nick) {
      this.go('D07');
      return true;
    }
    if (['D12', 'D13', 'L04', 'D08', 'L01', 'L02'].includes(id)) {
      s.studyActive = false;
      this.home();
      return true;
    }
    if (id === 'D03') {
      this.go(s.connected ? 'A01' : 'U12', 'reset');
      return true;
    }
    if (id === 'S02') {
      this.go('A01', 'reset');
      return true;
    }
    if ((id === 'S03' || id === 'M09') && !s.history.length) {
      this.go('U01', 'reset');
      return true;
    }
    if (['M05', 'M07', 'M08', 'M12', 'P04'].includes(id)) {
      this.home();
      return true;
    }
    if (!s.history.length && roots.has(id)) {
      if (id === 'U01' || id === 'M01' || id === 'M02' || id === 'M10') {
        this.home();
        return true;
      }
      return false;
    }
    this.previous();
    return true;
  }
  private toast(text: string) {
    find('.toast')?.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.role = 'status';
    t.textContent = text;
    find('.screen')?.append(t);
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.remove(), 2300);
  }
  private issue(key: string, problem = 'required') {
    const el = find<HTMLInputElement>('input[name="' + key + '"],textarea[name="' + key + '"]');
    if (!el) return;
    el.focus();
    el.classList.add('err');
    el.setAttribute('aria-invalid', 'true');
    el.parentElement?.querySelector('.error')?.remove();
    const msg = document.createElement('span');
    msg.className = 'error';
    msg.role = 'alert';
    msg.textContent = this.state.lang.t(problem);
    el.after(msg);
  }
  private async link(retry = false) {
    const s = this.state,
      email = (s.fields.email ?? '').trim().toLowerCase();
    s.fields.email = email;
    if (!retry) s.register = s.screen === 'A03';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      if (s.register) this.issue('email', 'badinput');
      else this.go('D10', 'replace');
      return;
    }
    if (s.register) {
      for (const k of ['name', 'nick'])
        if (!s.fields[k]?.trim()) {
          this.issue(k);
          return;
        }
      if (!s.agreed) {
        this.toast(s.lang.t('checkTerms'));
        return;
      }
    }
    const name = s.register ? s.fields.name!.trim() : email.split('@')[0]!;
    const reply = await s.api.account.requestLink(
      { email, name, nick: s.register ? s.fields.nick!.trim() : name },
      s.register,
    );
    if (reply === 'limited') this.go('D09');
    else if (s.screen === 'A04') this.toast(s.lang.t('check'));
    else this.go('A04');
  }
  private async verify(other: boolean) {
    const s = this.state;
    const email = (s.fields[other ? 'cross' : 'email'] ?? '').trim().toLowerCase();
    const input = find<HTMLInputElement>('[name="authLink"]');
    if (this.cloud && !input?.value.trim()) return this.issue('authLink', 'pasteLink');
    const result = await s.api.account.verify(email, input?.value);
    if (input) input.value = '';
    if (result === 'mismatch') {
      this.issue(other ? 'cross' : 'email', 'mismatch');
      return;
    }
    if (result === 'expired') {
      this.go('A05', 'reset');
      return;
    }
    s.level = result.level;
    s.fields.display = result.profile.nick;
    s.agreed = false;
    s.target.orderId = result.orders[0]?.id ?? '';
    if (this.cloud && !readerMode) {
      // A local StoreKit sequence is empty for an ordinary login.
      // Network settlement is attempted only for unfinished purchases.
      try { await this.cloud.recover(); }
      catch { this.home(); this.toast(s.lang.t('verifyLater')); return; }
    }
    this.go('D14', 'reset');
    await wait(380);
    this.home();
  }
  private async openStudy(id: Screen, acceptSharing = false, hosted = false) {
    const s = this.state;
    if (!s.user.signedIn) {
      this.go('A02', 'reset');
      return;
    }
    if (s.member.state !== 'active') {
      this.home();
      return;
    }
    if (s.studyPreview && !hosted && !acceptSharing) {
      s.studyActive = true;
      this.go(id);
      return;
    }
    if (!s.studyActive) {
      s.destination = id;
      if (this.cloud?.needsConsent && !acceptSharing) {
        this.confirmingStudy = true;
        this.go('D05');
        return;
      }
      if (s.screen !== 'L01')
        this.go('L01', dialogs(s.screen) || s.screen === 'L02' ? 'replace' : 'push');
      const gen = this.generation;
      const result = await (this.cloud
        ? this.cloud.ippo.open(id, acceptSharing, this.courseToLaunch)
        : s.api.ippo.open(id));
      if (gen !== this.generation) return;
      if (result.kind === 'hosted') {
        this.courseToLaunch=undefined;
        this.home();
        // The native viewer strips the local expiry fragment before opening IPPO.
        window.location.assign(result.href + '#' + result.until);
        return;
      }
      if (result.kind === 'reauth') {
        this.cloud?.clear();
        return this.go('S02', 'reset');
      }
      if (result.kind === 'conflict') return this.go('M09', 'reset');
      if (result.kind === 'expired') {
        this.go('L02', 'replace');
        return;
      }
      if (result.kind === 'denied') {
        this.go('S03', 'reset');
        return;
      }
      if (result.kind !== 'session') {
        this.go('D08', 'replace');
        return;
      }
      s.catalog = result.catalog;
      s.studyActive = true;
      const intro = s.user.intro;
      this.go(
        intro === 'share' ? 'D12' : intro === 'terms' ? 'D13' : intro === 'level' ? 'L04' : id,
        'replace',
      );
    } else this.go(id, id === 'L03' ? 'reset' : 'push');
  }
  private async orderAction(k: string) {
    const s = this.state,
      o = s.selected;
    if (this.cloud) {
      if (k === 'recheck') {
        await this.cloud.reload();
        return this.home();
      }
      if (k === 'create' && this.confirmingStudy && s.screen === 'D05' && s.member.state === 'active') {
        this.confirmingStudy = false;
        return this.openStudy(s.destination, true);
      }
      if (s.screen === 'D05') this.previous();
      return this.toast(s.lang.t('unavailable'));
    }
    if (k === 'create') {
      const result = await s.api.billing.create(s.offers[s.target.future ? 1 : 0]);
      this.go(mapOrder(result), 'reset', { orderId: result.id });
      return;
    }
    if (!o) {
      this.go('U04', 'reset');
      return;
    }
    const r = await (k === 'pay'
      ? s.api.billing.checkout(o.id)
      : k === 'cancelPayment'
        ? s.api.billing.cancel(o.id)
        : s.api.billing.recheck(o.id));
    if (k === 'recheck' && r.status === 'cancelled') {
      this.go('U02', 'reset');
      return;
    }
    if (r.status !== 'paid') {
      this.go(mapOrder(r), 'reset');
      return;
    }
    const id =
      r.stage === 'review'
        ? 'M09'
        : r.stage === 'syncing'
          ? s.screen === 'H05'
            ? 'P05'
            : 'H05'
          : r.renewal
            ? 'M12'
            : r.start > Date.now()
              ? 'M08'
              : 'M07';
    this.go(id, 'reset');
  }
  private async copy() {
    const s = this.state,
      id = s.selected?.id;
    if (!id) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(id);
      ok = true;
    } catch {
      const area = document.createElement('textarea');
      area.value = id;
      area.readOnly = true;
      area.style.cssText = 'position:fixed;top:0;opacity:0.01';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, id.length);
      try {
        ok = document.execCommand('copy');
      } catch {
      } finally {
        area.remove();
      }
    }
    if (!ok) {
      this.toast(s.lang.t('copiedHelp'));
      return;
    }
    this.go('D11');
    const gen = this.generation;
    window.setTimeout(() => {
      if (this.generation === gen && s.screen === 'D11') this.previous();
    }, 1800);
  }
  private async handle(k: string) {
    if (this.busy) return;
    if (readerMode && hiddenCommerce.test(k)) return;
    if (this.cloud && (k === 'inspect' || k.startsWith('preview-'))) return;
    if (k !== 'create') this.confirmingStudy = false;
    if (k === 'back') {
      this.back();
      return;
    }
    if (k === 'inspect') {
      this.showIndex();
      return;
    }
    if (k === 'exit-index') {
      this.hideIndex();
      return;
    }
    if (k.startsWith('preview-')) {
      const [, page, fault = ''] = k.split('-');
      this.startScenario(validTargets(page ?? ''), fault);
      return;
    }
    const s = this.state;
    if (s.user.signedIn && Date.now() >= s.user.sessionUntil) {
      this.guard();
      return;
    }
    if (s.screen === 'D11') this.previous();
    if (s.screen === 'D10' && k !== 'send') s.target.page = 'A02';
    this.busy = true;
    host.setAttribute('aria-busy', 'true');
    try {
      await this.dispatch(k);
    } catch (err) {
      if (this.cloud && err instanceof Error && err.message === 'REGISTER') {
        this.cloud.clear();
        if(readerMode){
          this.go('A02','reset');
          this.toast(missingAccount[s.lang.code.split('-')[0] || 'en'] ?? missingAccount.en!);
          return;
        }
        this.go('A03', 'reset');
        return;
      }
      if (this.cloud && err instanceof Error && err.message === 'LIMIT') {
        if (s.screen === 'L01') this.home();
        this.toast(s.lang.t('retrylater'));
        return;
      }
      if (this.cloud && err instanceof Error && err.message === 'AUTH') {
        this.cloud.clear();
        this.go('S02', 'reset');
        return;
      }
      if(this.cloud && err instanceof Error && ['storePay','storeUpdate','restoreStore'].includes(k)) {
        const message:Record<string,string>={PENDING:'awaitApple',CANCELLED:'cancelled',STORE:'storeError',
          TRANSACTION:'verifyLater',ALREADY:'alreadyBought',REVIEW:'storeReview',PERIOD:'checkMonth',
          REFUNDED:'refunded',UNAVAILABLE:'storeError'};
        if (err.message==='ALREADY' || err.message==='PERIOD') this.home();
        this.toast(s.lang.t(message[err.message]??'verifyLater'));
        return;
      }
      if (k==='closeAccount') return this.toast(s.lang.t('closeError'));
      if (protectedStudy(s.screen) || s.screen === 'L01') this.go('D08', 'replace');
      else this.toast(s.lang.t('retrylater'));
    } finally {
      this.busy = false;
      host.removeAttribute('aria-busy');
    }
  }
  private async dispatch(k: string) {
    const s = this.state,
      t = s.target,
      T = s.lang.t;
    const id = s.screen;
    const cloud=this.cloud;
    if(cloud && k==='withdrawStats' && (id==='L06' || id==='U12')) {
      if(!cloud.live.consent) return;
      try {
        await cloud.setDataConsent(false);
        cloud.live.status='ready';
        this.repaint();
        this.toast(T('statsStopped'));
      } catch(e) {
        if(e instanceof Error && e.message==='AUTH') throw e;
        this.toast(T('deny'));
      }
      return;
    }
    if(cloud && !s.studyPreview && (['liveCatalog','liveStats','liveRetry','allowStats'].includes(k) || /^node-\d+$/.test(k))){
      if(s.member.state!=='active') return this.home();
      const data=cloud.live;
      if(k==='allowStats' && (id!=='L06'||data.consent)) return;
      if(k==='liveRetry' && !['C01','C09','L06'].includes(id)) return;
      const courseId=k.startsWith('node-') ? Number(k.slice(5)) : undefined;
      if(courseId!==undefined && !data.courses.some(row=>row.id===courseId)) return;
      data.status='loading';
      if(k==='liveCatalog') this.go('C01');
      else if(k==='liveStats') this.go('L06');
      else if(courseId!==undefined) this.go('C09','push',{courseId});
      else this.repaint();
      try {
        if(k==='allowStats') await cloud.setDataConsent(true);
        if(s.screen==='L06') await cloud.loadResults();
        else if(s.screen==='C09'||s.screen==='C01')
          await cloud.directory(s.screen==='C09'?s.target.courseId:undefined);
        data.status='ready';
      } catch(e) {
        data.status='error';
        if(e instanceof Error && e.message==='AUTH') throw e;
        if(e instanceof Error && e.message==='DENIED'){
          cloud.user.blocked=true;
          return this.go('S03','reset');
        }
      }
      this.repaint();
      return;
    }
    if (this.cloud && k==='saveNick')
      return this.toast(T('unavailable'));
    if (k.startsWith('set-')) {
      const pref = k.slice(4);
      if (isPreference(pref)) s.lang.set(pref);
      this.previous();
      return;
    }
    switch (k) {
      case 'storePay': {
        if(!this.cloud || !['M03','M11'].includes(id)) return;
        const purchased=await this.cloud.billing.create(s.offers[t.future?1:0]);
        return this.go('U03','reset',{orderId:purchased.id});
      }
      case 'storeUpdate':
      case 'restoreStore': {
        if(!this.cloud || !s.user.signedIn) return;
        const explicit=k==='restoreStore';
        const changed=await this.cloud.recover(explicit);
        if(explicit || changed) {
          this.home();
          this.toast(T(s.user.orders.length?'restored':'noorder'));
        }
        return;
      }
      case 'home':
        return this.home();
      case 'membership':
        return this.membership();
      case 'retryHome':
        this.go('D14', 'reset');
        await wait(400);
        return this.home();
      case 'send':
        return this.link();
      case 'resend':
        return this.link(true);
      case 'verified':
        return this.verify(false);
      case 'verifyOther':
        return this.verify(true);
      case 'logout':
        await s.api.account.signOut();
        s.fields = s.connected ? { name: '', nick: '', email: '' } : { ...sample };
        s.studyActive = false;
        s.agreed = false;
        return this.go('A01', 'reset');
      case 'closeAccount':
        if (id !== 'D02') return;
        await s.api.account.requestClosure();
        if (this.cloud) {
          s.fields = { email:'', name:'', nick:'' };
          s.studyActive = s.agreed = s.register = false;
          s.target = initialTarget('A01');
          return this.go('D03', 'reset');
        }
        return this.go('D03', 'replace');
      case 'discard':
        s.fields.display = s.user.profile.nick;
        this.previous();
        return this.previous();
      case 'saveNick': {
        const value = s.fields.display?.trim();
        if (!value) return this.issue('display');
        await s.api.account.saveName(value);
        this.previous();
        return this.toast(T('saved'));
      }
      case 'create':
      case 'cancelPayment':
      case 'pay':
      case 'recheck':
        return this.orderAction(k);
      case 'nextOrder': {
        const order = s.user.orders.find((o) => o.start > Date.now() && o.status === 'paid');
        return this.go('U03', 'replace', { orderId: order?.id ?? '' });
      }
      case 'copy':
        return this.copy();
      case 'makeDraft':
        if (!s.fields.support?.trim()) return this.issue('support');
        return this.go('P06');
      case 'draft': {
        const subject = s.lang.appName + ' · ' + T('support') + ' ' + (s.selected?.id ?? '');
        location.href =
          'mailto:' + (s.connected ? supportEmail : '') + '?subject=' +
          encodeURIComponent(subject) +
          '&body=' +
          encodeURIComponent(s.fields.support ?? '');
        return;
      }
      case 'hostedStudy':
        this.courseToLaunch=undefined;
        s.studyActive=false;
        return this.openStudy('L05',false,true);
      case 'launchCourse':
        if(!this.cloud || id!=='C09'||!t.courseId||!this.cloud.live.details.has(t.courseId))return;
        this.courseToLaunch=t.courseId;
        s.studyActive=false;
        return this.openStudy('C09',false,true);
      case 'launch':
      case 'retryEntry':
        s.studyActive = false;
        return this.openStudy(s.destination,false,true);
      case 'acceptShare':
        await s.api.ippo.accept('share');
        return this.go('D13', 'replace');
      case 'acceptTerms':
        await s.api.ippo.accept('terms');
        return this.go('L04', 'replace');
      case 'levelDone':
        await s.api.ippo.chooseLevel(s.level);
        s.studyActive = true;
        return this.go(s.destination, 'replace');
      case 'denyConsent':
        s.studyActive = false;
        return this.home();
      case 'providerTerms':
        return this.go('P01');
      case 'playing':
        return this.play();
      case 'nextLesson':
        return this.go('C09', 'replace', { lesson: t.lesson + 1 });
      case 'complete': {
        const lesson = s.catalog.lessonList(t.topic)[t.lesson - 1];
        if (lesson && lesson.completeAllowed) {
          await s.api.ippo.complete(lesson);
          this.repaint();
          this.toast(T('finished'));
        }
        return;
      }
      case 'ask': {
        const body = s.fields.question?.trim();
        if (!body) return this.issue('question');
        await s.api.ippo.ask(t.kind, body, t.topic ? t.topic + '-' + t.lesson : '');
        s.fields.question = '';
        this.previous();
        return this.toast(T('results') + ' · ' + T('mock'));
      }
      case 'certificate':
        return this.toast(T('noFile'));
    }
    const [prefix, value = ''] = k.split('-');
    const n = Number(value);
    if (prefix === 'order') {
      const o = s.user.orders[n];
      if (o) this.go(mapOrder(o), 'push', { orderId: o.id, future: o.start > Date.now() });
      return;
    }
    if (prefix === 'course') return this.go('C08');
    if (prefix === 'topic') {
      const node = s.catalog.categories.find((c) => c.route === id)?.items[n];
      if (node) this.go('C11', 'push', { topic: node.title });
      return;
    }
    if (prefix === 'care') return this.go('C11', 'push', { topic: value });
    if (prefix === 'jlpt') return this.go('C11', 'push', { topic: 'JLPT N' + n });
    if (prefix === 'lesson') return this.go('C09', 'push', { lesson: n });
    if (prefix === 'train') return this.go('F03', 'push', { subject: value });
    if (prefix === 'word') return this.go('F06', 'push', { word: levels.find((l) => l === n) ?? 4 });
    if (prefix === 'question') return this.go('F12', 'push', { kind: value });
    if (prefix === 'episode') {
      this.stop();
      t.episode = n;
      s.position = 0;
      this.repaint();
      return;
    }
    if (prefix === 'guide') {
      t.topic = 'guide';
      this.repaint();
      return;
    }
    if (k.startsWith('lv')) {
      s.level = levels.find((l) => 'lv' + l === k) ?? 4;
      this.repaint();
      return;
    }
    if (!isScreen(k)) return;
    if (protectedStudy(k)) return this.openStudy(k);
    if (k === 'M01' || k === 'M02') return this.go(k, ['M01', 'M02'].includes(id) ? 'replace' : 'push');
    if (k === 'U01') return this.go('U01', 'reset');
    if (k === 'A02' && id === 'S02') return this.go('A02', 'reset');
    if (k === 'U12' && id === 'D03') return this.go('U12', 'reset');
    if (k === 'U03' && id === 'P05' && !s.selected) return this.go('U04');
    if (k === 'U02' && id === 'M05') return this.go('U02', 'reset');
    return this.go(k);
  }
  private startScenario(id: Screen, fault: string) {
    this.stop();
    clearTimeout(this.expiry);
    this.generation++;
    this.state = new AppState(id, new LocalServices(simulationKey, id, false, fault));
    this.draw();
  }
  private hideIndex() {
    find('.inspector')?.remove();
    const content = find('.screen');
    if (content) content.inert = false;
    this.focusBefore?.focus({ preventScroll: true });
  }
  private showIndex() {
    this.pause();
    this.focusBefore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const screen = find('.screen');
    if (screen) screen.inert = true;
    const scenarios = [
      ['A01', '注册与购买'],
      ['H01', '已开通'],
      ['M01-failed', '支付失败'],
      ['M01-delayed', '同步延迟'],
      ['M01-conflict', '账号冲突'],
      ['H01-ticket', '取票过期'],
      ['H01-error', '学习服务异常'],
    ];
    const btn = (id: string, title: string) => `<button data-go="preview-${id}">${esc(title)}</button>`;
    const grid = Object.entries(screens)
      .map(([id, title]) => btn(id, id + '  ' + title))
      .join('');
    host.insertAdjacentHTML(
      'beforeend',
      `<section class="inspector" role="dialog" aria-modal="true" aria-label="本机模拟" lang="zh-CN"><header><h2>本机模拟</h2><button data-go="exit-index" aria-label="关闭">${ic('x')}</button></header><p>仅用于测试。选择场景会重置当前模拟账号。不会发送验证邮件、扣费或提交学习记录。</p><div class="index-grid">${scenarios.map(([v, t]) => btn(v!, t!)).join('')}</div><h3>全部页面与弹窗</h3><div class="index-grid">${grid}</div></section>`,
    );
    find('button[data-go="exit-index"]')?.focus();
  }
}
new MobileApp();
