const icons: Record<string, string> = {
  ask: 'M4 17c-6-17 20-20 17-4-1 6-7 8-13 6l-5 2ZM9 9a3 3 0 1 1 4 3l-1 1m0 3v.1',
  audio: 'M3 17V11a9 9 0 0 1 18 0v6M3 13h4v7H3Zm18 0h-4v7h4Z',
  award: 'M18 9A6 6 0 1 0 6 9a6 6 0 1 0 12 0ZM8 14l-2 7 6-3 6 3-2-7',
  book: 'M12 6C9 4 5 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-3-1-7-1-10 1v14',
  card: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 5h18M7 15h4',
  case: 'M3 7h18v13H3ZM9 7V4h6v3M3 12q9 4 18 0M12 12v3',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  copy: 'M8 8h12v13H8ZM4 16V3h11',
  down: 'm6 9 6 6 6-6',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3a15 15 0 0 0 0 18 15 15 0 0 0 0-18Z',
  go: 'M4 12h16m-6-6 6 6-6 6',
  heart: 'M12 21 4 13C-3 5 8 0 12 7c4-7 15-2 8 6Z',
  home: 'M3 10 12 3l9 7v10H15v-6H9v6H3Z',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5M12 7v.2',
  lang: 'M2 5h12M8 2v3M5 9c1 3 3 5 6 6M12 5c-1 6-4 9-10 12m10 4 5-13 5 13m-8-4h6',
  left: 'm15 6-6 6 6 6',
  link: 'M13 4h7v7M10 14 20 4M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  mail: 'M3 5h18v14H3ZM3 6l9 7 9-7',
  me: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-12 13c.5-9 15.5-9 16 0',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0m-7 7v4m-4 0h8',
  ok: 'm4 12 5 5 11-11',
  order: 'M5 3h14v18l-4-2-3 2-3-2-4 2ZM9 9h6M9 13h4',
  pause: 'M8 5v14M16 5v14',
  pencil: 'M4 21l1-5L17 4l4 4L9 20l-5 1Zm10-14 4 4',
  play: 'M6 3v18l14-9Z',
  retry: 'M3 4v6h6M3.4 10a9 9 0 1 1 .4 6',
  right: 'm9 6 6 6-6 6',
  shield: 'm12 2 8 3v6q0 7-8 11-8-4-8-11V5l8-3Zm-4 9 3 3 5-6',
  train:
    'M6 3h12c2 0 2 2 2 3v10c0 2-1 3-3 3H7c-2 0-3-1-3-3V6q0-3 2-3ZM4 12h16M12 3v9m-4 3v.5m8-.5v.5M8 19l-2 3m10-3 2 3',
  warn: 'M12 4 2 21h20L12 4Zm0 6v4m0 3v.3',
  x: 'M6 6l12 12M18 6 6 18',
};
export const ic = (id: string, w = 20) =>
  `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
export const art: Record<string, string> = {
  book: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.7C8 5.3 12 5.7 16 8v19c-3.5-2-7.6-2.8-12-1V7ZM28 7c-4-1.7-8.3-1-12 1v19c3.5-2.2 7.6-2.7 12-1Z"/><path fill="#F3532E" stroke="none" d="M20 4.7 25 3.5v14.2l-2.5-1.2-2.5 2.2z"/></svg>',
  test: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="5.5" width="20" height="23" rx="4.3"/><rect x="11" y="3.1" width="10" height="5.4" rx="2.2" fill="#fff"/><path stroke="#F3532E" stroke-width="2.8" d="m11.5 17.5 3 3 6-6.2"/></svg>',
  pencil:
    '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.7 6.8 6.5 6.5-13.7 13.5-7.4 1.1 1.2-7.3Z"/><path d="m5.6 20.5 6 6M9 23l12.7-12.6" stroke-width="1.8"/><path fill="#F3532E" stroke="none" d="m19.8 4.6 2.1-2.1c1.4-1.3 3.3-1.4 4.7 0l2.9 2.9c1.3 1.2 1.4 3.3.1 4.6l-2.2 2.2Z"/></svg>',
  words:
    '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 9 16.2-5.4a3 3 0 0 1 3.8 1.8L26 7" stroke="#F3532E" stroke-width="2.8"/><rect x="3.4" y="10" width="25.2" height="18.1" rx="3.7" fill="none"/><path d="m11.5 23.3 3.4-8.5h2.2l3.4 8.5M13 20.6h6" stroke-width="1.9"/></svg>',
  radio:
    '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20v-4a12 12 0 0 1 24 0v4"/><rect x="3" y="16" width="6.5" height="11" rx="3"/><rect x="22.5" y="16" width="6.5" height="11" rx="3"/><path stroke="#F3532E" d="M13.7 21v-5m4.6 7V13"/></svg>',
  cert: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20.5 24 29l-7.8-3.8L8 29l4-8.7"/><circle cx="16" cy="13" r="9.5" fill="white"/><circle cx="16" cy="13" r="4.5" fill="#F3532E" stroke="none"/></svg>',
  guide:
    '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4.5h15.5A2.5 2.5 0 0 1 26 7v14H9a3.5 3.5 0 0 0 0 7h17l-1-3M5.5 24V8.2A3.6 3.6 0 0 1 9 4.5M11 5v15.5"/><path d="M16 10h5" stroke="#F3532E"/></svg>',
  ask: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M27.8 14.8c0 6.4-5.2 11-11.8 11a15 15 0 0 1-5.2-.9l-6.6 2.8 1.7-6.5a11 11 0 0 1-1.8-6.1c0-6.1 5.3-11 11.9-11s11.8 4.7 11.8 10.7Z"/><path d="M13 12.1a3.2 3.2 0 1 1 4.8 2.8c-1.2.6-1.8 1-1.8 2M16 20v.1" stroke="#F3532E" stroke-width="2.4"/></svg>',
  target:
    '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M27.4 14.8V24a3.8 3.8 0 0 1-3.8 3.8H8a3.6 3.6 0 0 1-3.6-3.6v-16A3.6 3.6 0 0 1 8 4.6h10M11 21.5v-4m5 4v-9m5 9v-6.5"/><circle cx="25" cy="6" r="4" fill="#F3532E" stroke="none"/></svg>',
};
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
