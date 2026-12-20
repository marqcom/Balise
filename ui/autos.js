/* ============================================================ Automatisations
   Des consignes que l'IA exécute seule, selon un planning, tant que l'application tourne. */
/** Noms des jours, du lundi au dimanche, dans la langue courante ('long' ou 'narrow'). */
function dayNames(style = 'long') {
  const f = new Intl.DateTimeFormat(I18N.locale, { weekday: style });
  return [0, 1, 2, 3, 4, 5, 6].map((i) => f.format(new Date(2024, 0, 1 + i))); // 1er janvier 2024 = lundi
}
const AUTO_ICONS = ['bolt', 'doc', 'globe', 'mail', 'chart', 'check', 'folder', 'spark', 'code', 'bell'];
/** Niveaux d'accès, traduits à chaque appel. */
function accessLevels() {
  return [
    ['read', tr('Lecture seule'), tr('Lit les fichiers, cherche sur le web, met à jour le tableau de tâches.')],
    ['edit', tr('Modifier les fichiers'), tr('Peut aussi créer et modifier des fichiers dans le projet.')],
    ['full', tr('Accès complet'), tr('Peut aussi lancer des commandes. À réserver aux tâches que tu maîtrises.')],
  ];
}
/** Modèles d'automatisations, traduits à chaque appel (nom, explication et consigne envoyée à l'IA). */
function autoTemplates() {
  return [
    { icon: 'spark', color: '#7C5CFF', name: tr('Point du matin'), explain: tr('Les jours de semaine à 8 h 30, un résumé du projet et 3 priorités.'),
      prompt: tr('Fais le point sur le projet : ce qui a changé depuis hier dans les fichiers, les tâches en cours, en retard ou bloquées. Termine par les 3 priorités du jour, concrètes et courtes.'),
      schedule: { kind: 'daily', time: '08:30', days: [1, 2, 3, 4, 5], every_min: 60 }, access: 'read' },
    { icon: 'globe', color: '#1C7ED6', name: tr('Veille de la semaine'), explain: tr('Chaque lundi à 9 h, les nouveautés de ton domaine avec les liens.'),
      prompt: tr('Fais une veille sur le web autour du sujet du projet : nouveautés, tendances, outils, concurrents de la semaine écoulée. Donne 5 à 8 trouvailles, chacune avec une phrase d’explication et le lien.'),
      schedule: { kind: 'daily', time: '09:00', days: [1], every_min: 60 }, access: 'read' },
    { icon: 'megaphone', color: '#E8590C', name: tr('Idées de contenus'), explain: tr('Chaque mercredi à 10 h, 5 idées de publications écrites dans le projet.'),
      prompt: tr('Propose 5 idées de publications pour les réseaux sociaux à partir du projet (son sujet, ses fichiers récents). Pour chacune : accroche, format conseillé (photo, vidéo courte, carrousel), texte de la publication. Écris le tout dans un fichier idees/AAAA-MM-JJ.md (date du jour).'),
      schedule: { kind: 'daily', time: '10:00', days: [3], every_min: 60 }, access: 'edit' },
    { icon: 'check', color: '#2F9E44', name: tr('Suivi des tâches'), explain: tr('Chaque soir à 18 h, le tableau de tâches remis à jour.'),
      prompt: tr('Passe en revue le tableau de tâches du projet et les fichiers modifiés aujourd’hui. Ajoute les tâches qui manquent, signale celles qui sont en retard ou qui semblent terminées. Ne supprime rien.'),
      schedule: { kind: 'daily', time: '18:00', days: [1, 2, 3, 4, 5], every_min: 60 }, access: 'read' },
    { icon: 'folder', color: '#0CA678', name: tr('Index des fichiers'), explain: tr('Chaque soir à 19 h, un sommaire à jour des fichiers du projet.'),
      prompt: tr('Tiens à jour un fichier SOMMAIRE.md à la racine du projet : liste des dossiers et fichiers importants, avec une phrase sur ce que contient chacun. Signale les nouveaux fichiers depuis la dernière mise à jour.'),
      schedule: { kind: 'daily', time: '19:00', days: [], every_min: 60 }, access: 'edit' },
  ];
}

/** Heure 'HH:MM' lisible : « 9 h » / « 9 h 30 » en français, « 9:00 AM » ailleurs selon la locale. */
function fmtClock(time) {
  const [h, mi = '00'] = (time || '09:00').split(':');
  if (I18N.lang === 'fr') return `${+h} h${mi !== '00' ? ' ' + mi : ''}`;
  return new Date(2000, 0, 1, +h || 0, +mi || 0).toLocaleTimeString(I18N.locale, { hour: 'numeric', minute: '2-digit' });
}
function scheduleText(sc) {
  if (!sc || sc.kind === 'manual') return tr('À la demande');
  if (sc.kind === 'interval') {
    const m = Math.max(5, sc.every_min || 60);
    if (m % 1440 === 0) return trn(m / 1440, 'Tous les jours', 'Tous les {n} jours');
    if (m % 60 === 0) return trn(m / 60, 'Toutes les heures', 'Toutes les {n} heures');
    return tr('Toutes les {n} minutes', { n: m });
  }
  const time = fmtClock(sc.time);
  const DAYS = dayNames();
  const d = [...(sc.days || [])].sort();
  if (!d.length || d.length === 7) return tr('Chaque jour à {time}', { time });
  if (d.join() === '1,2,3,4,5') return tr('Du lundi au vendredi à {time}', { time });
  if (d.join() === '6,7') return tr('Le week-end à {time}', { time });
  if (d.length === 1) return tr('Chaque {day} à {time}', { day: DAYS[d[0] - 1], time });
  const names = d.map((x) => DAYS[x - 1]);
  return tr('Le {days} et {last} à {time}', { days: names.slice(0, -1).join(', '), last: names[names.length - 1], time });
}
function whenText(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  const time = d.toLocaleTimeString(I18N.locale, { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86400000);
  if (diff === 0) return tr('aujourd’hui à {time}', { time });
  if (diff === 1) return tr('demain à {time}', { time });
  if (diff > 1 && diff < 7) return tr('{day} à {time}', { day: dayNames()[(d.getDay() + 6) % 7], time });
  return tr('le {date} à {time}', { date: d.toLocaleDateString(I18N.locale, { day: 'numeric', month: 'long' }), time });
}
function autoCtxName(id) {
  if (!id || id === 'free') return tr('Aucun projet');
  if (id === 'machine:local') return tr('Cet ordinateur');
  return proj(id)?.name || tr('Projet supprimé');
}
function projectOptions(cur) {
  const list = S.projects.filter((p) => p.status !== 'archivé').sort((a, b) => a.name.localeCompare(b.name));
  return `<option value="free" ${!cur || cur === 'free' ? 'selected' : ''}>${tr('Aucun projet en particulier')}</option>${list.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`;
}

async function renderAutos() {
  const page = $('#view-autos');
  S.autos = await invoke('automations_list').catch(() => []);
  if (S.view !== 'autos') return;
  updateAutoCount();
  const bg = S.settings.keep_running !== false;
  const defProj = S.activeId && proj(S.activeId) ? S.activeId : 'free';
  const templates = autoTemplates();
  page.innerHTML = `<div class="page-in">
    <div class="ph"><div><h2>${tr('Automatisations')}</h2><p>${tr('Des tâches que l’IA fait toute seule, au bon moment : résumés, veille, rangement, suivi… Elles tournent tant que {app} est lancé.', { app: esc(appName()) })}</p></div>
      <button class="btn soft" id="au-new">${ico('plus')}${tr('Créer à la main')}</button></div>
    <div class="card au-hero">
      <div class="au-hero-t">${svg('bolt')}<div><b>${tr('Que veux-tu automatiser ?')}</b><small>${tr('Décris-le avec tes mots : l’IA prépare la fiche (consigne, fréquence, droits), tu vérifies et tu actives.')}</small></div></div>
      <textarea class="inp ta" id="au-ask" rows="3" placeholder="${esc(tr('ex. Chaque lundi matin, fais-moi un résumé des nouveautés de mon secteur avec les liens'))}"></textarea>
      <div class="au-hero-f"><select class="inp" id="au-proj" style="max-width:280px">${projectOptions(defProj)}</select><span class="grow"></span>
        <button class="btn pri" id="au-draft">${ico('spark')}${tr('Préparer avec l’IA')}</button></div>
    </div>
    ${!bg && S.autos.some((a) => a.enabled) ? `<div class="au-warn">${svg('alert')}<span>${tr('Les automatisations s’arrêtent quand tu fermes la fenêtre.')} <a href="#" id="au-bg">${tr('Garder {app} actif en arrière-plan', { app: esc(appName()) })}</a></span></div>` : ''}
    ${S.autos.length ? `<div class="agrid au-grid">${S.autos.map(autoCard).join('')}</div>`
      : `<div class="card empty-big"><div class="eb-i">${svg('bolt')}</div><h3>${tr('Aucune automatisation pour l’instant')}</h3><p>${tr('Décris ton besoin ci-dessus, ou pars d’un modèle.')}</p></div>`}
    <h3 class="sec-t">${tr('Modèles')}</h3>
    <div class="tgrid">${templates.map((t, i) => `<button class="card tpl" data-i="${i}">${agentIcon(t, 36)}<div><b>${esc(t.name)}</b><small>${esc(t.explain)}</small></div>${svg('plus')}</button>`).join('')}</div>
  </div>`;
  hydrate(page);
  $('#au-new').onclick = () => openAutoEditor({ project_id: $('#au-proj').value });
  $('#au-bg') && ($('#au-bg').onclick = (e) => { e.preventDefault(); S.settings.keep_running = true; saveSettingsSoon(); renderAutos(); });
  $('#au-draft').onclick = () => draftAuto($('#au-ask').value, $('#au-proj').value, $('#au-draft'));
  $('#au-ask').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#au-draft').click(); };
  $$('.tpl', page).forEach((b) => (b.onclick = () => { const t = autoTemplates()[+b.dataset.i]; openAutoEditor({ ...t, schedule: { ...t.schedule }, project_id: $('#au-proj').value }); }));
  $$('.aucard', page).forEach((c) => {
    const a = S.autos.find((x) => x.id === c.dataset.id);
    $$('[data-a]', c).forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation();
      const act = b.dataset.a;
      if (act === 'run') { await call('automation_run', { id: a.id }); toast(tr('« {name} » est lancée', { name: a.name }), 'info'); renderAutos(); }
      if (act === 'toggle') { await call('automation_save', { a: { ...a, enabled: !a.enabled } }); renderAutos(); }
      if (act === 'hist') openAutoHistory(a);
      if (act === 'more') showMenu(e.currentTarget, [
        { icon: 'edit', text: tr('Modifier'), run: () => openAutoEditor(a) },
        { icon: 'copy', text: tr('Dupliquer'), run: () => openAutoEditor({ ...a, id: '', name: tr('{name} (copie)', { name: a.name }) }) },
        '-', { icon: 'trash', text: tr('Supprimer…'), danger: true, run: async () => { if (await confirmBox(tr('Supprimer cette automatisation ?'), tr('« {name} » et son historique seront supprimés.', { name: esc(a.name) }), tr('Supprimer'), true)) { await call('automation_delete', { id: a.id }); renderAutos(); } } },
      ], { alignRight: true });
    }));
    c.onclick = () => openAutoHistory(a);
  });
}
function autoCard(a) {
  const st = a.running ? ['run', tr('En cours…')] : !a.enabled ? ['off', tr('En pause')] : a.last_status === 'error' ? ['err', tr('Dernier passage en erreur')] : a.last_status === 'ok' ? ['ok', tr('Dernier passage réussi')] : ['new', tr('Pas encore lancée')];
  const levels = accessLevels();
  const acc = levels.find((x) => x[0] === a.access) || levels[0];
  return `<div class="card agcard aucard ${a.enabled ? '' : 'paused'}" data-id="${esc(a.id)}">
    <div class="ag-top">${agentIcon({ icon: a.icon || 'bolt', color: a.color || '#7C5CFF' })}<div class="ag-t"><b>${esc(a.name)}</b><small>${esc(scheduleText(a.schedule))}</small></div>
      <button class="ibtn sm" data-a="toggle" data-tip="${a.enabled ? tr('Mettre en pause') : tr('Activer')}"><span class="toggle ${a.enabled ? 'on' : ''}"></span></button><button class="ibtn sm" data-a="more">${svg('more')}</button></div>
    <div class="ag-tags"><span class="tg">${svg('folder')}${esc(autoCtxName(a.project_id))}</span><span class="tg ${a.access === 'full' ? 'risky' : ''}">${svg('shield')}${esc(acc[1])}</span></div>
    <div class="au-state"><span class="au-dot ${st[0]}"></span><span>${st[1]}${a.last_run && !a.running ? ` · ${esc(ago(a.last_run))}` : ''}</span><span class="grow"></span>${a.next_run && !a.running ? `<span class="dim">${tr('Prochain : {when}', { when: esc(whenText(a.next_run)) })}</span>` : ''}</div>
    ${a.last_summary ? `<div class="au-sum">${esc(a.last_summary.replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').slice(0, 220))}</div>` : ''}
    <div class="ag-foot"><small class="dim">${a.runs ? trn(a.runs, '{n} passage', '{n} passages') : tr('Jamais lancée')}</small><span class="grow"></span>
      <button class="btn sm soft" data-a="hist">${ico('history')}${tr('Historique')}</button><button class="btn sm pri" data-a="run" ${a.running ? 'disabled' : ''}>${ico('play')}${tr('Lancer maintenant')}</button></div>
  </div>`;
}
function updateAutoCount() {
  const n = (S.autos || []).filter((a) => a.running).length;
  const c = $('#nv-autos'); if (c) { c.textContent = n || ''; c.classList.toggle('live', !!n); }
}

async function draftAuto(text, projectId, btn) {
  if (!text.trim()) { toast(tr('Décris d’abord ce que tu veux automatiser.'), 'info'); $('#au-ask').focus(); return; }
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span> ${tr('L’IA prépare la fiche…')}`;
  try {
    const d = await invoke('automation_draft', { request: text, projectId });
    openAutoEditor({ ...d, project_id: projectId, color: '#7C5CFF' }, d.explain);
  } catch (e) {
    toast(String(e), 'err');
    openAutoEditor({ prompt: text, project_id: projectId });
  } finally { btn.disabled = false; btn.innerHTML = old; }
}

function openAutoEditor(cur, explain) {
  const a = { id: '', name: '', prompt: '', project_id: 'free', access: 'read', provider_id: '', model: '', enabled: true, icon: 'bolt', color: '#7C5CFF', ...(cur || {}) };
  a.schedule = { kind: 'daily', every_min: 60, time: '09:00', days: [], ...(a.schedule || {}) };
  if (!AUTO_ICONS.includes(a.icon) && !ICONS[a.icon]) a.icon = 'bolt';
  const levels = accessLevels();
  let sc = a.schedule, access = levels.some((x) => x[0] === a.access) ? a.access : 'read', icon = a.icon, color = a.color;
  const unit = sc.every_min % 60 === 0 ? 60 : 1;
  const longDays = dayNames(), narrowDays = dayNames('narrow');
  const body = el(`<div class="agedit auedit">
    ${explain ? `<div class="au-explain">${svg('spark')}<span>${esc(explain)}</span></div>` : ''}
    <div class="irow2"><div class="field"><label>${tr('Nom')}</label><input class="inp" id="ae-name" value="${esc(a.name)}" placeholder="${esc(tr('ex. Point du matin'))}"></div>
      <div class="field"><label>${tr('Projet')}</label><select class="inp" id="ae-proj">${projectOptions(a.project_id)}</select></div></div>
    <div class="field"><label>${tr('Ce que l’IA doit faire à chaque passage')}</label><textarea class="inp ta" id="ae-prompt" rows="6" placeholder="${esc(tr('Décris précisément le travail et ce que tu veux dans le compte rendu.'))}">${esc(a.prompt)}</textarea></div>
    <div class="field"><label>${tr('Quand')}</label>
      <div class="seg inline" id="ae-kind"><button data-k="daily">${tr('À heure fixe')}</button><button data-k="interval">${tr('À intervalle régulier')}</button><button data-k="manual">${tr('À la demande')}</button></div>
      <div class="au-when" id="ae-daily"><div class="days">${longDays.map((d, i) => `<button type="button" data-d="${i + 1}" title="${esc(d)}">${esc(narrowDays[i].toUpperCase())}</button>`).join('')}</div>
        <span class="dim">${tr('à')}</span><input class="inp" type="time" id="ae-time" value="${esc(sc.time)}" style="width:120px"><small class="dim" id="ae-alld">${tr('Aucun jour coché : tous les jours.')}</small></div>
      <div class="au-when" id="ae-interval"><span class="dim">${tr('Toutes les')}</span><input class="inp" type="number" min="1" id="ae-every" value="${unit === 60 ? sc.every_min / 60 : sc.every_min}" style="width:90px">
        <select class="inp" id="ae-unit" style="width:130px"><option value="1" ${unit === 1 ? 'selected' : ''}>${tr('minutes')}</option><option value="60" ${unit === 60 ? 'selected' : ''}>${tr('heures')}</option></select></div>
      <div class="au-sched" id="ae-sum"></div></div>
    <div class="field"><label>${tr('Ce qu’elle a le droit de faire')}</label><div class="perm perm3">${levels.map(([v, l, d]) => `<button type="button" data-v="${v}" class="${v === 'full' ? 'risky' : ''}"><b>${l}</b><small>${d}</small></button>`).join('')}</div></div>
    <div class="field"><label>${tr('Apparence')}</label><div class="irow" style="gap:16px;flex-wrap:wrap"><div class="icons-pick">${AUTO_ICONS.map((i) => `<button type="button" data-i="${i}" class="${i === icon ? 'on' : ''}">${svg(i)}</button>`).join('')}</div><div id="ae-colors"></div></div></div>
    <details class="adv"><summary>${tr('Options avancées')}</summary>
      <div class="irow2"><div class="field"><label>${tr('Connexion IA')}</label><select class="inp" id="ae-prov"><option value="">${tr('Connexion par défaut ({name})', { name: esc(activeProvider()?.name || '') })}</option>${S.providers.filter((x) => x.enabled && x.kind !== 'cli').map((x) => `<option value="${esc(x.id)}" ${x.id === a.provider_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
        <div class="field"><label>${tr('Modèle (facultatif)')}</label><input class="inp mono" id="ae-model" list="ae-models" value="${esc(a.model)}" placeholder="opus, sonnet, haiku…"><datalist id="ae-models"><option value="opus"><option value="sonnet"><option value="haiku"></datalist></div></div>
    </details>
  </div>`);
  $('#ae-colors', body).append(colorPicker(color, (c) => (color = c)));
  const days = new Set(sc.days || []);
  const paint = () => {
    $$('#ae-kind button', body).forEach((b) => b.classList.toggle('on', b.dataset.k === sc.kind));
    $('#ae-daily', body).style.display = sc.kind === 'daily' ? '' : 'none';
    $('#ae-interval', body).style.display = sc.kind === 'interval' ? '' : 'none';
    $$('.days button', body).forEach((b) => b.classList.toggle('on', days.has(+b.dataset.d)));
    $('#ae-alld', body).style.display = days.size ? 'none' : '';
    $$('.perm button', body).forEach((b) => b.classList.toggle('on', b.dataset.v === access));
    $('#ae-sum', body).innerHTML = `${svg('clock')}<span>${esc(scheduleText(collect().schedule))}</span>`;
  };
  const collect = () => ({
    ...a, name: $('#ae-name', body).value.trim(), prompt: $('#ae-prompt', body).value.trim(), project_id: $('#ae-proj', body).value,
    schedule: { kind: sc.kind, time: $('#ae-time', body).value || '09:00', days: [...days].sort(), every_min: Math.max(5, (+$('#ae-every', body).value || 1) * +$('#ae-unit', body).value) },
    access, icon, color, provider_id: $('#ae-prov', body).value, model: $('#ae-model', body).value.trim(),
  });
  $$('#ae-kind button', body).forEach((b) => (b.onclick = () => { sc.kind = b.dataset.k; paint(); }));
  $$('.days button', body).forEach((b) => (b.onclick = () => { const d = +b.dataset.d; days.has(d) ? days.delete(d) : days.add(d); paint(); }));
  $$('.perm button', body).forEach((b) => (b.onclick = () => { access = b.dataset.v; paint(); }));
  $$('.icons-pick button', body).forEach((b) => (b.onclick = () => { icon = b.dataset.i; $$('.icons-pick button', body).forEach((x) => x.classList.toggle('on', x === b)); }));
  ['#ae-time', '#ae-every', '#ae-unit'].forEach((s) => ($(s, body).oninput = paint));
  paint();
  const save = async (runNow) => {
    const x = collect();
    if (!x.prompt) { toast(tr('Écris ce que l’IA doit faire.'), 'info'); return false; }
    if (x.access === 'full' && (!a.id || a.access !== 'full') && !(await confirmBox(tr('Donner un accès complet ?'), tr('L’IA pourra lancer des commandes sur cet ordinateur, sans te demander, à chaque passage. Réserve-le aux tâches que tu maîtrises.'), tr('Oui, accès complet'), true))) return false;
    const saved = await call('automation_save', { a: { ...x, enabled: a.id ? a.enabled : true } });
    if (runNow) await call('automation_run', { id: saved.id });
    toast(runNow ? tr('« {name} » est enregistrée et lancée', { name: saved.name }) : saved.next_run ? tr('Enregistrée · prochain passage {when}', { when: whenText(saved.next_run) }) : tr('Automatisation enregistrée'), 'ok');
    if (S.view !== 'autos') setView('autos'); else renderAutos();
  };
  modal({ title: a.id ? tr('Modifier l’automatisation') : tr('Nouvelle automatisation'), size: 'wide', body,
    buttons: [{ label: tr('Annuler') }, { label: tr('Enregistrer et tester'), action: () => save(true) }, { label: a.id ? tr('Enregistrer') : tr('Activer'), cls: 'pri', action: () => save(false) }] });
}

async function openAutoHistory(a) {
  const runs = await call('automation_runs', { id: a.id });
  const body = el(`<div class="au-hist">
    <div class="au-hist-h">${agentIcon({ icon: a.icon || 'bolt', color: a.color || '#7C5CFF' }, 36)}<div><b>${esc(a.name)}</b><small>${esc(scheduleText(a.schedule))} · ${esc(autoCtxName(a.project_id))}${a.next_run ? ` · ${tr('prochain passage {when}', { when: esc(whenText(a.next_run)) })}` : ''}</small></div></div>
    <details class="adv"><summary>${tr('Consigne')}</summary><div class="md">${mdSafe(a.prompt || '')}</div></details>
    ${runs.length ? runs.map((r, i) => `<details class="au-run ${r.status}" ${i === 0 ? 'open' : ''}><summary><span class="au-dot ${r.status === 'ok' ? 'ok' : 'err'}"></span>
        <b>${esc(new Date(r.started).toLocaleString(I18N.locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b>
        <span class="dim">${r.trigger === 'manuel' ? tr('lancée à la main') : tr('planifiée')} · ${r.duration_s < 60 ? r.duration_s + ' s' : Math.round(r.duration_s / 60) + ' min'}</span></summary>
        <div class="md">${r.status === 'ok' ? mdSafe(r.result || tr('_Aucun compte rendu._')) : `<pre class="mono">${esc(r.result || tr('Erreur inconnue'))}</pre>`}</div></details>`).join('')
      : `<div class="dim" style="padding:18px 0">${tr('Pas encore d’exécution.')} ${a.running ? tr('La première est en cours…') : tr('Lance-la pour voir le résultat.')}</div>`}
  </div>`);
  modal({ title: tr('Historique'), size: 'wide', body, buttons: [{ label: tr('Fermer') }, { label: tr('Modifier'), action: () => openAutoEditor(a) }, { label: tr('Lancer maintenant'), cls: 'pri', action: async () => { await call('automation_run', { id: a.id }); toast(tr('« {name} » est lancée', { name: a.name }), 'info'); if (S.view === 'autos') renderAutos(); } }] });
}

function onAutoEvent(p) {
  if (p.state === 'end') {
    const ok = p.status === 'ok';
    toast(ok ? tr('Automatisation « {name} » terminée', { name: p.name }) : tr('Automatisation « {name} » en erreur', { name: p.name }), ok ? 'ok' : 'err', () => {
      setView('autos'); invoke('automations_list').then((l) => { const a = l.find((x) => x.id === p.id); a && openAutoHistory(a); });
    });
  }
  invoke('automations_list').then((l) => { S.autos = l; updateAutoCount(); if (S.view === 'autos' && !$('#layer .veil')) renderAutos(); }).catch(() => {});
}

/* ============================================================ sauvegarde complète */
function openBackup() {
  const o = { files: true, light: true, vault: !!S.settings.vault_path, sessions: true };
  const opt = (k, t, d, dis) => `<label class="row2 bk-opt ${dis ? 'dis' : ''}" data-k="${k}"><span class="toggle ${o[k] ? 'on' : ''}"></span><div><b>${t}</b><small>${d}</small></div></label>`;
  const body = el(`<div class="bk">
    <p>${tr('Une seule archive .zip avec tout ce qu’il faut pour tout retrouver sur cet ordinateur ou sur un autre ordinateur (Windows, Mac ou Linux).')}</p>
    ${opt('files', tr('Fichiers des projets'), tr('Le contenu des dossiers de tes projets.'))}
    ${opt('light', tr('Version allégée'), tr('Sans les dossiers lourds que les outils recréent tout seuls (node_modules, .venv…).'))}
    ${opt('vault', tr('Notes Obsidian'), S.settings.vault_path ? tr('Tout le coffre : {path}', { path: esc(S.settings.vault_path) }) : tr('Aucun coffre configuré (Réglages › Contexte).'), !S.settings.vault_path)}
    ${opt('sessions', tr('Conversations IA'), tr('L’historique des sessions de chaque projet, pour pouvoir les reprendre.'))}
    <p class="dim" style="font-size:12.5px;margin-top:10px">${tr('Toujours inclus : espaces, projets, tâches, planning, agents, automatisations et réglages. Les clés API restent dans le coffre sécurisé du système et ne sont jamais exportées.')}</p>
    <div class="bk-prog" style="display:none"><div class="bar"><i></i></div><small class="dim"></small></div>
  </div>`);
  $$('.bk-opt', body).forEach((r) => (r.onclick = (e) => { e.preventDefault(); if (r.classList.contains('dis')) return; o[r.dataset.k] = !o[r.dataset.k]; $('.toggle', r).classList.toggle('on', o[r.dataset.k]); }));
  let un = null;
  modal({ title: tr('Sauvegarder tout'), size: 'wide', body, onClose: () => un && un(),
    buttons: [{ label: tr('Annuler') }, { label: tr('Créer la sauvegarde…'), cls: 'pri', action: async () => {
      const dest = await call('save_file', { defaultName: await invoke('backup_default_name') });
      if (!dest) return false;
      const pr = $('.bk-prog', body); pr.style.display = '';
      un = await listen('backup-progress', (e) => { const { done, total, what } = e.payload; $('i', pr).style.width = (total ? (done / total) * 100 : 100) + '%'; $('small', pr).textContent = what ? `${done + 1} / ${total} · ${what}` : tr('Finalisation…'); });
      try {
        const r = await call('backup_export', { dest, opts: o });
        toast(tr('Sauvegarde créée : {projects}, {files}, {size}', { projects: trn(r.projects, '{n} projet', '{n} projets'), files: trn(r.files, '{n} fichier', '{n} fichiers'), size: fmtBytes(r.bytes) }), 'ok', () => call('open_path', { target: dest.replace(/[\\/][^\\/]+$/, '') }));
      } finally { un && un(); un = null; }
    } }] });
}
function fmtBytes(b) { return b > 1e9 ? tr('{n} Go', { n: (b / 1e9).toFixed(1) }) : b > 1e6 ? tr('{n} Mo', { n: (b / 1e6).toFixed(1) }) : tr('{n} Ko', { n: Math.max(1, Math.round(b / 1e3)) }); }

async function openRestore(zipPath) {
  const zip = zipPath || await call('pick_file', { name: tr('Sauvegarde Balise'), exts: ['zip'] });
  if (!zip) return;
  const m = await call('backup_inspect', { zip });
  const known = new Set(S.projects.map((p) => p.id));
  const fresh = m.projects.filter((p) => !known.has(p.id));
  const osName = { windows: 'Windows', macos: 'Mac', linux: 'Linux' }[m.os] || m.os;
  const already = m.projects.length - fresh.length;
  let dest = '', orig = true;
  const body = el(`<div class="bk">
    <div class="au-hist-h">${agentIcon({ icon: 'archive', color: '#1C7ED6' }, 36)}<div><b>${tr('Sauvegarde du {date}', { date: esc(new Date(m.exported).toLocaleString(I18N.locale, { dateStyle: 'long', timeStyle: 'short' })) })}</b><small>${tr('Créée sur {os}', { os: esc(osName) })} · ${trn(m.projects.length, '{n} projet', '{n} projets')}${m.options.vault ? ' · ' + tr('notes Obsidian') : ''}${m.options.sessions ? ' · ' + tr('conversations') : ''}</small></div></div>
    <p>${fresh.length ? trn(fresh.length, '{n} projet à restaurer.', '{n} projets à restaurer.', { n: `<b>${fresh.length}</b>` }) : tr('Tous les projets de cette sauvegarde sont déjà présents.')} ${already ? trn(already, '{n} déjà présent : ignoré.', '{n} déjà présents : ignorés.') : ''}</p>
    <label class="row2 bk-opt" id="rs-orig"><span class="toggle on"></span><div><b>${tr('Remettre les projets à leur emplacement d’origine')}</b><small>${tr('Quand c’est possible sur cet ordinateur. Un dossier qui existe encore est simplement rattaché, sans y toucher.')}</small></div></label>
    <div class="field"><label>${m.options.vault ? tr('Dossier où recréer le reste (et les notes, si aucun coffre n’est configuré ici)') : tr('Dossier où recréer le reste')}</label><div class="irow"><input class="inp" id="rs-dest" placeholder="${esc(tr('Choisis un dossier…'))}" readonly><button class="btn soft" id="rs-pick">${tr('Parcourir…')}</button></div></div>
    <p class="dim" style="font-size:12.5px">${tr('Rien n’est écrasé : les fichiers et notes déjà présents sont conservés. Les automatisations restaurées sont mises en pause, à réactiver ici.')}</p>
  </div>`);
  $('#rs-orig', body).onclick = (e) => { e.preventDefault(); orig = !orig; $('#rs-orig .toggle', body).classList.toggle('on', orig); };
  $('#rs-pick', body).onclick = async () => { const f = await call('pick_folder'); if (f) { dest = f; $('#rs-dest', body).value = f; } };
  modal({ title: tr('Restaurer une sauvegarde'), size: 'wide', body,
    buttons: [{ label: tr('Annuler') }, { label: tr('Restaurer'), cls: 'pri', action: async () => {
      if (!dest) { toast(tr('Choisis le dossier où recréer les projets.'), 'info'); return false; }
      const r = await call('backup_restore', { zip, destParent: dest, originalPlaces: orig });
      await reloadOrganization();
      const b = (n) => ({ n: `<b>${n}</b>` });
      modal({ title: tr('Restauration terminée'), body: `<ul class="steps-list">
        <li>${trn(r.restored.length, '{n} projet restauré', '{n} projets restaurés', b(r.restored.length))}${r.relinked ? ' ' + trn(r.relinked, '(dont {n} rattaché à un dossier existant)', '(dont {n} rattachés à un dossier existant)') : ''}${r.present ? ', ' + trn(r.present, '{n} déjà présent', '{n} déjà présents') : ''}.</li>
        <li>${trn(r.files, '{n} fichier recréé.', '{n} fichiers recréés.', b(r.files))}</li>
        ${r.vault_path ? `<li>${tr('Notes Obsidian : {added}, {kept}, dans {path}.', { added: trn(r.vault_new, '{n} ajoutée', '{n} ajoutées', b(r.vault_new)), kept: trn(r.vault_kept, '{n} déjà présente', '{n} déjà présentes'), path: esc(r.vault_path) })}</li>` : ''}
        ${r.automations ? `<li>${trn(r.automations, '{n} automatisation restaurée, en pause.', '{n} automatisations restaurées, en pause.')}</li>` : ''}</ul>`, buttons: [{ label: tr('Fermer'), cls: 'pri' }] });
    } }] });
}
