import { appleEnabled } from '../apple';
import { ic, brandLogo, art } from '../graphics';
import type { ViewState } from '../state';
import { escapeText as esc, membership } from '../domain';
import { names, codes } from '../i18n';
import type { Offer } from '../contracts';
export function components(s: ViewState) {
  const { t: T, number: fmt, amount, date, time } = s.lang,
    lang = s.lang.current,
    name = names[lang];
  const gap = '<div class="gap"></div>',
    dot = ' · ',
    brand = `<div class="brand">${brandLogo(s.lang.appName)}</div>`;
  const p = s.user.profile,
    mail = esc(p.email),
    nick = esc(p.nick),
    first = esc(Array.from(p.nick)[0] ?? '');
  const active = membership(s.user),
    profile = `<div class="seed">${first}</div><div class="fill"><h2>${nick}</h2><span>${mail}</span></div>`;
  const avatar = `<div class="row">${profile}</div>`;
  const num = esc(s.selected?.id ?? '—');
  const choice = s.offers[s.target.future ? 1 : 0];
  const period = (o: Offer) => date(o.start) + ' – ' + date(o.end - 1);
  const label = (n: number) => T('lessonNumber').replace('{n}', fmt(n, 2));
  const count = (n: number) => T(n === 1 ? 'lessonOne' : 'lessonCount').replace('{n}', fmt(n));
  const act = (k: string, id: string, cls = 'primary', ico = '') =>
    `<button type="button" class="${cls}" data-go="${esc(id)}">${T(k)}${ico ? ic(ico, 19) : ''}</button>`;
  const actions = (...a: string[]) => `<div class="actions v">${a.join('')}</div>`;
  const head = (k: string, sub = '') =>
    `<div class="head"><h1>${T(k)}</h1>${sub ? `<p class="sub">${T(sub)}</p>` : ''}</div>`;
  const pill = (k: string, style = 'ok') => `<span class="pill ${style}">${T(k)}</span>`;
  const note = (k: string, w = false) =>
    `<div class="note ${w ? 'warn' : ''}">${ic(w ? 'warn' : 'info', 18)}<span>${T(k)}</span></div>`;
  const stamp = (a: string, i = 0) => `<span class="stamp s${(i % 4) + 1}">${ic(a, 20)}</span>`;
  const panel = (...a: string[]) => `<div class="panel">${a.join('')}</div>`;
  const pair = (a: string, b: string) => `<div class="pair"><span>${T(a)}</span><b>${T(b)}</b></div>`;
  const item = (k: string, id: string, ico = '', sub = '', v = '', i = 0) =>
    `<button data-go="${esc(id)}" class="item">${ico ? stamp(ico, i) : ''}<span class="fill"><b>${T(k)}</b>${sub ? `<small>${T(sub)}</small>` : ''}</span>${v ? `<span class="side">${T(v)}</span>` : ''}${ic('right', 17)}</button>`;
  const field = (k: string, key = k, invalid = false) =>
    `<label class="field">${T(k)}<input name="${key}" autocomplete="off" autocapitalize="${k === 'email' ? 'none' : 'words'}" type="${k === 'email' ? 'email' : 'text'}" value="${esc(s.fields[key] ?? '')}" maxlength="${k === 'email' ? 254 : 50}" class="${invalid ? 'err' : ''}" ${invalid ? 'aria-invalid="true"' : ''}>${invalid ? `<span role="alert" class="error">${T('badinput')}</span>` : ''}</label>`;
  const msg = (key: string, k = 'message') =>
    `<label class="field">${T(k)}<textarea name="${key}" maxlength="500">${esc(s.fields[key] ?? '')}</textarea></label>`;
  const outcome = (k: string, sub: string, a: string[], b = 'ok', i = 'ok', extra = '') =>
    `<div class="outcome center"><div class="seal ${b}">${ic(i, 35)}</div><h1>${T(k)}</h1><p class="sub">${T(sub)}</p></div>${extra}${actions(...a)}`;
  const copy = () => pair('number', num);
  const ticket = (state = 'active') =>
    `<section class="pass4"><div class="between"><h2>${T('standard')}</h2>${pill(state, state === 'active' ? 'ok' : state === 'expired' ? 'dim' : 'warn')}</div><p>${T(state === 'scheduled' ? 'from' : 'until')} · JST</p><b class="untilDate">${active.until ? date(state === 'scheduled' ? active.from : active.until - 1) : '—'}</b></section>`;
  const recap = (o: Offer, paid = false) =>
    `<div class="panel receipt">${pair('member', 'standard')}${pair(T('period') + ' · JST', period(o)).replace('class="pair"', 'class="pair when"')}${pair('payMethod',s.connected ? appleEnabled() ? 'App Store' : '—' : 'Square')}<div class="total">${pair(paid ? 'paidAmount' : 'total', amount(o.yen))}</div></div>`;
  const glyph = (k: string) => `<i class="glyph6" aria-hidden="true">${art[k] ?? ''}</i>`;
  const arrow = () => `<span class="direct6">${ic('go', 21)}</span>`;
  return {
    s,
    T,
    fmt,
    amount,
    date,
    time,
    lang,
    name,
    brand,
    gap,
    dot,
    mail,
    nick,
    profile,
    avatar,
    active,
    num,
    choice,
    period,
    label,
    count,
    act,
    actions,
    head,
    pill,
    note,
    stamp,
    panel,
    pair,
    item,
    field,
    msg,
    outcome,
    copy,
    ticket,
    recap,
    glyph,
    arrow,
    code: codes[lang],
  };
}
export type UI = ReturnType<typeof components>;
