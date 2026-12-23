import { readerMode } from '../reader';
import type { UI } from './components';
import { ic } from '../graphics';
import { hub } from './study';
import { appleEnabled } from '../apple';
import { privacyText } from './privacy';
import { operator, supportEmail } from '../notices/index';

export function home(u: UI, id: string) {
  const { ticket, gap, note, act, head, actions, outcome, panel, pair, copy, pill } = u;
  switch (id) {
    case 'H01':
      if(u.s.studyPreview) return actions(act('enter','hostedStudy','primary','go')) +
        gap + note('simulation') + hub(u,true);
      if (u.s.connected) return (
        head('materials5', 'content') +
        actions(act('openLearning','hostedStudy','primary','go')) + gap +
        u.item('shortcourse','liveCatalog','book')+u.item('stats','liveStats','clock','','',1)+ gap +
        ticket() + (readerMode ? '' : itemForMember(u))
      );
      return hub(u, true);
    case 'H02':
      if(readerMode) return head('welcome') + pill('free','dim') + gap + actions(act('recheck','recheck','primary','retry'),act('contact','U11','bare'));
      return (
        head('welcome', 'intro') +
        pill('free', 'dim') +
        actions(act('join', 'M01', 'primary', 'go')) +
        note('signupnote')
      );
    case 'H03':
      if(readerMode) return ticket('expired') + act('recheck','recheck','primary','retry');
      return ticket('expired') + act('renew', 'M01', 'primary', 'go') + gap + note('kept');
    case 'H04':
      if(readerMode) return ticket('scheduled') + act('recheck','recheck','alt','retry');
      return ticket('scheduled') + (readerMode?'':act('order', 'U03', 'alt', 'right')) + gap + note('noauto');
    case 'H05':
      return outcome(
        'pending',
        'wait',
        [
          act('recheck', 'recheck', 'primary', 'retry'),
          (readerMode?'':act('order', 'U03', 'alt')),
          act('contact', 'U11', 'bare'),
        ],
        'warn',
        'clock',
        panel(pair('payment', 'paid'), copy()),
      );
    case 'H06':
      return outcome(
        'offline',
        'online',
        [act('retry', 'retryHome', 'primary', 'retry'), act('help', 'U10', 'bare')],
        'warn',
        'warn',
      );
    default:
      throw Error('HOME_VIEW');
  }
}
function itemForMember({ item }:UI) {
  return item('yourPlan','M10','card') + item('orders','U02','order') + item('help','U10','ask');
}
function plans(u: UI) {
  const { s, choice, fmt, T, act, amount, date, period } = u;
  const future = s.target.future;
  const tier = (b: boolean) => {
    const offer = s.offers[b ? 1 : 0];
    return `<button role="radio" aria-checked="${future === b}" class="tier ${future === b ? 'chosen' : ''}" data-go="${b ? 'M02' : 'M01'}"><div class="tierline"><span class="circle">${future === b ? ic('ok', 15) : ''}</span><b>${T(b ? 'future' : 'now')}</b><span class="price4">${amount(offer.yen)}</span></div><div class="dates">${period(offer)}<span>JST</span></div></button>`;
  };
  const total = choice.daysInMonth,
    start = total - choice.days;
  const quantity = T(choice.days === 1 ? 'dayOne' : 'dayCount').replace('{n}', fmt(choice.days));
  return `<section class="plans4"><div><h1>${T('pickPlan')}</h1><p class="promise4">${ic('shield', 17)}${T('noauto')}</p></div><div class="window4 ${future ? 'next' : 'now'}" aria-live="polite"><div class="between"><b>${date(choice.start, true)}</b><span>${quantity}</span></div><div class="daymarks" style="grid-template-columns:repeat(${total},1fr)" aria-hidden="true">${Array.from({ length: total }, (_, i) => '<i class="' + (i >= start ? 'live' : '') + '"></i>').join('')}</div><div class="between num"><small>${fmt(1)}</small><small>${fmt(future ? Math.ceil(total / 2) : start + 1)}</small><small>${fmt(total)}</small></div></div><div role="radiogroup" aria-label="${T('choose')}" class="tiers">${tier(false)}${tier(true)}</div><div class="planconfirm">${act(T('confirmorder') + '　' + amount(choice.yen), 'M03', 'primary', 'go')}${s.connected && appleEnabled() ? act('restore', 'restoreStore','bare') : ''}${act('sales', 'P02', 'bare', 'right')}</div></section>`;
}
export function purchase(u: UI, id: string) {
  const {
    s,
    choice,
    T,
    act,
    amount,
    date,
    period,
    copy,
    actions,
    outcome,
    item,
    pair,
    note,
    ticket,
    recap,
    panel,
    head,
  } = u;
  const o = s.selected ?? choice,
    price = amount(o.yen);
  switch (id) {
    case 'M01':
    case 'M02':
      return plans(u);
    case 'M03':
    case 'M11':
      if(s.connected) return head('confirmorder','noauto') + recap(choice) +
        item('terms','P01') + item('sales','P02') +
        (appleEnabled()?actions(act('buyApple','storePay','primary'),act('restore','restoreStore','bare')):note('storeError'));
      return (
        head(id === 'M11' ? 'renew' : 'confirmorder', 'noauto') +
        recap(choice) +
        note(id === 'M11' ? 'kept' : 'share') +
        item('sales', 'P02') +
        actions(act('pay', id === 'M11' ? 'create' : 'D05', 'primary', 'link')) +
        `<p class="small center">${T('paytext')}</p>`
      );
    case 'M04':
      return (
        head('payment', 'paytext') +
        `<div class="channel"><div class="label">Square　/　${T('demo')}</div><h2>${T('passname')}</h2><div class="gap"></div><h1 class="num">${price}</h1></div>` +
        panel(pair('currencycard', '••••　••••　••••　0012'), pair('merchant', T('demo'))) +
        actions(act('confirmPay', 'pay', 'primary', 'link'), act('cancel', 'D04', 'bare')) +
        note('demoOnly')
      );
    case 'M05':
      return outcome(
        'checking',
        'wait',
        [act('recheck', 'recheck', 'primary', 'retry'), act('orders', 'U02', 'alt')],
        '',
        'clock',
        panel(copy(), pair('total', price)),
      );
    case 'M06':
      return outcome(
        'fail',
        'failedHelp',
        [
          act('retry', u.active.state === 'active' ? 'M11' : s.target.future ? 'M02' : 'M01'),
          act('contact', 'U11', 'bare'),
        ],
        'bad',
        'x',
        panel(copy(), pair('payment', 'fail')),
      );
    case 'M07':
      return outcome(
        'success',
        'content',
        [act('start', 'L05', 'primary', 'go'), (readerMode?'':act('order', 'U03', 'bare'))],
        'ok',
        'ok',
        panel(pair('period', period(o)), pair('payment', 'paid')),
      );
    case 'M08':
      return outcome(
        'reserved',
        'noauto',
        [act('return', 'home'), (readerMode?'':act('order', 'U03', 'bare'))],
        'ok',
        'clock',
        panel(pair('from', date(o.start)), pair('until', date(o.end - 1))),
      );
    case 'M09':
      return outcome(
        'conflict',
        'wait',
        [act('contact', 'U11'), (readerMode?'':act('order', 'U03', 'alt'))],
        'warn',
        'shield',
        panel(pair('payment', 'paid'), pair('status', 'review'), copy()),
      );
    case 'M10':
      return (
        head('yourPlan') +
        ticket() +
        note('noauto') +
        actions(
          act('renew', u.active.next ? 'D15' : 'M11', 'primary', 'go'),
          act('orders', 'U02', 'alt'),
          s.connected && appleEnabled() ? act('restore','restoreStore','bare') : '',
        ) +
        item('returns', 'P03', 'info')
      );
    case 'M12':
      return outcome(
        'renewed',
        'nobill',
        [act('start', 'L05', 'primary', 'go'), act('orders', 'U02', 'bare')],
        'ok',
        'ok',
        panel(pair('until', date(o.end - 1))),
      );
    default:
      throw Error('BILLING_VIEW');
  }
}
export function policies(u: UI, id: string) {
  const {
    s,
    head,
    T,
    date,
    act,
    actions,
    note,
    choice,
    panel,
    pair,
    period,
    amount,
    item,
    copy,
    outcome,
    avatar,
    active,
    time,
  } = u;
  switch (id) {
    case 'P01':
      if(readerMode) return head('terms') + note('content') + privacyText(s.lang.current,true) + actions(act('back','back','alt'));
      return (
        head('terms', s.connected ? '' : T('preview') + ' · v1.0') +
        note('signupnote') +
        (s.connected ? `<article class="policy-copy"><h2>${T('member')} · ${amount(1000)}</h2>
          <p>${T('noauto')}</p><p>${T('share')} ${T('content')}</p>
          ${appleEnabled()?'<p>'+T('refundApple')+'</p>':''}</article>` : '') +
        privacyText(s.lang.current, s.connected) +
        actions(act('back', 'back', 'alt'))
      );
    case 'P02':
      return (
        head('sales', s.connected ? 'JST' : T('preview') + ' · JST') +
        panel(
          pair('merchant', s.connected ? 'MBTIX株式会社' : s.lang.appName + ' · ' + T('demo')),
          pair('payMethod', s.connected ? appleEnabled() ? 'App Store' : '—' : 'Square'),
          pair('total', amount(choice.yen)),
          pair('period', period(choice)),
        ) +
        (s.connected ? `<div class="policy-copy"><p>${operator(s.lang.current)[1]}</p><a href="mailto:${supportEmail}?subject=Kotoriwa">${supportEmail}</a></div>` : '') +
        note('noauto') +
        item('returns', 'P03', 'order') +
        item('contact', 'U11', 'ask', '', '', 3) +
        act('back', 'back', 'alt')
      );
    case 'P03':
      if(s.connected) return head('returns') + note(appleEnabled()?'refundApple':'support') +
        actions(act('contact','U11','alt'),act('back','back','bare'));
      return (
        head('returns', 'preview') +
        `<div class="piece"><h3>${T('refund')}</h3><p class="sub">${T('refundnote')}</p></div><div class="piece"><h3>${T('refunded')}</h3><p class="sub">${T('refundhelp')}</p></div>` +
        actions(act('refundrequest', 'U11'), act('orders', 'U02', 'alt'))
      );
    case 'P04':
      return outcome(
        'cancelled',
        'exitHelp',
        [act('checkPay', 'recheck'), act('return', 'home', 'bare')],
        'warn',
        'x',
        readerMode ? '' : panel(copy()),
      );
    case 'P05':
      return outcome(
        'supportwait',
        'reviewnote',
        [(readerMode?'':act('order', 'U03', 'alt')), act('contact', 'U11', 'bare')],
        'warn',
        'clock',
        panel(copy(), pair('record', 'S-0026')),
      );
    case 'P06':
      return outcome(
        'draft',
        'draftnote',
        [act('openmail', 'draft', 'primary', 'mail'), act('return', 'home', 'bare')],
        '',
        'mail',
        panel(copy()),
      );
    case 'S01':
      return (
        head('session') +
        avatar +
        panel(
          pair('memberInfo', active.state),
          pair('until', active.until ? date(active.until - 1) : '—'),
          pair('remember', date(s.user.sessionUntil) + ' ' + time(s.user.sessionUntil) + ' JST'),
        ) +
        note('logouthelp') +
        actions(act('logout', 'D01', 'alt'))
      );
    case 'S02':
      return outcome(
        'relogin',
        'verifyagain',
        [act('login', 'A02', 'primary', 'mail')],
        'warn',
        'clock',
      );
    case 'S03':
      return outcome(
        'paused',
        'prompt',
        [(readerMode?'':act('order', 'U03')), act('contact', 'U11', 'alt')],
        'warn',
        'shield',
      );
    default:
      throw Error('POLICY_VIEW');
  }
}
