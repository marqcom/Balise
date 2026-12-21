// Page de la notification maison : affiche la dernière notification, clic = revenir à la conversation.
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = (id) => document.getElementById(id);
const ICONS = {
  done: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  wait: '<svg viewBox="0 0 24 24"><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.5"/></svg>',
};
const LABELS = { fr: { now: 'à l’instant', close: 'Fermer' }, en: { now: 'just now', close: 'Close' } };
let timer = null, left = 0, total = 0, last = 0;

function show(n) {
  if (!n) return;
  const root = document.documentElement;
  root.classList.toggle('dark', n.theme === 'dark');
  if (/^#[0-9a-f]{6}$/i.test(n.accent || '')) root.style.setProperty('--acc', n.accent);
  const L = LABELS[document.documentElement.lang = (n.lang || 'fr')] || LABELS.fr;
  $('app').textContent = n.app_name || 'Balise';
  $('when').textContent = L.now;
  $('x').setAttribute('aria-label', L.close);
  // Logo : SVG généré par Balise lui-même (logo par défaut ou recoloré), ou image perso en data: URL.
  if (n.logo && n.logo.startsWith('data:image/')) { const img = new Image(); img.src = n.logo; $('mark').replaceChildren(img); }
  else if (n.logo && n.logo.trim().startsWith('<svg')) { const src = n.logo.includes('xmlns=') ? n.logo : n.logo.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); const d = new DOMParser().parseFromString(src, 'image/svg+xml'); const s = d.documentElement; if (!d.querySelector('parsererror')) { s.querySelectorAll('script,foreignObject').forEach((x) => x.remove()); $('mark').replaceChildren(document.importNode(s, true)); } }
  const card = $('card');
  card.classList.toggle('wait', n.kind === 'wait');
  $('ic').innerHTML = ICONS[n.kind === 'wait' ? 'wait' : 'done'];
  $('title').textContent = n.title || '';
  $('pname').textContent = n.project || '';
  $('proj').classList.toggle('none', !n.project);
  if (/^#[0-9a-f]{6}$/i.test(n.color || '')) $('pdot').style.background = n.color;
  $('excerpt').textContent = (n.excerpt || n.body || '').replace(/\s+/g, ' ').trim();
  card.classList.remove('out');
  requestAnimationFrame(() => {
    invoke('notify_ready', { height: Math.ceil(document.body.getBoundingClientRect().height) });
    requestAnimationFrame(() => card.classList.add('in'));
  });
  start(n.kind === 'wait' ? 20000 : 9000);
}
function start(ms) { total = left = ms; last = performance.now(); clearInterval(timer); timer = setInterval(tick, 100); paintBar(); }
function tick() {
  if (document.getElementById('card').matches(':hover')) { last = performance.now(); return; } // survol : on met en pause
  const now = performance.now(); left -= now - last; last = now; paintBar();
  if (left <= 0) close(false);
}
function paintBar() { $('bar').style.transform = `scaleX(${Math.max(0, left / total)})`; }
function close(open) {
  clearInterval(timer);
  $('card').classList.replace('in', 'out');
  setTimeout(() => invoke('notify_close', { open }), open ? 60 : 260);
}
$('card').addEventListener('click', (e) => { if (!e.target.closest('#x')) close(true); });
$('x').addEventListener('click', (e) => { e.stopPropagation(); close(false); });
listen('notify-update', (e) => show(e.payload));
invoke('notify_get').then(show);
