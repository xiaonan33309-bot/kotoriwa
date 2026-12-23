import { mkdirSync, writeFileSync, readFileSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { strict as assert } from 'node:assert';
import { notices, operator, publicUrl, supportEmail, site, updated } from '../build/notices/index.js';
import { names, appNames } from '../build/i18n.js';
import { escapeText as esc } from '../build/safe-text.js';

const dest = 'build/pages';
const locales = Object.keys(notices);
const base = new URL(site).pathname;
const file = (path, content) => {
  const name = join(dest, path);
  mkdirSync(dirname(name), { recursive: true });
  writeFileSync(name, content);
};
const asset = (name, source) => copyFileSync(source, join(dest, name));
const label = (loc) => (loc === 'zh' ? 'zh-Hans' : loc);
const path = (page, loc) => new URL(publicUrl(page, loc)).pathname;
const resources = [
  ['IPPO', 'https://ippo-japanese.com/privacy'],
  ['Firebase', 'https://firebase.google.com/support/privacy'],
  [
    'GitHub Pages',
    'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection',
  ],
];
function render(page, loc) {
  const n = notices[loc];
  const privacy = page === 'privacy';
  const title = privacy ? n.policy : n.support;
  const nav = (p, text) =>
    `<a href="${path(p, loc)}"${p === page ? ' aria-current="page"' : ''}>${esc(text)}</a>`;
  const lang = locales
    .map(
      (l) =>
        `<a href="${path(page, l)}" lang="${label(l)}" hreflang="${label(l)}"${l === loc ? ' aria-current="true"' : ''}>${esc(names[l])}</a>`,
    )
    .join('');
  const blocks = (privacy ? n.sections : n.help)
    .map(([q, answer], i) => {
      const deletion = !privacy && i === 2;
      return `<section id="${deletion ? 'delete' : 's' + (i + 1)}">
      <h2><span aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>${esc(q)}</h2>
      <p>${esc(answer)}</p>
      ${deletion ? `<a class="mail" href="mailto:${supportEmail}?subject=Kotoriwa%20-%20Account">${supportEmail} ↗</a>` : ''}
    </section>`;
    })
    .join('\n');
  const related = resources
    .map(([name, url]) => `<a href="${url}" rel="noreferrer">${name} ↗</a>`)
    .join('');
  const [company, address] = operator(loc);
  const displayDate = new Intl.DateTimeFormat(label(loc), {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(updated));
  const contact = `<aside id="contact">
    <h2>${esc(n.contact)}</h2>
    <a class="mail" href="mailto:${supportEmail}?subject=Kotoriwa">${supportEmail} ↗</a>
    <p>${esc(n.warning)}</p>
    ${privacy ? `<a class="delete-link" href="${path('support', loc)}#delete">${esc(n.help[2][0])} →</a>` : ''}
  </aside>`;
  return `<!doctype html>
<html lang="${label(loc)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(title)} | Kotoriwa${appNames[loc] === 'Kotoriwa' ? '' : ' · ' + esc(appNames[loc])}</title>
<link rel="canonical" href="${publicUrl(page, loc)}">
<link rel="icon" type="image/png" href="${base}icon.png">
<link rel="stylesheet" href="${base}style.css">
</head>
<body>
<header><div class="inner">
  <a class="logo" href="${path('support', loc)}"><img src="${base}logo.svg" width="144" height="35" alt="Kotoriwa"></a>
  <nav>${nav('support', n.support)}${nav('privacy', n.policy)}</nav>
</div></header>
<main class="inner">
  <div class="langs" role="navigation" aria-label="${esc(n.lang)}">${lang}</div>
  <div class="intro">
    <h1>${esc(title)}</h1>
    <div class="meta">${esc(n.updated)} <time datetime="${updated}">${esc(displayDate)}</time></div>
    ${privacy ? '<p>' + esc(n.intro) + '</p>' : ''}
  </div>
  ${privacy ? '' : contact}
  ${blocks}
  ${privacy ? contact : ''}
</main>
<footer><div class="inner">
  <strong>${esc(company)} · Kotoriwa</strong>
  <address>${esc(address)}</address>
  ${privacy ? '<div class="refs">' + related + '</div>' : ''}
</div></footer>
</body>
</html>\n`;
}
file('.nojekyll', '');
asset('style.css', 'scripts/pages.css');
asset('logo.svg', 'brand/Kotoriwa.svg');
asset('icon.png', 'ios/Kotoriwa/Assets.xcassets/AppIcon.appiconset/AppIcon.png');
file('index.html', render('support', 'ja'));
const expected = new Set(['.nojekyll', 'logo.svg', 'icon.png', 'style.css', 'index.html']);
for (const l of locales) {
  const n = notices[l];
  assert.equal(n.sections.length, 7);
  assert.equal(n.help.length, 3);
  for (const block of [...n.sections, ...n.help])
    assert.ok(block.length === 2 && block.every((t) => t.trim()));
  for (const p of ['support', 'privacy']) {
    const f = path(p, l).slice(base.length) + 'index.html';
    expected.add(f);
    file(f, render(p, l));
  }
}
// Allow only the static documents and their assets in the deployment tree.
const files = readdirSync(dest, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => relative(dest, join(f.parentPath, f.name)).replaceAll('\\', '/'));
assert.deepEqual(new Set(files), expected);
for (const f of files.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(dest, f), 'utf8');
  assert.doesNotMatch(html, /<script|<form|undefined|[\uFFFD]|https?:\/\/(?:www\.)?mbtix-g\.com/i);
  assert.match(html, /<h1>[^<]+<\/h1>/);
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (link.startsWith('mailto:') || resources.some(([, url]) => url === link)) continue;
    const url = new URL(link, site);
    assert.ok(url.href.startsWith(site));
    const file = url.pathname.slice(base.length) + (url.pathname.endsWith('/') ? 'index.html' : '');
    assert.ok(expected.has(file), file);
    if (url.hash)
      assert.ok(readFileSync(join(dest, file), 'utf8').includes('id="' + url.hash.slice(1) + '"'));
  }
}
console.log('Static Pages verified:', locales.length, 'languages,', files.length, 'files');
