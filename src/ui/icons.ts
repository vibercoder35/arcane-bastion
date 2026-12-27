/** Inline SVG icon set (zero external assets). */
const ICONS: Record<string, string> = {
  bolt: '<path d="M12 2.6 17.7 11 12 21.4 6.3 11 12 2.6Z"/><path d="M12 2.6v18.8M6.3 11h11.4"/>',
  fire: '<path d="M12.2 3c.5 3 4.6 4.6 4.6 8.8a4.8 4.8 0 0 1-9.6.1c0-1.7.8-3.1 1.8-4.2.2 1.2.8 2 1.7 2.5-.2-2.7.2-5.1 1.5-7.2Z"/><path d="M12 20.4c-1.4 0-2.5-1-2.5-2.4 0-1.2.9-2 1.7-3.1.3 1 .9 1.5 1.6 2 .6.4 1.7 1.1 1.7 2.2 0 1.2-1.1 1.3-2.5 1.3Z"/>',
  frost:
    '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8"/><path d="m9.4 4.5 2.6 2.1 2.6-2.1M9.4 19.5l2.6-2.1 2.6 2.1M4.4 10l2.9-.6.7-2.9M19.6 14l-2.9.6-.7 2.9M4.4 14l2.9.6.7 2.9M19.6 10l-2.9-.6-.7-2.9"/>',
  lightning: '<path d="M13.2 2.5 5.5 13.4h5.1L9.4 21.5l8.1-11.3h-5.2l.9-7.7Z"/>',
  wall: '<path d="M4 21V9.2h3.2V6h3.1v3.2h3.4V6h3.1v3.2H20V21H4Z"/><path d="M10 21v-5.2h4V21"/>',
  heart:
    '<path d="M12 20.2S4.2 15.6 4.2 9.8A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.8 2.5c0 5.8-7.8 10.4-7.8 10.4Z"/>',
  regen:
    '<path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3l2.2 1.8M19.5 4.5v4.2h-4.2M19.5 12a7.5 7.5 0 0 1-12.8 5.3l-2.2-1.8M4.5 19.5v-4.2h4.2"/><path d="M12 8.5v7M8.5 12h7"/>',
  haste:
    '<path d="M6 3.5h12M6 20.5h12M7.5 3.5c0 4.2 4.5 5.2 4.5 8.5s-4.5 4.3-4.5 8.5M16.5 3.5c0 4.2-4.5 5.2-4.5 8.5s4.5 4.3 4.5 8.5"/>',
  damage:
    '<path d="M4.5 19.5 15.5 8.5M13 6l4.5 4.5"/><path d="M18.5 3.5v4M16.5 5.5h4M6.5 4v3M5 5.5h3M19 15v3M17.5 16.5h3"/>',
  crit: '<circle cx="12" cy="12" r="6.8"/><path d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  critDmg:
    '<path d="M12 4.2 14.2 9.8 19.8 12l-5.6 2.2L12 19.8 9.8 14.2 4.2 12l5.6-2.2L12 4.2Z"/><path d="M19 3.5v3M17.5 5h3M5 17v3M3.5 18.5h3"/>',
  cooldown: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/><path d="M12 8v4.2l2.7 1.6"/>',
  storm:
    '<path d="M7 15.8a4 4 0 0 1 .6-7.9A5.5 5.5 0 0 1 18 9.4a3.5 3.5 0 0 1 .3 6.4"/><path d="M12.5 10.5 9.8 14.7h2.9l-1.2 4.1 3.7-5h-3l.3-3.3Z"/>',
  play: '<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.2-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2Z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  sound:
    '<path d="M4 9.5v5h3.4l4.6 3.7V5.8L7.4 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.7 7.7 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.4l4.6 3.7V5.8L7.4 9.5H4Z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  skull:
    '<path d="M12 3.2c-4.4 0-7.8 3.1-7.8 7.2 0 2.4 1.1 4.2 2.8 5.4v3c0 .7.5 1.2 1.2 1.2h7.6c.7 0 1.2-.5 1.2-1.2v-3c1.7-1.2 2.8-3 2.8-5.4 0-4.1-3.4-7.2-7.8-7.2Z"/><circle cx="9" cy="11" r="1.6" fill="currentColor" stroke="none"/><circle cx="15" cy="11" r="1.6" fill="currentColor" stroke="none"/><path d="M10.5 17.5v2.5M13.5 17.5v2.5"/>',
  shield:
    '<path d="M12 2.8 19.5 5.7v5.8c0 4.3-3 7.5-7.5 9.4-4.5-1.9-7.5-5.1-7.5-9.4V5.7L12 2.8Z"/><path d="M12 7.2v8.2"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  chevronLeft: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  chevronRight: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  workshop:
    '<path d="M5.5 3v6M3.2 3v3.2a2.3 2.3 0 0 0 4.6 0V3M5.5 9v3"/><path d="m12.5 21 6.3-12.4 2.4 1.2-6.3 12.4zM13.5 3.5 19 6.3l-1.2 2.4-5.5-2.8z"/>',
  settings:
    '<path d="M4 7h8M16 7h4M4 12h3M11 12h9M4 17h9M17 17h3"/><circle cx="14" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="17" r="2"/>',
  shard:
    '<path d="M11 2.4c.8 4.9 2.6 6.7 7.5 7.5-4.9.8-6.7 2.6-7.5 7.5-.8-4.9-2.6-6.7-7.5-7.5 4.9-.8 6.7-2.6 7.5-7.5Z" fill="currentColor" stroke="none"/><path d="M18.6 15.2c.3 2 1.2 2.9 3.2 3.2-2 .3-2.9 1.2-3.2 3.2-.3-2-1.2-2.9-3.2-3.2 2-.3 2.9-1.2 3.2-3.2Z" fill="currentColor" stroke="none" opacity=".72"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
  install:
    '<path d="M12 3.5v10.5m0 0-4-4m4 4 4-4M5 17.5v1.7c0 .7.6 1.3 1.3 1.3h11.4c.7 0 1.3-.6 1.3-1.3v-1.7"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  restart: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/>',
  home: '<path d="M4 20V9.5L12 4l8 5.5V20"/><path d="M9.5 20v-6h5v6"/>',
  sword:
    '<path d="M14.5 4.5 19.5 9.5M17.5 3l3.5 3.5-11 11-3.5-3.5zM6.5 14.5l3 3M4 20l4-4"/>',
  crown:
    '<path d="M4 18h16M4.5 8.5 8 12l4-6.5 4 6.5 3.5-3.5L18 16H6L4.5 8.5Z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  star: '<path d="m12 3 2.6 5.7 6.4.7-4.8 4.2 1.4 6.2L12 16.6 6.4 19.8 7.8 13.6 3 9.4l6.4-.7L12 3Z"/>',
  book: '<path d="M4 5.5c2.8-.8 5.4-.3 8 1.4 2.6-1.7 5.2-2.2 8-1.4v12.8c-2.8-.7-5.4-.2-8 1.5-2.6-1.7-5.2-2.2-8-1.5V5.5Z"/><path d="M12 6.9v12.9"/>',
  archive: '<path d="M4 8.2h16v11.3H4z"/><path d="M3.2 4.2h17.6v4H3.2z"/><path d="M9.5 12.2h5"/>',
  reroll:
    '<path d="M3.8 12a8.2 8.2 0 0 1 14-5.8M20.2 3.6v4.3h-4.3M20.2 12a8.2 8.2 0 0 1-14 5.8M3.8 20.4v-4.3h4.3"/>',
  twin:
    '<path d="M9 3.2 11 7.8l4.6 2-4.6 2L9 16.4l-2-4.6-4.6-2 4.6-2L9 3.2Z"/><path d="m17.2 11.6 1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2 1.2-2.8Z"/>',
  thorns:
    '<path d="M12 2.8 19 5.6v5.6c0 4.3-2.9 7.5-7 9.4-4.1-1.9-7-5.1-7-9.4V5.6L12 2.8Z"/><path d="m12 6.8 1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5L7 11.8l3.5-1.5L12 6.8Z"/>',
  shatter:
    '<path d="M12 2.8 19 12l-7 9.2-7-9.2 7-9.2Z"/><path d="m12 2.8-1.6 6.6L12 21.2M10.4 9.4 19 12M10.4 9.4 5 12"/>',
  spread:
    '<circle cx="12" cy="12" r="2.6"/><path d="M12 6.4V3M12 21v-3.4M6.4 12H3M21 12h-3.4M8 8 5.6 5.6M18.4 18.4 16 16M16 8l2.4-2.4M5.6 18.4 8 16"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M18.6 5.4l-2.1 2.1M7.5 16.5l-2.1 2.1"/>',
  rune: '<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z"/><path d="m13.4 7.4-3.6 5h4.4l-3.6 5"/>',
  medal:
    '<circle cx="12" cy="9.2" r="5.2"/><path d="m8.6 13.6-1.8 6.6 5.2-2.6 5.2 2.6-1.8-6.6"/><path d="m12 6.8.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3.9-1.8Z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3.5 9h17v3.5h-17zM12 12.5V20M12 9C10.5 5.2 6.8 5 6.8 7.2 6.8 8.6 9 9 12 9Zm0 0c1.5-3.8 5.2-4 5.2-1.8 0 1.4-2.2 1.8-5.2 1.8Z"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.6 18.2h2.8"/>',
  lance:
    '<path d="M12 4.2v15.2"/><path d="m8.4 15.8 3.6 4.7 3.6-4.7"/><path d="M12 1.6 13.6 4 12 6.4 10.4 4 12 1.6Z"/><path d="M5.6 8.6 8 10.2M18.4 8.6 16 10.2M6.2 13.4h2.6M15.2 13.4h2.6"/>',
  sentry:
    '<path d="M12 2.8 15.6 7.6 13.6 15.4h-3.2L8.4 7.6 12 2.8Z"/><path d="M8.4 7.6h7.2M12 2.8v12.6"/><path d="M6.2 15.4h11.6v2.6H6.2zM8.4 18v2.2M15.6 18v2.2"/>',
  records:
    '<circle cx="12" cy="8.6" r="5"/><path d="M8.4 12.7 7 21l5-2.6 5 2.6-1.4-8.3"/><path d="m9.9 8.8 1.5 1.6 2.8-3.1"/>',
  share:
    '<path d="M12 3.6v11.6M8.2 7.2 12 3.6l3.8 3.6"/><path d="M6 11.6 4.4 13.2V20h15.2v-6.8L18 11.6"/>',
  meter: '<path d="M4.5 20V11M9.8 20V4.5M15.2 20v-6.5M20.5 20V8"/><path d="M3 20.5h18"/>',
};

export function icon(name: string, className = ''): string {
  const body = ICONS[name] ?? ICONS.star;
  const cls = className ? `icon ${className}` : 'icon';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
