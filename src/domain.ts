import type { Offer, Learner, Membership, Order, MemberStatus } from './contracts';
import type { Screen } from './screens';
export const DAY = 86_400_000;
export const JST = 9 * 3_600_000;
// A partial calendar month costs the same as a full month.
const MONTHLY_PRICE_JPY = 2_000;
export const midnight = (now: number) => Math.floor((now + JST) / DAY) * DAY - JST;
export function periodAt(now: number, offset = 0) {
  const local = new Date(now + JST);
  const year = local.getUTCFullYear(),
    month = local.getUTCMonth() + offset;
  const start = Date.UTC(year, month, 1) - JST,
    end = Date.UTC(year, month + 1, 1) - JST;
  return { start, end, period: new Date(start + JST).toISOString().slice(0, 7) };
}
export function mockOffer(now: number, offset: number): Offer {
  const m = periodAt(now, offset),
    start = offset === 0 ? midnight(now) : m.start;
  return {
    ...m,
    start,
    days: (m.end - start) / DAY,
    daysInMonth: (m.end - m.start) / DAY,
    yen: MONTHLY_PRICE_JPY,
  };
}
const holder = (o: Order) => o.status === 'paid' || o.status === 'refunding';
export function membership(user: Learner, now = Date.now()): Membership {
  const paid = user.orders
    .filter(holder)
    .filter((o) => o.stage !== 'revoked')
    .sort((a, b) => a.start - b.start);
  const current = paid.find((o) => o.start <= now && now < o.end);
  const later = paid.find((o) => o.start > now);
  const old = paid.filter((o) => o.end <= now).at(-1);
  let until = current?.end ?? 0;
  if (current)
    for (const o of paid) if (o.start <= until && o.end > until && o.stage === 'enabled') until = o.end;
  const state: MemberStatus = user.blocked
    ? 'paused'
    : current
      ? current.stage === 'enabled'
        ? 'active'
        : current.stage === 'review'
          ? 'conflict'
          : 'pending'
      : later
        ? 'scheduled'
        : old
          ? 'expired'
          : 'free';
  return {
    state,
    from: current?.start ?? later?.start ?? old?.start ?? 0,
    until: until || later?.end || old?.end || 0,
    next: paid.some((o) => o.period === periodAt(now, 1).period),
  };
}
// Local display deadline for the simulator. Only a verified server response may authorize a real launch.
export function refreshDeadline(u: Learner, now = Date.now()) {
  if (now >= u.sessionUntil || !u.signedIn) return;
  const m = membership(u, now);
  const paid = m.from <= now && now < m.until;
  u.sessionUntil = Math.min(u.authTime + 30 * DAY, paid ? m.until : midnight(u.authTime) + DAY);
}
export const protectedStudy = (id: string) => /^(L0[3-6]|[CF]\d{2}|D1[23])$/.test(id);
// Run on every draw, including back navigation and dialog restoration. The
// connected app never renders preview lessons, order success or checkout pages.
export function connectedScreen(id: Screen, user: Learner, now = Date.now(), previewStudy=false, live=false): Screen {
  if (id === 'D03' && !user.signedIn && user.closure) return id;
  if (/^(A0[1-6]|D06|D09|D10|P0[1-3]|S02)$/.test(id)) return id;
  if (!user.signedIn) return 'A01';
  if (user.sessionUntil <= now) return 'S02';
  const state = membership(user, now).state;
  const home = homeFor[state];
  if (live && !previewStudy && state==='active' && ['C01','C09','L06'].includes(id)) return id;
  if (previewStudy && state==='active' && /^(L0[356]|[CF]\d{2})$/.test(id)) return id;
  if (protectedStudy(id) || /^(M0[4-7]|M12|D04)$/.test(id)) return home;
  if (id==='M11' && state!=='active') return home;
  if (id==='D15' && !membership(user, now).next) return home;
  if (/^(H01|L01|L02|D05|D08|M10)$/.test(id) && state !== 'active') return home;
  return id;
}
export const homeFor = {
  active: 'H01',
  free: 'H02',
  expired: 'H03',
  scheduled: 'H04',
  pending: 'H05',
  conflict: 'M09',
  paused: 'S03',
} as const;
export const backgrounds = {
  D01: 'U12',
  D02: 'U12',
  D03: 'U12',
  D04: 'M04',
  D05: 'M03',
  D06: 'A04',
  D07: 'U08',
  D08: 'H01',
  D09: 'A04',
  D10: 'A02',
  D11: 'U03',
  D12: 'L04',
  D13: 'L04',
  D14: 'H01',
  D15: 'M10',
} as const;
export const wait = (ms = 120) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export function escapeText(value: unknown) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
export function readLocal<T>(k: string, fallback: T): T {
  try {
    let t = sessionStorage.getItem(k);
    return t ? (JSON.parse(t) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function saveLocal(k: string, data: unknown) {
  try {
    sessionStorage.setItem(k, JSON.stringify(data));
  } catch {}
}
