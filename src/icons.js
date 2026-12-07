// Inline SVG icons (stroke style, 24x24). Elements with data-icon="name" get the icon injected.
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const ICONS = {
  credits: P('<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.6-.9-1.6-1.4-2.8-1.4-1.7 0-2.8.9-2.8 2.1 0 2.9 5.8 1.4 5.8 4.2 0 1.2-1.2 2.1-3 2.1-1.3 0-2.4-.6-3-1.5M12 6.3v1.5M12 16.2v1.5"/>'),
  ore: P('<path d="M4 15l3-7 6-3 6 4 1 6-5 4H8z"/><path d="M7 8l4 4 2-7M11 12l-3 7M11 12l9 3"/>'),
  crystal: P('<path d="M12 2.5l6 6.5-6 12.5L6 9z"/><path d="M6 9h12M12 2.5L9.5 9 12 21.5 14.5 9z"/>'),
  power: P('<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>'),
  crew: P('<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c.6-3.8 3.3-6 7-6s6.4 2.2 7 6"/>'),
  hull: P('<path d="M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6z"/>'),
  shield: P('<path d="M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
  raid: P('<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5v.3"/>'),
  hangar: P('<path d="M3 10l9-6 9 6v10H3z"/><path d="M7 20v-6h10v6M9.5 17h5"/>'),
  shop: P('<path d="M4 5h2l2 10h10l2-7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>'),
  quests: P('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12l2 2 4-4M9 17h6"/>'),
  chests: P('<rect x="3.5" y="9" width="17" height="11" rx="1.5"/><path d="M3.5 13h17M5 9V7a3 3 0 013-3h8a3 3 0 013 3v2M12 12v3"/>'),
  outposts: P('<path d="M5 21V4M5 4h11l-2 3.5L16 11H5"/><path d="M3 21h8"/>'),
  warp: P('<circle cx="12" cy="12" r="2.2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2L19 19M19 5l-2.8 2.8M7.8 16.2L5 19"/>'),
  settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  fire: P('<path d="M12 2v6M12 16v6M2 12h6M16 12h6"/><circle cx="12" cy="12" r="3.2"/>'),
  torpedo: P('<path d="M4 20l5-5M14.5 3.5l6 6-8.5 8.5-6-6z"/><path d="M12 6l6 6"/>'),
  boost: P('<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>'),
  thrust: P('<path d="M12 4l7 9h-4v7H9v-7H5z"/>'),
  brake: P('<path d="M12 20l7-9h-4V4H9v7H5z"/>'),
  dock: P('<path d="M4 12h10M10 8l4 4-4 4"/><path d="M16 4h4v16h-4"/>'),
  open: P('<rect x="3.5" y="10" width="17" height="10" rx="1.5"/><path d="M5 10l1.5-5 13 2.5-1 2.5"/><path d="M12 13v3"/>'),
  build: P('<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>'),
  launch: P('<path d="M12 2c3 2 5 6 5 10l-2 4H9l-2-4c0-4 2-8 5-10z"/><circle cx="12" cy="9.5" r="1.8"/><path d="M9 16l-3 4h3M15 16l3 4h-3"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  paint: P('<path d="M4 20c2.5 0 4-1.5 4-3.5S6.5 13 6.5 13 4 14.5 4 17v3z"/><path d="M8 14l10.5-10.5a1.8 1.8 0 012.5 2.5L10.5 16.5"/>'),
  design: P('<path d="M3 17l6-12 4 7 2-3 6 8z"/><path d="M3 21h18"/>'),
  loadout: P('<rect x="3" y="3" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1"/>'),
  identity: P('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.3"/><path d="M5.5 16.5c.6-1.8 2-2.8 3.5-2.8s2.9 1 3.5 2.8M15 10h3.5M15 13.5h3.5"/>'),
  stats: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  help: P('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 015 .8c0 1.8-2.5 2.2-2.5 4M12 17.2v.3"/>'),
  ship: P('<path d="M12 2l3 7 6 3-6 2-3 8-3-8-6-2 6-3z"/>'),
};

export function injectIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.iconDone) return;
    const svg = ICONS[el.dataset.icon];
    if (!svg) return;
    el.insertAdjacentHTML('afterbegin', svg);
    el.dataset.iconDone = '1';
  });
}

export const icon = (name) => ICONS[name] || '';
