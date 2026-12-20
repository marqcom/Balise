/* ============================================================ mises à jour
   Au démarrage puis toutes les 4 heures, Balise vérifie s'il existe une version plus récente.
   La mise à jour est obligatoire : une fenêtre bloquante propose de l'installer (téléchargement
   signé, installation, redémarrage). Hors ligne, rien ne bloque : la vérification réessaie plus tard. */

const UPDATE = { shown: false, last: null };

async function checkUpdate(manual = false) {
  let u = null;
  try {
    u = await invoke('update_check');
  } catch (e) {
    if (manual) toast(tr('Impossible de vérifier les mises à jour (connexion ?).'), 'err');
    return null;
  }
  UPDATE.last = u;
  if (!u) {
    if (manual) toast(tr('{app} est à jour ({v}).', { app: appName(), v: S.version }), 'ok');
    return null;
  }
  showUpdate(u);
  return u;
}

function showUpdate(u) {
  if (UPDATE.shown) return;
  UPDATE.shown = true;
  const notes = (u.notes || '').trim();
  const v = el(`<div class="veil upd-veil"><div class="modal sm upd">
    <div class="mbody">
      <div class="upd-ico">${svg('download')}</div>
      <h3>${tr('Mise à jour disponible')}</h3>
      <p class="dim">${tr('{app} {v} est disponible (tu as la version {cur}). Elle est nécessaire pour continuer à utiliser {app}.', { app: esc(appName()), v: esc(u.version), cur: esc(u.current || S.version) })}</p>
      ${notes ? `<details class="adv"><summary>${tr('Nouveautés')}</summary><div class="md">${mdSafe(notes)}</div></details>` : ''}
      <div class="upd-bar hidden"><i></i></div>
      <p class="upd-msg dim"></p>
    </div>
    <div class="mfoot"><span class="grow"></span><button class="btn pri" id="upd-go">${u.can_install ? tr('Mettre à jour maintenant') : tr('Télécharger la nouvelle version')}</button></div>
  </div></div>`);
  document.body.append(v);
  const go = v.querySelector('#upd-go'), bar = v.querySelector('.upd-bar'), fill = bar.querySelector('i'), msg = v.querySelector('.upd-msg');
  go.onclick = async () => {
    if (!u.can_install) {
      // Linux .deb / .rpm : le paquet se réinstalle depuis la page de téléchargement.
      invoke('open_path', { target: u.download, reveal: false }).catch(() => {});
      msg.textContent = tr('Installe le nouveau paquet, puis relance {app}.', { app: appName() });
      return;
    }
    go.disabled = true;
    bar.classList.remove('hidden');
    msg.textContent = tr('Téléchargement…');
    try {
      await invoke('update_install');
      msg.textContent = tr('Redémarrage…');
    } catch (e) {
      go.disabled = false;
      bar.classList.add('hidden');
      msg.textContent = tr('La mise à jour a échoué : {err}', { err: String(e) });
      go.textContent = tr('Réessayer');
    }
  };
}

if (window.__TAURI__?.event) {
  window.__TAURI__.event.listen('update-progress', ({ payload }) => {
    const bar = document.querySelector('.upd-bar i'), msg = document.querySelector('.upd-msg');
    if (!bar || !payload) return;
    const pct = payload.total ? Math.min(100, Math.round((payload.done / payload.total) * 100)) : 0;
    bar.style.width = pct + '%';
    if (msg && payload.total) msg.textContent = tr('Téléchargement… {pct}', { pct: fmtPct(pct) });
    if (pct >= 100 && msg) msg.textContent = tr('Installation…');
  });
}

// Première vérification quelques secondes après l'ouverture, puis toutes les 4 heures.
setTimeout(() => checkUpdate(false), 4000);
setInterval(() => { if (!UPDATE.shown) checkUpdate(false); }, 4 * 3600 * 1000);
