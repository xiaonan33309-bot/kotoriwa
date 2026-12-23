import { readerMode } from '../reader';
import { ic } from '../graphics';
import type { ViewState } from '../state';
import { components, type UI } from './components';
import { auth, account } from './account';
import { home, purchase, policies } from './shop';
import { learning, courses, toolsView } from './study';
import { protectedStudy } from '../domain';
import { directory } from './directory';

function overlay(u: UI, id: string) {
  const { T, act, actions, note, pair, field, stamp, item, s, date } = u;
  if (id === 'D11') return `<div role="status" class="toast">${ic('ok')}${T('copied')}</div>`;
  if (['D10', 'D14'].includes(id)) return '';
  type Sheet = [string, string, string, string, string, string, string, string?];
  const definitions: Record<string, Sheet> = {
    D01: ['logout', 'logouthelp', 'logout', 'logout', 'cancel', 'back', 'me'],
    D02: [
      'askDelete',
      s.connected ? 'closeImpact' : 'lost',
      'deleteAction',
      'closeAccount',
      'cancel',
      'back',
      'warn',
      note(s.connected ? 'freshAuth' : 'reviewnote'),
    ],
    D03: [
      'requested',
      s.connected ? (s.user.closurePending ? 'closePending' : 'closeDone') : 'reviewnote',
      'done',
      s.connected ? 'A01' : 'U12',
      '',
      '',
      'ok',
      pair('record', s.connected ? s.user.closure.slice(0, 8) : s.user.closure || '—'),
    ],
    D04: ['leave', 'exitHelp', 'continuepay', 'back', 'closePay', 'cancelPayment', 'card'],
    D05: ['shareTitle', 'share', 'agreeip', 'create', 'cancel', 'back', 'shield', note('termsinfo')],
    D06: [
      'otherdevice',
      'sameemail',
      'verify',
      'verifyOther',
      'cancel',
      'back',
      'mail',
      field('email', 'cross'),
    ],
    D07: ['discard', '', 'discardAction', 'discard', 'keepEditing', 'back', 'pencil'],
    D08: ['deny', 'again', 'retry', 'retryEntry', 'help', 'U10', 'warn'],
    D09: ['retrylater', 'emailhint', 'done', 'back', '', '', 'clock'],
    D12: [
      'IPPO',
      'sharing',
      'agreeip',
      'acceptShare',
      'cancel',
      'denyConsent',
      'shield',
      note('termsinfo', true),
    ],
    D13: [
      'terms',
      'ippoTerms',
      'agreeip',
      'acceptTerms',
      'cancel',
      'denyConsent',
      'book',
      item('terms', 'providerTerms', 'order', 'IPPO'),
    ],
    D15: [
      'nextPaid',
      'nobill',
      'order',
      'nextOrder',
      'done',
      'back',
      'ok',
      pair('until', date(s.offers[1].end - 1)),
    ],
  };
  const d = definitions[id];
  if (!d) return '';
  const [ti, desc, ok, tar, no, close, ico, content] = d;
  const danger = ['D01', 'D02', 'D07'].includes(id);
  return `<div class="veil"><div class="dialog" aria-modal="true" role="dialog" aria-labelledby="title">${stamp(ico, danger || id === 'D08' ? 1 : 0)}<h2 id="title">${T(ti)}</h2>${desc ? '<p class="sub">' + T(desc) + '</p>' : ''}${content ?? ''}${actions(act(ok, tar, danger ? 'primary danger' : 'primary'), no ? act(no, close, 'bare') : '')}</div></div>`;
}
const sections: Record<string, (u: UI, id: string) => string> = {
  A: auth,
  H: home,
  U: account,
  M: purchase,
  L: learning,
  C: courses,
  F: toolsView,
  P: policies,
  S: policies,
};
export function renderPage(s: ViewState) {
  const u = components(s);
  const { T, brand, act, name, code } = u;
  const base = s.connected && s.screen === 'D03' ? 'A01' : s.origin,
    id = s.screen,
    tab = base.charAt(0);
  const root = tab === 'H' || ['A01', 'M01', 'M02', 'M10', 'U01'].includes(base);
  const live = s.live && !s.studyPreview && ['C01','C09','L06'].includes(base);
  const external = protectedStudy(base) && !live;
  const cap = external
    ? `<button class="vendor" data-go="L03">IPPO ${ic('down', 14)}</button>`
    : base === 'M04'
      ? '<span class="vendor">Square</span>'
      : base === 'A06'
        ? act('done', 'back', 'cap')
        : `<button class="cap" aria-label="${T('lang')} ${name}" data-go="A06">${ic('globe', 18)}${name}${ic('down', 14)}</button>`;
  const nav =
    root && tab !== 'A'
      ? `<nav class="nav" ${readerMode?'style="grid-template-columns:repeat(2,1fr)"':''}>${(
          [
            ['front5', 'home', 'H'],
            ['member6', 'membership', 'M'],
            ['me', 'U01', 'U'],
          ] as const
        )
          .filter(([, , section]) => !readerMode || section !== 'M')
          .map(
            ([k, key, section]) =>
              `<button aria-current="${tab === section ? 'page' : 'false'}" class="tab ${tab === section ? 'on' : ''}" data-go="${key}">${ic(section === 'H' ? 'home' : section === 'U' ? 'me' : 'card', 22)}${T(k)}</button>`,
          )
          .join('')}</nav>`
      : '';
  const content =
    id === 'D14'
      ? `<div class="wait5" style="height:168px;background:var(--soft)"></div><div class="piece" style="height:170px"></div><div role="status" class="mid">${ic('retry')} ${T('entering')}</div>`
      : live ? directory(u,base) : sections[tab]!(u, id === 'D10' ? id : base);
  const dialog = overlay(u, id);
  const inert = dialog.includes('role="dialog"') ? ' inert' : '';
  const start = root
    ? s.connected
      ? brand
      : `<button aria-label="${s.lang.appName}" data-go="inspect">${brand}</button>`
    : `<button class="back" aria-label="${T('back')}" data-go="back">${ic('left')}</button>`;
  const badge = s.connected
    ? (s.studyPreview && (external || base==='H01') ? '<span class="sim">'+T('mock')+'</span>' : '')
    : `<button class="sim" data-go="inspect">${T('mock')}</button>`;
  return `<div lang="${code}" data-p="${id}" class="screen ${external ? 'ippo' : ''}"><div class="appbar topbar"${inert}>${start}${badge}${cap}</div><main class="view"${inert}>${content}</main>${nav.replace('<nav', '<nav' + inert)}${dialog}</div>`;
}
