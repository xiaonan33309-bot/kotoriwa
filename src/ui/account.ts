import { readerMode } from '../reader';
import { ic } from '../graphics';
import { locales } from '../policies';
import { codes, names } from '../i18n';
import { escapeText as esc } from '../domain';
import type { UI } from './components';
export function auth(u: UI, id: string) {
  const { s, T, brand, head, act, actions, field, note, gap, panel, pair, outcome, code } = u;
  const large = `<div class="bigbrand">${brand}</div>`;
  switch (id) {
    case 'A01':
      return (
        `<div class="hello5"><h1>${T('welcome')}</h1><p>${T('intro')}</p></div>` +
        (readerMode ? actions(act('login','A02','primary','go')) : actions(act('signup', 'A03', 'primary', 'go'), act('login', 'A02', 'alt'))) +
        gap +
        (readerMode ? '' : note('signupnote')) +
        act('terms', 'P01', 'bare')
      );
    case 'A02':
    case 'D10':
      return (
        large +
        head('login', 'emailhint') +
        field('email', 'email', id === 'D10') +
        actions(act('send', 'send', 'primary', 'mail'), readerMode ? '' : act('signup', 'A03', 'bare')) +
        (s.connected ? '' : note('trial'))
      );
    case 'A03':
      return (
        large +
        head('signup', 'signupnote') +
        field('email') +
        field('name') +
        field('nick') +
        `<label class="check"><input name="agree" type="checkbox" ${s.agreed ? 'checked' : ''}><span>${T('agree').replace('{terms}', '<button type="button" data-go="P01">' + T('terms') + '</button>')}</span></label>` +
        actions(act('verify', 'send', 'primary', 'go')) +
        (s.connected ? '' : note('trial'))
      );
    case 'A04':
      return outcome(
        'check',
        s.connected ? 'pasteLink' : 'clickmail',
        [
          act('verificationText', 'verified', 'primary', 'go'),
          act('resend', 'resend', 'alt'),
          act('newmail', 'A02', 'bare'),
        ],
        '',
        'mail',
        panel(pair('sent', esc(s.fields.email))) +
          (s.connected
            ? '<label class="field">' +
              T('signInLink') +
              '<input name="authLink" type="password" autocomplete="off" maxlength="4096" spellcheck="false"></label>'
            : act('otherdevice', 'D06', 'bare')),
      );
    case 'A05':
      return (
        large +
        outcome(
          'badlink',
          'newlink',
          [act('resend', 'resend'), act('newmail', 'A02', 'bare')],
          'warn',
          'clock',
        )
      );
    case 'A06':
      return (
        head('lang', 'changehelp') +
        `<div class="languages">${(['auto', ...locales] as const).map((v) => `<button class="item ${s.lang.preference === v ? 'on' : ''}" aria-pressed="${s.lang.preference === v}" data-go="set-${v}"><b class="fill" lang="${v === 'auto' ? code : codes[v]}">${v === 'auto' ? T('auto') + ' · ' + names[s.lang.system] : names[v]}</b>${v === s.lang.preference ? ic('ok') : v !== 'auto' ? `<span class="mono">${v.toUpperCase()}</span>` : ic('lang')}</button>`).join('')}</div>`
      );
    default:
      throw Error('AUTH_VIEW');
  }
}
export function account(u: UI, id: string) {
  const {
    s,
    T,
    name,
    profile,
    avatar,
    mail,
    nick,
    active,
    head,
    act,
    actions,
    field,
    note,
    gap,
    panel,
    pair,
    outcome,
    copy,
    amount,
    period,
    date,
    item,
    msg,
    pill,
    recap,
  } = u;
  const selected = s.selected;
  switch (id) {
    case 'U01':
      return `<h1 class="my4">${T('me')}</h1><button class="myprofile" data-go="U07">${profile}${ic('right', 18)}</button>${readerMode ? '' : `<button class="myplan" data-go="membership">${ic('award', 24)}<div class="fill"><b>${T(active.state === 'active' ? 'memberBadge' : active.state)}</b>${active.state === 'active' ? '<small>' + T('until') + ' ' + date(active.until - 1) + '</small>' : ''}</div>${ic('right', 17)}</button>`}<div class="accountRows">${item('lang', 'A06', 'lang', '', name)}${readerMode?'':item('orders', 'U02', 'order')}${item('help', 'U10', 'ask')}${item('privacy', 'U12', 'shield')}</div>${act('logout', 'D01', 'bare red')}`;
    case 'U02':
      return (
        head('orders') +
        s.user.orders
          .map((o, i) => {
            const status = {
              checkout: 'payment',
              pending: 'checking',
              refunding: 'refund',
              failed: 'fail',
              paid: 'paid',
              refunded: 'refunded',
              cancelled: 'cancelled',
            }[o.status];
            return (
              `<div class="between">${pill(status, o.status === 'paid' ? 'ok' : 'dim')}<b class="num">${amount(o.yen)}</b></div>` +
              item('standard', 'order-' + i, 'order', period(o), '', i) +
              gap
            );
          })
          .join('') +
        actions(act('contact', 'U11', 'bare'))
      );
    case 'U03':
      if (!selected) return account(u, 'U04');
      return (
        head('order') +
        pill('paid') +
        recap(selected, true) +
        panel(
          copy(),
          pair(
            'status',
            selected.stage === 'review'
              ? 'review'
              : selected.stage === 'syncing'
                ? 'pending'
                : selected.end <= Date.now()
                  ? 'expired'
                  : selected.start > Date.now()
                    ? 'scheduled'
                    : 'active',
          ),
        ) +
        (s.connected ? act(active.state === 'active' ? 'start' : 'return','home','primary','go') : '') +
        act('copy', 'copy', 'alt', 'copy') +
        item('refundrequest', 'P03', 'info') +
        item('contact', 'U11', 'ask', '', '', 3)
      );
    case 'U04':
      return outcome(
        'noorder',
        'intro',
        [act('join', 'membership'), act('return', 'home', 'bare')],
        '',
        'order',
      );
    case 'U05':
    case 'U06':
      return outcome(
        id === 'U05' ? 'refund' : 'refunded',
        id === 'U05' ? 'refundnote' : 'refundhelp',
        [act('orders', 'U02'), act('contact', 'U11', 'bare')],
        id === 'U05' ? 'warn' : 'ok',
        id === 'U05' ? 'clock' : 'ok',
        panel(copy(), pair('payMethod',s.connected ? 'App Store' : 'Square'), pair('paidAmount', amount(selected?.yen ?? 0))),
      );
    case 'U07':
      return (
        head('profile') +
        avatar +
        panel(
          pair('name', esc(s.user.profile.name)),
          s.connected ? pair('nick', nick) : item('nick', 'U08', '', '', nick),
          item('email', 'U09', '', mail, 'change'),
        ) +
        note('mailhelp')
      );
    case 'U08':
      return (
        head('nick') +
        field('nick', 'display') +
        note('settingsName') +
        actions(act('save', 'saveNick'), act('cancel', 'back', 'bare'))
      );
    case 'U09':
      return (
        head('change') +
        panel(pair('email', mail)) +
        note('mailhelp') +
        actions(act('contact', 'U11'), act('cancel', 'back', 'bare'))
      );
    case 'U10':
      return (
        head('help') +
        (readerMode ? item('contact','U11','mail') : item('support', 'U11', 'card', 'orders')) +
        item('problem', 'L02', 'link', '', '', 1) +
        item('ask', 'F11', 'ask', 'IPPO', '', 3) +
        (readerMode?'':item('returns', 'P03', 'info', '', '', 2)) +
        item('guide', 'F10', 'book', 'IPPO') +
        gap +
        note('content')
      );
    case 'U11':
      return (
        head('contact', 'support') +
        panel(readerMode?'':copy(), pair('email', mail)) +
        msg('support') +
        note('nosensitive', true) +
        actions(act('writeEmail', 'makeDraft'))
      );
    case 'U12':
      return (
        head('privacy') +
        note('share') +
          (s.live?.consent ? item('statsOff','withdrawStats','shield') : '') +
        item('session', 'S01', 'clock', '', '', 1) +
        item('terms', 'P01', 'shield') +
        (readerMode?'':item('sales', 'P02', 'order', '', '', 3)) +
        item('change', 'U09', 'mail', '', '', 2) +
        actions(act('logout', 'D01', 'alt'), act('delete', s.user.closure ? 'D03' : 'D02', 'bare red'))
      );
    default:
      throw Error('USER_VIEW');
  }
}
