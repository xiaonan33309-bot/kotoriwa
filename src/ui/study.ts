import { levels, type Lesson } from '../contracts';
import { ic } from '../graphics';
import { escapeText as esc } from '../domain';
import type { UI } from './components';
const shortcuts = [
  ['shortcourse', 'C01', 'book'],
  ['tests5', 'F01', 'test'],
  ['shorttrain', 'F04', 'pencil'],
  ['shortword', 'F05', 'words'],
  ['radio', 'F07', 'radio'],
  ['cert', 'F08', 'cert'],
  ['guide', 'F10', 'guide'],
  ['ask', 'F11', 'ask'],
] as const;
function hero(u: UI) {
  const { T, s, fmt } = u;
  function amount(label: string, value: number) {
    const v = fmt(value),
      i = label.indexOf(v);
    const part = (text: string) => (text ? '<span>' + text + '</span>' : '');
    return `<div class="amount6" aria-label="${label}">${i < 0 ? label : part(label.slice(0, i).trim()) + '<b>' + v + '</b>' + part(label.slice(i + v.length).trim())}</div>`;
  }
  return `<button class="day6" data-go="L05"><div class="dayTop6"><span>JLPT N${s.level}</span>${ic('go', 24)}</div><strong>${T('daily')}</strong><div class="dayNum6">${amount(T('day1'), 1)}${amount(T('day5'), 5)}</div></button>`;
}
export function hub(u: UI, home = false) {
  const { T, head, glyph } = u;
  const nav = shortcuts.map(
    ([title, route, icon], i) =>
      `<button data-go="${route}" class="line5 n${i + 1}">${glyph(icon)}<b>${T(title)}</b>${i < 4 ? '' : ic('right', 18)}</button>`,
  );
  return `<div class="hub6">${home ? '' : head('menu5')}${hero(u)}
 <div class="section6"><h2>${T('materials5')}</h2><button data-go="L06" class="line5 panel6">${T('study')}${ic('right', 15)}</button></div>
 <div class="rail6">${nav.slice(0, 4).join('')}</div><div class="lower6">${nav.slice(4).join('')}</div></div>`;
}
export function learning(u: UI, id: string) {
  const { T, head, glyph, arrow, s, act, actions, outcome } = u;
  switch (id) {
    case 'L01':
      return outcome(
        'auth',
        'content',
        [act('next', 'launch', 'primary', 'link'), act('return', 'home', 'bare')],
        '',
        'link',
        '<div class="paper"><div class="bar"><i style="width:65%"></i></div></div>',
      );
    case 'L02':
      return outcome(
        'door',
        'again',
        [act('retry', 'retryEntry', 'primary', 'retry'), act('contact', 'U11', 'alt')],
        'warn',
        'clock',
      );
    case 'L03':
      return hub(u);
    case 'L04':
      return (
        head('want', 'level') +
        levels
          .map(
            (v) =>
              `<button aria-pressed="${s.level === v}" class="option ${v === s.level ? 'on' : ''}" data-go="lv${v}"><b>JLPT N${v}</b></button>`,
          )
          .join('') +
        actions(act('next', 'levelDone'))
      );
    case 'L05':
      return (
        head('daily', T('level') + ' · JLPT N' + s.level) +
        `<div class="daily6">${(
          [
            ['test', 'F01', 'test', 'day1'],
            ['train', 'F04', 'pencil', 'day5'],
          ] as const
        )
          .map(
            ([k, d, i, n]) =>
              `<button data-go="${d}" class="type5 task6">${glyph(i)}<span class="fill"><b>${T(k)}</b><small>${T(n)}</small></span>${arrow()}</button>`,
          )
          .join('')}</div>` +
        actions(act('all', 'L03', 'primary', 'go'), act('study', 'L06', 'bare', 'right'))
      );
    case 'L06':
      return head('study') + hero(u) + act('all', 'L03', 'alt', 'right');
    default:
      throw Error('LEARN_VIEW');
  }
}
const pending = (u: UI) =>
  `<div class="source5" role="status">${ic('book', 24)}<span>${u.T('noSource5')}</span></div>`;
const languageLabel = (u: UI, k: string) =>
  u.T(k) + (u.lang === 'bn' || k !== 'bangla' ? '' : ' · বাংলা');
export function courses(u: UI, id: string) {
  const { s, T, head, fmt, item, count, note, dot, label, gap } = u;
  const { categories, lessonList, languages } = s.catalog;
  const cat = categories.find((c) => c.route === id);
  if (cat)
    return (
      head(cat.key) +
      '<div class="rowlist">' +
      cat.items
        .map((c, i) =>
          item(c.title, c.target ?? 'topic-' + i, c.icon, c.subtitle, c.badge ? fmt(c.badge) : '', i),
        )
        .join('') +
      '</div>'
    );
  const topic = s.target.topic;
  switch (id) {
    case 'C01':
      return (
        head('library', 'courseNum5') +
        `<div class="catalog6">${categories.map(({ key, route, glyph, sub, items }, i) => `<button class="type5 kind6 k${i}" data-go="${route}"><span class="letter6" aria-hidden="true" lang="ja">${glyph}</span><div class="fill"><b>${T(key)}</b><small>${sub.map(T).join(dot)}</small></div><em>${fmt(items.length)}</em>${ic('right', 16)}</button>`).join('')}</div>`
      );
    case 'C07':
      return (
        head('ori', 'langCount5') +
        languages
          .map((l) =>
            item(
              languageLabel(u, l.label),
              'course-' + l.id,
              'lang',
              '',
              count(lessonList('ori').length),
            ),
          )
          .join('') +
        gap +
        note('preview')
      );
    case 'C08':
    case 'C11': {
      const lessons = lessonList(topic),
        title = topic === 'ori' ? T('ori') + dot + T('bangla') : T(topic);
      if (!lessons.length) return head(title, 'titles5') + pending(u);
      return (
        head(title, T('titles5') + dot + fmt(lessons.length)) +
        `<div class="rowlist list6">${lessons.map((l) => `<button class="item" data-go="lesson-${l.number}" data-lesson="${l.number}"><b class="fill">${label(l.number)}</b>${s.done.includes(l.id) ? ic('ok', 18) : l.duration ? `<small>≈ ${fmt(Math.round(l.duration / 60))} ${T('minutes')}</small><span class="miniPlay6">${ic('play', 17)}</span>` : ic('right', 18)}</button>`).join('')}</div>`
      );
    }
    case 'C09':
      return video(u, lessonList(topic));
    case 'C10':
      return (
        head('JLPT', 'N5 – N1') +
        levels
          .map((v) => {
            const n = lessonList('JLPT N' + v).length;
            return item('JLPT N' + v, 'jlpt-' + v, '', '', n ? count(n) : '');
          })
          .join('')
      );
    case 'C12':
      return (
        head('care') +
        item('version', 'care-version', 'lang', 'careCount5') +
        item('exam5', 'care-exam5', 'order')
      );
    default:
      throw Error('COURSE_VIEW');
  }
}
export const clock = (sec: number) =>
  [Math.floor(sec / 60), Math.floor(sec % 60)].map((n) => String(n).padStart(2, '0')).join(':');
function player(u: UI, duration: number, video: boolean) {
  const { s, T } = u;
  const icon = `<button aria-label="${T(s.playing ? 'pause5' : 'play5')}" class="${video ? 'midplay' : 'listenBtn'}" data-go="playing">${ic(s.playing ? 'pause' : 'play', 24)}</button>`;
  const track = `<input class="scrub" aria-label="${T('progress')}" type="range" min="0" max="${duration}" value="${s.position}">`;
  const elapsed = `<span id="elapsed">${clock(s.position)}</span>`;
  return video
    ? `<div class="player6"><span class="num">${T('video')}　/　${T('mock')}</span>${icon}<div class="row">${elapsed}${track}${clock(duration)}</div></div>`
    : `<div class="row">${icon}<div class="fill">${track}<div class="between"><small>${elapsed}</small><small>${clock(duration)}</small></div></div></div>`;
}
function video(u: UI, lessons: Lesson[]) {
  const { s, T, head, actions, act, fmt, label, arrow, dot } = u;
  const { topic, lesson: n } = s.target;
  const lesson = lessons[n - 1];
  if (!lesson) return head(topic) + pending(u);
  const nav =
    n < lessons.length
      ? `<button class="next6" data-go="nextLesson"><span class="fill"><small>${T('next5')}</small><b>${label(n + 1)}</b></span>${arrow()}</button>`
      : '';
  const finished = s.done.includes(lesson.id);
  const body = lesson.duration
    ? player(u, lesson.duration, true) +
      actions(
        lesson.completeAllowed
          ? finished
            ? `<div class="completed">${ic('ok')}${T('finished')}</div>`
            : act('complete', 'complete', 'primary', 'ok')
          : '',
        act('ask', 'F11', 'alt', 'ask'),
      )
    : pending(u);
  return `<div class="lesson6">${head(topic, (topic === 'ori' ? T('bangla') + dot : '') + label(n) + ' / ' + fmt(lessons.length))}${body}${nav}</div>`;
}
export function toolsView(u: UI, id: string) {
  const {
    s,
    T,
    head,
    fmt,
    actions,
    act,
    arrow,
    pair,
    panel,
    glyph,
    item,
    outcome,
    note,
    msg,
    gap,
    dot,
  } = u;
  const { practice, words, radio, guide, certificate } = s.catalog;
  const t = s.target,
    level = 'JLPT N' + s.level;
  const wordCount = (count: number | null) => (count === null ? '—' : fmt(count));
  switch (id) {
    case 'F01':
    case 'F02':
      return (
        head('test', level) +
        `<div class="stats6"><div class="amount6"><b>${fmt(practice.questions)}</b><span>${T('count5')}</span></div><div class="amount6"><b>${fmt(practice.minutes)}<small class="timeUnit">${T('minutes')}</small></b><span>${T('length5')}</span></div></div>` +
        (id === 'F01' ? actions(act('goTest5', 'F02', 'primary', 'go')) : pending(u))
      );
    case 'F03':
      return head(t.subject, T('train') + dot + level) + pending(u);
    case 'F04':
      return (
        head('train', T('level') + dot + level) +
        `<div class="training6">${(
          [
            ['vocab', '語'],
            ['reading', '読'],
            ['listen', '聴'],
          ] as const
        )
          .map(
            ([k, j], i) =>
              `<button data-go="train-${k}" class="type5 kind6 k${i}"><span class="letter6" lang="ja" aria-hidden="true">${j}</span><b class="fill">${T(k)}</b>${arrow()}</button>`,
          )
          .join('')}</div>`
      );
    case 'F05':
      return (
        head('words') +
        `<div class="words5"><div class="wordline5"><span>JLPT</span><span>${T('reviewword')}</span><span>${T('newword')}</span></div>${levels.map((v) => `<button class="wordline5" data-go="word-${v}"><b>N${v}</b><span>${wordCount(words(v).review)}</span><span>${wordCount(words(v).newWords)}</span>${ic('right', 18)}</button>`).join('')}</div>`
      );
    case 'F06':
      return (
        head('JLPT N' + t.word, 'words') +
        panel(
          pair('reviewword', wordCount(words(t.word).review)),
          pair('newword', wordCount(words(t.word).newWords)),
        ) +
        pending(u)
      );
    case 'F07': {
      const episode = (n: number) => T('episodeNo').replace('{n}', fmt(n, 2));
      const selected = radio.find((r) => r.number === t.episode);
      return (
        head('radio') +
        (selected
          ? `<section class="radio6">${glyph('radio')}<b>${episode(t.episode)}</b>${player(u, selected.duration, false)}</section><h3>${T('episodes')}</h3>` +
            radio
              .map(({ number: n }) =>
                item(episode(n), 'episode-' + n, n === t.episode ? 'audio' : 'play').replace(
                  'class="item"',
                  'class="item ' + (n === t.episode ? 'blue' : '') + '"',
                ),
              )
              .join('')
          : pending(u))
      );
    }
    case 'F08':
      return outcome(
        'emptycert',
        'content',
        [act('library', 'C01'), act('study', 'L06', 'bare')],
        '',
        'award',
      );
    case 'F09':
      return (
        head('cert', 'preview') +
        panel(pair('milestone5', esc(certificate?.milestone ?? '—')), pair('download', 'PDF')) +
        (certificate?.file ? act('download', 'certificate', 'primary', 'link') : note('noFile'))
      );
    case 'F10':
      return (
        head('guide', 'lang') +
        guide.map((l) => item(languageLabel(u, l.label), 'guide-' + l.id, 'book')).join('') +
        gap +
        (t.topic === 'guide' ? pending(u) : note('preview'))
      );
    case 'F11':
      return (
        head('ask', 'select') +
        (['level', 'guideword', 'meaning'] as const)
          .map((k, i) => item(k === 'level' ? level : k, 'question-' + k, ['book', 'mic', 'pencil'][i]))
          .join('')
      );
    case 'F12':
      return (
        head('ask', t.kind === 'level' ? level : t.kind) +
        msg('question', 'askText') +
        note('nosensitive') +
        actions(act('sendhelp', 'ask'))
      );
    default:
      throw Error('TOOLS_VIEW');
  }
}
