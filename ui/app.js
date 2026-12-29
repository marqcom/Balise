/* Balise — interface */
'use strict';
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const WIN = window.__TAURI__.window.getCurrentWindow();

/* ============================================================ icônes */
const ICONS = {
  term: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7.5 9.5 3 2.5-3 2.5M13 15h4"/>',
  env: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  chevr: '<path d="m9 6 6 6-6 6"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9"/>',
  spark: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5L5 20"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  flow: '<rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M6.5 9v3.5a2 2 0 0 0 2 2H14"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 16v-3h1a1 1 0 0 1 0 2h-1M13 13v3h.8a1.5 1.5 0 0 0 0-3zM17.5 13H16v3M16 14.5h1.2"/>',
  diff: '<path d="M12 3v10M7 8h10M7 18h10"/>',
  ext: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  reload: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  rotate: '<rect x="7" y="2" width="10" height="20" rx="2" transform="rotate(90 12 12)"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  pin: '<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
  git: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="9" r="2.5"/><path d="M6 8.5v7M18 11.5c0 3-4 3.5-10 5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
  puzzle: '<path d="M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 19.5V21h16"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/>',
  insert: '<path d="M4 12h12M12 8l4 4-4 4M20 5v14"/>',
  focus: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  updown: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="16" cy="10" r="1.3"/><path d="M12 21a2 2 0 0 1 0-4h1.5a2.5 2.5 0 0 0 0-5"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  send: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
  stopsq: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  board: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
  over: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;
const ico = (n) => `<i data-icon="${n}">${svg(n)}</i>`;
function hydrate(root = document) { root.querySelectorAll('i[data-icon]:empty').forEach((e) => (e.innerHTML = svg(e.dataset.icon))); }

/* ============================================================ utilitaires */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); hydrate(t.content); return t.content.firstElementChild; }
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function ago(iso) {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return tr("à l'instant");
  if (d < 3600) return `${Math.floor(d / 60)} min`;
  if (d < 86400) return `${Math.floor(d / 3600)} h`;
  if (d < 86400 * 30) return tr('{n} j', { n: Math.floor(d / 86400) });
  if (d < 86400 * 365) return trn(Math.floor(d / 86400 / 30), '{n} mois', '{n} mois');
  return trn(Math.floor(d / 86400 / 365), '{n} an', '{n} ans');
}
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString(I18N.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const fmtNum = (n) => new Intl.NumberFormat(I18N.locale).format(n || 0);
/** Nombre à une décimale : virgule en français, point en anglais. */
const dec1 = (x) => x.toFixed(1).replace('.', I18N.lang === 'fr' ? ',' : '.');
/** Pourcentage : « 42 % » en français, « 42% » en anglais. */
const fmtPct = (n) => n + (I18N.lang === 'fr' ? ' %' : '%');
function fmtTok(n) { n = n || 0; if (n >= 1e9) return dec1(n / 1e9) + ' G'; if (n >= 1e6) return dec1(n / 1e6) + ' M'; if (n >= 1e3) return Math.round(n / 1e3) + ' k'; return String(n); }
function fmtSize(n) { if (n >= 1e9) return dec1(n / 1e9) + ' ' + tr('Go'); if (n >= 1e6) return dec1(n / 1e6) + ' ' + tr('Mo'); if (n >= 1e3) return Math.round(n / 1e3) + ' ' + tr('Ko'); return n + ' ' + tr('o'); }
function fmtDur(s) { if (!isFinite(s)) return ''; s = Math.round(s); const m = Math.floor(s / 60); return m >= 60 ? tr('{h} h {m}', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') }) : `${m}:${String(s % 60).padStart(2, '0')}`; }
const quotePath = (p) => (/\s/.test(p) ? `"${p}"` : p);
const baseName = (p) => String(p || '').split(/[\\/]/).pop();
const extOf = (p) => { const b = baseName(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; };
const initials = (s) => { const w = String(s || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/); return ((w[0]?.[0] || '?') + (w[1]?.[0] || w[0]?.[1] || '')).toUpperCase(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('deck.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('deck.' + k, JSON.stringify(v)); } catch {} },
};
/** Notification. `key` : une notification de même clé est mise à jour au lieu d'en empiler une nouvelle. */
function toast(msg, kind = '', onClick, key) {
  const icon = { ok: 'check', err: 'alert', info: 'info' }[kind] || 'info';
  const box = $('#toasts');
  let t = key && [...box.children].find((x) => x.dataset.key === key);
  if (t) { t.querySelector('.tm').textContent = msg; clearTimeout(t._tm); }
  else {
    t = el(`<div class="toast ${kind} ${onClick ? 'click' : ''}"><span class="ti">${svg(icon)}</span><span class="tm">${esc(msg)}</span></div>`);
    if (key) t.dataset.key = key;
    box.append(t);
    while (box.children.length > 4) box.firstElementChild.remove(); // jamais plus de 4 à l'écran
  }
  t.onclick = () => { onClick && onClick(); t.remove(); };
  t._tm = setTimeout(() => t.remove(), kind === 'err' ? 9000 : onClick ? 8000 : 4200);
}
async function call(cmd, args) { try { return await invoke(cmd, args); } catch (e) { toast(String(e), 'err'); throw e; } }

const COLORS = ['#FF5F1F', '#E5484D', '#F5B83D', '#22C38E', '#38C6C0', '#5B9BFF', '#8B7CF6', '#E86CC4', '#94A3B8'];
const STATUSES = ['en cours', 'en pause', 'terminé'];
const ACCENTS = [['#FF5F1F', 'Orange'], ['#E5484D', 'Rouge'], ['#E8590C', 'Mandarine'], ['#F5B83D', 'Ambre'], ['#12B886', 'Vert'], ['#0EA5B7', 'Turquoise'], ['#2F6BFF', 'Bleu'], ['#7C5CFF', 'Violet'], ['#D6409F', 'Rose'], ['#475569', 'Ardoise']];
const IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif'];
const VIDEO = ['mp4', 'webm', 'mov', 'm4v', 'ogv'];
const AUDIO = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac', 'aac'];
const TEXT = ['md', 'markdown', 'txt', 'json', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'html', 'htm', 'rs', 'py', 'toml', 'yml', 'yaml', 'xml', 'csv', 'sh', 'ps1', 'bat', 'cmd', 'ini', 'env', 'sql', 'php', 'go', 'java', 'c', 'cpp', 'h', 'cs', 'vue', 'svelte', 'mmd', 'log', 'lua', 'rb', 'kt', 'swift', 'gitignore', 'lock', 'cfg', 'conf'];
const DEVICES = { pc: { w: 1280, h: 800, label: 'Ordinateur' }, tab: { w: 768, h: 1024, label: 'Tablette' }, mob: { w: 390, h: 844, label: 'Mobile' } };
const KIND_LABEL = { web: 'Site web', html: 'Page', url: 'Page web', image: 'Image', svg: 'SVG', video: 'Vidéo', audio: 'Audio', pdf: 'PDF', mermaid: 'Schéma', markdown: 'Document', text: 'Texte', diff: 'Diff' };
const KIND_ICON = { web: 'globe', html: 'globe', url: 'globe', image: 'img', svg: 'img', video: 'film', audio: 'music', pdf: 'pdf', mermaid: 'flow', markdown: 'doc', text: 'code', diff: 'diff' };
const APP_STYLE = {
  'Google Chrome': ['#1A73E8', 'Ch'], 'Microsoft Edge': ['#0F7BCF', 'Ed'], Firefox: ['#FF7139', 'Fx'], Brave: ['#FB542B', 'Br'], 'VS Code': ['#1F8AD2', 'VS'], Cursor: ['#23262E', 'Cu'],
  'Notepad++': ['#6AA84F', 'N+'], 'Bloc-notes': ['#5B6B7F', 'Bn'], Obsidian: ['#7C3AED', 'Ob'], VLC: ['#F08A1C', 'VL'], Photoshop: ['#001E36', 'Ps'], 'Adobe Illustrator': ['#4A1E00', 'Ai'],
  'Premiere Pro': ['#2F1D6B', 'Pr'], 'Adobe Acrobat': ['#E2231A', 'Ac'], GIMP: ['#6B5E4E', 'Gi'], Krita: ['#3BABFF', 'Kr'], Paint: ['#E6A100', 'Pa'], Audacity: ['#0029A3', 'Au'], 'DaVinci Resolve': ['#233A51', 'Dv'],
};

/* ============================================================ état */
const S = {
  projects: [], settings: {}, port: 0, dataDir: '', stats: {},
  activeId: LS.get('active', null), view: 'work',
  filter: '', showArchived: false, groupsClosed: new Set(LS.get('groupsClosed', [])),
  tabs: [], activeTab: {}, pending: {}, chatPending: {},
  home: {}, git: {}, gitFetched: {}, unread: {},
  ipanel: ['preview', 'files'].includes(LS.get('ipanel', 'preview')) ? LS.get('ipanel', 'preview') : 'preview',
  previews: [], pv: null, device: LS.get('device', null), rotated: false,
  ex: { hidden: false, open: new Set(), sel: null },
  noteEdit: false, env: null, activity: null, usage: null,
  providers: [], agents: [], version: '',
  spaces: [], tasks: [], inbox: null, mstat: {}, seg: LS.get('seg', {}),
};
const proj = (id) => S.projects.find((p) => p.id === id);
const active = () => ctxOf(S.activeId);

/* ============================================================ thème */
const media = matchMedia('(prefers-color-scheme: light)');
function resolvedTheme() { const t = S.settings.theme || LS.get('theme', 'system'); return t === 'system' ? (media.matches ? 'light' : 'dark') : t; }
function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  $('#btn-theme').innerHTML = svg(t === 'dark' ? 'sun' : 'moon');
  $('#btn-theme').dataset.tip = themeTip(t);
  mermaid.initialize({ startOnLoad: false, theme: t === 'dark' ? 'dark' : 'default', securityLevel: 'strict', fontFamily: 'Geist, Segoe UI, sans-serif' });
  if (typeof applyTermTheme === 'function' && $('#terms')) applyTermTheme();
  if (S.pv && ['mermaid', 'markdown'].includes(S.pv.kind)) renderPreview(S.pv);
}
function themeTip(t = resolvedTheme()) { return t === 'dark' ? tr('Passer en thème clair') : tr('Passer en thème sombre'); }
media.addEventListener('change', () => (S.settings.theme || 'system') === 'system' && applyTheme());
async function setTheme(t) {
  S.settings.theme = t; LS.set('theme', t); applyTheme();
  await invoke('save_settings', { settings: S.settings }).catch(() => {});
  if (S.view === 'settings') renderSettings();
}

/* ============================================================ marque et personnalisation */
const BRAND_GLYPH = (a = '#fff', b = 'rgba(255,255,255,.74)', c = 'rgba(255,255,255,.46)') =>
  `<path d="M9 57 V7 A50 50 0 0 1 59 57 Z" fill="${c}"/><path d="M9 57 V22 A35 35 0 0 1 44 57 Z" fill="${b}"/><path d="M9 57 V37 A20 20 0 0 1 29 57 Z" fill="${a}"/>`;
const brandSvg = (cls = '') => `<svg class="${cls}" viewBox="0 0 64 64">${BRAND_GLYPH()}</svg>`;
const appName = () => (S.settings.app_name || 'Balise').trim() || 'Balise';
const accent = () => (/^#[0-9a-f]{6}$/i.test(S.settings.accent || '') ? S.settings.accent : '#FF5F1F');
let logoUrl = null;
async function applyBrand() {
  const a = accent();
  document.documentElement.style.setProperty('--accent', a); LS.set('accent', a);
  document.title = appName();
  $('#app-name').textContent = appName();
  logoUrl = S.settings.logo ? await invoke('read_data_url', { path: S.settings.logo }).catch(() => null) : null;
  $$('.brand-mark').forEach((m) => paintMark(m));
  paintMark($('#logo-mark'));
  S.tabs.forEach((t) => { if (t.term) t.term.options.theme = termTheme(); });
  updateWindowIcon();
}
function paintMark(m) {
  if (!m) return;
  m.classList.toggle('custom', !!logoUrl);
  m.innerHTML = logoUrl ? `<img src="${logoUrl}" alt="">` : brandSvg();
}
/** Icône de la fenêtre et de la barre des tâches, redessinée dans la couleur principale (256 px, bord à bord). */
async function updateWindowIcon() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const img = new Image();
  if (logoUrl) img.src = logoUrl;
  else {
    const a = accent();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(a, '#FFD27A', .26)}"/><stop offset=".55" stop-color="${a}"/><stop offset="1" stop-color="${mix(a, '#000000', .14)}"/></linearGradient></defs><rect x="8" y="8" width="1008" height="1008" rx="232" fill="url(#g)"/><g transform="translate(152 152) scale(11.25)">${BRAND_GLYPH()}</g></svg>`);
  }
  try { await img.decode(); } catch { return; }
  g.clearRect(0, 0, N, N); g.drawImage(img, 0, 0, N, N);
  invoke('set_icon', { png: cv.toDataURL('image/png') }).catch(() => {});
}
function mix(h1, h2, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(h1), b = p(h2);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/* ============================================================ bulles d'aide */
let tipT;
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest('[data-tip]');
  clearTimeout(tipT); $('#tip').classList.remove('show');
  if (!t) return;
  tipT = setTimeout(() => {
    const tip = $('#tip'); tip.textContent = t.dataset.tip; tip.classList.add('show');
    const r = t.getBoundingClientRect(); const w = tip.offsetWidth;
    const railed = document.documentElement.classList.contains('side-collapsed') && t.closest('.side');
    if (railed) { tip.style.left = r.right + 10 + 'px'; tip.style.top = r.top + r.height / 2 - 13 + 'px'; }
    else { tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = r.bottom + 8 + 'px'; }
  }, 450);
});
document.addEventListener('mousedown', () => { clearTimeout(tipT); $('#tip').classList.remove('show'); });

/* ============================================================ menus et popovers */
function showMenu(anchor, items, opts = {}) {
  const m = $('#menu'); m.innerHTML = '';
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(document.createElement('hr')); continue; }
    if (it.label && !it.run) { m.append(el(`<div class="lab">${esc(it.label)}</div>`)); continue; }
    if (it.html) { const h = el(it.html); m.append(h); it.setup && it.setup(h); continue; }
    const b = el(`<button class="mi ${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''}">${it.app ? `<span class="appi" style="background:${it.app[0]}">${esc(it.app[1])}</span>` : it.icon ? ico(it.icon) : ''}<span class="t">${esc(it.text)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.k ? `<span class="k">${esc(it.k)}</span>` : ''}</button>`);
    if (it.disabled) b.disabled = true;
    b.onclick = () => { const back = menuBack; hideMenu(); back?.focus(); it.run(); };
    m.append(b);
  }
  menuBack = opts.back || null;
  if (opts.keys) menuSel(m.querySelector('.mi.on') || m.querySelector('.mi'));
  m.classList.add('show');
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let x, y;
  if (anchor instanceof Element) {
    const r = anchor.getBoundingClientRect();
    x = opts.alignRight ? r.right - mw : r.left; y = r.bottom + 6;
    if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 6);
  } else { x = anchor.x; y = anchor.y; }
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, x)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - mh - 8, y)) + 'px';
}
function hideMenu() { $('#menu').classList.remove('show'); }
/* Menus au clavier : ↑ ↓ pour choisir, Entrée pour valider, Échap pour fermer (`back` : champ qui reprend la main). */
let menuBack = null;
function menuSel(b) { $$('#menu .mi.sel').forEach((x) => x.classList.remove('sel')); b?.classList.add('sel'); b?.scrollIntoView({ block: 'nearest' }); }
function menuKey(e) {
  const items = $$('#menu .mi:not(:disabled)'); const i = items.findIndex((b) => b.classList.contains('sel'));
  if (e.key === 'ArrowDown') menuSel(items[(i + 1) % items.length]);
  else if (e.key === 'ArrowUp') menuSel(items[i <= 0 ? items.length - 1 : i - 1]);
  else if (e.key === 'Enter' && i >= 0) items[i].click();
  else return false;
  return true;
}
function showPop(anchor, html, setup) {
  const p = $('#pop'); p.innerHTML = html; hydrate(p); p.classList.add('show');
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.right - p.offsetWidth)) + 'px';
  p.style.top = r.bottom + 8 + 'px';
  setup && setup(p);
}
function hidePop() { $('#pop').classList.remove('show'); }
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest('#menu')) hideMenu();
  if (!e.target.closest('#pop') && !e.target.closest('#btn-quota')) hidePop();
});

/* ============================================================ modales */
function modal({ title, body, buttons = [], size = '', onClose, left }) {
  const v = el(`<div class="veil"><div class="modal ${size}"><div class="mhead"><h3>${esc(title)}</h3><button class="x" title="${tr('Fermer (Échap)')}">${svg('x')}</button></div><div class="mbody"></div><div class="mfoot"></div></div></div>`);
  const close = () => { v.remove(); onClose && onClose(); };
  v.querySelector('.x').onclick = close;
  v.addEventListener('mousedown', (e) => { if (e.target === v) close(); });
  const b = v.querySelector('.mbody');
  typeof body === 'string' ? (b.innerHTML = body) : b.append(body);
  hydrate(b);
  const foot = v.querySelector('.mfoot');
  if (left) { const l = el(`<div class="left"></div>`); l.append(left); foot.append(l); }
  for (const bt of buttons) {
    const x = el(`<button class="btn ${bt.cls || 'soft'}">${esc(bt.label)}</button>`);
    x.onclick = async () => {
      if (!bt.action) return close();
      x.disabled = true; const old = x.innerHTML; x.innerHTML = '<span class="spin"></span> ' + old;
      try { const r = await bt.action(v); if (r !== false) close(); } catch (e) { console.error(e); } finally { x.disabled = false; x.innerHTML = old; }
    };
    foot.append(x);
  }
  v.close = close;
  $('#layer').append(v);
  setTimeout(() => v.querySelector('input:not([type=checkbox]):not([type=radio]),textarea')?.focus(), 40);
  return v;
}
function confirmBox(title, text, ok = tr('Confirmer'), danger = false) {
  return new Promise((res) => {
    let done = false;
    modal({ title, body: `<p>${text}</p>`, size: 'sm', onClose: () => !done && res(false),
      buttons: [{ label: tr('Annuler') }, { label: ok, cls: danger ? 'danger' : 'pri', action: () => { done = true; res(true); } }] });
  });
}
function promptBox(title, value = '', label = '') {
  return new Promise((res) => {
    let done = false;
    const body = el(`<div class="field">${label ? `<label>${esc(label)}</label>` : ''}<input class="inp" value="${esc(value)}"></div>`);
    const v = modal({ title, body, size: 'sm', onClose: () => !done && res(null),
      buttons: [{ label: tr('Annuler') }, { label: tr('Valider'), cls: 'pri', action: () => { done = true; res(body.querySelector('input').value.trim()); } }] });
    body.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter') v.querySelector('.btn.pri').click(); });
  });
}
function choices(container, onPick) {
  container.querySelectorAll('.choice').forEach((c) => (c.onclick = () => {
    container.querySelectorAll('.choice').forEach((x) => x.classList.toggle('on', x === c)); onPick(c.dataset.v);
  }));
}

/* ============================================================ fenêtre et disposition */
$('#wc-min').onclick = () => WIN.minimize();
$('#wc-max').onclick = () => WIN.toggleMaximize();
$('#wc-close').onclick = () => WIN.close();
function toggleSide(force) {
  const c = force ?? !document.documentElement.classList.contains('side-collapsed');
  document.documentElement.classList.toggle('side-collapsed', c); LS.set('sideCollapsed', c);
  $('#side-handle').dataset.tip = sideTip(c);
  renderProjects();
  setTimeout(() => { fitActive(); layoutStage(); }, 260);
}
function sideTip(c = document.documentElement.classList.contains('side-collapsed')) { return c ? tr('Agrandir la barre latérale (Ctrl+Maj+B)') : tr('Réduire la barre latérale (Ctrl+Maj+B)'); }
function toggleInsp(force) {
  const off = force ?? !$('#work').classList.contains('noinsp');
  $('#work').classList.toggle('noinsp', off); LS.set('inspOff', off);
  $('#btn-insp').classList.toggle('on', !off);
  requestAnimationFrame(() => { fitActive(); layoutStage(); });
}
function toggleFocus() {
  const on = !document.documentElement.classList.contains('focus');
  document.documentElement.classList.toggle('focus', on);
  if (on) { S._preFocus = $('#work').classList.contains('noinsp'); toggleInsp(true); toast(tr('Mode focus · Ctrl+Maj+F pour revenir'), 'info'); }
  else toggleInsp(S._preFocus);
  setTimeout(fitActive, 260);
}
function initSplitter() {
  const r = document.documentElement.style;
  let w = LS.get('inspW', 440); r.setProperty('--insp-w', w + 'px');
  const h = $('#split');
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault(); h.classList.add('drag'); h.setPointerCapture(e.pointerId);
    $$('.stage iframe').forEach((f) => (f.style.pointerEvents = 'none'));
    const mv = (ev) => { const box = $('#work').getBoundingClientRect(); w = Math.max(320, Math.min(box.width - 420, box.right - 16 - ev.clientX)); r.setProperty('--insp-w', w + 'px'); fitActive(); layoutStage(); };
    const up = () => { h.classList.remove('drag'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); LS.set('inspW', w); $$('.stage iframe').forEach((f) => (f.style.pointerEvents = '')); fitActive(); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  });
  h.ondblclick = () => { w = 440; r.setProperty('--insp-w', '440px'); LS.set('inspW', w); fitActive(); layoutStage(); };
}
function setView(v) {
  if (v !== 'work') hideAgents();
  S.view = v;
  $$('.nv').forEach((b) => b.classList.toggle('on', b.dataset.view === v && (v !== 'work' || !S.activeId)));
  $$('.view').forEach((x) => x.classList.toggle('on', x.id === 'view-' + v));
  renderCrumb(); renderOpen();
  if (v === 'work') requestAnimationFrame(() => { fitActive(); layoutStage(); });
  if (v === 'env') renderEnv();
  if (v === 'settings') renderSettings();
  if (v === 'agents') renderAgents();
  if (v === 'autos') renderAutos();
  if (v === 'conn') renderConn();
  if (v === 'convs') renderConvsView();
  if (v === 'work' && !S.activeId) renderWelcome();
}

/* ============================================================ barre latérale : projets */
function lastActivity(p) { return [S.stats[p.id]?.last_activity, p.last_opened].filter(Boolean).sort().pop() || ''; }
function projectMenuItems(p) {
  const arch = p.status === 'archivé';
  return [
    !arch && { icon: 'spark', text: tr('Lancer l’IA'), run: () => { selectProject(p.id).then(() => openTab('claude')); setView('work'); } },
    !arch && { icon: 'plus', text: tr('Nouvelle tâche'), run: () => openTaskEditor({ project_id: p.id, status: 'todo' }) },
    !arch && !p.parent_id && { icon: 'plus', text: tr('Nouveau sous-projet'), run: () => openNewProject({ parent_id: p.id, space_id: p.space_id, color: p.color }) },
    !arch && { icon: 'history', text: tr('Reprendre la dernière conversation'), run: () => { selectProject(p.id); setView('work'); openTab('continue'); } },
    !arch && '-',
    { icon: 'star', text: p.favorite ? tr('Ne plus épingler') : tr('Épingler en premier'), run: () => saveProject({ ...p, favorite: !p.favorite }) },
    S.spaces.length && { icon: 'folder', text: tr('Déplacer vers un espace…'), run: () => showMenu({ x: innerWidth / 2 - 120, y: innerHeight / 3 }, [{ label: tr('Déplacer vers…') }, ...spacesSorted().map((sp) => ({ icon: sp.id === p.space_id ? 'check' : 'folder', on: sp.id === p.space_id, text: sp.name, run: async () => { await saveProject({ ...p, space_id: sp.id, parent_id: proj(p.parent_id)?.space_id === sp.id ? p.parent_id : '' }); for (const k of kidsOf(p.id)) await saveProject({ ...k, space_id: sp.id }); } })), { icon: 'x', text: tr('Sans espace'), run: () => saveProject({ ...p, space_id: '', parent_id: '' }) }]) },
    p.parent_id && { icon: 'upload', text: tr('En faire un projet principal'), run: () => saveProject({ ...p, parent_id: '' }) },
    { icon: 'edit', text: tr('Paramètres du projet…'), run: () => openProjectSettings(p) },
    { icon: 'folder', text: tr('Ouvrir le dossier'), run: () => call('open_path', { target: p.path }) },
    '-',
    { icon: 'download', text: tr('Exporter…'), run: () => openExport([p.id]) },
    { icon: 'inbox', text: tr('Ce n’est pas un projet…'), run: () => notAProject(p) },
    arch ? { icon: 'upload', text: tr('Restaurer'), run: () => restoreProject(p) } : { icon: 'archive', text: tr('Archiver…'), run: () => archiveProject(p) },
    { icon: 'trash', text: tr('Supprimer…'), danger: true, run: () => openDelete(p) },
  ];
}
async function selectProject(id) {
  const p = ctxOf(id); if (!p) return;
  const changed = S.activeId !== id;
  S.activeId = id; LS.set('active', id); S.unread[id] = 0;
  if (changed) { hideAgents(); S.ex = { hidden: S.ex.hidden, open: new Set(), sel: null }; S.noteEdit = false; }
  renderProjects(); renderCrumb(); renderTabs(); showCurrent();
  loadPreviews();
  renderIPanel();
  loadHome(p);
  if (!isPseudo(p)) invoke('mark_opened', { id }).catch(() => {});
}
/* Retour à l'accueil général : aucun projet sélectionné (les sessions ouvertes continuent en arrière-plan). */
function goHome() {
  S.activeId = null; LS.set('active', null);
  renderProjects(); renderCrumb(); renderTabs(); showCurrent(); loadPreviews(); renderIPanel();
  setView('work');
}
async function saveProject(p) {
  await call('update_project', { project: p });
  const i = S.projects.findIndex((x) => x.id === p.id);
  if (i >= 0) S.projects[i] = p; else S.projects.push(p);
  renderProjects(); renderCrumb();
  if (p.id === S.activeId) renderHome(); else if (!S.activeId && S.view === 'work') renderWelcome();
}
async function refreshStats() {
  try { S.stats = await invoke('project_stats'); } catch { S.stats = {}; }
  renderProjects();
}

/* ============================================================ en-tête */
function renderCrumb() {
  const c = $('#crumb');
  const titles = { env: 'Outils', settings: 'Réglages', agents: 'Agents', autos: 'Automatisations', conn: 'Connexions IA', convs: 'Conversations' };
  if (titles[S.view]) { c.innerHTML = `<h1>${tr(titles[S.view])}</h1>`; return; }
  const p = active();
  if (!p) { c.innerHTML = `<h1>${tr('Accueil')}</h1>`; return; }
  if (isPseudo(p)) { c.innerHTML = `<button class="crumb-home" id="crumb-home" data-tip="${tr("Retour à l'accueil")}">${ico('home')}</button><span class="sep">/</span><span>${p.pseudo === 'machine' ? tr('Machines') : p.pseudo === 'organizer' ? tr('Organisation') : tr('Sans projet')}</span><span class="sep">/</span><h1 style="font-size:15px">${esc(p.name)}</h1>`; hydrate(c); $('#crumb-home').onclick = goHome; return; }
  const g = S.git[p.id];
  const par = p.parent_id && proj(p.parent_id);
  c.innerHTML = `<button class="crumb-home" id="crumb-home" data-tip="${tr("Retour à l'accueil")}">${ico('home')}</button><span class="sep">/</span>${spaceOf(p) ? `<span>${esc(spaceOf(p).name)}</span><span class="sep">/</span>` : ''}${par ? `<button class="lnk" id="crumb-par">${esc(par.name)}</button><span class="sep">/</span>` : ''}
    <button class="pname" id="crumb-p" data-tip="${tr('Actions du projet')}"><span>${esc(p.name)}</span>${ico('chev')}</button>
    ${g?.is_repo ? `<span class="branch">${ico('git')}${esc(g.branch || tr('détaché'))}${g.changes.length ? ` <span class="chg">· ${g.changes.length}</span>` : ''}</span>` : ''}
    ${p.status === 'archivé' ? `<span class="badge warn">${tr('Archivé')}</span>` : ''}`;
  hydrate(c);
  $('#crumb-p').onclick = (e) => showMenu(e.currentTarget, projectMenuItems(p));
  $('#crumb-home').onclick = goHome;
  $('#crumb-par') && ($('#crumb-par').onclick = () => selectProject(par.id));
}

/* ============================================================ onglets et terminaux */
/* Terminal : thèmes modernes, assortis à l'interface et à la couleur principale. */
function termLight() { return (S.settings.term_theme || 'auto') === 'auto' && resolvedTheme() === 'light'; }
function termTheme() {
  const a = accent();
  if (termLight()) return {
    background: '#FBFBFD', foreground: '#1F2433', cursor: a, cursorAccent: '#FFFFFF', selectionBackground: mix(a, '#FFFFFF', .78), selectionInactiveBackground: '#E6E8EF',
    black: '#1F2433', red: '#D93A41', green: '#16884F', yellow: '#A86A00', blue: '#2F6BFF', magenta: '#8B47D9', cyan: '#0B8A91', white: '#7A8093',
    brightBlack: '#8A90A3', brightRed: '#E5484D', brightGreen: '#1FA563', brightYellow: '#C27C00', brightBlue: '#4C82FF', brightMagenta: '#A25CEB', brightCyan: '#13A3AB', brightWhite: '#3A4052',
  };
  return {
    background: '#0F1117', foreground: '#E4E7EF', cursor: a, cursorAccent: '#0F1117', selectionBackground: mix(a, '#0F1117', .62), selectionInactiveBackground: '#262B36',
    black: '#1C2029', red: '#FF6B70', green: '#4ADE97', yellow: '#F7C35F', blue: '#6EA8FF', magenta: '#C79BFF', cyan: '#4FD6CF', white: '#D3D7E1',
    brightBlack: '#5F6779', brightRed: '#FF9397', brightGreen: '#7BEBB4', brightYellow: '#FFD98A', brightBlue: '#98C1FF', brightMagenta: '#DDBEFF', brightCyan: '#7EE5DF', brightWhite: '#FFFFFF',
  };
}
function applyTermTheme() {
  $('#terms').classList.toggle('light', termLight());
  S.tabs.forEach((t) => { if (!t.term) return; t.term.options.theme = termTheme(); t.term.options.minimumContrastRatio = termLight() ? 4.5 : 1; });
}
const projectTabs = () => S.tabs.filter((t) => t.projectId === S.activeId);
/** Notification du système (centre de notifications), seulement quand Balise n'est pas au premier plan. */
/** Notification maison (carte aux couleurs de Balise en bas à droite de l'écran), seulement si la fenêtre n'a pas le focus.
 *  n = { kind: 'done' | 'wait', title, excerpt, tab } ; un clic ramène sur l'onglet concerné. */
const notifyTabs = new Map();
function osNotify(n) {
  if (S.settings.notify === false || document.hasFocus()) return;
  if (typeof n === 'string') n = { title: n };
  const p = n.tab ? ctxOf(n.tab.projectId) : null;
  const key = 'n' + Date.now();
  if (n.tab) { notifyTabs.clear(); notifyTabs.set(key, n.tab); }
  const mark = $('#logo-mark');
  const img = mark?.querySelector('img');
  const logo = img && img.src.startsWith('data:') ? img.src : mark?.querySelector('svg')?.outerHTML || '';
  invoke('notify_os', { n: { kind: n.kind || 'done', title: n.title || '', body: '', excerpt: (n.excerpt || '').slice(0, 300), project: p && !isPseudo(p) ? p.name : '', color: p?.color || '', key,
    app_name: appName(), theme: resolvedTheme(), accent: accent(), logo, lang: I18N.lang } }).catch(() => {});
}
listen('notify-open', (e) => {
  const t = notifyTabs.get(e.payload); if (!t || !S.tabs.includes(t)) return;
  goTab(t);
});
function currentTab() { const t = S.activeTab[S.activeId]; return t && S.tabs.includes(t) ? t : null; }
function tabName(t) { return t.customTitle || t.title; }
/** Affiche une session ouverte, quel que soit son projet. */
function goTab(t) {
  if (!S.tabs.includes(t)) return;
  S.activeTab[t.projectId] = t;
  if (S.activeId !== t.projectId) selectProject(t.projectId);
  setView('work'); renderTabs(); showCurrent();
}
/** « Espace › Projet » d'une session ou d'une conversation. */
function whereLabel(pid) { const p = ctxOf(pid || 'free'); return p ? [isPseudo(p) ? '' : pathLabel(p), p.name].filter(Boolean).join(' › ') : ''; }
const openTabs = () => S.tabs.filter((t) => t.alive);
/** État d'une session ouverte : attend une réponse, travaille, a terminé sans avoir été relue. */
const tabState = (t) => (t.chat?.pend.length ? 'wait' : t.busy || agentsRunning(t).length ? 'busy' : t.fresh ? 'fresh' : '');
const TAB_STATES = { wait: 'attend ta réponse', busy: 'l’IA travaille', fresh: 'terminé, à lire' };
/** Sessions ouvertes de tous les projets, dans la barre latérale : un clic (ou Ctrl+1 à 9) pour passer de l'une à l'autre. */
let openSig = '';
function renderOpen() {
  const box = $('#olist'); if (!box) return;
  const list = openTabs(); const cur = S.view === 'work' ? currentTab() : null;
  $('#open-sect').classList.toggle('hidden', !list.length && !S.toReopen?.length);
  rememberTabs();
  const html = list.map((t, i) => {
    const p = ctxOf(t.projectId); const st = tabState(t); const na = agentsRunning(t).length; const where = [na ? trn(na, '{n} agent', '{n} agents') : '', whereLabel(t.projectId)].filter(Boolean).join(' · ');
    const key = i < 9 ? (IS_MAC ? '⌘' : 'Ctrl+') + (i + 1) : '';
    const tip = [tabName(t), where, st && tr(TAB_STATES[st]), key].filter(Boolean).join(' · ');
    const ic = t.kind === 'shell' || t.kind === 'ssh' || isPseudo(p) ? `<span class="picon" style="width:26px;height:26px;border-radius:8px;background:${esc(p?.color || '#475569')}">${svg(t.kind === 'shell' ? 'term' : t.kind === 'ssh' ? 'server' : p?.pseudo === 'organizer' ? 'spark' : 'chat')}</span>` : projIcon(p || {}, 26);
    return `<div class="osess ${t === cur ? 'on' : ''}" data-i="${i}" role="button" title="${esc(tip)}"><span class="oi">${ic}${st ? `<i class="os ${st}"></i>` : ''}</span><span class="tx"><b>${esc(tabName(t))}</b><small>${esc(where)}</small></span>${key ? `<kbd>${i + 1}</kbd>` : ''}<button class="x" title="${tr('Fermer')}">${svg('x')}</button></div>`;
  }).join('');
  if (html === openSig) return; // rien de neuf : ne pas reconstruire sous la souris
  openSig = html; box.innerHTML = html;
}
function bindOpen() {
  const box = $('#olist'); const at = (e) => { const r = e.target.closest('.osess'); return r && openTabs()[+r.dataset.i]; };
  box.addEventListener('click', (e) => { const t = at(e); if (t) e.target.closest('.x') ? closeTab(t) : goTab(t); });
  box.addEventListener('auxclick', (e) => { const t = at(e); if (t && e.button === 1) closeTab(t); });
  box.addEventListener('contextmenu', (e) => { const t = at(e); if (!t) return; e.preventDefault(); showMenu({ x: e.clientX, y: e.clientY }, [
    { icon: 'edit', text: tr('Renommer…'), run: async () => { const n = await promptBox(tr('Renommer l’onglet'), tabName(t)); if (n) { t.customTitle = n; renderTabs(); } } },
    { icon: 'x', text: tr('Fermer'), run: () => closeTab(t) },
  ]); });
}
function renderTabs() {
  renderOpen();
  const bar = $('#tabsbar'); bar.innerHTML = '';
  const p = active();
  if (!p) return;
  const cur = currentTab();
  const tabs = el('<div class="tabs"></div>');
  const home = el(`<button class="tab home ${cur ? '' : 'on'}" data-tip="${p.pseudo === 'machine' ? tr('Machine') : tr('Page du projet')}">${ico(p.pseudo === 'machine' ? 'server' : p.pseudo === 'free' ? 'chat' : p.pseudo === 'organizer' ? 'spark' : 'over')}<span class="tn">${esc(p.name)}</span></button>`);
  home.onclick = () => { S.activeTab[S.activeId] = null; renderTabs(); showCurrent(); };
  tabs.append(home);
  for (const t of projectTabs()) {
    const kindIco = t.kind === 'shell' ? 'term' : t.kind === 'ssh' ? 'server' : null;
    const b = el(`<div class="tab ${t === cur ? 'on' : ''}" title="${esc(t.osTitle || tabName(t))}">
      ${kindIco ? ico(kindIco) : `<span class="st ${!t.alive ? 'dead' : t.busy ? 'busy' : ''}"></span>`}
      <span class="tn">${esc(tabName(t))}</span>${t.fresh ? '<span class="pipf"></span>' : ''}<button class="x" title="${tr('Fermer (Ctrl+Maj+W)')}">${svg('x')}</button></div>`);
    b.onclick = (e) => { if (e.target.closest('.x')) return closeTab(t); S.activeTab[S.activeId] = t; renderTabs(); showCurrent(); };
    b.ondblclick = async () => { const n = await promptBox(tr('Renommer l’onglet'), tabName(t)); if (n) { t.customTitle = n; renderTabs(); } };
    b.onauxclick = (e) => { if (e.button === 1) closeTab(t); };
    b.oncontextmenu = (e) => { e.preventDefault(); showMenu({ x: e.clientX, y: e.clientY }, [
      { icon: 'edit', text: tr('Renommer…'), run: () => b.ondblclick() },
      t.alive && t.kind !== 'shell' && t.kind !== 'ssh' && !isPseudo(p) && { icon: 'book', text: tr('Résumer dans les notes du projet'), run: () => { S.activeTab[S.activeId] = t; showCurrent(); sendSummary(); } },
      { icon: 'x', text: tr('Fermer'), run: () => closeTab(t) },
    ]); };
    tabs.append(b);
  }
  bar.append(tabs);
  const archived = p.status === 'archivé';
  if (!archived) {
    const add = el(`<button class="tadd" data-tip="${tr('Nouvel onglet')}">${svg('plus')}</button>`);
    add.onclick = () => showMenu(add, newTabItems());
    bar.append(add);
  }
  bar.append(el('<div class="grow"></div>'));
  if (!archived && cur && p.host !== 'local') {
    const res = el(`<button class="btn">${ico('history')}${tr('Reprendre')}<span class="caret">${svg('chev')}</span></button>`);
    res.onclick = () => resumeMenu(res);
    const nw = el(`<button class="btn pri" data-tip="${tr('Ctrl+Maj+T')}">${ico('plus')}${tr('Nouvelle session')}</button>`);
    nw.onclick = () => openTab('claude');
    const ag = el(`<button class="btn" id="btn-agents" data-tip="${tr('Agents de ce projet')} (Alt+3)">${ico('bot')}${tr('Agents')}<span class="agc hidden"></span><span class="caret">${svg('chev')}</span></button>`);
    ag.onclick = () => toggleAgents();
    bar.append(ag, res, nw);
    agentPip();
  }
  tabs.scrollLeft = 1e5;
}
function newTabItems() {
  const hosts = (S.env?.ssh?.hosts || []).filter((h) => !h.pattern);
  const cx = active();
  if (cx?.pseudo === 'machine') return cx.host === 'local' ? [{ icon: 'term', text: tr('Nouveau terminal'), run: () => openTab('shell') }] : [{ icon: 'spark', text: tr('Lancer l’IA sur {host}', { host: cx.host }), k: tr('Ctrl+Maj+T'), run: () => openTab('claude') }, { icon: 'server', text: tr('Nouveau terminal sur {host}', { host: cx.host }), run: () => openTab('ssh', { host: cx.host }) }, { icon: 'term', text: tr('Terminal sur cet ordinateur'), run: () => openTab('shell') }];
  const provs = S.providers.filter((x) => x.enabled && x.id !== activeProvider()?.id);
  const ags = S.agents.filter((a) => !a.project_id || a.project_id === S.activeId);
  return [
    { label: tr('Lancer l’IA') },
    { icon: 'spark', text: activeProvider()?.name || tr('Connexion par défaut'), k: tr('Ctrl+Maj+T'), run: () => openTab('claude') },
    ...provs.map((x) => ({ icon: 'link', text: x.name, run: () => openTab('claude', { providerId: x.id }) })),
    !isPseudo(cx) && { icon: 'history', text: tr('Reprendre une conversation…'), run: () => resumeMenu($('#ph-run2') || $('#tabsbar')) },
    ags.length && '-', ags.length && { label: tr('Agents') },
    ...ags.slice(0, 8).map((a) => ({ icon: 'bot', text: a.name, run: () => openTab('claude', { agentId: a.id }) })),
    '-',
    { icon: 'term', text: tr('Terminal'), run: () => openTab('shell') },
    hosts.length && '-', hosts.length && { label: tr('Terminal sur une machine') },
    ...hosts.map((h) => ({ icon: 'server', text: h.name + (h.user ? ` · ${h.user}` : ''), run: () => openTab('ssh', { host: h.name }) })),
  ];
}
async function resumeMenu(anchor) {
  const p = active(); if (!p) return;
  showMenu(anchor, [{ label: tr('Chargement des conversations…') }], { alignRight: true });
  const list = S.home[p.id]?.sessions || (await invoke('list_sessions', { path: p.path }).catch(() => []));
  if (!$('#menu').classList.contains('show')) return;
  showMenu(anchor, [
    { icon: 'history', text: tr('Dernière conversation'), k: list[0] ? ago(list[0].modified) : '', run: () => openTab('continue'), disabled: !list.length },
    list.length && '-', list.length && { label: tr('Conversations récentes') },
    ...list.slice(0, 10).map((s) => ({ icon: 'chat', text: s.title, k: ago(s.modified), run: () => openTab('resume', { resume: s.id, title: s.title }) })),
    list.length > 10 && '-', list.length > 10 && { icon: 'home', text: tr('Toutes les conversations ({n})', { n: list.length }), run: () => { S.activeTab[S.activeId] = null; renderTabs(); showCurrent(); } },
  ], { alignRight: true });
}
async function openTab(kind, opts = {}) {
  const p = active(); if (!p) return toast(tr('Choisis d’abord un projet.'), 'info');
  if (p.status === 'archivé') return toast(tr('Ce projet est archivé : restaure-le d’abord.'), 'info');
  if (p.pseudo === 'machine' && !['shell', 'ssh', 'ssh-setup'].includes(kind)) {
    if (p.host === 'local') kind = 'shell';
    else if (!opts.ready) {
      const go = () => { selectProject(p.id); openTab(kind, { ...opts, ready: true }); };
      if (!(await machineReady(p.host, go))) return;
      if (S.activeId !== p.id) return; // parti ailleurs pendant la vérification
    }
  }
  if (S.view !== 'work') setView('work');
  {
    const agent = opts.agentId ? S.agents.find((a) => a.id === opts.agentId) : null;
    const provider = providerOf(agent?.provider_id || opts.providerId);
    if (useChat(kind, provider, opts)) {
      const title = agent ? agent.name : opts.title ? opts.title.slice(0, 40) : { claude: provider?.name || tr('Session'), continue: tr('Reprise'), resume: tr('Reprise') }[kind];
      return openChatTab(p, kind, opts, agent, provider, title);
    }
  }
  const pane = el('<div class="term-pane"><div class="term-host"></div><div class="tfoot"></div></div>');
  const host = pane.firstChild;
  $('#terms').append(pane);
  const term = new Terminal({
    fontFamily: '"Geist Mono", "Cascadia Mono", Consolas, monospace', fontSize: S.settings.font_size || 14, lineHeight: 1.32, letterSpacing: 0,
    fontWeight: 400, fontWeightBold: 650, theme: termTheme(), minimumContrastRatio: termLight() ? 4.5 : 1,
    cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2, cursorInactiveStyle: 'outline',
    scrollback: 20000, allowProposedApi: true, smoothScrollDuration: 0, drawBoldTextInBrightColors: false, rescaleOverlappingGlyphs: true,
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon((ev, uri) => call('open_path', { target: uri })));
  try { term.loadAddon(new Unicode11Addon.Unicode11Addon()); term.unicode.activeVersion = '11'; } catch {}
  const agent = opts.agentId ? S.agents.find((a) => a.id === opts.agentId) : null;
  const provider = providerOf(agent?.provider_id || opts.providerId);
  const ai = provider?.name || tr('Session');
  const title = agent ? agent.name : opts.title ? opts.title.slice(0, 40) : { claude: ai, continue: tr('Reprise'), resume: tr('Reprise'), shell: tr('Terminal'), ssh: opts.host || 'SSH' }[kind];
  const tab = { id: null, projectId: p.id, kind: kind === 'ssh-setup' ? 'ssh' : kind, onExit: opts.onExit, title, taskId: opts.taskId || null, sessionId: opts.resume || null, term, fit, pane, alive: true, busy: false, busySince: 0, started: Date.now(), agent, provider: kind === 'shell' || kind.startsWith('ssh') ? null : provider };
  S.tabs.push(tab); S.activeTab[p.id] = tab;
  renderTabs(); showCurrent();
  term.open(host);
  try { const gl = new WebglAddon.WebglAddon(); gl.onContextLoss(() => gl.dispose()); term.loadAddon(gl); } catch {}
  renderTermFoot(tab);
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(r));
  try { fit.fit(); } catch {}
  let id;
  try {
    id = await invoke('pty_spawn', { req: { project_id: p.id, kind, resume: opts.resume || opts.host || null, cols: term.cols, rows: term.rows, agent_id: agent?.id || null, provider_id: opts.providerId || null, task_id: opts.taskId || null } });
  } catch (e) {
    term.write(`\r\n\x1b[31m${tr('Impossible de démarrer : {err}', { err: e })}\x1b[0m\r\n`);
    tab.alive = false; renderTabs();
    return;
  }
  tab.id = id;
  (S.pending[id] || []).forEach((c) => term.write(c)); delete S.pending[id];
  term.onData((d) => tab.alive && invoke('pty_write', { id, data: d }).catch(() => {}));
  term.onResize(({ cols, rows }) => tab.alive && invoke('pty_resize', { id, cols, rows }).catch(() => {}));
  term.onTitleChange((t) => { if (t && kind !== 'shell') { tab.osTitle = t; } });
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    if (modKey(e) && !e.shiftKey && e.key.toLowerCase() === 'c' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false; }
    if (modKey(e) && e.key.toLowerCase() === 'v') return false;
    if (e.shiftKey && !modKey(e) && e.key === 'Enter') { invoke('pty_write', { id, data: '\x1b\r' }); return false; }
    if (isAppShortcut(e)) return false;
    return true;
  });
  renderProjects();
  setTimeout(() => { try { fit.fit(); } catch {} }, 300);
  term.focus();
}
function b64(b) { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function onPtyData({ id, data }) {
  const bytes = b64(data);
  const t = S.tabs.find((x) => x.id === id);
  if (!t) { (S.pending[id] ||= []).push(bytes); return; }
  t.term.write(bytes);
  if (t.kind === 'shell' || t.kind === 'ssh') return;
  if (!t.busy) { t.busy = true; t.busySince = Date.now(); renderTabs(); renderProjects(); }
  clearTimeout(t.idleT);
  t.idleT = setTimeout(() => {
    t.busy = false; renderTabs(); renderProjects();
    const long = Date.now() - t.busySince > 12000;
    const hidden = !document.hasFocus() || currentTab() !== t || S.view !== 'work';
    if (long && hidden && S.settings.notify !== false) {
      const p = ctxOf(t.projectId);
      const msg = t.agent ? tr('{ai} a terminé dans « {name} »', { ai: t.agent.name, name: p?.name }) : tr('Tâche terminée dans « {name} »', { name: p?.name });
      toast(msg, 'ok', () => goTab(t));
      osNotify({ kind: 'done', title: t.agent ? tr('{ai} a terminé', { ai: t.agent.name }) : tr('Tâche terminée'), tab: t });
      if (!document.hasFocus()) WIN.requestUserAttention(2).catch(() => {});
    }
    if (t.taskId) reloadTasks().then(refreshTaskViews);
  }, 1800);
}
function onPtyExit({ id, code }) {
  const t = S.tabs.find((x) => x.id === id); if (!t) return;
  t.alive = false; t.busy = false;
  t.term.write(`\r\n\x1b[90m${code != null ? tr('— Session terminée (code {code}). Ferme l’onglet ou relance-la. —', { code }) : tr('— Session terminée. Ferme l’onglet ou relance-la. —')}\x1b[0m\r\n`);
  renderTabs(); renderProjects(); renderTermFoot(t);
  if (t.taskId) reloadTasks().then(refreshTaskViews);
  t.onExit?.(t);
}
/** Barre d'état discrète sous le terminal : connexion, agent, modèle, contexte. */
function renderTermFoot(t) {
  const f = t.pane.querySelector('.tfoot'); if (!f) return;
  if (t.kind === 'shell' || t.kind === 'ssh') { f.innerHTML = `<span class="tf">${svg(t.kind === 'ssh' ? 'server' : 'term')}${esc(t.kind === 'ssh' ? t.title : S.settings.shell_cmd || (OS_NAME === 'Windows' ? 'PowerShell' : 'Terminal'))}</span><span class="grow"></span><span class="tf dim">${esc(ctxOf(t.projectId)?.pseudo === 'machine' ? '' : ctxOf(t.projectId)?.path || '')}</span>`; return; }
  // Statut remonté par Claude Code, seulement s'il date de cette session (pas d'une session précédente du projet).
  const raw = t.provider?.kind === 'cli' || t.isChat ? null : sessionStatus(t.projectId);
  const st = raw && new Date(raw.at).getTime() >= (t.started || 0) - 5000 ? raw : null;
  const cw = t.isChat ? null : st?.context_window?.used_percentage; // en chat, le modèle et le contexte sont dans la zone de saisie
  const model = t.isChat ? '' : st?.model?.display_name || t.agent?.model || t.provider?.model || '';
  const cost = t.isChat && t.chat?.apiKey && t.chat.cost ? `<span class="tf" data-tip="${tr('Coût de la conversation (clé API)')}">${svg('gauge')}${esc(t.chat.cost.toLocaleString(I18N.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }))}</span>` : '';
  const prov = t.provider || (t.isChat ? providerOf(null) : null);
  // Dans le chat, la connexion est un bouton : nouvelle session avec une autre IA.
  const tag = t.isChat ? 'button' : 'span';
  f.innerHTML = `<${tag} class="tf conn ${t.isChat ? 'tfb' : ''}" data-a="conn" ${t.isChat ? `data-tip="${tr('Changer de connexion IA')}"` : ''}><span class="cdot ${t.alive ? '' : 'off'}"></span>${esc(prov?.name || tr('IA'))}${t.isChat ? svg('chev') : ''}</${tag}>
    ${t.agent ? `<span class="tf">${svg('bot')}${esc(t.agent.name)}</span>` : ''}
    ${model ? `<span class="tf">${svg('spark')}${esc(prettyModel(model))}</span>` : ''}
    <span class="grow"></span>
    ${cost}
    ${cw != null && t.alive ? `<span class="tf ctx" data-tip="${tr('Contexte utilisé par la conversation')}"><span class="mini"><i style="width:${Math.min(100, cw)}%"></i></span>${fmtPct(Math.round(cw))}</span>` : ''}
    <span class="tf dim">${esc(ctxOf(t.projectId)?.pseudo === 'machine' ? tr('agit sur {name} par SSH', { name: ctxOf(t.projectId).name }) : ctxOf(t.projectId)?.path || '')}</span>`;
  if (t.isChat) {
    hydrate(f);
    f.querySelector('[data-a=conn]').onclick = (e) => chatConnMenu(t, e.currentTarget);
  }
}
/** « claude-opus-4-7[1m] » → « Opus 4.7 » ; les autres noms restent tels quels. */
function prettyModel(m) {
  const x = String(m || '').match(/^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?!\d)/i);
  if (!x) return String(m || '');
  return x[1][0].toUpperCase() + x[1].slice(1).toLowerCase() + ' ' + x[2] + (x[3] ? '.' + x[3] : '');
}
function chatConnMenu(t, anchor) {
  const prov = t.provider || providerOf(null);
  const provs = S.providers.filter((x) => x.enabled);
  showMenu(anchor, [
    { label: tr('Nouvelle session avec…') },
    ...provs.map((x) => ({ icon: x.kind === 'cli' ? 'term' : 'link', text: x.name, sub: x.id === prov?.id ? tr('connexion de cette session') : x.model || '', on: x.id === prov?.id, run: () => openTab('claude', { providerId: x.id }) })),
    '-',
    { icon: 'plug', text: tr('Gérer les connexions IA'), run: () => setView('conn') },
  ]);
}
function showCurrent() {
  const p = active(); const cur = currentTab();
  S.tabs.forEach((t) => t.pane.classList.toggle('on', t === cur));
  $('#terms').classList.toggle('on', !!cur);
  $('#terms').classList.toggle('chatmode', !!cur?.isChat);
  $('#home').classList.toggle('on', !cur);
  if (cur?.fresh && S.view === 'work') { cur.fresh = false; renderTabs(); }
  if (!p) renderWelcome();
  $('#work').classList.toggle('noctx', !p || p.pseudo === 'machine' || p.pseudo === 'organizer');
  if (cur) requestAnimationFrame(() => { if (cur.chat) return cur.chat.focus(); try { cur.fit.fit(); } catch {} cur.term.focus(); });
}
function fitActive() { const t = currentTab(); if (t?.fit) { try { t.fit.fit(); } catch {} } }
async function closeTab(t, force = false) {
  if (!force && t.alive && t.kind !== 'shell' && t.kind !== 'ssh' && !(await confirmBox(tr('Fermer cette session ?'), tr('La conversation reste disponible dans <b>Reprendre</b>.'), tr('Fermer')))) return;
  if (t.id) await invoke(t.isChat ? 'chat_kill' : 'pty_kill', { id: t.id }).catch(() => {});
  t.term?.dispose(); t.pane.remove();
  const sibs = S.tabs.filter((x) => x.projectId === t.projectId);
  const i = sibs.indexOf(t);
  S.tabs = S.tabs.filter((x) => x !== t);
  if (S.activeTab[t.projectId] === t) S.activeTab[t.projectId] = sibs[i + 1] || sibs[i - 1] || null;
  renderTabs(); showCurrent(); renderProjects();
  if (!currentTab()) loadHome(active());
}
function insertIntoTerminal(text) {
  const t = currentTab();
  if (!t || !t.alive || !t.id) { toast(tr('Aucune session active : lance d’abord l’IA.'), 'info'); return false; }
  if (t.chat) { t.chat.insert(text); return true; }
  invoke('pty_write', { id: t.id, data: text }); t.term.focus(); return true;
}
const insertPaths = (paths) => insertIntoTerminal(paths.map(quotePath).join(' ') + ' ');
async function sendSummary() {
  const p = active(); const t = currentTab();
  if (!t || !t.alive || t.kind === 'shell' || t.kind === 'ssh' || isPseudo(p)) return toast(tr('Ouvre une session IA active dans un projet pour la résumer.'), 'info');
  let note = p.note_path;
  if (!note) { const np = await call('create_note', { id: p.id }); Object.assign(p, np); note = np.note_path; }
  const msg = tr("Mets à jour les notes du projet ({note}) avec un résumé concis de cette session : objectif, décisions prises, état actuel, prochaines étapes, infos techniques utiles (chemins, commandes, accès). Remplace ce qui est obsolète au lieu d'empiler, garde la fiche courte et structurée, et mets à jour le champ updated du frontmatter.", { note });
  if (t.chat) await t.chat.send(msg);
  else {
    await invoke('pty_write', { id: t.id, data: msg });
    setTimeout(() => invoke('pty_write', { id: t.id, data: '\r' }), 250);
    t.term.focus();
  }
  toast(tr('Résumé demandé à l’IA'), 'ok');
}

/* ============================================================ accueil */
async function loadHome(p) {
  if (!p) return;
  const id = p.id;
  renderHome();
  if (p.host === 'local' || p.pseudo === 'organizer') return;
  if (p.pseudo === 'free' || p.pseudo === 'machine') { S.home[id] = { sessions: await invoke('list_sessions', { path: p.path }).catch(() => []) }; if (S.activeId === id) renderHome(); return; }
  const [sessions, git, note] = await Promise.all([
    invoke('list_sessions', { path: p.path }).catch(() => []),
    p.status === 'archivé' ? Promise.resolve({ is_repo: false, changes: [] }) : invoke('git_info', { path: p.path }).catch(() => ({ is_repo: false, changes: [] })),
    p.note_path ? invoke('read_text', { path: p.note_path, max: 6000 }).catch(() => null) : Promise.resolve(null),
  ]);
  S.home[id] = { sessions, note }; S.git[id] = git;
  // Nouveautés sur le dépôt distant ? (fetch discret, au plus une fois toutes les 5 minutes par projet)
  if (git?.remote && Date.now() - (S.gitFetched[id] || 0) > 300000) {
    S.gitFetched[id] = Date.now();
    invoke('git_fetch', { path: p.path }).then(async (ok) => {
      if (!ok) return;
      const g2 = await invoke('git_info', { path: p.path }).catch(() => null);
      if (g2 && (g2.behind !== git.behind || g2.ahead !== git.ahead)) { S.git[id] = g2; if (S.activeId === id) { renderHome(); renderCrumb(); } }
    }).catch(() => {});
  }
  if (S.activeId === id) { renderHome(); renderCrumb(); if (S.ipanel === 'files') renderExplorer(); }
}

/* ============================================================ inspecteur */
function showIPanel(name) {
  S.ipanel = name; LS.set('ipanel', name);
  $$('#itabs button').forEach((b) => b.classList.toggle('on', b.dataset.p === name));
  $$('.ipanel').forEach((x) => x.classList.toggle('on', x.id === 'p-' + name));
  if (name === 'preview') { $('#pv-pip').classList.remove('on'); requestAnimationFrame(layoutStage); }
  renderIPanel();
}
function renderIPanel() {
  ({ files: renderExplorer, preview: () => {} }[S.ipanel] || (() => {}))();
}

/* ---------------- aperçu */
function pvKind(pv) {
  if (pv.kind === 'html' && (pv.path || !pv.content)) return 'web';
  if (pv.kind === 'html') return 'web';
  if (pv.kind === 'url') return 'web';
  return pv.kind;
}
function kindFromPath(path) {
  const e = extOf(path);
  if (e === 'html' || e === 'htm') return 'html';
  if (e === 'svg') return 'svg';
  if (IMG.includes(e)) return 'image';
  if (VIDEO.includes(e)) return 'video';
  if (AUDIO.includes(e)) return 'audio';
  if (e === 'pdf') return 'pdf';
  if (e === 'md' || e === 'markdown') return 'markdown';
  if (e === 'mmd' || e === 'mermaid') return 'mermaid';
  if (TEXT.includes(e) || !e) return 'text';
  return null;
}
async function loadPreviews() {
  const p = active();
  S.previews = p && p.pseudo !== 'machine' ? await invoke('list_previews', { projectId: p.id }).catch(() => []) : [];
  if (S.previews.length) await openPreview(S.previews[0].id);
  else { S.pv = null; renderPreview(null); }
}
async function openPreview(id) {
  const p = active(); if (!p) return;
  const pv = await call('get_preview', { projectId: p.id, id });
  renderPreview(pv);
}
const pvIcon = (v) => { const k = v.kind === 'file' ? kindFromPath(v.path) : v.kind; return KIND_ICON[k === 'html' || k === 'url' ? 'web' : k] || 'file'; };
function renderRecents() {
  const r = $('#recents'); r.innerHTML = '';
  const cur = S.pv, n = S.previews.length;
  // Bouton fixe à gauche : la liste complète, avec recherche (les étiquettes seules deviennent illisibles au-delà de quelques aperçus).
  if (n > 1) {
    const all = el(`<button class="chip all" data-tip="${tr('Tous les aperçus')}">${ico('history')}<span>${n}</span></button>`);
    all.onclick = (e) => previewListMenu(e.currentTarget);
    r.append(all);
  }
  if (cur && cur.transient) {
    const c = el(`<button class="chip tmp on" data-tip="${tr('Aperçu temporaire — épingle-le pour le garder')}">${ico(KIND_ICON[pvKind(cur)] || 'file')}<span>${esc(cur.title)}</span></button>`);
    r.append(c);
  }
  for (const v of S.previews.slice(0, 30)) {
    const c = el(`<button class="chip ${cur && cur.id === v.id ? 'on' : ''}" data-tip="${esc(v.title)} · ${esc(fmtDate(v.created))}">${ico(pvIcon(v))}<span>${esc(v.title)}</span></button>`);
    c.onclick = () => openPreview(v.id);
    r.append(c);
  }
  const on = r.querySelector('.chip.on:not(.all)');
  if (on) requestAnimationFrame(() => on.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
}
function previewListMenu(anchor) {
  const p = active(); if (!p) return;
  const items = S.previews.map((v) => ({ icon: pvIcon(v), text: v.title, sub: fmtDate(v.created), on: S.pv && S.pv.id === v.id, run: () => openPreview(v.id), _q: (v.title + ' ' + (v.path || '')).toLowerCase() }));
  showMenu(anchor, [
    { html: `<div class="msearch">${ico('search')}<input placeholder="${tr('Rechercher un aperçu…')}" spellcheck="false"></div>`, setup: (h) => {
      const inp = h.querySelector('input'); setTimeout(() => inp.focus(), 0);
      inp.oninput = () => { const q = inp.value.trim().toLowerCase(); const bs = [...$('#menu').querySelectorAll('.mi')]; items.forEach((it, i) => { if (bs[i]) bs[i].hidden = !!q && !it._q.includes(q); }); };
      inp.onkeydown = (e) => { if (e.key === 'Enter') { const b = [...$('#menu').querySelectorAll('.mi')].find((x) => !x.hidden); b && b.click(); } else if (e.key === 'Escape') hideMenu(); };
    } },
    { label: trn(items.length, '{n} aperçu, du plus récent au plus ancien', '{n} aperçus, du plus récent au plus ancien') },
    ...items,
  ]);
}
$('#recents').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.currentTarget.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

let pvSeq = 0, mmdSeq = 0, webWatch = null, stageLayout = null;
function layoutStage() { stageLayout && stageLayout(); }
new ResizeObserver(() => layoutStage()).observe($('#stage'));

async function renderPreview(pv) {
  const seq = ++pvSeq;
  S.pv = pv;
  clearInterval(webWatch); webWatch = null; stageLayout = null;
  renderRecents();
  const bar = $('#pvbar'), ctrl = $('#pvctrl'), stage = $('#stage'), info = $('#finfo');
  ctrl.innerHTML = ''; info.innerHTML = ''; stage.className = 'stage'; stage.innerHTML = '';
  if (!pv) {
    bar.innerHTML = '';
    stage.innerHTML = `<div class="empty"><b>${tr('Rien à afficher pour l’instant')}</b><span>${tr('Les schémas, pages et images que l’IA affiche apparaissent ici.')}</span>
      <div class="ex">${tr('« Montre-moi le planning de la campagne sous forme de schéma »')}</div>
      <span style="font-size:12.5px;margin-top:8px">${tr('Tu peux aussi cliquer sur un fichier dans l’onglet Fichiers.')}</span></div>`;
    return;
  }
  const kind = pv.kind === 'file' ? kindFromPath(pv.path) : pv.kind;
  pv = { ...pv, kind };
  S.pv = pv;
  const vk = pvKind(pv);
  bar.innerHTML = `<span class="nm" title="${esc(pv.path || pv.url || pv.title)}">${esc(pv.title)}</span><span class="badge">${esc(KIND_LABEL[vk] ? tr(KIND_LABEL[vk]) : vk)}</span><span class="grow"></span>
    <button class="btn sm soft" id="pv-open">${ico('ext')}${tr('Ouvrir avec')}<span class="caret">${svg('chev')}</span></button>
    <button class="sq ghost" id="pv-more" data-tip="${tr('Plus d’options')}">${ico('more')}</button>`;
  hydrate(bar);
  $('#pv-open').onclick = (e) => openWithMenu(e.currentTarget, pv);
  $('#pv-more').onclick = (e) => showMenu(e.currentTarget, previewMoreItems(pv), { alignRight: true });
  try {
    if (vk === 'web') await renderWeb(pv, seq);
    else if (kind === 'image' || kind === 'svg') await renderImage(pv, seq);
    else if (kind === 'mermaid') await renderMermaid(pv, seq);
    else if (kind === 'video') await renderVideo(pv, seq);
    else if (kind === 'audio') await renderAudio(pv, seq);
    else if (kind === 'pdf') { const u = await invoke('serve_url', { path: pv.path }); if (seq !== pvSeq) return; stage.innerHTML = `<iframe class="doc" src="${esc(u)}"></iframe>`; fileInfo(pv, []); }
    else if (kind === 'markdown') {
      const md = pv.content || (pv.path ? await invoke('read_text', { path: pv.path }) : '');
      if (seq !== pvSeq) return;
      const f = document.createElement('iframe'); f.className = 'doc'; f.setAttribute('sandbox', 'allow-popups'); f.srcdoc = mdDoc(md); stage.append(f);
      const nw = md.split(/\s+/).filter(Boolean).length;
      fileInfo(pv, [`<span>${trn(nw, '{n} mot', '{n} mots', { n: fmtNum(nw) })}</span>`]);
    } else if (kind === 'diff') {
      const pre = el('<pre class="code"></pre>');
      pre.innerHTML = (pv.content || '').split('\n').map((l) => `<span class="${l.startsWith('+') && !l.startsWith('+++') ? 'add' : l.startsWith('-') && !l.startsWith('---') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}">${esc(l)}</span>`).join('\n');
      stage.append(pre);
    } else {
      const txt = pv.content || (pv.path ? await invoke('read_text', { path: pv.path, max: 600000 }) : '');
      if (seq !== pvSeq) return;
      const pre = el('<pre class="code"></pre>'); pre.textContent = txt; stage.append(pre);
      const nl = txt.split('\n').length;
      fileInfo(pv, [`<span>${trn(nl, '{n} ligne', '{n} lignes', { n: fmtNum(nl) })}</span>`]);
    }
  } catch (e) {
    if (seq !== pvSeq) return;
    stage.innerHTML = `<div class="err"><b>${tr('Impossible d’afficher cet aperçu.')}</b><br>${esc(String(e?.message || e))}</div>`;
  }
}
async function fileInfo(pv, parts) {
  const info = $('#finfo'); const seq = pvSeq;
  const extra = [];
  if (pv.path) { const m = await invoke('file_meta', { path: pv.path }).catch(() => null); if (m?.exists) extra.push(`<span>${fmtSize(m.size)}</span>`); }
  if (seq !== pvSeq) return;
  const when = pv.created ? `<span>${pv.transient ? esc(ago(pv.created)) : tr('affiché {ago}', { ago: esc(ago(pv.created)) })}</span>` : '';
  info.innerHTML = [...parts, ...extra, when, pv.path ? `<span title="${esc(pv.path)}">${esc(pv.path)}</span>` : ''].filter(Boolean).join('');
}
function previewMoreItems(pv) {
  const p = active();
  return [
    { icon: 'expand', text: tr('Plein écran'), k: 'F11', run: toggleStageFull },
    (pv.kind === 'url' || pvKind(pv) === 'web') && { icon: 'window', text: tr('Ouvrir dans une fenêtre'), run: () => openInWindow(pv) },
    pv.path && { icon: 'insert', text: tr('Insérer le chemin dans la session'), run: () => insertPaths([pv.path]) },
    pv.path && { icon: 'copy', text: tr('Copier le chemin'), run: () => { navigator.clipboard.writeText(pv.path); toast(tr('Chemin copié'), 'ok'); } },
    '-',
    pv.transient && p && { icon: 'pin', text: tr('Garder dans l’historique'), run: () => pinPreview(pv) },
    pv.id && p && { icon: 'trash', text: tr('Retirer de l’historique'), danger: true, run: async () => { await call('delete_preview', { projectId: p.id, id: pv.id }); toast(tr('Aperçu retiré'), 'ok'); loadPreviews(); } },
  ];
}
function toggleStageFull() {
  const st = $('#stage'); const on = !st.classList.contains('full');
  st.classList.toggle('full', on);
  $('.full-exit')?.remove();
  if (on) { const b = el(`<button class="btn sm full-exit">${ico('shrink')}${tr('Quitter le plein écran')}</button>`); b.onclick = toggleStageFull; st.append(b); }
  requestAnimationFrame(layoutStage);
}
async function openInWindow(pv) {
  let url = pv.url;
  if (!url && pv.path) url = await call('serve_url', { path: pv.path });
  if (!url && pv.content) { const f = `${S.dataDir}\\view\\apercu-${Date.now()}.html`; await call('write_text', { path: f, content: pv.content }); url = await call('serve_url', { path: f }); }
  if (url) call('open_url_window', { url, title: pv.title });
}
async function pinPreview(pv) {
  const p = active(); if (!p) return;
  let preview;
  if (pv.path) preview = { project_id: p.id, kind: 'file', title: pv.title, path: pv.path };
  else if (pv.kind === 'diff') preview = { project_id: p.id, kind: 'markdown', title: pv.title, content: '```diff\n' + pv.content + '\n```' };
  else preview = { project_id: p.id, kind: pv.kind === 'text' ? 'markdown' : pv.kind, title: pv.title, content: pv.content, url: pv.url };
  await call('add_preview', { preview });
}
async function openWithMenu(anchor, pv) {
  const target = pv.path || pv.url || '';
  if (!target && pv.content) {
    return showMenu(anchor, [
      { icon: 'window', text: tr('Ouvrir dans une fenêtre'), run: () => openInWindow(pv) },
      { icon: 'globe', text: tr('Ouvrir dans le navigateur'), run: async () => { const ext = { mermaid: 'mmd', markdown: 'md', svg: 'svg' }[pv.kind] || 'html'; const f = `${S.dataDir}\\view\\apercu-${Date.now()}.${ext}`; await call('write_text', { path: f, content: pv.content }); call('open_path', { target: f }); } },
      { icon: 'copy', text: tr('Copier le contenu'), run: () => { navigator.clipboard.writeText(pv.content); toast(tr('Contenu copié'), 'ok'); } },
    ], { alignRight: true });
  }
  const isUrl = !pv.path;
  showMenu(anchor, [{ label: tr('Recherche des applications…') }], { alignRight: true });
  const apps = await invoke('open_with_apps', { ext: isUrl ? 'html' : extOf(pv.path) }).catch(() => []);
  if (!$('#menu').classList.contains('show')) return;
  showMenu(anchor, [
    { label: tr('Ouvrir {name} avec', { name: baseName(target) }) },
    { icon: 'ext', text: isUrl ? tr('Navigateur par défaut') : tr('Application par défaut'), run: () => call('open_path', { target }) },
    ...apps.map((a) => ({ app: APP_STYLE[a.name] || ['#64748B', initials(a.name)], text: a.name, run: () => call('open_with', { exe: a.exe, path: target }) })),
    '-',
    !isUrl && { icon: 'folder', text: tr('Afficher dans le dossier'), run: () => call('open_path', { target, reveal: true }) },
    !isUrl && { icon: 'more', text: tr('Choisir une autre application…'), run: () => call('open_with_dialog', { path: target }) },
    isUrl && { icon: 'copy', text: tr('Copier l’adresse'), run: () => { navigator.clipboard.writeText(target); toast(tr('Adresse copiée'), 'ok'); } },
  ], { alignRight: true });
}

/* --- site web : vues ordinateur / tablette / mobile */
async function renderWeb(pv, seq) {
  const stage = $('#stage'), ctrl = $('#pvctrl');
  let src = pv.url || '', srcdoc = null;
  if (pv.path) src = await invoke('serve_url', { path: pv.path });
  else if (!pv.url) srcdoc = pv.content;
  if (seq !== pvSeq) return;
  let device = S.device || S.settings.default_device || 'pc';
  ctrl.innerHTML = `<div class="seg inline" id="devseg">${Object.entries(DEVICES).map(([k, d]) => `<button data-d="${k}">${tr(d.label)}</button>`).join('')}</div>
    <button class="sq" id="dev-rot" data-tip="${tr('Pivoter')}">${ico('rotate')}</button>
    <button class="sq" id="dev-rel" data-tip="${tr('Recharger')}">${ico('reload')}</button>
    <button class="sq" id="dev-full" data-tip="${tr('Plein écran')}">${ico('expand')}</button>
    <div class="url"><span class="okd"></span><span>${esc(src ? src.replace(/^https?:\/\/127\.0\.0\.1:\d+\/fs\/[^/]+\/\d+\//, 'local › ') : tr('contenu généré par l’IA'))}</span></div>`;
  hydrate(ctrl);
  const frame = document.createElement('iframe');
  if (srcdoc != null) { frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms allow-modals'); frame.srcdoc = srcdoc; } else {
    // Site affiché : il ne peut pas rediriger la fenêtre de Balise (pas de allow-top-navigation).
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-downloads');
    frame.src = src;
  }
  const wrap = el('<div class="device"></div>');
  stage.append(wrap);
  const setup = () => {
    $$('#devseg button').forEach((b) => b.classList.toggle('on', b.dataset.d === device));
    $('#dev-rot').disabled = device === 'pc';
    const d = DEVICES[device]; const rot = S.rotated && device !== 'pc';
    const w = rot ? d.h : d.w, h = rot ? d.w : d.h;
    wrap.className = 'device ' + (device === 'pc' ? 'bframe' : 'dframe');
    frame.style.width = w + 'px'; frame.style.height = h + 'px';
    if (!wrap.contains(frame)) { if (device === 'pc') wrap.append(el('<div class="bb"><i></i><i></i><i></i></div>')); wrap.append(frame); }
    if (device === 'pc' && !wrap.querySelector('.bb')) wrap.prepend(el('<div class="bb"><i></i><i></i><i></i></div>'));
    if (device !== 'pc') wrap.querySelector('.bb')?.remove();
    stageLayout = () => {
      const W = stage.clientWidth - 28, H = stage.clientHeight - 28; if (W <= 0 || H <= 0) return;
      const fw = wrap.offsetWidth, fh = wrap.offsetHeight;
      const s = Math.min(W / fw, H / fh, 1);
      wrap.style.transform = `translate(${(stage.clientWidth - fw * s) / 2}px,${(stage.clientHeight - fh * s) / 2}px) scale(${s})`;
      $('#finfo').querySelector('.zoomv') && ($('#finfo').querySelector('.zoomv').textContent = fmtPct(Math.round(s * 100)));
    };
    requestAnimationFrame(layoutStage);
    fileInfo(pv, [`<span><b>${w} × ${h}</b></span>`, `<span class="zoomv"></span>`, pv.path ? `<span>${tr('Rechargement auto')}</span>` : '']).then(layoutStage);
  };
  $$('#devseg button').forEach((b) => (b.onclick = () => { device = b.dataset.d; S.device = device; LS.set('device', device); setup(); }));
  $('#dev-rot').onclick = () => { S.rotated = !S.rotated; setup(); };
  const reload = () => { if (srcdoc != null) { frame.srcdoc = srcdoc; } else { frame.src = src.split('?')[0] + '?_r=' + Date.now(); } };
  $('#dev-rel').onclick = reload;
  $('#dev-full').onclick = toggleStageFull;
  setup();
  if (pv.path) {
    let last = await invoke('latest_mtime', { path: pv.path }).catch(() => 0);
    webWatch = setInterval(async () => {
      if (S.ipanel !== 'preview' || document.hidden || seq !== pvSeq) return;
      const m = await invoke('latest_mtime', { path: pv.path }).catch(() => last);
      if (m > last) { last = m; reload(); }
    }, 1500);
  }
}
/* --- image / svg / schéma : zoom et déplacement */
function zoomable(node, natural) {
  const wrap = el('<div class="zoom-wrap"></div>'); const inner = el('<div class="zoom-inner"></div>');
  inner.append(node); wrap.append(inner);
  let s = 1, x = 0, y = 0, fitted = true;
  const bar = el(`<div class="zoombar"><button data-z="-">−</button><button data-z="pct" class="pct">${fmtPct(100)}</button><button data-z="+">+</button><button data-z="fit">${tr('Ajuster')}</button><button data-z="1">1:1</button></div>`);
  const apply = () => { inner.style.transform = `translate(${x}px,${y}px) scale(${s})`; bar.querySelector('.pct').textContent = fmtPct(Math.round(s * 100)); };
  const size = () => natural ? natural() : { w: inner.scrollWidth, h: inner.scrollHeight };
  const fitIt = () => {
    const W = wrap.clientWidth, H = wrap.clientHeight; const { w, h } = size(); if (!w || !h || !W) return;
    s = Math.min((W - 40) / w, (H - 40) / h, 1.5); x = (W - w * s) / 2; y = (H - h * s) / 2; fitted = true; apply();
  };
  const zoomAt = (k, mx = wrap.clientWidth / 2, my = wrap.clientHeight / 2) => { x = mx - (mx - x) * k; y = my - (my - y) * k; s *= k; fitted = false; apply(); };
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); const r = wrap.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.zoombar')) return;
    const sx = e.clientX - x, sy = e.clientY - y; wrap.setPointerCapture(e.pointerId);
    const mv = (m) => { x = m.clientX - sx; y = m.clientY - sy; fitted = false; apply(); };
    const up = () => { wrap.removeEventListener('pointermove', mv); wrap.removeEventListener('pointerup', up); };
    wrap.addEventListener('pointermove', mv); wrap.addEventListener('pointerup', up);
  });
  wrap.addEventListener('dblclick', (e) => !e.target.closest('.zoombar') && fitIt());
  bar.onclick = (e) => {
    const z = e.target.dataset.z; if (!z) return;
    if (z === '+') zoomAt(1.25); else if (z === '-') zoomAt(0.8); else if (z === 'fit' || z === 'pct') fitIt();
    else if (z === '1') { const W = wrap.clientWidth, H = wrap.clientHeight; const { w, h } = size(); s = 1; x = (W - w) / 2; y = (H - h) / 2; fitted = false; apply(); }
  };
  wrap.append(bar);
  stageLayout = () => fitted && fitIt();
  wrap.fitIt = fitIt;
  return wrap;
}
async function renderImage(pv, seq) {
  const stage = $('#stage');
  let srcUrl;
  if (pv.path) srcUrl = await invoke('read_data_url', { path: pv.path });
  else srcUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pv.content || '');
  if (seq !== pvSeq) return;
  const img = new Image(); img.src = srcUrl; img.draggable = false;
  await img.decode().catch(() => {});
  if (seq !== pvSeq) return;
  let w = img.naturalWidth || 800, h = img.naturalHeight || 600;
  if (pv.kind === 'svg' && (!img.naturalWidth || img.naturalWidth < 50)) { w = 800; h = 600; }
  img.style.width = w + 'px'; img.style.height = h + 'px';
  stage.classList.add('checker');
  const z = zoomable(img, () => ({ w, h })); stage.append(z);
  requestAnimationFrame(() => z.fitIt());
  fileInfo(pv, [`<span><b>${img.naturalWidth || '?'} × ${img.naturalHeight || '?'}</b></span>`, `<span>${esc((extOf(pv.path) || 'svg').toUpperCase())}</span>`]);
}
async function renderMermaid(pv, seq) {
  const src = pv.content || (pv.path ? await invoke('read_text', { path: pv.path }) : '');
  const { svg: out } = await mermaid.render('mmd' + ++mmdSeq, src);
  if (seq !== pvSeq) return;
  const holder = el('<div class="mmd"></div>'); holder.innerHTML = svgSafe(out);
  const sv = holder.querySelector('svg'); const vb = sv?.viewBox?.baseVal;
  let w = 800, h = 600;
  if (sv && vb && vb.width) { sv.style.removeProperty('max-width'); /* Mermaid 13 met ses couleurs dans « style » : on ne retire que la largeur max */ w = vb.width; h = vb.height; sv.setAttribute('width', w); sv.setAttribute('height', h); }
  const z = zoomable(holder, () => ({ w, h })); $('#stage').append(z);
  requestAnimationFrame(() => z.fitIt());
  fileInfo(pv, [`<span><b>${tr('Schéma Mermaid')}</b></span>`]);
}
async function renderVideo(pv, seq) {
  const u = await invoke('serve_url', { path: pv.path });
  if (seq !== pvSeq) return;
  const box = el(`<div class="center-box"><video controls preload="metadata" src="${esc(u)}"></video></div>`);
  $('#stage').append(box);
  const v = box.querySelector('video');
  fileInfo(pv, []);
  v.addEventListener('loadedmetadata', () => fileInfo(pv, [`<span><b>${v.videoWidth} × ${v.videoHeight}</b></span>`, `<span>${fmtDur(v.duration)}</span>`]));
}
async function renderAudio(pv, seq) {
  const u = await invoke('serve_url', { path: pv.path });
  if (seq !== pvSeq) return;
  const box = el(`<div class="center-box"><div class="audio"><div class="row"><div class="ai">${svg('music')}</div><div style="min-width:0"><b>${esc(pv.title)}</b><span class="dim" style="font-size:12.5px">${esc(extOf(pv.path).toUpperCase())}</span></div></div><audio controls preload="metadata" src="${esc(u)}"></audio></div></div>`);
  $('#stage').append(box);
  const a = box.querySelector('audio');
  fileInfo(pv, []);
  a.addEventListener('loadedmetadata', () => fileInfo(pv, [`<span><b>${fmtDur(a.duration)}</b></span>`]));
}
function mdDoc(md) {
  const cs = getComputedStyle(document.documentElement); const v = (n) => cs.getPropertyValue(n).trim();
  return `<!doctype html><meta charset="utf-8"><style>
  @font-face{font-family:Geist;src:url(fonts/Geist-Variable.woff2)}
  body{font:14px/1.7 Geist,"Segoe UI",sans-serif;background:${v('--card')};color:${v('--ink2')};padding:22px 28px;max-width:860px;margin:auto}
  h1,h2,h3{color:${v('--ink')};letter-spacing:-.02em;line-height:1.25}a{color:${v('--tint-ink')}}
  code{font-family:"Cascadia Mono",Consolas,monospace;background:${v('--soft')};padding:1px 6px;border-radius:6px;font-size:12.5px}
  pre{background:${v('--soft')};padding:12px 14px;border-radius:12px;overflow:auto}pre code{background:none;padding:0}
  table{border-collapse:collapse}td,th{border:1px solid ${v('--line')};padding:5px 9px}
  blockquote{border-left:3px solid ${accent()};margin:0;padding-left:12px;color:${v('--mut')}}img{max-width:100%}hr{border:0;border-top:1px solid ${v('--line')}}
  </style>${marked.parse(md.replace(/^---[\s\S]*?---\s*/, ''))}`;
}
function onPreview(pv) {
  if (pv.project_id === S.activeId) {
    S.previews.unshift(pv);
    renderPreview(pv);
    if (S.ipanel !== 'preview') $('#pv-pip').classList.add('on');
    if ($('#work').classList.contains('noinsp')) pvToast(pv, tr('Nouvel aperçu : {title}', { title: pv.title }), () => { toggleInsp(false); showIPanel('preview'); });
  } else {
    S.unread[pv.project_id] = (S.unread[pv.project_id] || 0) + 1;
    renderProjects();
    const op = proj(pv.project_id);
    pvToast(pv, tr('Nouvel aperçu dans « {name} » : {title}', { name: op?.name || '?', title: pv.title }), () => { selectProject(pv.project_id); setView('work'); toggleInsp(false); showIPanel('preview'); });
  }
}
/** Une seule notification par projet quand l'IA génère plusieurs aperçus d'affilée. */
const pvBurst = {};
function pvToast(pv, one, go) {
  const b = pvBurst[pv.project_id] = Date.now() - (pvBurst[pv.project_id]?.at || 0) < 10000 ? pvBurst[pv.project_id] : { n: 0 };
  b.n++; b.at = Date.now();
  const op = proj(pv.project_id);
  const msg = b.n === 1 ? one : pv.project_id === S.activeId ? trn(b.n, '{n} nouvel aperçu', '{n} nouveaux aperçus') + ' · ' + pv.title
    : tr('{count} dans « {name} »', { count: trn(b.n, '{n} nouvel aperçu', '{n} nouveaux aperçus'), name: op?.name || '?' });
  toast(msg, 'info', go, 'pv:' + pv.project_id);
}
async function previewFile(path) {
  const kind = kindFromPath(path);
  if (!kind) { toast(tr('Pas d’aperçu pour ce type de fichier : utilise « Ouvrir avec ».'), 'info'); return; }
  if (S.ipanel !== 'preview') showIPanel('preview');
  renderPreview({ kind, title: baseName(path), path, content: '', transient: true });
}

/* ---------------- fichiers */
function fileIcon(e) {
  if (e.is_dir) return 'folder';
  const k = kindFromPath(e.path);
  return { image: 'img', svg: 'img', video: 'film', audio: 'music', pdf: 'pdf', html: 'globe', markdown: 'doc', mermaid: 'flow', text: 'code' }[k] || 'file';
}
async function renderExplorer() {
  const p = active(); const tree = $('#extree'); const head = $('#exhead');
  if (!p || p.pseudo === 'machine') { head.innerHTML = ''; tree.innerHTML = `<div class="empty">${tr('Sélectionne un projet')}</div>`; return; }
  const gch = new Map(); const gi = S.git[p.id];
  if (gi?.is_repo) for (const [st, f] of gi.changes) gch.set(f.replace(/^"|"$/g, '').split(' -> ').pop().replace(/\//g, SEP).toLowerCase(), st.trim() === '??' ? 'N' : st.trim()[0]);
  const rel = (path) => path.slice(p.path.length + 1).toLowerCase();
  head.innerHTML = `<span class="root" title="${esc(p.path)}">${esc(baseName(p.path) || p.path)}</span>
    <button class="sq ghost ${S.ex.hidden ? 'on' : ''}" id="ex-hid" data-tip="${tr('Fichiers cachés')}">${ico('eye')}</button>
    <button class="sq ghost" id="ex-ref" data-tip="${tr('Rafraîchir')}">${ico('reload')}</button>
    <button class="sq ghost" id="ex-open" data-tip="${tr('Ouvrir le dossier')}">${ico('ext')}</button>`;
  hydrate(head);
  $('#ex-hid').onclick = () => { S.ex.hidden = !S.ex.hidden; renderExplorer(); };
  $('#ex-ref').onclick = renderExplorer;
  $('#ex-open').onclick = () => call('open_path', { target: S.ex.sel || p.path, reveal: !!S.ex.sel });
  if (p.status === 'archivé') { tree.innerHTML = `<div class="empty">${tr('Projet archivé')}</div>`; return; }
  const frag = document.createDocumentFragment();
  const walk = async (dir, depth) => {
    let entries;
    try { entries = await invoke('list_dir', { path: dir, hidden: S.ex.hidden }); } catch (e) { frag.append(el(`<div class="empty">${esc(String(e))}</div>`)); return; }
    for (const e of entries) {
      const open = S.ex.open.has(e.path);
      const row = el(`<div class="ex-row ${S.ex.sel === e.path ? 'sel' : ''}" style="padding-left:${6 + depth * 16}px" title="${esc(e.path)}">
        <span class="tw ${open ? 'open' : ''}">${e.is_dir ? svg('chevr') : ''}</span><span class="fi ${e.is_dir ? 'dir' : ''}">${svg(fileIcon(e))}</span><span class="nm">${esc(e.name)}</span>${!e.is_dir && gch.has(rel(e.path)) ? `<span class="gbadge ${gch.get(rel(e.path))}" title="${tr('Modifié (git)')}">${gch.get(rel(e.path))}</span>` : e.is_dir && [...gch.keys()].some((k) => k.startsWith(rel(e.path) + SEP)) ? `<span class="gdot" title="${tr('Contient des modifications')}"></span>` : ''}${e.is_dir ? '' : `<span class="sz">${fmtSize(e.size)}</span>`}</div>`);
      row.dataset.path = e.path; row.dataset.dir = e.is_dir ? '1' : '';
      bindExRow(row, e);
      frag.append(row);
      if (e.is_dir && open) await walk(e.path, depth + 1);
    }
  };
  await walk(p.path, 0);
  tree.innerHTML = '';
  if (!frag.childNodes.length) tree.append(el(`<div class="empty">${tr('Dossier vide')}</div>`));
  tree.append(frag);
}
function bindExRow(row, e) {
  row.addEventListener('click', () => {
    S.ex.sel = e.path; $$('.ex-row.sel').forEach((r) => r.classList.remove('sel')); row.classList.add('sel');
    if (e.is_dir) { S.ex.open.has(e.path) ? S.ex.open.delete(e.path) : S.ex.open.add(e.path); renderExplorer(); }
    else { previewFile(e.path); }
  });
  row.addEventListener('dblclick', () => { if (!e.is_dir) insertPaths([e.path]); });
  row.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    showMenu({ x: ev.clientX, y: ev.clientY }, [
      { icon: 'insert', text: tr('Insérer le chemin dans la session'), run: () => insertPaths([e.path]) },
      !e.is_dir && { icon: 'eye', text: tr('Aperçu'), run: () => previewFile(e.path) },
      !e.is_dir && { icon: 'pin', text: tr('Garder dans l’historique d’aperçus'), run: () => pinPreview({ path: e.path, title: e.name }) },
      !e.is_dir && { icon: 'ext', text: tr('Ouvrir avec…'), run: () => openWithMenu({ x: ev.clientX, y: ev.clientY }, { path: e.path, title: e.name }) },
      { icon: 'copy', text: tr('Copier le chemin'), run: () => navigator.clipboard.writeText(e.path) },
      '-',
      { icon: 'folder', text: tr('Afficher dans le dossier'), run: () => call('open_path', { target: e.path, reveal: true }) },
    ]);
  });
  row.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const sx = ev.clientX, sy = ev.clientY; let dragging = false; const ghost = $('#drag-ghost');
    const mv = (m) => {
      if (!dragging && Math.hypot(m.clientX - sx, m.clientY - sy) > 6) { dragging = true; document.body.classList.add('dragging'); ghost.textContent = '↳ ' + e.name; ghost.classList.add('show'); }
      if (dragging) { ghost.style.left = m.clientX + 12 + 'px'; ghost.style.top = m.clientY + 10 + 'px'; currentTab()?.pane.classList.toggle('drop', !!document.elementFromPoint(m.clientX, m.clientY)?.closest('#terms')); }
    };
    const up = (u) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      if (!dragging) return;
      document.body.classList.remove('dragging'); ghost.classList.remove('show'); currentTab()?.pane.classList.remove('drop');
      if (document.elementFromPoint(u.clientX, u.clientY)?.closest('#terms')) insertPaths([e.path]);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}
/* glisser-déposer depuis Windows */
function clearDrop() { $('#extree').classList.remove('drop'); S.tabs.forEach((t) => t.pane.classList.remove('drop')); }
function dropTarget(pos) {
  if (!pos) return { kind: 'terminal' };
  const r = devicePixelRatio || 1; const n = document.elementFromPoint(pos.x / r, pos.y / r);
  if (n?.closest('#extree') && S.ipanel === 'files') return { kind: 'explorer', row: n.closest('.ex-row') };
  return { kind: 'terminal' };
}
function markDrop(pos) {
  clearDrop(); const t = dropTarget(pos); const hint = $('#drop-hint');
  if (t.kind === 'explorer') { $('#extree').classList.add('drop'); hint.textContent = tr('Dépose pour copier dans le projet'); }
  else { currentTab()?.pane.classList.add('drop'); hint.textContent = currentTab()?.chat ? tr('Dépose pour joindre au message') : currentTab() ? tr('Dépose pour insérer le chemin dans la session') : tr('Ouvre une session pour y déposer des fichiers'); }
}
async function onDrop({ paths, position }) {
  $('#drop-hint').classList.remove('show'); clearDrop();
  if (!paths?.length) return;
  const t = dropTarget(position); const p = active();
  if (t.kind === 'explorer' && p) {
    let dest = p.path;
    if (t.row) dest = t.row.dataset.dir ? t.row.dataset.path : t.row.dataset.path.replace(/[\\/][^\\/]+$/, '');
    const done = await call('copy_into', { paths, dest });
    toast(trn(done.length, '{n} élément copié dans le projet', '{n} éléments copiés dans le projet'), 'ok');
    if (dest !== p.path) S.ex.open.add(dest);
    renderExplorer();
  } else if (currentTab()?.chat) currentTab().chat.dropPaths(paths);
  else insertPaths(paths);
}
document.addEventListener('paste', async (e) => {
  if (!e.target.closest?.('.term-pane')) return;
  const items = [...(e.clipboardData?.items || [])];
  const img = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
  if (!img || items.some((i) => i.kind === 'string' && i.type === 'text/plain')) return;
  e.preventDefault(); e.stopPropagation();
  const buf = new Uint8Array(await img.getAsFile().arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const path = await call('save_capture', { data: btoa(bin), ext: (img.type.split('/')[1] || 'png').replace('jpeg', 'jpg') });
  insertPaths([path]); toast(tr('Image collée dans la session'), 'ok');
}, true);

/* ---------------- fiche Obsidian */

/* ---------------- git */

/* ============================================================ utilisation (quota) */
function parseReset(r) {
  if (r == null) return null;
  const d = typeof r === 'number' ? new Date(r < 1e12 ? r * 1000 : r) : new Date(r);
  return isNaN(d) ? null : d;
}
function fmtReset(d) {
  if (!d) return '';
  const now = new Date(); const same = d.toDateString() === now.toDateString();
  return same ? tr('à {time}', { time: d.toLocaleTimeString(I18N.locale, { hour: '2-digit', minute: '2-digit' }) }) : d.toLocaleString(I18N.locale, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
}
function ring(pct, size = 22, stroke = 5) {
  const r = 18 - stroke / 2 - 1, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  const col = pct < 15 ? 'var(--bad)' : pct < 35 ? 'var(--warn)' : 'var(--orange)';
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 36 36"><circle cx="18" cy="18" r="${r}" fill="none" stroke="var(--hover)" stroke-width="${stroke}"/><circle cx="18" cy="18" r="${r}" fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 18 18)"/></svg>`;
}
function limits() {
  const rl = S.usage?.limits?.rate_limits; if (!rl) return null;
  const f = (x) => x && x.used_percentage != null ? { left: Math.max(0, 100 - x.used_percentage), reset: parseReset(x.resets_at) } : null;
  return { five: f(rl.five_hour), week: f(rl.seven_day) };
}
function sessionStatus(pid) { return (S.usage?.sessions || []).find((s) => s.project_id === pid); }
async function refreshUsage() {
  S.usage = await invoke('usage').catch(() => null);
  S.tabs.forEach(renderTermFoot);
  paintQuota();
}
/** Limites du forfait reçues d'une session chat : affichées tout de suite, sans attendre le terminal. */
function setLiveLimits(rl) {
  if (!rl.five_hour && !rl.seven_day) return;
  S.liveLimits = { rate_limits: rl, at: new Date().toISOString() };
  paintQuota();
  if ($('#pop').classList.contains('show') && $('#pop .qrow, #pop .qnote')) openQuota();
}
function paintQuota() {
  if (S.liveLimits && !(S.usage?.limits && new Date(S.usage.limits.at) > new Date(S.liveLimits.at))) S.usage = { sessions: [], ...S.usage, limits: S.liveLimits };
  const b = $('#btn-quota'); const L = limits(); const st = sessionStatus(S.activeId);
  if (L?.five) b.innerHTML = `${ring(L.five.left)}<span>${tr('{pct} restant', { pct: `<b>${fmtPct(Math.round(L.five.left))}</b>` })}</span>`;
  else if (st?.context_window?.used_percentage != null) b.innerHTML = `${ring(100 - st.context_window.used_percentage)}<span>${tr('Contexte {pct}', { pct: `<b>${fmtPct(Math.round(st.context_window.used_percentage))}</b>` })}</span>`;
  else b.innerHTML = `${svg('gauge').replace('<svg', '<svg class="ring"')}<span>${tr('Utilisation')}</span>`;
}
function openQuota() {
  const ch = currentTab()?.chat;
  const L = limits(); const p = active();
  const st = ch ? (ch.ctx == null ? null : { context_window: { used_percentage: ch.ctx }, model: { display_name: ch.modelInfo()?.displayName || prettyModel(ch.model) } }) : sessionStatus(S.activeId);
  const row = (x, label) => x ? `<div class="qrow">${ring(x.left, 44, 4)}<div>${tr('{pct} restant', { pct: `<span class="v">${fmtPct(Math.round(x.left))}</span>` })}<small>${label}${x.reset ? ' · ' + tr('réinitialisation {when}', { when: esc(fmtReset(x.reset)) }) : ''}</small></div></div>` : '';
  const cw = st?.context_window; const cost = st?.cost;
  showPop($('#btn-quota'), `<h4>${tr('Utilisation de l’IA')}</h4>
    <div class="sub">${S.usage?.limits ? tr('Mis à jour {ago}', { ago: esc(ago(S.usage.limits.at)) }) : tr('Limites de l’abonnement Claude, remontées pendant tes sessions')}</div>
    ${L ? row(L.five, tr('Fenêtre de 5 h')) + row(L.week, tr('Semaine')) : `<div class="qnote">${S.usage?.sessions?.length ? tr('Ta connexion n’a pas encore transmis les limites de ton forfait (disponible avec un abonnement Claude). Elles s’affichent après le premier échange d’une session lancée depuis {app} (ta version ou ton type de compte ne les fournit peut-être pas).', { app: esc(appName()) }) : tr('Ta connexion n’a pas encore transmis les limites de ton forfait (disponible avec un abonnement Claude). Elles s’affichent après le premier échange d’une session lancée depuis {app}.', { app: esc(appName()) })}</div>`}
    ${st ? `<div class="h4" style="margin-top:16px">${tr('Dernière session · {name}', { name: esc(p?.name || '') })}</div><div class="qgrid">
      <div><b>${cw?.used_percentage != null ? fmtPct(Math.round(cw.used_percentage)) : '—'}</b><small>${tr('du contexte utilisé')}</small></div>
      <div><b>${esc(st.model?.display_name || '—')}</b><small>${tr('modèle')}</small></div>
      <div><b>${cost?.total_lines_added != null ? '+' + fmtNum(cost.total_lines_added) + ' / −' + fmtNum(cost.total_lines_removed || 0) : '—'}</b><small>${tr('lignes modifiées')}</small></div>
      <div><b>${cost?.total_duration_ms ? fmtDur(cost.total_duration_ms / 1000) : '—'}</b><small>${tr('durée')}</small></div></div>` : ''}
    <a href="#" class="qlink" id="q-env">${tr('Voir l’activité détaillée →')}</a>`, (pop) => {
    pop.querySelector('#q-env').onclick = (e) => { e.preventDefault(); hidePop(); setView('env'); };
  });
}

/* ============================================================ environnement */
async function loadEnv(force) {
  if (S.env && !force) return S.env;
  S.env = await invoke('env_info').catch(() => null);
  renderMe(); if (typeof renderMachines === 'function') renderMachines();
  return S.env;
}
/* ============================================================ réglages */
let saveT;
function saveSettingsSoon() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => { await call('save_settings', { settings: S.settings }); toast(tr('Réglages enregistrés'), 'ok'); }, 600);
}
/** Ré-applique la langue courante à toute l'interface visible (après un changement dans les réglages). */
function relocalize() {
  applyI18n(document);
  S.providers = localProviders(S.providers);
  $('#btn-theme').dataset.tip = themeTip();
  $('#side-handle').dataset.tip = sideTip();
  renderProjects(); renderCrumb(); renderTabs();
  S.tabs.forEach(renderTermFoot);
  refreshUsage();
  renderPreview(S.pv);
  if (S.ipanel === 'files') renderExplorer();
  if (active() && typeof renderHome === 'function') renderHome();
  if (typeof renderMe === 'function') renderMe();
  if (typeof renderMachines === 'function') renderMachines();
  setView(S.view);
}
/** Onglet de réglages affiché (mémorisé). */
const setTab = () => { const t = LS.get('setTab', 'general'); return ['general', 'look', 'term', 'data', 'keys', 'about'].includes(t) ? t : 'general'; };
function showSetSec(k) {
  $$('#view-settings .set-sec').forEach((x) => x.classList.toggle('on', x.dataset.sec === k));
  $$('#view-settings .set-nav button').forEach((b) => b.classList.toggle('on', b.dataset.sec === k));
}
function renderSettings() {
  const s = S.settings; const page = $('#view-settings');
  const theme = s.theme || 'system';
  const langs = [['', tr('Automatique (système)')], ['fr', 'Français'], ['en', 'English']];
  const keys = [['Ctrl K', 'Palette de commandes (hors terminal)'], ['Ctrl Maj P', 'Palette de commandes (partout)'], ['Ctrl Maj T', 'Lancer l’IA'], ['Ctrl Maj W', 'Fermer l’onglet'], ['Ctrl Tab', 'Onglet suivant'], ['Ctrl 1 à 9', 'Passer d’une session ouverte à l’autre'], ['Ctrl Maj M', 'Modèle et effort (chat)'], ['Ctrl Maj B', 'Barre latérale'], ['Ctrl Maj J', 'Inspecteur'], ['Ctrl Maj F', 'Mode focus'], ['Alt 1 et 2', 'Aperçu, Fichiers'], ['Alt 3', 'Agents de ce projet'], ['Ctrl ,', 'Réglages'], ['Maj Entrée', 'Nouvelle ligne dans la session']];
  page.innerHTML = `<div class="page-in">
    <div class="ph"><div><h2>${tr('Réglages')}</h2><p>${tr('Les changements sont enregistrés automatiquement.')}</p></div></div>
    <div class="set-layout">
    <nav class="set-nav">${[['general', 'home', 'Général'], ['look', 'palette', 'Apparence'], ['term', 'term', 'Terminal et aperçu'], ['data', 'archive', 'Données'], ['keys', 'keyboard', 'Raccourcis'], ['about', 'info', 'À propos']].map(([k, i, t]) => `<button data-sec="${k}" class="${setTab() === k ? 'on' : ''}">${ico(i)}<span>${tr(t)}</span>${k === 'about' && UPDATE.last ? '<i class="upd-dot"></i>' : ''}</button>`).join('')}</nav>
    <div class="set-main">
    <section class="set-sec" data-sec="general">
      <div class="card set-card"><h3>${tr('GÉNÉRAL')}</h3>
      <div class="set"><div><h4>${tr('Langue')}</h4><p>${tr('Langue de l’interface et des réponses de l’IA.')}</p></div><div><div class="seg inline" id="st-lang">${langs.map(([k, n]) => `<button data-v="${k}" class="${(s.language || '') === k ? 'on' : ''}">${esc(n)}</button>`).join('')}</div></div></div>
      <div class="set"><div><h4>${tr('Ton nom')}</h4><p>${tr('Affiché en bas à gauche. Vide : nom du compte connecté.')}</p></div><div><input class="inp" id="st-user" maxlength="40" placeholder="${tr('Automatique')}" value="${esc(s.user_name || '')}"></div></div>
      <div class="set"><div><h4>${tr('Notifications')}</h4><p>${tr('Notification du système quand l’IA termine une longue tâche ou attend ta réponse, si Balise n’est pas au premier plan.')}</p></div><div><label class="row2" id="st-notify"><span class="toggle ${s.notify !== false ? 'on' : ''}"></span>${tr('Me prévenir quand l’IA a terminé')}</label></div></div>
      </div>
      <div class="card set-card"><h3>${tr('DÉMARRAGE ET ARRIÈRE-PLAN')}</h3>
      <div class="set"><div><h4>${tr('Démarrage')}</h4><p>${tr('Lancé discrètement à l’ouverture de la session, prêt pour les automatisations.')}</p></div><div><label class="row2" id="st-auto"><span class="toggle" id="st-auto-t"></span>${tr('Lancer {app} au démarrage de l’ordinateur', { app: esc(appName()) })}</label></div></div>
      <div class="set"><div><h4>${tr('Rester actif')}</h4><p>${tr('Pour que les automatisations continuent : fermer la fenêtre réduit {app} dans la zone de notification (barre des tâches ou barre des menus). Clic droit sur son icône › Quitter complètement.', { app: esc(appName()) })}</p></div><div><label class="row2" id="st-keep"><span class="toggle ${s.keep_running !== false ? 'on' : ''}"></span>${tr('Garder actif quand je ferme la fenêtre')}</label></div></div>
      </div>
    </section>
    <section class="set-sec" data-sec="look">
      <div class="card set-card"><h3>${tr('THÈME ET DISPOSITION')}</h3>
      <div class="set"><div><h4>${tr('Thème')}</h4><p>${tr('Clair, sombre, ou selon le système.')}</p></div>
        <div class="themes">
          <button class="th ${theme === 'light' ? 'on' : ''}" data-t="light"><div class="pv"><div class="l1"></div><div class="l2"><div class="b1" style="background:#fff;width:80%"></div><div class="b1" style="background:#FF5F1F;width:45%"></div></div></div><span>${tr('Clair')}</span></button>
          <button class="th ${theme === 'dark' ? 'on' : ''}" data-t="dark"><div class="pv"><div class="d1"></div><div class="d2"><div class="b1" style="background:#1A1D24;width:80%"></div><div class="b1" style="background:#FF5F1F;width:45%"></div></div></div><span>${tr('Sombre')}</span></button>
          <button class="th sys ${theme === 'system' ? 'on' : ''}" data-t="system"><div class="pv"><div class="l1"></div><div class="d1"></div><div class="d2"><div class="b1" style="background:#FF5F1F;width:55%"></div></div></div><span>${tr('Système')}</span></button>
        </div></div>
      <div class="set"><div><h4>${tr('Disposition')}</h4><p>${tr('Libère de la place pour le terminal.')}</p></div><div>
        <label class="row2" id="st-side"><span class="toggle ${document.documentElement.classList.contains('side-collapsed') ? 'on' : ''}"></span>${tr('Barre latérale compacte (icônes seules)')}</label>
        <label class="row2" id="st-insp"><span class="toggle ${$('#work').classList.contains('noinsp') ? '' : 'on'}"></span>${tr('Afficher le panneau de droite (aperçu, fichiers)')}</label></div></div>
      </div>
      <div class="card set-card"><h3>${tr('PERSONNALISATION')}</h3>
      <div class="set"><div><h4>${tr('Aperçu')}</h4><p>${tr('Le logo, le nom et la couleur s’appliquent à toute l’interface, au terminal et à l’icône de la barre des tâches.')}</p></div>
        <div class="brand-prev"><div class="bp light"><div class="mark brand-mark"></div><span>${esc(appName())}</span></div><div class="bp dark"><div class="mark brand-mark"></div><span>${esc(appName())}</span></div></div></div>
      <div class="set"><div><h4>${tr('Couleur principale')}</h4><p>${tr('Boutons, sélection, curseur du terminal, logo.')}</p></div>
        <div class="accents">${ACCENTS.map(([c, n]) => `<button class="acc ${accent().toLowerCase() === c.toLowerCase() ? 'on' : ''}" data-c="${c}" data-tip="${tr(n)}" style="background:${c}"></button>`).join('')}
          <label class="acc custom" data-tip="${tr('Couleur personnalisée')}"><input type="color" id="st-accent" value="${accent()}"><span>${svg('palette')}</span></label><code class="mono dim">${accent().toUpperCase()}</code></div></div>
      <div class="set"><div><h4>${tr('Nom du logiciel')}</h4><p>${tr('Affiché dans la barre latérale et le titre de la fenêtre.')}</p></div><div><input class="inp" id="st-name" maxlength="24" value="${esc(appName())}"></div></div>
      <div class="set"><div><h4>${tr('Logo')}</h4><p>${tr('Le logo Balise prend la couleur principale. Tu peux aussi utiliser ta propre image (PNG, JPG, SVG).')}</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn soft" id="st-logo">${ico('img')}${tr('Choisir une image…')}</button>${s.logo ? `<button class="btn soft" id="st-logo-reset">${ico('reload')}${tr('Revenir au logo Balise')}</button>` : ''}</div></div>
      </div>
    </section>
    <section class="set-sec" data-sec="term">
      <div class="card set-card"><h3>${tr('SESSIONS IA')}</h3>
      <div class="set"><div><h4>${tr('Affichage des sessions')}</h4><p>${tr('Chat : une conversation moderne, avec les actions de l’IA en cartes lisibles et les autorisations en boutons. Terminal : l’affichage d’origine de Claude Code, pour les habitués.')}</p></div>
        <div><div class="seg inline" id="st-view"><button data-v="chat" class="${(s.session_view || 'chat') !== 'terminal' ? 'on' : ''}">${tr('Chat')}</button><button data-v="terminal" class="${s.session_view === 'terminal' ? 'on' : ''}">${tr('Terminal')}</button></div>
        <p class="dim" style="margin:8px 0 0;font-size:12.5px">${tr('S’applique aux nouvelles sessions. Les autres outils en ligne de commande (Codex, Gemini…) restent en terminal.')}</p></div></div>
      <div class="set"><div><h4>${tr('Au démarrage, rouvrir les sessions')}</h4><p>${tr('Retrouver les conversations qui étaient ouvertes à la fermeture ou avant une mise à jour. L’IA ne reprend pas son travail toute seule : elle attend ton message.')}</p></div>
        <div><div class="seg inline" id="st-reopen">${[['ask', 'Demander'], ['always', 'Toujours'], ['never', 'Jamais']].map(([v, l]) => `<button data-v="${v}" class="${(s.reopen || 'ask') === v ? 'on' : ''}">${tr(l)}</button>`).join('')}</div></div></div>
      </div>
      <div class="card set-card"><h3>${tr('TERMINAL')}</h3>
      <div class="set"><div><h4>${tr('Couleurs du terminal')}</h4><p>${tr('Le terminal peut suivre le thème de l’interface ou rester sombre.')}</p></div><div><div class="seg inline" id="st-tt"><button data-v="auto" class="${(s.term_theme || 'auto') === 'auto' ? 'on' : ''}">${tr('Suivre le thème')}</button><button data-v="dark" class="${s.term_theme === 'dark' ? 'on' : ''}">${tr('Toujours sombre')}</button></div></div></div>
      <div class="set"><div><h4>${tr('Taille du texte')}</h4><p>${tr('Dans le terminal.')}</p></div><div class="irow" style="max-width:220px"><input class="inp" type="number" min="9" max="24" id="st-font" value="${s.font_size}"><span class="dim">px</span></div></div>
      <div class="set"><div><h4>${tr('Terminal système')}</h4><p>${tr('Pour les onglets « Terminal ».')}</p></div><div><input class="inp" id="st-shell" value="${esc(s.shell_cmd)}"></div></div>
      <div class="set"><div><h4>${tr('Connexion IA')}</h4><p>${tr('Le fournisseur, le modèle et les options avancées de lancement se règlent dans {link}.', { link: `<a href="#" id="st-goconn">${tr('Connexions IA')}</a>` })}</p></div><div></div></div>
      </div>
      <div class="card set-card"><h3>${tr('APERÇU')}</h3>
      <div class="set"><div><h4>${tr('Appareil par défaut')}</h4><p>${tr('Pour l’aperçu des sites web.')}</p></div><div><div class="seg inline" id="st-dev">${Object.entries(DEVICES).map(([k, d]) => `<button data-d="${k}" class="${(s.default_device || 'pc') === k ? 'on' : ''}">${tr(d.label)}</button>`).join('')}</div></div></div>
      <div class="set"><div><h4>${tr('Serveur local')}</h4><p>${tr('Sert l’aperçu et les outils que l’IA utilise (affichage, tâches). Redémarrage requis.')}</p></div><div class="irow" style="max-width:220px"><input class="inp" type="number" id="st-port" value="${s.mcp_port}"><span class="badge ${S.port ? 'ok' : 'warn'}">${S.port ? tr('actif · {port}', { port: S.port }) : tr('inactif')}</span></div></div>
      </div>
    </section>
    <section class="set-sec" data-sec="data">
      <div class="card set-card"><h3>${tr('SAUVEGARDE')}</h3>
      <div class="set"><div><h4>${tr('Tout sauvegarder')}</h4><p>${tr('Une archive .zip avec tes projets, leurs notes Obsidian, les conversations IA, les tâches et l’organisation. À garder sur un disque externe ou un cloud.')}</p></div><div><button class="btn pri" id="st-backup">${ico('download')}${tr('Exporter en .zip…')}</button></div></div>
      <div class="set"><div><h4>${tr('Restaurer')}</h4><p>${tr('Après une panne, ou pour retrouver tout ton travail sur un autre ordinateur (Windows, Mac, Linux). Rien de ce qui existe déjà n’est écrasé.')}</p></div><div><button class="btn soft" id="st-restore">${ico('upload')}${tr('Importer une sauvegarde…')}</button></div></div>
      </div>
      <div class="card set-card"><h3>${tr('ORGANISATION')}</h3>
      <div class="set"><div><h4>${tr('Tri automatique')}</h4><p>${tr('L’IA passe en revue tes espaces, projets, sous-projets, dossiers « À trier » et notes, te propose un rangement clair, puis l’applique une fois que tu as validé. Rien n’est supprimé ni déplacé sur le disque.')}</p></div><div><button class="btn pri" id="st-organize">${ico('spark')}${tr('Lancer le tri automatique')}</button></div></div>
      </div>
      <div class="card set-card"><h3>${tr('OBSIDIAN ET ARCHIVES')}</h3>
      <div class="set"><div><h4>${tr('Vault Obsidian')}</h4><p>${tr('Où vivent les fiches de contexte des projets.')}</p></div><div><div class="irow" style="margin-bottom:8px"><input class="inp" id="st-vault" value="${esc(s.vault_path)}"><button class="btn soft" id="st-vault-p">${tr('Parcourir…')}</button></div><input class="inp" id="st-sub" value="${esc(s.vault_projects_dir)}" placeholder="${tr('Sous-dossier des fiches')}"></div></div>
      <div class="set"><div><h4>${tr('Dossier des archives')}</h4><p>${tr('Où sont rangés les projets archivés (.zip).')}</p></div><div class="irow"><input class="inp" id="st-arch" value="${esc(s.archive_dir)}"><button class="btn soft" id="st-arch-p">${tr('Parcourir…')}</button></div></div>
      <div class="set"><div><h4>${tr('Dossier des données')}</h4><p class="mono" style="word-break:break-all">${esc(S.dataDir)}</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn soft" id="st-data">${ico('folder')}${tr('Ouvrir le dossier des données')}</button><button class="btn soft" id="st-disc">${ico('inbox')}${tr('Dossiers à trier')}</button></div></div>
      </div>
    </section>
    <section class="set-sec" data-sec="keys">
      <div class="card set-card"><h3>${tr('RACCOURCIS CLAVIER')}</h3>
      <div class="set" style="grid-template-columns:1fr 1fr;gap:4px 24px">${keys.map(([k, t]) => `<div class="kv" style="border:0;padding:6px 0">${esc(tr(t))}<span class="s"><kbd>${esc(tr(k))}</kbd></span></div>`).join('')}</div>
      </div>
    </section>
    <section class="set-sec" data-sec="about">
      <div class="card set-card about-card">
        <div class="about-head"><div class="mark brand-mark"></div><div class="grow"><h4>${esc(appName())} <span class="ver">${esc(S.version)}</span></h4><p id="upd-status" class="dim">${updateStatusText()}</p></div>
          <div class="about-act">${UPDATE.last ? `<button class="btn pri" id="st-upd-go">${ico('download')}${tr('Installer la version {v}', { v: esc(UPDATE.last.version) })}</button>` : ''}<button class="btn ${UPDATE.last ? 'soft' : 'pri'}" id="st-upd">${ico('reload')}${tr('Vérifier les mises à jour')}</button></div></div>
        <div class="set"><div><h4>${tr('Mises à jour')}</h4><p>${tr('{app} vérifie au démarrage puis toutes les 4 heures. Les mises à jour sont signées : seule une version authentique peut s’installer.', { app: esc(appName()) })}</p></div><div><button class="btn soft" id="st-news">${ico('spark')}${tr('Voir les nouveautés')}</button></div></div>
        <div class="set"><div><h4>${tr('Un problème ?')}</h4><p>${tr('Signale un bug ou propose une idée : un ticket GitHub déjà rempli avec les infos utiles, sans donnée personnelle.')}</p></div><div><button class="btn soft" id="st-report">${ico('alert')}${tr('Signaler un problème')}</button></div></div>
        <div class="set"><div><h4>${tr('Code source et licence')}</h4><p>${tr('Logiciel libre sous licence GPL-3.0. Aucune télémétrie.')}</p></div><div><button class="btn soft" id="st-src">${ico('code')}GitHub</button></div></div>
      </div>
    </section>
    </div></div></div>`;
  hydrate(page);
  showSetSec(setTab());
  $$('.set-nav button', page).forEach((b) => (b.onclick = () => { LS.set('setTab', b.dataset.sec); showSetSec(b.dataset.sec); }));
  $('#st-news').onclick = async () => { if (!await openNews()) toast(tr('Pas de note pour cette version.'), 'info'); };
  $('#st-report').onclick = openReport;
  $('#st-src').onclick = () => invoke('open_path', { target: 'https://github.com/marqcom/Balise', reveal: false }).catch(() => {});
  $('#st-upd-go') && ($('#st-upd-go').onclick = () => showUpdate(UPDATE.last, true));
  $$('.th', page).forEach((b) => (b.onclick = () => setTheme(b.dataset.t)));
  $('#st-side').onclick = (e) => { e.preventDefault(); toggleSide(); renderSettings(); };
  $('#st-insp').onclick = (e) => { e.preventDefault(); toggleInsp(); renderSettings(); };
  $('#st-notify').onclick = (e) => { e.preventDefault(); s.notify = s.notify === false; saveSettingsSoon(); renderSettings(); };
  const bind = (id, key, num) => { $(id).onchange = (e) => { s[key] = num ? +e.target.value || s[key] : e.target.value.trim(); saveSettingsSoon(); if (key === 'font_size') { S.tabs.forEach((t) => { if (t.term) t.term.options.fontSize = s.font_size; }); fitActive(); } }; };
  bind('#st-font', 'font_size', true); bind('#st-shell', 'shell_cmd');
  bind('#st-vault', 'vault_path'); bind('#st-sub', 'vault_projects_dir'); bind('#st-arch', 'archive_dir'); bind('#st-port', 'mcp_port', true);
  $('#st-vault-p').onclick = async () => { const f = await call('pick_folder'); if (f) { s.vault_path = f; saveSettingsSoon(); renderSettings(); } };
  $('#st-arch-p').onclick = async () => { const f = await call('pick_folder'); if (f) { s.archive_dir = f; saveSettingsSoon(); renderSettings(); } };
  $$('#st-dev button').forEach((b) => (b.onclick = () => { s.default_device = b.dataset.d; S.device = null; LS.set('device', null); saveSettingsSoon(); renderSettings(); }));
  $('#st-data').onclick = () => call('open_path', { target: S.dataDir });
  $$('.brand-mark', page).forEach(paintMark);
  const setAccent = (c) => { s.accent = c; saveSettingsSoon(); applyBrand(); renderSettings(); };
  $$('.acc[data-c]', page).forEach((b) => (b.onclick = () => setAccent(b.dataset.c)));
  $('#st-accent').onchange = (e) => setAccent(e.target.value);
  $('#st-accent').oninput = (e) => document.documentElement.style.setProperty('--accent', e.target.value);
  $('#st-name').onchange = (e) => { s.app_name = e.target.value.trim() || 'Balise'; saveSettingsSoon(); applyBrand(); renderSettings(); };
  $('#st-user').onchange = (e) => { s.user_name = e.target.value.trim(); saveSettingsSoon(); renderMe(); };
  $('#st-logo').onclick = async () => { const f = await call('pick_file', { name: 'Image', exts: ['png', 'jpg', 'jpeg', 'svg', 'webp'] }); if (!f) return; s.logo = await call('save_logo', { src: f }); saveSettingsSoon(); await applyBrand(); renderSettings(); };
  $('#st-logo-reset') && ($('#st-logo-reset').onclick = async () => { s.logo = ''; saveSettingsSoon(); await applyBrand(); renderSettings(); });
  $$('#st-reopen button').forEach((b) => (b.onclick = () => { s.reopen = b.dataset.v; saveSettingsSoon(); renderSettings(); }));
  $$('#st-view button').forEach((b) => (b.onclick = () => { s.session_view = b.dataset.v; saveSettingsSoon(); renderSettings(); }));
  $$('#st-tt button').forEach((b) => (b.onclick = () => { s.term_theme = b.dataset.v; saveSettingsSoon(); applyTermTheme(); renderSettings(); }));
  $$('#st-lang button').forEach((b) => (b.onclick = () => { s.language = b.dataset.v; saveSettingsSoon(); setLang(s.language); invoke('set_ui_lang', { lang: I18N.lang }).catch(() => {}); relocalize(); }));
  $('#st-goconn').onclick = (e) => { e.preventDefault(); setView('conn'); };
  $('#st-disc').onclick = openInbox;
  $('#st-organize').onclick = startOrganizer;
  $('#st-backup').onclick = openBackup;
  $('#st-restore').onclick = () => openRestore();
  $('#st-keep').onclick = (e) => { e.preventDefault(); s.keep_running = s.keep_running === false; saveSettingsSoon(); renderSettings(); };
  $('#st-upd') && ($('#st-upd').onclick = () => checkUpdate(true));
  invoke('autostart_get').then((on) => { const t = $('#st-auto-t'); if (t) t.classList.toggle('on', on); });
  $('#st-auto').onclick = async (e) => { e.preventDefault(); const on = !$('#st-auto-t').classList.contains('on'); await call('autostart_set', { on }); $('#st-auto-t').classList.toggle('on', on); toast(on ? tr('Lancé au démarrage de l’ordinateur') : tr('Plus lancé au démarrage'), 'ok'); };
}

/* ============================================================ projets : création, découverte, export… */
const splitTags = (s) => [...new Set(s.split(',').map((t) => t.trim()).filter(Boolean))];
function colorPicker(cur, onPick) {
  const c = el(`<div class="colors">${COLORS.map((x) => `<button type="button" data-c="${x}" class="${x === cur ? 'on' : ''}" style="background:${x}"></button>`).join('')}</div>`);
  c.querySelectorAll('button').forEach((b) => (b.onclick = () => { c.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onPick(b.dataset.c); }));
  return c;
}
function allTags() { const m = new Map(); S.projects.forEach((p) => p.tags.forEach((t) => m.set(t, (m.get(t) || 0) + 1))); return [...m.keys()]; }
function openExport(pre) {
  const ids = new Set(pre || (S.activeId ? [S.activeId] : []));
  let light = true;
  const body = el(`<div><p>${tr('Choisis les projets à sauvegarder : dossier, conversations, notes et aperçus, dans une archive .zip réimportable sur un autre PC.')}</p>
    <div class="plist-pick">${S.projects.map((p) => `<label class="check"><input type="checkbox" value="${esc(p.id)}" ${ids.has(p.id) ? 'checked' : ''} ${p.status === 'archivé' ? 'disabled' : ''}> ${esc(p.name)} <span class="dim" style="font-size:12px;margin-left:auto">${esc(p.tags[0] || '')}</span></label>`).join('')}</div>
    <div class="choice on" data-v="1"><span class="rd"></span><div><b>${tr('Léger (recommandé)')}</b><small>${tr('Sans node_modules, target, .venv ni caches : ils se régénèrent')}</small></div></div>
    <div class="choice" data-v="0"><span class="rd"></span><div><b>${tr('Complet')}</b><small>${tr('Tout le contenu des dossiers, sans exception')}</small></div></div></div>`);
  choices(body, (v) => (light = v === '1'));
  modal({ title: tr('Exporter des projets'), body, buttons: [{ label: tr('Annuler') }, { label: tr('Choisir la destination…'), cls: 'pri', action: async () => {
    const sel = $$('input[type=checkbox]:checked', body).map((c) => c.value);
    if (!sel.length) { toast(tr('Aucun projet sélectionné.'), 'info'); return false; }
    const name = sel.length === 1 ? proj(sel[0]).name.replace(/[<>:"/\\|?*]/g, '-') : 'projets-claude';
    const dest = await call('save_file', { defaultName: `${name}-${new Date().toISOString().slice(0, 10)}.zip` });
    if (!dest) return false;
    toast(tr('Export en cours…'), 'info');
    await call('export_projects', { ids: sel, dest, light });
    toast(tr('Export terminé : {name}', { name: baseName(dest) }), 'ok', () => call('open_path', { target: dest, reveal: true }));
  } }] });
}
async function openImport() {
  const zip = await call('pick_file', { name: tr('Export Balise'), exts: ['zip'] }); if (!zip) return;
  // Une sauvegarde complète se restaure avec son propre assistant.
  if (await invoke('backup_inspect', { zip }).then(() => true, () => false)) return openRestore(zip);
  toast(tr('Choisis le dossier où recréer le ou les projets…'), 'info');
  const dest = await call('pick_folder'); if (!dest) return;
  toast(tr('Import en cours…'), 'info');
  const ps = await call('import_zip', { zip, destParent: dest });
  for (const p of ps) { const i = S.projects.findIndex((x) => x.id === p.id); i >= 0 ? (S.projects[i] = p) : S.projects.push(p); }
  refreshStats();
  toast(trn(ps.length, '{n} projet importé', '{n} projets importés'), 'ok');
  if (ps[0]) { selectProject(ps[0].id); setView('work'); }
}
async function killProjectTabs(pid) {
  for (const t of S.tabs.filter((t) => t.projectId === pid)) { if (t.id) await invoke(t.isChat ? 'chat_kill' : 'pty_kill', { id: t.id }).catch(() => {}); t.term?.dispose(); t.pane.remove(); }
  S.tabs = S.tabs.filter((t) => t.projectId !== pid); S.activeTab[pid] = null;
}
function archiveProject(p) {
  const live = S.tabs.some((t) => t.projectId === p.id && t.alive);
  modal({ title: tr('Archiver « {name} »', { name: p.name }), body: `<p>${tr('Le projet est compressé dans {dir}. L’archive est vérifiée, puis le dossier et les conversations partent à la <b>Corbeille</b> pour libérer de la place.', { dir: `<b>${esc(S.settings.archive_dir)}</b>` })}</p>
    <p>${tr('La fiche Obsidian et les aperçus sont conservés. Le projet reste dans « Archivés » et se <b>restaure en un clic</b>.')}</p>
    ${live ? `<p style="color:var(--warn)">${tr('Des sessions sont ouvertes sur ce projet : elles vont être fermées.')}</p>` : ''}`,
    buttons: [{ label: tr('Annuler') }, { label: tr('Archiver'), cls: 'pri', action: async () => {
      await killProjectTabs(p.id);
      const np = await call('archive_project', { id: p.id }); Object.assign(p, np);
      toast(tr('Projet archivé'), 'ok', () => call('open_path', { target: np.archive_zip, reveal: true }));
      renderProjects(); selectProject(p.id);
    } }] });
}
async function restoreProject(p) {
  toast(tr('Restauration en cours…'), 'info');
  const np = await call('restore_project', { id: p.id }); Object.assign(p, np);
  toast(tr('Projet restauré dans {path}', { path: np.path }), 'ok');
  S.showArchived = false; renderProjects(); selectProject(p.id);
}
function openDelete(p) {
  let level = 'list';
  const body = el(`<div>
    <div class="choice on" data-v="list"><span class="rd"></span><div><b>${tr('Retirer de {app}', { app: esc(appName()) })}</b><small>${tr('Rien n’est supprimé sur le disque.')}</small></div></div>
    <div class="choice danger" data-v="claude"><span class="rd"></span><div><b>${tr('Supprimer l’historique')}</b><small>${tr('Conversations, notes du projet et aperçus. Le dossier du projet est conservé.')}</small></div></div>
    <div class="choice danger" data-v="all"><span class="rd"></span><div><b>${tr('Tout supprimer')}</b><small>${tr('Historique et dossier du projet.')}</small></div></div>
    <div id="dl-plan" style="margin-top:12px"></div>
    <label class="check hidden" id="dl-ok-l"><input type="checkbox" id="dl-ok"> ${tr('Je confirme : ces éléments partent à la corbeille.')}</label></div>`);
  choices(body, async (v) => {
    level = v;
    const plan = v === 'list' ? [] : await invoke('delete_plan', { id: p.id, level: v }).catch(() => []);
    body.querySelector('#dl-plan').innerHTML = plan.length ? `<p>${tr('Sera envoyé à la <b>Corbeille</b> :')}</p><div class="plan">${plan.map(esc).join('\n')}</div>` : '';
    body.querySelector('#dl-ok-l').classList.toggle('hidden', v === 'list');
  });
  modal({ title: tr('Supprimer « {name} »', { name: p.name }), body, buttons: [{ label: tr('Annuler') }, { label: tr('Supprimer'), cls: 'danger', action: async () => {
    if (level !== 'list' && !body.querySelector('#dl-ok').checked) { toast(tr('Coche la confirmation.'), 'err'); return false; }
    await killProjectTabs(p.id);
    await call('delete_project', { id: p.id, level });
    S.projects = S.projects.filter((x) => x.id !== p.id);
    if (S.activeId === p.id) { S.activeId = null; LS.set('active', null); }
    toast(tr('Projet supprimé'), 'ok');
    renderProjects(); renderCrumb(); renderTabs(); showCurrent(); loadPreviews(); renderIPanel();
  } }] });
}

/* ============================================================ palette de commandes */
function paletteItems() {
  const p = active(); const t = currentTab(); const arch = p?.status === 'archivé';
  const acts = [
    p && !arch && p.host !== 'local' && { icon: 'spark', text: tr('Lancer l’IA'), k: tr('Ctrl Maj T'), run: () => openTab('claude') },
    p && !arch && !isPseudo(p) && { icon: 'history', text: tr('Reprendre la dernière conversation'), run: () => openTab('continue') },
    p && !arch && !isPseudo(p) && { icon: 'plus', text: tr('Nouvelle tâche'), run: () => openTaskEditor({ project_id: p.id, status: 'todo' }) },
    p && !arch && { icon: 'term', text: tr('Ouvrir un terminal'), run: () => openTab('shell') },
    p && !isPseudo(p) && { icon: 'board', text: tr('Tâches du projet'), run: () => { setView('work'); S.seg[p.id] = 'tasks'; S.activeTab[S.activeId] = null; renderTabs(); showCurrent(); renderHome(); } },
    p && !isPseudo(p) && { icon: 'cal', text: tr('Planning du projet'), run: () => { setView('work'); S.seg[p.id] = 'plan'; S.activeTab[S.activeId] = null; renderTabs(); showCurrent(); renderHome(); } },
    t && t.alive && t.kind !== 'shell' && t.kind !== 'ssh' && !isPseudo(p) && { icon: 'book', text: tr('Résumer la session dans les notes du projet'), run: sendSummary },
    p && !isPseudo(p) && { icon: 'edit', text: tr('Paramètres du projet'), run: () => openProjectSettings(p) },
    p && !isPseudo(p) && { icon: 'folder', text: tr('Ouvrir le dossier du projet'), run: () => call('open_path', { target: p.path }) },
    { icon: 'plus', text: tr('Nouveau projet'), run: () => openNewProject() },
    { icon: 'folder', text: tr('Nouvel espace'), run: () => openSpaceEditor(null) },
    { icon: 'chat', text: tr('Conversation libre (sans projet)'), run: () => { setView('work'); openFree(true); } },
    { icon: 'inbox', text: tr('Dossiers à trier'), run: openInbox },
    { icon: 'spark', text: tr('Tri automatique par l’IA (espaces, projets, notes)'), run: startOrganizer },
    { icon: 'upload', text: tr('Importer une sauvegarde'), run: openImport },
    { icon: 'download', text: tr('Exporter des projets'), run: () => openExport() },
    { icon: 'sidebar', text: tr('Afficher / masquer la barre latérale'), k: tr('Ctrl Maj B'), run: () => toggleSide() },
    { icon: 'panel', text: tr('Afficher / masquer l’inspecteur'), k: tr('Ctrl Maj J'), run: () => toggleInsp() },
    { icon: 'focus', text: tr('Mode focus'), k: tr('Ctrl Maj F'), run: toggleFocus },
    { icon: resolvedTheme() === 'dark' ? 'sun' : 'moon', text: themeTip(), run: () => setTheme(resolvedTheme() === 'dark' ? 'light' : 'dark') },
    { icon: 'gauge', text: tr('Utilisation de l’IA'), run: openQuota },
    { icon: 'chat', text: tr('Conversations'), run: () => setView('convs') },
    { icon: 'home', text: tr('Accueil'), run: goHome },
    { icon: 'bolt', text: tr('Automatisations'), run: () => setView('autos') },
    { icon: 'plus', text: tr('Nouvelle automatisation'), run: () => openAutoEditor() },
    { icon: 'download', text: tr('Sauvegarder tout (.zip)'), run: openBackup },
    { icon: 'upload', text: tr('Restaurer une sauvegarde complète'), run: () => openRestore() },
    { icon: 'bot', text: tr('Agents'), run: () => setView('agents') },
    { icon: 'plus', text: tr('Nouvel agent'), run: () => openAgentEditor() },
    { icon: 'link', text: tr('Connexions IA'), run: () => setView('conn') },
    { icon: 'env', text: tr('Outils (SSH, GitHub, MCP, skills)'), run: () => setView('env') },
    { icon: 'palette', text: tr('Personnaliser (nom, logo, couleur)'), run: () => setView('settings') },
    { icon: 'gear', text: tr('Réglages'), k: 'Ctrl ,', run: () => setView('settings') },
    { icon: 'alert', text: tr('Signaler un problème'), run: openReport },
    { icon: 'link', text: tr('Choisir une IA'), run: openWelcome },
  ].filter(Boolean);
  const sshs = machineList().map((m) => ({ icon: m.local ? 'laptop' : 'server', text: m.local ? tr('Cet ordinateur (terminal)') : tr('Machine {name}', { name: m.name }), run: () => { selectProject('machine:' + m.name); setView('work'); } }));
  const opened = openTabs().map((x, i) => ({ icon: x.kind === 'shell' || x.kind === 'ssh' ? 'term' : 'chat', text: tabName(x), k: whereLabel(x.projectId) + (i < 9 ? ' · ' + (IS_MAC ? '⌘' : 'Ctrl+') + (i + 1) : ''), run: () => goTab(x) }));
  const projects = S.projects.filter((x) => x.status !== 'archivé').sort((a, b) => (lastActivity(b) || '').localeCompare(lastActivity(a) || ''))
    .map((x) => ({ dot: x.color, text: x.name, k: pathLabel(x), run: () => { selectProject(x.id); setView('work'); } }));
  const ags = p && !arch ? S.agents.map((a) => ({ icon: 'bot', text: tr('Lancer l’agent {name}', { name: a.name }), k: a.description || '', run: () => { setView('work'); openTab('claude', { agentId: a.id }); } })) : [];
  const provs = S.providers.filter((x) => x.enabled).map((x) => ({ icon: 'link', text: tr('Utiliser la connexion {name}', { name: x.name }), k: x.id === S.settings.active_provider ? tr('active') : '', run: () => activateProvider(x.id) }));
  return [['Ouvertes maintenant', opened], ['Projets', projects], ['Actions', acts], ['Agents', ags], ['Connexions IA', provs], ['Machines', sshs]];
}
function openPalette() {
  if ($('.palette')) return;
  hideMenu(); hidePop(); hideAgents();
  const v = el(`<div class="veil"><div class="palette"><div class="in">${svg('search').replace('<svg', '<svg style="width:20px;height:20px"')}<input placeholder="${tr('Projet, action, conversation…')}" spellcheck="false"><kbd>${tr('Échap')}</kbd></div><div class="list"></div>
    <div class="foot"><span>${tr('↑ ↓ naviguer')}</span><span>${tr('Entrée ouvrir')}</span><span>${tr('Échap fermer')}</span></div></div></div>`);
  const input = v.querySelector('input'), list = v.querySelector('.list');
  const groups = paletteItems();
  let flat = [], sel = 0; const conv = { q: '', rows: [] };
  const look = searchLater((q, rows) => { if (!v.isConnected || q !== input.value.trim()) return; Object.assign(conv, { q, rows }); const k = sel; draw(); sel = Math.min(k, Math.max(0, flat.length - 1)); mark(); });
  const close = () => v.remove();
  const draw = () => {
    const q = norm(input.value).split(/\s+/).filter(Boolean);
    list.innerHTML = ''; flat = [];
    for (const [title, items] of groups) {
      const m = items.filter((it) => q.every((w) => norm(it.text + ' ' + (it.k || '')).includes(w))).slice(0, q.length ? 50 : title === 'Projets' ? 6 : 30);
      if (!m.length) continue;
      list.append(el(`<div class="sec">${esc(tr(title))}</div>`));
      for (const it of m) {
        const i = flat.length; flat.push(it);
        const r = el(`<div class="it">${it.dot ? `<span class="pd" style="background:${esc(it.dot)}"></span>` : ico(it.icon)}<span class="t">${esc(it.text)}</span>${it.k ? `<span class="k">${esc(it.k)}</span>` : ''}</div>`);
        r.onmousemove = () => { if (sel !== i) { sel = i; mark(); } };
        r.onclick = () => { close(); it.run(); };
        list.append(r);
      }
    }
    if (conv.q === input.value.trim() && conv.rows.length) {
      list.append(el(`<div class="sec">${tr('Dans les conversations')}</div>`));
      for (const c of conv.rows.slice(0, 8)) {
        const i = flat.length; flat.push({ run: () => openFound(c, conv.q) });
        const r = el(`<div class="it conv">${ico('chat')}<span class="t">${foundRow(c, conv.q)}</span></div>`);
        r.onmousemove = () => { if (sel !== i) { sel = i; mark(); } };
        r.onclick = () => { close(); openFound(c, conv.q); };
        list.append(r);
      }
      hydrate(list);
    }
    if (!flat.length) list.append(el(`<div class="none">${tr('Aucun résultat')}</div>`));
    sel = 0; mark();
  };
  const mark = () => { $$('.it', list).forEach((r, i) => r.classList.toggle('sel', i === sel)); $$('.it', list)[sel]?.scrollIntoView({ block: 'nearest' }); };
  input.oninput = () => { draw(); look(input.value); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(flat.length - 1, sel + 1); mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = flat[sel]; if (it) { close(); it.run(); } }
    else if (e.key === 'Escape') close();
  };
  v.addEventListener('mousedown', (e) => { if (e.target === v) close(); });
  $('#layer').append(v); draw(); input.focus();
}

/* ============================================================ raccourcis */
function isAppShortcut(e) {
  const k = e.key.toLowerCase();
  if (modKey(e) && e.shiftKey && ['t', 'w', 'b', 'j', 'f', 'p'].includes(k)) return true;
  if (modKey(e) && e.key === 'Tab') return true;
  if (modKey(e) && e.key === ',') return true;
  if (digitKey(e)) return true;
  if (e.altKey && !modKey(e) && ['1', '2'].includes(e.key)) return true;
  return false;
}
/** Ctrl+1 à 9 (⌘ sur Mac) : rang de la session ouverte. Touche physique : sur un clavier AZERTY, « 1 » tapé seul donne « & ». */
const digitKey = (e) => (modKey(e) && !e.shiftKey && !e.altKey && /^(Digit|Numpad)[1-9]$/.test(e.code || '') ? +e.code.slice(-1) : 0);
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const inTerm = !!document.activeElement?.closest?.('.term-pane');
  const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !inTerm;
  const stop = () => { e.preventDefault(); e.stopPropagation(); };
  if ($('#menu').classList.contains('show') && !e.target.closest?.('#menu input') && menuKey(e)) return stop();
  if (e.key === 'Escape') {
    if ($('#menu').classList.contains('show')) { hideMenu(); menuBack?.focus(); return stop(); }
    if ($('#pop').classList.contains('show')) { hidePop(); return stop(); }
    if (agPanelOn() && !$('#layer').children.length) { hideAgents(); currentTab()?.chat?.focus(); return stop(); }
    if ($('#stage').classList.contains('full')) { toggleStageFull(); return stop(); }
    const top = $('#layer').lastElementChild; if (top) { top.close ? top.close() : top.remove(); return stop(); }
    return;
  }
  if (modKey(e) && !e.shiftKey && k === 'k' && !inTerm) { stop(); return openPalette(); }
  if (modKey(e) && e.shiftKey && k === 'p') { stop(); return openPalette(); }
  if (modKey(e) && e.shiftKey && k === 't') { stop(); return openTab('claude'); }
  if (modKey(e) && e.shiftKey && k === 'w') { stop(); const t = currentTab(); if (t) closeTab(t); return; }
  if (digitKey(e)) { const t = openTabs()[digitKey(e) - 1]; stop(); if (t) goTab(t); return; }
  if (modKey(e) && e.shiftKey && k === 'm' && S.view === 'work' && currentTab()?.chat) { stop(); return currentTab().chat.modelMenu(); }
  if (modKey(e) && e.shiftKey && k === 'b') { stop(); return toggleSide(); }
  if (modKey(e) && e.shiftKey && k === 'j') { stop(); return toggleInsp(); }
  if (modKey(e) && e.shiftKey && k === 'f') { stop(); return toggleFocus(); }
  if (modKey(e) && e.key === ',') { stop(); return setView('settings'); }
  if (e.key === 'F11' && S.pv) { stop(); return toggleStageFull(); }
  if (e.altKey && !modKey(e) && ['1', '2'].includes(e.key)) { stop(); toggleInsp(false); return showIPanel(['preview', 'files'][+e.key - 1]); }
  if (e.altKey && !modKey(e) && e.key === '3' && $('#btn-agents')) { stop(); return toggleAgents(); }
  if (modKey(e) && e.key === 'Tab') {
    stop(); const ts = [null, ...projectTabs()]; if (ts.length < 2) return;
    const i = ts.indexOf(currentTab()); S.activeTab[S.activeId] = ts[(i + (e.shiftKey ? -1 : 1) + ts.length) % ts.length]; renderTabs(); showCurrent();
  }
  if (inField) return;
}, true);

/* ============================================================ démarrage */
function bindUI() {
  bindOpen();
  ['#logo-mark', '#app-name'].forEach((q) => { $(q).onclick = goHome; $(q).style.cursor = 'pointer'; $(q).dataset.tip = tr('Accueil'); });
  $$('.nv').forEach((b) => (b.onclick = () => (b.dataset.view === 'work' ? goHome() : setView(b.dataset.view))));
  $('#btn-search').onclick = openPalette;
  $('#btn-inbox').onclick = openInbox;
  $('#btn-machines').onclick = () => { S.envTab = 'ssh'; LS.set('envTab', 'ssh'); setView('env'); };
  $('#me-gear').onclick = (e) => { e.stopPropagation(); setView('settings'); };
  $('#btn-side').onclick = () => toggleSide();
  $('#btn-insp').onclick = () => toggleInsp();
  $('#btn-theme').onclick = () => setTheme(resolvedTheme() === 'dark' ? 'light' : 'dark');
  $('#btn-quota').onclick = () => ($('#pop').classList.contains('show') ? hidePop() : refreshUsage().then(openQuota));
  $('#btn-new').onclick = (e) => projectsMenu(e.currentTarget);
  $('#btn-archived').onclick = () => { S.showArchived = !S.showArchived; renderProjects(); };
  $('#me').onclick = (e) => { if (!e.target.closest('#me-gear')) openAccountMenu(e.currentTarget); };
  $('#side-handle').onclick = () => toggleSide();
  $$('#itabs button').forEach((b) => (b.onclick = () => showIPanel(b.dataset.p)));
  addEventListener('beforeunload', () => S.tabs.forEach((t) => t.id && invoke('pty_kill', { id: t.id })));
  addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea,.term-pane,.md,pre')) e.preventDefault(); });
  WIN.onResized(async () => { const m = await WIN.isMaximized().catch(() => false); $('#wc-max').title = m ? tr('Restaurer') : tr('Agrandir'); });
}
async function boot() {
  hydrate();
  S.toReopen = lastTabs(); // avant le premier affichage, qui réécrit la liste
  const st = await invoke('get_state');
  S.projects = st.projects; S.settings = st.settings; S.port = st.port; S.dataDir = st.data_dir;
  setLang(S.settings.language); invoke('set_ui_lang', { lang: I18N.lang }).catch(() => {});
  applyI18n(document);
  S.providers = localProviders(st.providers); S.agents = st.agents || []; S.version = st.version || '';
  S.spaces = st.spaces || []; S.tasks = st.tasks || [];
  if (!S.settings.theme) S.settings.theme = LS.get('theme', 'system');
  LS.set('theme', S.settings.theme);
  applyTheme();
  applyBrand();
  $('#side-handle').dataset.tip = sideTip();
  initSplitter();
  if (LS.get('inspOff', false)) toggleInsp(true); else $('#btn-insp').classList.add('on');
  bindUI();
  showIPanel(S.ipanel);
  await listen('pty-data', (e) => onPtyData(e.payload));
  await listen('pty-exit', (e) => onPtyExit(e.payload));
  await listen('chat-ev', (e) => onChatEvent(e.payload));
  await listen('chat-exit', (e) => onChatExit(e.payload));
  await listen('deck-preview', (e) => onPreview(e.payload));
  await listen('tasks-changed', () => reloadTasks().then(refreshTaskViews));
  await listen('organize-changed', () => reloadOrganization());
  await listen('automations-changed', (e) => onAutoEvent(e.payload || {}));
  invoke('automations_list').then((l) => { S.autos = l; updateAutoCount(); }).catch(() => {});
  await listen('tauri://drag-enter', () => $('#drop-hint').classList.add('show'));
  await listen('tauri://drag-leave', () => { $('#drop-hint').classList.remove('show'); clearDrop(); });
  await listen('tauri://drag-over', (e) => markDrop(e.payload.position));
  await listen('tauri://drag-drop', (e) => onDrop(e.payload));
  if (S.activeId && !ctxOf(S.activeId)) S.activeId = null;
  renderProjects(); renderCrumb(); renderTabs(); showCurrent();
  if (S.activeId) selectProject(S.activeId); else renderPreview(null);
  refreshStats(); refreshUsage();
  setInterval(refreshStats, 60000);
  setInterval(refreshUsage, 15000);
  setInterval(() => renderProjects(), 60000);
  addEventListener('resize', () => { fitActive(); });
  renderMe(); renderAgentCount();
  loadEnv().then(() => { renderMachines(); testMachines(); });
  loadAccount();
  setTimeout(() => checkSetup(), 1500);
  startReopen();
  newsAfterUpdate(st.onboarded || st.projects.length > 0);
  refreshInbox();
  setInterval(refreshInbox, 300000);
}
boot().catch((e) => { console.error(e); toast(tr('Erreur au démarrage : {err}', { err: e }), 'err'); });
