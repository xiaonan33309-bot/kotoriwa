import { escapeText as esc } from '../safe-text';
import { notices, operator, publicUrl, supportEmail, updated } from '../notices/index';
import type { Locale } from '../policies';

// Readable offline before registration. Only an explicit tap opens the public page.
export function privacyText(locale: Locale, connected: boolean) {
  const n = notices[locale];
  const link = connected
    ? `<a href="${publicUrl('privacy', locale)}" rel="noreferrer">${esc(n.web)} ↗</a>`
    : '';
  const body = n.sections
    .map(([title, text]) => `<h3>${esc(title!)}</h3><p>${esc(text!)}</p>`)
    .join('');
  return `<article class="policy-copy">
    <h2>${esc(n.policy)}</h2><small>${esc(n.updated)} · ${updated}</small>
    <p>${esc(n.intro)}</p>${link}${body}
    <h3>${esc(n.contact)}</h3><p>${operator(locale).map(esc).join('<br>')}</p>
    <a href="mailto:${supportEmail}?subject=Kotoriwa">${supportEmail}</a>
    <p>${esc(n.warning)}</p></article>`;
}
