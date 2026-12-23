const icons: Record<string, string> = {
  book: 'M12 6C9 4 5 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-3-1-7-1-10 1v14',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3a15 15 0 0 0 0 18 15 15 0 0 0 0-18Z',
  go: 'M4 12h16m-6-6 6 6-6 6',
  home: 'M3 10 12 3l9 7v10H15v-6H9v6H3Z',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5M12 7v.2',
  lang: 'M2 5h12M8 2v3M5 9c1 3 3 5 6 6M12 5c-1 6-4 9-10 12m10 4 5-13 5 13m-8-4h6',
  left: 'm15 6-6 6 6 6',
  mail: 'M3 5h18v14H3ZM3 6l9 7 9-7',
  me: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-12 13c.5-9 15.5-9 16 0',
  ok: 'm4 12 5 5 11-11',
  right: 'm9 6 6 6-6 6',
  shield: 'm12 2 8 3v6q0 7-8 11-8-4-8-11V5l8-3Zm-4 9 3 3 5-6',
};
export const ic = (id: string, w = 20) =>
  `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[id]}"/></svg>`;

const mark =
  '<path fill="#FFAA69" d="M24 20 Q23 16 27 19 L44 31 Q51 36 47 45 L27 35 Z"/><path fill="#F35324" fill-rule="evenodd" d="M13 31 Q11 29 11 33 L11 51 C11 64 17 70 30 74 L47 80 L47 55 Q47 48 39 44 Z M53 80 L53 43 C53 30 60 22 71 22 Q82 22 86 33 L95 39 Q97 40 95 41 L86 45 Q85 66 68 74 Z M76 36 a4 4 0 1 0 -8 0 a4 4 0 1 0 8 0"/>';
const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" width="130" height="31" aria-label="Kotoriwa" role="img" viewBox="0 0 431 104"><g transform="translate(-4 2)">' + mark + '</g><g transform="translate(106 19)"><g fill="none" stroke="#242320" stroke-width="9.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8V58 M39 8 8 39 M22 26 41 58"/><circle cx="68" cy="40.5" r="17.9"/><path d="M102 11V46Q102 58 114 58 M96 23H115"/><circle cx="144" cy="40.5" r="17.9"/><path d="M178 23V58M178 41Q180 22 197 23 M210 23V58"/><circle cx="210" cy="6.2" r="5.5" fill="#242320" stroke="none"/><path d="M225 23 236 58 248 25 260 58 271 23"/><circle cx="297" cy="40.5" r="17.9"/><path d="M315 23V58"/></g></g></svg>';

export function brandLogo(name: string) {
  if (name === 'Kotoriwa') return logo;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="130" height="31" viewBox="0 0 431 104" role="img" aria-label="' +
    name + '"><g transform="translate(-4 2)">' + mark +
    '</g><text x="106" y="74" font-size="64" font-family="system-ui, sans-serif" font-weight="700" fill="#242320">' +
    name + '</text></svg>';
}
