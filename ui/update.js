/* ============================================================ mises à jour
   Au démarrage puis toutes les 4 heures, Balise vérifie s'il existe une version plus récente.
   - Mise à jour normale : fenêtre avec « Mettre à jour » ou « Plus tard ». Si l'utilisateur reporte,
     un point orange reste sur la roue des réglages et l'onglet À propos jusqu'à l'installation.
   - Mise à jour critique (faille de sécurité, données en danger) : la note de version contient
     « [critique] » ou « [critical] ». La fenêtre n'a alors pas de bouton « Plus tard ».
   Hors ligne, rien ne bloque : la vérification réessaie plus tard. */

const UPDATE = { last: null, checkedAt: null, dismissed: '', open: false };
const CRITICAL_TAG = /\[(critique|critical)\]/i;

function updateStatusText() {
  if (UPDATE.last) return tr('La version {v} est disponible.', { v: esc(UPDATE.last.version) });
  if (UPDATE.checkedAt) return tr('À jour · vérifié {ago}', { ago: esc(ago(UPDATE.checkedAt)) });
  return tr('Vérification automatique au démarrage.');
}

/** Point orange sur la roue des réglages et l'onglet À propos quand une version attend. */
function markUpdate() {
  $('#me-gear')?.classList.toggle('has-upd', !!UPDATE.last);
  if (S.view === 'settings' && typeof renderSettings === 'function') {
    const st = $('#upd-status');
    if (st) renderSettings();
  }
}

async function checkUpdate(manual = false) {
  const btn = $('#st-upd');
  if (manual && btn) { btn.disabled = true; btn.lastChild.textContent = tr('Vérification…'); }
  let u = null;
  try {
    u = await invoke('update_check');
  } catch (e) {
    if (manual) toast(tr('Impossible de vérifier les mises à jour (connexion ?).'), 'err');
    if (manual && btn) { btn.disabled = false; renderSettings(); }
    return null;
  }
  UPDATE.last = u || null;
  UPDATE.checkedAt = new Date().toISOString();
  markUpdate();
  if (!u) {
    if (manual) toast(tr('{app} est à jour ({v}).', { app: appName(), v: S.version }), 'ok');
    return null;
  }
  // Une version reportée n'est reproposée qu'au prochain lancement (ou sur demande).
  if (manual || UPDATE.dismissed !== u.version || CRITICAL_TAG.test(u.notes || '')) showUpdate(u, manual);
  return u;
}

function showUpdate(u, force = false) {
  if (!u || UPDATE.open) return;
  const critical = CRITICAL_TAG.test(u.notes || '');
  const notes = (u.notes || '').replace(CRITICAL_TAG, '').trim();
  UPDATE.open = true;
  const v = el(`<div class="veil upd-veil"><div class="modal sm upd">
    <div class="mbody">
      <div class="upd-ico ${critical ? 'crit' : ''}">${svg(critical ? 'shield' : 'download')}</div>
      <h3>${critical ? tr('Mise à jour de sécurité') : tr('Mise à jour disponible')}</h3>
      <p class="dim">${critical
        ? tr('{app} {v} corrige un problème important. Elle doit être installée pour continuer (tu as la version {cur}).', { app: esc(appName()), v: esc(u.version), cur: esc(u.current || S.version) })
        : tr('{app} {v} est disponible (tu as la version {cur}).', { app: esc(appName()), v: esc(u.version), cur: esc(u.current || S.version) })}</p>
      ${notes ? `<details class="adv" ${critical ? 'open' : ''}><summary>${tr('Nouveautés')}</summary><div class="md">${mdSafe(notes)}</div></details>` : ''}
      <div class="upd-bar hidden"><i></i></div>
      <p class="upd-msg dim"></p>
    </div>
    <div class="mfoot">${critical ? '' : `<button class="btn soft" id="upd-later">${tr('Plus tard')}</button>`}<span class="grow"></span><button class="btn pri" id="upd-go">${u.can_install ? tr('Mettre à jour maintenant') : tr('Télécharger la nouvelle version')}</button></div>
  </div></div>`);
  document.body.append(v);
  const go = v.querySelector('#upd-go'), later = v.querySelector('#upd-later'), bar = v.querySelector('.upd-bar'), msg = v.querySelector('.upd-msg');
  const close = () => { v.remove(); UPDATE.open = false; UPDATE.dismissed = u.version; markUpdate(); };
  if (later) {
    later.onclick = close;
    v.addEventListener('mousedown', (e) => { if (e.target === v && !go.disabled) close(); });
  }
  go.onclick = async () => {
    if (!u.can_install) {
      // Linux .deb / .rpm : le paquet se réinstalle depuis la page de téléchargement.
      invoke('open_path', { target: u.download, reveal: false }).catch(() => {});
      msg.textContent = tr('Installe le nouveau paquet, puis relance {app}.', { app: appName() });
      return;
    }
    go.disabled = true;
    if (later) later.disabled = true;
    bar.classList.remove('hidden');
    msg.textContent = tr('Téléchargement…');
    try {
      await invoke('update_install');
      msg.textContent = tr('Redémarrage…');
    } catch (e) {
      go.disabled = false;
      if (later) later.disabled = false;
      bar.classList.add('hidden');
      msg.textContent = tr('La mise à jour a échoué : {err}', { err: String(e) });
      go.textContent = tr('Réessayer');
    }
  };
}

/* ---------- « Quoi de neuf » : une fois, au premier lancement d'une nouvelle version ---------- */
/** Nouveautés et corrections de la version installée, dans la langue de l'interface (null si la note en décrit une autre). */
async function versionNews() {
  const raw = (await invoke('release_notes')).replace(/\r\n/g, '\n').replace(CRITICAL_TAG, '');
  if (!raw.includes(`**Balise ${S.version}**`)) return null;
  const [en, fr] = raw.split('\n---\n');
  const items = ((I18N.lang === 'fr' && fr) || en).split('\n').filter((l) => l.startsWith('- '));
  const isFix = (l) => /^- (Corrigé|Fixed)\s*:/.test(l);
  return { news: items.filter((l) => !isFix(l)), fixes: items.filter(isFix).map((l) => l.replace(/^- (Corrigé|Fixed)\s*:\s*/, '- ')) };
}
async function openNews() {
  const n = await versionNews().catch(() => null);
  if (!n || !(n.news.length + n.fixes.length) || UPDATE.open) return false;
  UPDATE.open = true; // une mise à jour trouvée entre-temps attend la fermeture
  const v = modal({
    title: tr('Quoi de neuf dans {app} {v}', { app: appName(), v: S.version }), size: 'news',
    body: `${n.news.length ? `<div class="md">${mdSafe(n.news.join('\n'))}</div>` : ''}${n.fixes.length ? `<details class="adv" ${n.news.length ? '' : 'open'}><summary>${trn(n.fixes.length, '{n} correction', '{n} corrections')}</summary><div class="md">${mdSafe(n.fixes.join('\n'))}</div></details>` : ''}`,
    buttons: [{ label: tr('C’est parti'), cls: 'pri' }],
    onClose: () => { UPDATE.open = false; if (UPDATE.last && UPDATE.dismissed !== UPDATE.last.version) showUpdate(UPDATE.last); },
  });
  v.querySelector('.mfoot .btn').focus();
  return true;
}
/** `known` : Balise a déjà servi sur ce poste. Une première installation n'a pas de « nouveautés ». */
async function newsAfterUpdate(known) {
  const seen = S.settings.seen_version || '';
  if (seen === S.version) return;
  const newer = !seen || S.version.localeCompare(seen, 'en', { numeric: true }) > 0;
  if (known && newer) await openNews();
  S.settings.seen_version = S.version;
  invoke('save_settings', { settings: S.settings }).catch((e) => console.error(e));
}

if (window.__TAURI__?.event) {
  window.__TAURI__.event.listen('update-progress', ({ payload }) => {
    const bar = document.querySelector('.upd-bar i'), msg = document.querySelector('.upd-msg');
    if (!bar || !payload) return;
    const pct = payload.total ? Math.min(100, Math.round((payload.done / payload.total) * 100)) : 0;
    bar.style.width = pct + '%';
    if (msg && payload.total) msg.textContent = pct >= 100 ? tr('Installation…') : tr('Téléchargement… {pct}', { pct: fmtPct(pct) });
  });
}

// Première vérification quelques secondes après l'ouverture, puis toutes les 4 heures.
setTimeout(() => checkUpdate(false), 4000);
setInterval(() => checkUpdate(false), 4 * 3600 * 1000);
