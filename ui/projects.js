/* Balise — projets au centre : barre latérale (espaces, projets, sous-projets, « À trier », machines),
   accueil, page projet (vue d'ensemble, tâches en tableau, planning, conversations), machines et conversation libre. */
'use strict';

/* ============================================================ contextes */
/** Contexte actif : un projet, une machine (« machine:<hôte> », « machine:local ») ou la conversation libre (« free »). */
function ctxOf(id) {
  if (!id) return null;
  if (id.startsWith('machine:')) {
    const host = id.slice(8);
    return { id, pseudo: 'machine', host, name: host === 'local' ? tr('Cet ordinateur') : host, path: host === 'local' ? '' : [S.dataDir || '', 'machines', host.slice(0, 64).replace(/[^a-z0-9_-]/gi, '_')].join(SEP), tags: [], status: 'en cours', color: '#475569' };
  }
  if (id === 'organizer') return { id, pseudo: 'organizer', name: tr('Tri automatique'), path: '', tags: [], status: 'en cours', color: '#7C5CFF' };
  if (id === 'free') return { id, pseudo: 'free', name: tr('Conversation libre'), path: (S.dataDir || '') + '\\conversations', tags: [], status: 'en cours', color: '#7C5CFF' };
  return S.projects.find((p) => p.id === id) || null;
}
const isPseudo = (p) => !!p?.pseudo;
const spaceOf = (p) => S.spaces.find((s) => s.id === p?.space_id) || null;
const spacesSorted = () => [...S.spaces].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
const liveProjects = () => S.projects.filter((p) => p.status !== 'archivé');
const kidsOf = (id) => liveProjects().filter((p) => p.parent_id === id);
const famIds = (p) => [p.id, ...kidsOf(p.id).flatMap((k) => (k.id === p.id ? [] : famIds(k)))];
const tasksOf = (ids) => S.tasks.filter((t) => ids.includes(t.project_id));
const today = () => new Date().toISOString().slice(0, 10);
const PICONS = ['globe', 'megaphone', 'film', 'img', 'doc', 'code', 'music', 'chat', 'star', 'bolt', 'cal', 'user'];
/** Logo accepté : petite image encodée par Balise (les données peuvent venir d'une archive importée). */
const okLogo = (l) => (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(l || '') ? l : '');
function projIcon(p, size = 34) {
  const r = Math.round(size * 0.3);
  if (okLogo(p.logo)) return `<span class="picon haslogo" style="width:${size}px;height:${size}px;border-radius:${r}px"><img src="${p.logo}" alt=""></span>`;
  return `<span class="picon" style="width:${size}px;height:${size}px;border-radius:${r}px;background:${esc(p.color || '#94A3B8')}">${p.icon && ICONS[p.icon] ? svg(p.icon) : `<b style="font-size:${Math.round(size * 0.38)}px">${esc(initials(p.name))}</b>`}</span>`;
}
function pathLabel(p) {
  const bits = [];
  const sp = spaceOf(p); if (sp) bits.push(sp.name);
  const par = p.parent_id && proj(p.parent_id); if (par) bits.push(par.name);
  return bits.join(' › ');
}
function progressOf(p) {
  const ts = tasksOf(famIds(p)).filter((t) => !t.milestone);
  const done = ts.filter((t) => t.status === 'done').length;
  return { total: ts.length, done, pct: ts.length ? Math.round((done / ts.length) * 100) : 0 };
}
function dueLabel(d) {
  if (!d) return '';
  const n = Math.round((new Date(d + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
  if (n < -1) return tr('en retard de {n} j', { n: -n });
  if (n === -1) return tr('hier');
  if (n === 0) return tr('aujourd’hui');
  if (n === 1) return tr('demain');
  if (n < 7) return tr('dans {n} j', { n });
  return new Date(d + 'T00:00').toLocaleDateString(I18N.locale, { day: 'numeric', month: 'short' });
}
const dueClass = (d, done) => (!d || done ? '' : d < today() ? 'bad' : d <= addDays(today(), 3) ? 'warn' : '');
function addDays(d, n) { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
async function reloadTasks() { S.tasks = await invoke('tasks_list', { projectId: null }).catch(() => S.tasks); }

/* ============================================================ barre latérale */
function renderProjects() {
  const box = $('#plist'); if (!box) return;
  box.innerHTML = '';
  const rail = document.documentElement.classList.contains('side-collapsed');
  const list = S.projects.filter((p) => (p.status === 'archivé') === S.showArchived);
  const nArch = S.projects.filter((p) => p.status === 'archivé').length;
  $('#btn-archived').innerHTML = S.showArchived ? `${svg('chevr').replace('<svg', '<svg style="transform:rotate(180deg)"')} ${tr('Revenir aux projets')}` : `${svg('archive')} ${tr('Archivés · {n}', { n: nArch })}`;
  $('#btn-archived').classList.toggle('hidden', (!nArch && !S.showArchived) || rail);
  const sortP = (a, b) => (b.favorite - a.favorite) || (lastActivity(b) || '').localeCompare(lastActivity(a) || '');
  const row = (p, depth) => {
    const tabs = S.tabs.filter((t) => t.projectId === p.id && t.alive);
    const busy = tabs.some((t) => t.busy);
    const open = S.tasks.filter((t) => t.project_id === p.id && t.status !== 'done' && !t.milestone).length;
    const kids = S.showArchived ? [] : kidsOf(p.id);
    const closed = S.groupsClosed.has('p:' + p.id);
    const b = el(`<button class="proj d${depth} ${p.id === S.activeId ? 'on' : ''}" ${rail ? `data-tip="${esc(p.name)}"` : ''} data-pid="${esc(p.id)}">
      ${kids.length && !rail ? `<span class="tw ${closed ? '' : 'open'}">${svg('chevr')}</span>` : '<span class="tw"></span>'}
      ${okLogo(p.logo) ? `<span class="d haslogo"><img src="${p.logo}" alt=""></span>` : `<span class="d" style="background:${esc(p.color || '#94A3B8')}" data-i="${esc(initials(p.name))}"></span>`}<span class="nm">${esc(p.name)}</span>
      ${p.favorite ? `<span class="fav">${svg('star')}</span>` : ''}
      ${tabs.length ? `<span class="live ${busy ? 'busy' : ''}"></span>` : S.unread[p.id] ? `<span class="unread">${S.unread[p.id]}</span>` : open ? `<span class="t">${open}</span>` : ''}</button>`);
    b.onclick = (e) => {
      if (e.target.closest('.tw') && kids.length) { toggleGroup('p:' + p.id); return; }
      selectProject(p.id); setView('work');
    };
    b.oncontextmenu = (e) => { e.preventDefault(); showMenu({ x: e.clientX, y: e.clientY }, projectMenuItems(p)); };
    dragProject(b, p);
    box.append(b);
    if (!closed && !rail) kids.sort(sortP).forEach((k) => depth < 2 && row(k, depth + 1));
  };
  if (S.showArchived) { list.sort(sortP).forEach((p) => row(p, 0)); if (!list.length) box.append(el(`<div class="empty">${tr('Aucun projet archivé.')}</div>`)); return; }
  const top = (p) => !p.parent_id || !proj(p.parent_id) || proj(p.parent_id).status === 'archivé';
  if (rail) { list.filter(top).sort(sortP).forEach((p) => row(p, 0)); }
  else {
    for (const sp of spacesSorted()) {
      const items = list.filter((p) => p.space_id === sp.id && top(p)).sort(sortP);
      const closed = S.groupsClosed.has('s:' + sp.id);
      const h = el(`<div class="space ${closed ? 'closed' : ''}" data-space="${esc(sp.id)}">${okLogo(sp.logo) ? `<span class="sw haslogo"><img src="${sp.logo}" alt=""></span>` : `<span class="sw" style="background:${esc(sp.color)}">${esc(initials(sp.name).slice(0, 1))}</span>`}<span class="nm">${esc(sp.name)}</span><span class="n">${items.length || ''}</span><span class="chev">${svg('chev')}</span></div>`);
      h.onclick = () => toggleGroup('s:' + sp.id);
      h.oncontextmenu = (e) => { e.preventDefault(); showMenu({ x: e.clientX, y: e.clientY }, spaceMenuItems(sp)); };
      dragSpace(h, sp);
      box.append(h);
      if (!closed) { items.forEach((p) => row(p, 0)); if (!items.length) box.append(el(`<div class="space-empty">${tr('Glisse un projet ici')}</div>`)); }
    }
    const loose = list.filter((p) => (!p.space_id || !S.spaces.some((s) => s.id === p.space_id)) && top(p)).sort(sortP);
    if (loose.length) {
      if (S.spaces.length) {
        const h = el(`<div class="space loose" data-space=""><span class="sw">${svg('folder')}</span><span class="nm">${tr('Sans espace')}</span><span class="n">${loose.length}</span></div>`);
        box.append(h);
      }
      loose.forEach((p) => row(p, 0));
    }
    if (!list.length) box.append(el(`<div class="empty">${tr('Aucun projet pour l’instant.')}<br>${tr('Crée-en un avec +.')}</div>`));
  }
  const nIn = (S.inbox || []).length;
  const ib = $('#btn-inbox');
  ib.classList.toggle('hidden', !nIn || rail);
  ib.innerHTML = `${svg('inbox')}<span>${tr('À trier')}</span><b>${nIn}</b>`;
  renderMachines();
  renderOpen();
  const live = S.tabs.filter((t) => t.alive && t.kind !== 'shell' && t.kind !== 'ssh').length;
  $('#nv-live').textContent = live || '';
}
function toggleGroup(k) { S.groupsClosed.has(k) ? S.groupsClosed.delete(k) : S.groupsClosed.add(k); LS.set('groupsClosed', [...S.groupsClosed]); renderProjects(); }

/* ---------- glisser à la souris ----------
   Le glisser-déposer HTML5 est inutilisable ici : sous Windows, la prise en charge des fichiers déposés
   depuis l'Explorateur l'intercepte. On suit donc le pointeur nous-mêmes. */
function pdrag(node, o) {
  node.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('input, textarea, select, [data-nodrag]')) return;
    const sx = ev.clientX, sy = ev.clientY, r0 = node.getBoundingClientRect();
    let on = false, ghost = null, dx = -14, dy = -12, scroller = null, raf = 0, last = null;
    const scroll = () => {
      if (!on || !scroller || !last) return;
      const r = scroller.getBoundingClientRect(), m = 60;
      const v = last.y < r.top + m ? -(r.top + m - last.y) / 3 : last.y > r.bottom - m ? (last.y - (r.bottom - m)) / 3 : 0;
      if (v) { scroller.scrollTop += v; o.move && o.move(last.x, last.y, document.elementFromPoint(last.x, last.y)); }
      raf = requestAnimationFrame(scroll);
    };
    const mv = (m) => {
      if (!on) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        on = true;
        document.body.classList.add('pdragging');
        if (o.clone) { ghost = node.cloneNode(true); ghost.style.width = r0.width + 'px'; dx = r0.left - sx; dy = r0.top - sy; }
        else { ghost = el(`<div>${esc(o.label || '')}</div>`); }
        ghost.classList.add('pghost'); document.body.append(ghost);
        node.classList.add('dragsrc');
        scroller = o.scroller ? o.scroller() : null;
        o.start && o.start();
        raf = requestAnimationFrame(scroll);
      }
      m.preventDefault();
      last = { x: m.clientX, y: m.clientY };
      ghost.style.transform = `translate(${m.clientX + dx}px, ${m.clientY + dy}px)${o.clone ? ' rotate(2deg)' : ''}`;
      o.move && o.move(m.clientX, m.clientY, document.elementFromPoint(m.clientX, m.clientY));
    };
    const up = (u) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('keydown', esc_);
      cancelAnimationFrame(raf);
      if (!on) return;
      document.body.classList.remove('pdragging'); ghost.remove(); node.classList.remove('dragsrc');
      // le clic qui suit le relâchement ne doit pas ouvrir l'élément déplacé
      const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, { capture: true }), 80);
      o.end && o.end(u && u.clientX != null ? document.elementFromPoint(u.clientX, u.clientY) : null, u ? u.clientY : 0);
    };
    const esc_ = (k) => { if (k.key === 'Escape') { on && o.cancel && o.cancel(); up(null); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('keydown', esc_);
  });
}

/* barre latérale : projet → espace, projet → projet (sous-projet), espaces entre eux */
const clearDropMarks = () => { $$('.dropon').forEach((x) => x.classList.remove('dropon')); $$('.drop-line').forEach((x) => x.remove()); };
function projDropTarget(src, under) {
  const sp = under?.closest('#plist .space');
  if (sp) return { el: sp, space: sp.dataset.space };
  const pr = under?.closest('#plist .proj');
  if (!pr || pr.dataset.pid === src.id) return null;
  const tgt = proj(pr.dataset.pid);
  if (!tgt || tgt.parent_id || kidsOf(src.id).length) return null;
  return { el: pr, parent: tgt };
}
function dragProject(b, p) {
  if (S.showArchived) return;
  let tgt = null;
  pdrag(b, {
    label: p.name,
    scroller: () => $('.sscroll'),
    move: (x, y, under) => { clearDropMarks(); tgt = projDropTarget(p, under); tgt && tgt.el.classList.add('dropon'); },
    cancel: () => { tgt = null; clearDropMarks(); },
    end: async () => {
      clearDropMarks(); const t = tgt; tgt = null; if (!t) return;
      if (t.parent) {
        if (p.parent_id === t.parent.id) return;
        await saveProject({ ...p, parent_id: t.parent.id, space_id: t.parent.space_id });
        return toast(tr('« {name} » est maintenant un sous-projet de « {parent} »', { name: p.name, parent: t.parent.name }), 'ok');
      }
      if (p.space_id === t.space && !p.parent_id) return;
      await saveProject({ ...p, space_id: t.space, parent_id: '' });
      for (const k of kidsOf(p.id)) await saveProject({ ...k, space_id: t.space });
      const sp = S.spaces.find((x) => x.id === t.space);
      toast(sp ? tr('« {name} » rangé dans « {space} »', { name: p.name, space: sp.name }) : tr('« {name} » rangé dans « Sans espace »', { name: p.name }), 'ok');
    },
  });
}
function dragSpace(h, sp) {
  let tgt = null;
  pdrag(h, {
    label: sp.name,
    scroller: () => $('.sscroll'),
    move: (x, y, under) => {
      clearDropMarks(); tgt = under?.closest('#plist .space[data-space]');
      if (!tgt || !tgt.dataset.space || tgt.dataset.space === sp.id) { tgt = null; return; }
      tgt.classList.add('dropon');
    },
    cancel: () => { tgt = null; clearDropMarks(); },
    end: async () => {
      clearDropMarks(); if (!tgt) return;
      const ids = spacesSorted().map((s) => s.id).filter((x) => x !== sp.id);
      ids.splice(Math.max(0, ids.indexOf(tgt.dataset.space)), 0, sp.id); tgt = null;
      await call('space_order', { ids }); ids.forEach((id, i) => { const s = S.spaces.find((x) => x.id === id); if (s) s.order = i; });
      renderProjects();
    },
  });
}

function spaceMenuItems(sp) {
  return [
    { icon: 'plus', text: tr('Nouveau projet dans cet espace'), run: () => openNewProject({ space_id: sp.id }) },
    { icon: 'edit', text: tr('Nom, logo et couleur…'), run: () => openSpaceEditor(sp) },
    '-',
    { icon: 'trash', text: tr('Supprimer l’espace…'), danger: true, run: async () => {
      if (!(await confirmBox(tr('Supprimer l’espace « {name} » ?', { name: sp.name }), tr('Les projets ne sont pas supprimés : ils passent dans « Sans espace ».'), tr('Supprimer'), true))) return;
      await call('space_delete', { id: sp.id });
      S.spaces = S.spaces.filter((x) => x.id !== sp.id); S.projects.forEach((p) => { if (p.space_id === sp.id) p.space_id = ''; });
      renderProjects(); if (!S.activeId) renderWelcome();
    } },
  ];
}
function openSpaceEditor(sp, after) {
  let color = sp?.color || COLORS[S.spaces.length % COLORS.length], logo = sp?.logo || '';
  const body = el(`<div><div class="field"><label>${tr('Nom de l’espace')}</label><input class="inp" id="sp-name" value="${esc(sp?.name || '')}" placeholder="${tr('Un client, une activité, Perso…')}"></div>
    <div class="field"><label>${tr('Logo')}</label><div id="sp-logo"></div></div>
    <div class="field"><label>${tr('Couleur')}</label><div id="sp-col"></div></div>
    <p class="hint" style="margin:0">${tr('Un espace regroupe des projets : un client, une marque, une activité, ta vie perso… Les espaces restent séparés les uns des autres.')}</p></div>`);
  body.querySelector('#sp-col').append(colorPicker(color, (c) => (color = c)));
  body.querySelector('#sp-logo').append(logoPicker(logo, (l) => (logo = l)));
  modal({ title: sp ? tr('Modifier l’espace') : tr('Nouvel espace'), body, size: 'sm', buttons: [{ label: tr('Annuler') }, { label: sp ? tr('Enregistrer') : tr('Créer'), cls: 'pri', action: async () => {
    const name = body.querySelector('#sp-name').value.trim(); if (!name) { toast(tr('Donne un nom à l’espace.'), 'err'); return false; }
    const saved = await call('space_save', { space: { ...(sp || { id: '', order: 0 }), name, color, logo } });
    const i = S.spaces.findIndex((x) => x.id === saved.id); i >= 0 ? (S.spaces[i] = saved) : S.spaces.push(saved);
    renderProjects(); renderCrumb(); if (!S.activeId) renderWelcome();
    after && after(saved);
  } }] });
}
function projectsMenu(anchor) {
  showMenu(anchor, [
    { icon: 'plus', text: tr('Nouveau projet'), run: () => openNewProject() },
    { icon: 'folder', text: tr('Nouvel espace'), run: () => openSpaceEditor(null) },
    '-',
    { icon: 'inbox', text: tr('Dossiers à trier'), k: (S.inbox || []).length ? String(S.inbox.length) : '', run: openInbox },
    { icon: 'spark', text: tr('Tri automatique par l’IA'), run: startOrganizer },
    { icon: 'upload', text: tr('Importer une sauvegarde (.zip)'), run: openImport },
    { icon: 'download', text: tr('Exporter des projets…'), run: () => openExport() },
  ]);
}

/* ---------- machines ---------- */
function machineList() {
  const hosts = (S.env?.ssh?.hosts || []).filter((h) => !h.pattern);
  return [{ name: 'local', label: tr('Cet ordinateur'), local: true }, ...hosts.map((h) => ({ name: h.name, label: h.name, host: h }))];
}
function machineDot(m) {
  if (m.local) return 'ok';
  const t = S.mstat?.[m.name];
  return !t ? 'unk' : t.ok ? 'ok' : 'bad';
}
function renderMachines() {
  const box = $('#mlist'); if (!box) return;
  const rail = document.documentElement.classList.contains('side-collapsed');
  box.innerHTML = '';
  for (const m of machineList()) {
    const id = 'machine:' + m.name;
    const live = S.tabs.some((t) => t.projectId === id && t.alive);
    const b = el(`<button class="mach ${S.activeId === id ? 'on' : ''}" ${rail ? `data-tip="${esc(m.label)}"` : ''}>${svg(m.local ? 'laptop' : 'server')}<span class="nm">${esc(m.label)}</span>${live ? '<span class="live"></span>' : `<span class="st ${machineDot(m)}"></span>`}</button>`);
    b.onclick = () => { selectProject(id); setView('work'); };
    box.append(b);
  }
}
async function testMachines() {
  S.mstat = S.mstat || {};
  for (const m of machineList().filter((x) => !x.local)) {
    S.mstat[m.name] = await invoke('ssh_test', { name: m.name }).catch(() => ({ ok: false, message: tr('Test impossible') }));
    renderMachines();
    if (S.activeId === 'machine:' + m.name && !currentTab()) renderHome();
  }
  if (!S.activeId && S.view === 'work') renderWelcome();
}

/* ============================================================ accueil général */
function renderWelcome() {
  const h = $('#home');
  const all = liveProjects();
  if (!all.length) {
    h.innerHTML = `<div class="welcome"><div><div class="mark brand-mark">${logoUrl ? `<img src="${logoUrl}" alt="">` : brandSvg()}</div>
      <h2>${tr('Bienvenue dans {app}', { app: esc(appName()) })}</h2><p>${tr('Organise ton travail en projets, puis confie les tâches à l’IA de ton choix.')}</p>
      <div class="acts"><button class="btn pri" id="w-new">${ico('plus')}${tr('Créer un projet')}</button>${(S.inbox || []).length ? `<button class="btn" id="w-in">${ico('inbox')}${tr('Importer des dossiers ({n})', { n: S.inbox.length })}</button>` : ''}<button class="btn" id="w-imp">${ico('upload')}${tr('Importer une sauvegarde')}</button></div></div></div>`;
    hydrate(h);
    $('#w-new').onclick = () => openNewProject();
    $('#w-in') && ($('#w-in').onclick = openInbox);
    $('#w-imp').onclick = openImport;
    return;
  }
  const name = (S.settings.user_name || S.account?.name || '').split(' ')[0];
  const hour = new Date().getHours();
  const hello = hour < 5 || hour >= 18 ? tr('Bonsoir') : tr('Bonjour');
  const filt = LS.get('homeSpace', '');
  const tops = all.filter((p) => !p.parent_id || !proj(p.parent_id)).filter((p) => p.status !== 'terminé');
  const shown = tops.filter((p) => !filt || p.space_id === filt).sort((a, b) => (b.favorite - a.favorite) || (lastActivity(b) || '').localeCompare(lastActivity(a) || ''));
  const week = S.tasks.filter((t) => t.status !== 'done' && t.due && t.due <= addDays(today(), 7) && proj(t.project_id)?.status !== 'archivé').sort((a, b) => a.due.localeCompare(b.due));
  const live = S.tabs.filter((t) => t.alive);
  const recent = (S.recentConvs || []).filter((c) => !live.some((t) => t.sessionId === c.id)).slice(0, Math.max(0, 3 - live.length));
  const L = typeof limits === 'function' ? limits() : null;
  const resume = [
    ...live.slice(0, 3).map((t) => ({ t, title: tabName(t), sub: `${whereLabel(t.projectId)} · ${t.busy ? tr('l’IA travaille') : t.kind === 'ssh' || t.kind === 'shell' ? tr('terminal ouvert') : tr('session ouverte')}`, icon: t.kind === 'ssh' || t.kind === 'shell' ? 'term' : 'chat', live: true })),
    ...recent.map((c) => ({ c, title: c.title, sub: `${whereLabel(c.pid)} · ${ago(c.modified)}`, icon: 'chat' })),
  ];
  const card = (p) => {
    const pr = progressOf(p); const kids = kidsOf(p.id);
    const sess = S.tabs.filter((t) => famIds(p).includes(t.projectId) && t.alive).length;
    const nextDue = tasksOf(famIds(p)).filter((t) => t.status !== 'done' && t.due).sort((a, b) => a.due.localeCompare(b.due))[0];
    const due = p.due || nextDue?.due;
    return `<div class="pcard2" data-id="${esc(p.id)}">
      <div class="hd">${projIcon(p, 38)}<div class="tx"><b>${esc(p.name)}</b><small>${esc([spaceOf(p)?.name, kids.length ? trn(kids.length, '{n} sous-projet', '{n} sous-projets') : ''].filter(Boolean).join(' · ') || tr('Sans espace'))}</small></div>
        <button class="play" data-run="${esc(p.id)}" data-tip="${tr('Lancer l’IA dans ce projet')}">${svg('play')}</button></div>
      ${pr.total ? `<div class="prog"><div class="bar"><i style="width:${pr.pct}%;background:${esc(p.color || 'var(--accent)')}"></i></div>${trn(pr.total, '{done} / {n} tâche', '{done} / {n} tâches', { done: pr.done })}</div>` : `<div class="prog empty">${p.description ? esc(p.description) : tr('Pas encore de tâches')}</div>`}
      <div class="meta">${due ? `<span class="pill ${dueClass(due)}">${svg('cal')}${p.due && due === p.due ? tr('Échéance {date}', { date: esc(dueLabel(due)) }) : esc(dueLabel(due))}</span>` : ''}
        ${sess ? `<span class="pill ok">● ${trn(sess, '{n} session', '{n} sessions')}</span>` : ''}
        ${p.status === 'en pause' ? `<span class="pill">${tr('En pause')}</span>` : ''}
        ${(p.machines || []).slice(0, 2).map((m) => `<span class="pill">${svg('server')}${esc(m)}</span>`).join('')}
        ${!due && !sess ? `<span class="pill">${lastActivity(p) ? tr('Actif {ago}', { ago: esc(ago(lastActivity(p))) }) : tr('Jamais ouvert')}</span>` : ''}</div></div>`;
  };
  h.innerHTML = `<div class="dash">
    <div class="hello"><div><h1>${hello}${name ? ' ' + esc(name) : ''}</h1>
      <p>${esc(new Date().toLocaleDateString(I18N.locale, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${trn(tops.filter((p) => p.status === 'en cours').length, '{n} projet en cours', '{n} projets en cours')}${week.length ? ` · ${trn(week.length, '{n} tâche pour cette semaine', '{n} tâches pour cette semaine')}` : ''}</p></div>
      <span class="grow"></span><button class="btn" id="d-free">${ico('chat')}${tr('Conversation libre')}</button><button class="btn pri" id="d-new">${ico('plus')}${tr('Nouveau projet')}</button></div>
    ${resume.length ? `<div class="h2">${tr('Reprendre')}</div><div class="resume">${resume.map((r, i) => `<button class="rs" data-i="${i}"><span class="ai ${r.live ? 'live' : ''}">${svg(r.icon)}</span><span class="tx"><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></span><span class="go">${svg('chevr')}</span></button>`).join('')}</div>` : ''}
    <div class="cols"><div>
      <div class="h2">${tr('Projets en cours')}${S.spaces.length > 1 ? `<div class="chips"><button data-s="" class="${filt ? '' : 'on'}">${tr('Tous')}</button>${spacesSorted().map((s) => `<button data-s="${esc(s.id)}" class="${filt === s.id ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>` : ''}</div>
      <div class="pgrid">${shown.map(card).join('')}<button class="newp" id="d-new2">${ico('plus')}${tr('Nouveau projet')}</button></div>
    </div><div class="aside">
      <div><div class="h2">${tr('Cette semaine')}</div><div class="box">${week.length ? week.slice(0, 7).map((t) => `<div class="tk" data-t="${esc(t.id)}"><button class="cb" data-done="${esc(t.id)}" data-tip="${tr('Marquer comme terminée')}"></button><div class="tx"><b>${esc(t.title)}</b><small><i style="background:${esc(proj(t.project_id)?.color || '#94A3B8')}"></i>${esc(proj(t.project_id)?.name || '')}</small></div><span class="due ${dueClass(t.due)}">${esc(dueLabel(t.due))}</span></div>`).join('') : `<div class="dim" style="font-size:13px;padding:4px 0">${tr('Aucune échéance dans les 7 prochains jours.')}</div>`}</div></div>
      <div><div class="h2">${tr('Machines')}</div><div class="box">${machineList().map((m) => { const st = S.mstat?.[m.name]; const d = machineDot(m); return `<button class="mrow" data-m="${esc(m.name)}">${svg(m.local ? 'laptop' : 'server')}${esc(m.label)}<small><i class="${d}"></i>${m.local ? tr('en ligne') : !st ? tr('test…') : st.ok ? (st.ms ? st.ms + ' ms' : tr('joignable')) : tr('injoignable')}</small></button>`; }).join('')}</div></div>
      ${L?.five ? `<div><div class="h2">${tr('Utilisation de l’IA')}</div><div class="quota"><div class="bar"><i style="width:${Math.max(0, Math.min(100, L.five.left))}%"></i></div>${tr('{n} % restant', { n: Math.round(L.five.left) })}</div></div>` : ''}
    </div></div></div>`;
  hydrate(h);
  $('#d-new').onclick = () => openNewProject();
  $('#d-new2').onclick = () => openNewProject(filt ? { space_id: filt } : {});
  $('#d-free').onclick = () => openFree(true);
  h.querySelectorAll('.chips button').forEach((b) => (b.onclick = () => { LS.set('homeSpace', b.dataset.s); renderWelcome(); }));
  h.querySelectorAll('.pcard2').forEach((c) => (c.onclick = (e) => {
    if (e.target.closest('.play')) { selectProject(c.dataset.id).then(() => openTab('claude')); return; }
    selectProject(c.dataset.id);
  }));
  h.querySelectorAll('.rs').forEach((b) => (b.onclick = () => {
    const r = resume[+b.dataset.i];
    if (r.t) goTab(r.t);
    else { const pid = r.c.pid || 'free'; selectProject(pid).then(() => openTab('resume', { resume: r.c.id, title: r.c.title })); }
  }));
  h.querySelectorAll('.tk').forEach((r) => (r.onclick = (e) => {
    const t = S.tasks.find((x) => x.id === r.dataset.t); if (!t) return;
    if (e.target.closest('.cb')) { saveTask({ ...t, status: 'done' }).then(() => toast(tr('Tâche terminée'), 'ok')); return; }
    openTaskEditor(t);
  }));
  h.querySelectorAll('.mrow').forEach((b) => (b.onclick = () => selectProject('machine:' + b.dataset.m)));
  if (!S.recentLoaded) loadRecentConvs();
}
async function loadRecentConvs() {
  S.recentLoaded = true;
  const ps = liveProjects().sort((a, b) => (lastActivity(b) || '').localeCompare(lastActivity(a) || '')).slice(0, 4);
  const lists = await Promise.all([...ps.map((p) => invoke('list_sessions', { path: p.path }).then((l) => l.slice(0, 3).map((s) => ({ ...s, pid: p.id }))).catch(() => [])),
    ...machineList().filter((m) => !m.local).map((m) => 'machine:' + m.name).map((id) => invoke('list_sessions', { path: ctxOf(id).path }).then((l) => l.slice(0, 2).map((s) => ({ ...s, pid: id }))).catch(() => [])),
    invoke('list_sessions', { path: ctxOf('free').path }).then((l) => l.slice(0, 2).map((s) => ({ ...s, pid: '' }))).catch(() => [])]);
  S.recentConvs = lists.flat().sort((a, b) => (b.modified || '').localeCompare(a.modified || '')).slice(0, 6);
  if (!S.activeId && S.view === 'work') renderWelcome();
}
function openFree(launch) {
  selectProject('free').then(() => { if (launch) openTab('claude'); });
}

/* ============================================================ page projet */
const SEGS = [['overview', 'over', 'Vue d’ensemble'], ['tasks', 'board', 'Tâches'], ['plan', 'cal', 'Planning'], ['convs', 'chat', 'Conversations']];
function renderHome() {
  const p = active(); const h = $('#home');
  if (!p) return renderWelcome();
  if (p.pseudo === 'machine') return renderMachinePage(p);
  if (p.pseudo === 'free') return renderFreePage(p);
  if (p.pseudo === 'organizer') return renderOrganizerPage();
  const seg = S.seg[p.id] || 'overview';
  const d = S.home[p.id];
  const archived = p.status === 'archivé';
  const open = tasksOf([p.id]).filter((t) => t.status !== 'done' && !t.milestone).length;
  const par = p.parent_id && proj(p.parent_id);
  h.innerHTML = `<div class="ppage">
    <div class="phead">
      <div class="r1">${projIcon(p, 46)}
        <div class="tt"><div class="bc">${spaceOf(p) ? `<button class="lnk" id="ph-space">${esc(spaceOf(p).name)}</button><span>›</span>` : ''}${par ? `<button class="lnk" id="ph-parent">${esc(par.name)}</button><span>›</span>` : ''}<b>${esc(p.name)}</b></div>
          <h1>${esc(p.name)}</h1></div>
        ${p.due ? `<span class="pill ${dueClass(p.due)}">${svg('cal')}${tr('Échéance {date}', { date: esc(dueLabel(p.due)) })}</span>` : ''}
        ${p.status !== 'en cours' ? `<span class="pill ${archived ? 'warn' : ''}">${esc(tr(p.status))}</span>` : ''}
        <span class="grow"></span>
        ${archived ? `<button class="btn pri" id="ph-restore">${ico('upload')}${tr('Restaurer')}</button>` : ''}
        <button class="ibtn" id="ph-edit" data-tip="${tr('Paramètres du projet')}">${svg('edit')}</button>
        <button class="ibtn" id="ph-more" data-tip="${tr('Plus d’actions')}">${svg('more')}</button>
        ${archived ? '' : `<div class="split"><button id="ph-run">${svg('spark')}${tr('Lancer l’IA')}</button><button id="ph-run2" data-tip="${tr('Choisir la connexion, un agent, un terminal…')}">${svg('chev')}</button></div>`}
      </div>
      <div class="segs">${SEGS.map(([k, i, l]) => `<button data-seg="${k}" class="${seg === k ? 'on' : ''}">${svg(i)}${tr(l)}${k === 'tasks' && open ? `<em>${open}</em>` : ''}${k === 'convs' && d?.sessions?.length ? `<em>${d.sessions.length}</em>` : ''}</button>`).join('')}</div>
    </div>
    <div class="pbody" id="pbody"></div></div>`;
  hydrate(h);
  h.querySelectorAll('.segs button').forEach((b) => (b.onclick = () => { S.seg[p.id] = b.dataset.seg; LS.set('seg', S.seg); renderHome(); }));
  $('#ph-space') && ($('#ph-space').onclick = () => { LS.set('homeSpace', p.space_id); goHome(); });
  $('#ph-parent') && ($('#ph-parent').onclick = () => selectProject(par.id));
  $('#ph-edit').onclick = () => openProjectSettings(p);
  $('#ph-more').onclick = (e) => showMenu(e.currentTarget, projectMenuItems(p), { alignRight: true });
  $('#ph-restore') && ($('#ph-restore').onclick = () => restoreProject(p));
  $('#ph-run') && ($('#ph-run').onclick = () => openTab('claude'));
  $('#ph-run2') && ($('#ph-run2').onclick = (e) => showMenu(e.currentTarget, newTabItems(), { alignRight: true }));
  const body = $('#pbody');
  ({ overview: renderOverview, tasks: renderBoard, plan: renderPlan, convs: renderConvs }[seg] || renderOverview)(p, body);
}

/* ---------- vue d'ensemble : une page de lecture (infos en tête, notes en grand) ---------- */
// [[cible|libellé]] façon Obsidian → étiquette cliquable (hors blocs de code)
function wikiChips(md) {
  return md.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => i % 2 ? part : part.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, target, label) => {
    const t = target.trim(); const shown = (label || t.split('/').pop().replace(/#.*/, '')).trim();
    return `<span class="wl" data-wl="${esc(t)}" title="${esc(t)}">${esc(shown)}</span>`;
  })).join('');
}
// Obsidian résout les liens depuis la racine du coffre : on remonte depuis le dossier des notes
async function openWikiLink(notePath, target) {
  const rel = target.replace(/#.*/, '').replace(/\//g, SEP);
  const file = /\.[a-z0-9]{1,5}$/i.test(rel) ? rel : rel + '.md';
  let dir = notePath.replace(/[\\/][^\\/]*$/, '');
  for (let i = 0; i < 8 && dir; i++) {
    const cand = dir + SEP + file;
    if (await invoke('read_text', { path: cand }).then(() => true, () => false)) { toggleInsp(false); return previewFile(cand); }
    const up = dir.replace(/[\\/][^\\/]*$/, ''); if (up === dir) break; dir = up;
  }
  toast(tr('Note liée introuvable : {name}', { name: target }), 'info');
}
function renderOverview(p, body) {
  const d = S.home[p.id]; const g = S.git[p.id];
  const ts = tasksOf([p.id]).filter((t) => !t.milestone);
  const cnt = (s) => ts.filter((t) => t.status === s).length;
  const next = ts.filter((t) => t.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.order - b.order).slice(0, 4);
  const kids = kidsOf(p.id);
  const par = p.parent_id && proj(p.parent_id);
  const sessions = d?.sessions || [];
  const openTasks = ts.filter((t) => t.status !== 'done').length;
  const note = d?.note != null ? wikiChips(d.note.replace(/^---[\s\S]*?---\s*/, '')) : null;
  const machines = p.machines || [];
  const activity = [sessions[0] ? tr('actif {ago}', { ago: esc(ago(sessions[0].modified)) }) : '', sessions.length ? trn(sessions.length, '{n} conversation', '{n} conversations') : '', openTasks ? trn(openTasks, '{n} tâche ouverte', '{n} tâches ouvertes') : ''].filter(Boolean).join(' · ') || tr('Pas encore d’activité');
  const subCard = (k) => {
    const pr = progressOf(k); const doing = tasksOf(famIds(k)).filter((t) => t.status === 'doing').length;
    return `<button class="ova-sub" data-id="${esc(k.id)}" style="--pc:${esc(k.color || 'var(--orange)')}">
      <span class="top">${projIcon(k, 36)}<span class="tx"><b>${esc(k.name)}</b><small>${k.description ? esc(k.description) : pr.total ? trn(pr.total, '{n} tâche', '{n} tâches') : tr('Pas de tâches')}</small></span>${svg('chev')}</span>
      <span class="prog"><span class="bar"><i style="width:${pr.pct}%"></i></span><span class="pct">${pr.total ? `${pr.done}/${pr.total}` : '—'}</span>${doing ? `<span class="doing">${trn(doing, '{n} en cours', '{n} en cours')}</span>` : ''}</span>
    </button>`;
  };
  body.innerHTML = `<div class="ova">
    ${p.description ? `<p class="ova-desc">${esc(p.description)}</p>` : ''}
    <div class="ova-props">
      <span class="k">${svg('folder')}${tr('Dossier')}</span>
      <span class="v"><button class="ova-path" id="ov-open" data-tip="${tr('Ouvrir le dossier')}" title="${esc(p.path)}"><span>${esc(p.path)}</span>${svg('ext')}</button></span>
      ${g?.is_repo ? `<span class="k">${svg('git')}${tr('Git')}</span>
      <span class="v"><b>${esc(g.branch || tr('détaché'))}</b>${g.changes.length ? `<button class="pill warn" id="ov-gtoggle">${trn(g.changes.length, '{n} modification', '{n} modifications')}${svg('chev')}</button>` : `<span class="pill ok">${tr('à jour')}</span>`}${g.ahead_behind && (g.ahead || g.behind) ? `<span class="dim">${esc(g.ahead_behind)}</span>` : ''}${gitButtons(g)}</span>
      ${g.changes.length ? `<span class="v gfiles" id="ov-gfiles" hidden>${g.changes.slice(0, 12).map(([st, f]) => `<button class="gfile" data-f="${esc(f)}"><span class="gs ${esc(st.trim() === '??' ? 'N' : st.trim()[0])}">${esc(st.trim() === '??' ? 'N' : st.trim())}</span><span>${esc(f)}</span></button>`).join('')}</span>` : ''}` : ''}
      <span class="k">${svg('server')}${tr('Machines')}</span>
      <span class="v">${machines.map((m) => `<button class="mchip" data-m="${esc(m)}">${svg('server')}${esc(m)}<span class="st ${machineDot({ name: m })}"></span></button>`).join('')}<button class="mchip add" id="ov-mach">${svg('plus')}${machines.length ? tr('Modifier') : tr('Lier une machine')}</button></span>
      ${par ? `<span class="k">${svg('board')}${tr('Fait partie de')}</span><span class="v"><button class="mchip" id="ov-parent">${projIcon(par, 20)}${esc(par.name)}</button></span>` : ''}
      <span class="k">${svg('clock')}${tr('Activité')}</span><span class="v dim">${activity}</span>
    </div>

    ${!p.parent_id ? `<section class="ova-sec">
      <h3>${tr('Sous-projets')}${kids.length ? `<span class="cnt">${kids.length}</span>` : ''}</h3>
      <div class="ova-subs">${kids.map(subCard).join('')}<button class="ova-sub add" id="ov-sub">${svg('plus')}<span>${kids.length ? tr('Nouveau sous-projet') : tr('Découpe un grand projet en parties (ex. « Visuels », « Vidéo », « Publicité »)')}</span></button></div>
    </section>` : ''}

    <section class="ova-notes">
      <div class="ova-nh"><span class="lbl">${svg('book')}${tr('Notes du projet')}${p.note_path ? `<em>${esc(baseName(p.note_path))}</em>` : ''}</span><span class="grow"></span>
        ${p.note_path ? `<button class="btn xs soft" id="ov-note-edit">${ico('edit')}${tr('Modifier')}</button><button class="sq ghost" id="ov-note-more" data-tip="${tr('Plus')}">${svg('more')}</button>` : ''}</div>
      ${p.note_path ? (note != null ? `<div class="ova-md md">${note.trim() ? mdSafe(note) : `<p class="dim">${tr('Notes vides.')}</p>`}</div>` : d ? `<p class="dim">${tr('Fichier de notes introuvable.')}</p>` : '<div class="loading"><span class="spin"></span></div>')
        : `<div class="ova-nonote"><p>${tr('Objectif, décisions, état, prochaines étapes. L’IA les lit seulement si elle en a besoin : tu gardes le contexte sans le répéter à chaque session.')}</p>
           <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm soft" id="ov-note-create">${ico('plus')}${tr('Créer les notes')}</button><button class="btn sm ghost" id="ov-note-link">${tr('Lier un fichier…')}</button></div></div>`}
    </section>

    <div class="ova-below">
      <section class="ova-sec"><h3>${tr('Conversations récentes')}${sessions.length ? `<span class="cnt">${sessions.length}</span>` : ''}<span class="grow"></span>${sessions.length ? `<button class="btn xs soft" id="ov-convs">${tr('Tout voir')}</button>` : ''}</h3>
        ${d ? sessions.length ? sessions.slice(0, 4).map((s) => `<button class="cv" data-s="${esc(s.id)}"><span class="tx"><b>${esc(s.title)}</b><small>${esc(ago(s.modified))} · ${trn(s.messages, '{n} message', '{n} messages')}</small></span><span class="btn xs soft">${tr('Reprendre')}</span></button>`).join('') : `<p class="dim">${tr('Aucune conversation pour l’instant.')}</p>` : '<div class="loading"><span class="spin"></span></div>'}
      </section>
      <section class="ova-sec"><h3>${tr('Avancement')}<span class="grow"></span><button class="btn xs soft" id="ov-tasks">${tr('Voir le tableau')}</button></h3>
        ${ts.length ? `<div class="stack-bar">${['done', 'review', 'doing', 'todo'].map((s) => cnt(s) ? `<i class="s-${s}" style="flex:${cnt(s)}"></i>` : '').join('')}</div>
          <div class="legend">${[['todo', 'À faire'], ['doing', 'En cours'], ['review', 'À valider'], ['done', 'Terminé']].map(([s, l]) => `<span><i class="s-${s}"></i>${tr(l)} <b>${cnt(s)}</b></span>`).join('')}</div>` : `<p class="dim">${tr('Aucune tâche pour l’instant. Découpe le projet en tâches : tu pourras en confier à l’IA en un clic.')}</p>`}
        ${next.length ? `<div class="nexts">${next.map((t) => `<button class="nx" data-t="${esc(t.id)}"><span class="sdot s-${t.status}"></span><span class="tx">${esc(t.title)}</span>${t.assignee === 'ai' ? `<span class="who ia">${tr('IA')}</span>` : ''}${t.due ? `<span class="due ${dueClass(t.due)}">${esc(dueLabel(t.due))}</span>` : ''}</button>`).join('')}</div>` : ''}
        <button class="addc" id="ov-add">${svg('plus')}${tr('Ajouter une tâche')}</button>
      </section>
    </div>
  </div>`;
  hydrate(body);
  $('#ov-tasks').onclick = () => { S.seg[p.id] = 'tasks'; LS.set('seg', S.seg); renderHome(); };
  $('#ov-add').onclick = () => openTaskEditor({ project_id: p.id, status: 'todo' });
  body.querySelectorAll('.nx').forEach((b) => (b.onclick = () => openTaskEditor(S.tasks.find((t) => t.id === b.dataset.t))));
  $('#ov-sub') && ($('#ov-sub').onclick = () => openNewProject({ parent_id: p.id, space_id: p.space_id, color: p.color }));
  body.querySelectorAll('.ova-sub[data-id]').forEach((b) => (b.onclick = () => selectProject(b.dataset.id)));
  $('#ov-parent') && ($('#ov-parent').onclick = () => selectProject(par.id));
  $('#ov-convs') && ($('#ov-convs').onclick = () => { S.seg[p.id] = 'convs'; LS.set('seg', S.seg); renderHome(); });
  body.querySelectorAll('.cv').forEach((b) => (b.onclick = () => { const s = sessions.find((x) => x.id === b.dataset.s); openTab('resume', { resume: s.id, title: s.title }); }));
  $('#ov-open').onclick = () => call('open_path', { target: p.path });
  body.querySelectorAll('[data-gsync]').forEach((b) => (b.onclick = () => gitSync(p, b.dataset.gsync)));
  $('#ov-gtoggle') && ($('#ov-gtoggle').onclick = (e) => { const l = $('#ov-gfiles'); l.hidden = !l.hidden; e.currentTarget.classList.toggle('open', !l.hidden); });
  body.querySelectorAll('.gfile').forEach((r) => (r.onclick = async () => {
    const file = r.dataset.f.replace(/^"|"$/g, '').split(' -> ').pop();
    const diff = await call('git_diff', { path: p.path, file });
    toggleInsp(false); showIPanel('preview');
    renderPreview({ kind: 'diff', title: 'Diff · ' + baseName(file), content: diff || tr('(nouveau fichier ou aucune différence)'), transient: true });
  }));
  body.querySelectorAll('.wl').forEach((w) => w.prepend(el(svg('link')))); // le filtre Markdown retire les icônes
  body.querySelectorAll('.wl').forEach((w) => (w.onclick = () => openWikiLink(p.note_path, w.dataset.wl)));
  body.querySelectorAll('.mchip[data-m]').forEach((b) => (b.onclick = () => openTab('ssh', { host: b.dataset.m })));
  $('#ov-mach').onclick = (e) => {
    const hosts = machineList().filter((m) => !m.local);
    if (!hosts.length) return toast(tr('Aucune machine : ajoute un hôte dans Outils › SSH.'), 'info');
    showMenu(e.currentTarget, hosts.map((m) => { const on = (p.machines || []).includes(m.name); return { icon: on ? 'check' : 'server', on, text: m.label, run: () => saveProject({ ...p, machines: on ? p.machines.filter((x) => x !== m.name) : [...(p.machines || []), m.name] }) }; }));
  };
  const createNote = async () => { const np = await call('create_note', { id: p.id }); Object.assign(p, np); loadHome(p); };
  $('#ov-note-create') && ($('#ov-note-create').onclick = createNote);
  $('#ov-note-link') && ($('#ov-note-link').onclick = async () => { const f = await call('pick_file', { name: 'Markdown', exts: ['md', 'txt'] }); if (f) { await saveProject({ ...p, note_path: f }); loadHome(p); } });
  $('#ov-note-edit') && ($('#ov-note-edit').onclick = () => openNoteEditor(p));
  $('#ov-note-more') && ($('#ov-note-more').onclick = (e) => showMenu(e.currentTarget, [
    { icon: 'spark', text: tr('Demander à l’IA de résumer la session ici'), run: sendSummary },
    { icon: 'ext', text: tr('Ouvrir avec l’application par défaut'), run: () => call('open_path', { target: p.note_path }) },
    { icon: 'folder', text: tr('Afficher le fichier'), run: () => call('open_path', { target: p.note_path, reveal: true }) },
    { icon: 'x', text: tr('Délier les notes'), run: async () => { if (await confirmBox(tr('Délier les notes ?'), tr('Le fichier n’est pas supprimé, il n’est simplement plus associé au projet.'), tr('Délier'))) { await saveProject({ ...p, note_path: null }); loadHome(p); } } },
  ], { alignRight: true }));
}
async function openNoteEditor(p) {
  const txt = await invoke('read_text', { path: p.note_path }).catch(() => '');
  const ta = el('<textarea class="note-edit big" spellcheck="false"></textarea>'); ta.value = txt || '';
  const v = modal({ title: tr('Notes du projet'), body: ta, size: 'wide', buttons: [{ label: tr('Annuler') }, { label: tr('Enregistrer'), cls: 'pri', action: async () => {
    await call('write_text', { path: p.note_path, content: ta.value }); toast(tr('Notes enregistrées'), 'ok'); loadHome(p);
  } }] });
  ta.addEventListener('keydown', (e) => { if (modKey(e) && e.key === 's') { e.preventDefault(); v.querySelector('.btn.pri').click(); } });
}

/* ---------- tâches : tableau ---------- */
const COLS = [['todo', 'À faire'], ['doing', 'En cours'], ['review', 'À valider'], ['done', 'Terminé']];
function renderBoard(p, body) {
  const ts = tasksOf([p.id]);
  const showAll = S.boardAllDone?.[p.id];
  body.innerHTML = `<div class="board">${COLS.map(([s, l]) => {
    let items = ts.filter((t) => t.status === s).sort((a, b) => a.order - b.order);
    const more = s === 'done' && !showAll && items.length > 6 ? items.length - 6 : 0;
    if (more) items = items.slice(-6);
    return `<div class="col" data-s="${s}"><h4><i class="s-${s}"></i>${tr(l)}<em>${ts.filter((t) => t.status === s).length}</em><span class="grow"></span>${s === 'todo' ? `<button class="sq ghost" data-add="${s}" data-tip="${tr('Nouvelle tâche')}">${svg('plus')}</button>` : ''}</h4>
      <div class="cards">${items.map(taskCard).join('')}</div>
      ${more ? `<button class="addc" data-more="1">${trn(more, '+ {n} autre', '+ {n} autres')}</button>` : ''}
      ${s === 'todo' ? `<div class="quick"><input class="inp" placeholder="${tr('+ Ajouter une tâche (Entrée)')}" data-quick="${s}"></div>` : ''}</div>`;
  }).join('')}</div>`;
  hydrate(body);
  body.querySelectorAll('.kcard').forEach((c) => {
    const t = S.tasks.find((x) => x.id === c.dataset.t);
    c.onclick = (e) => {
      if (e.target.closest('[data-go]')) return confideTask(t);
      const mvb = e.target.closest('[data-mv]');
      if (mvb) { const k = COLS.findIndex((x) => x[0] === t.status) + +mvb.dataset.mv; return moveTask(t, COLS[k][0], null, p, body); }
      openTaskEditor(t);
    };
    c.oncontextmenu = (e) => { e.preventDefault(); showMenu({ x: e.clientX, y: e.clientY }, taskMenuItems(t, p, body)); };
    let tgt = null;
    pdrag(c, {
      clone: true,
      scroller: () => $('#home'),
      move: (x, y, under) => {
        clearDropMarks();
        // la colonne sous le pointeur, ou à défaut celle dont la largeur contient le pointeur (au-dessus ou en dessous)
        const col = under?.closest('.board .col') || (under?.closest('#home') && [...body.querySelectorAll('.board .col')].find((k) => { const r = k.getBoundingClientRect(); return x >= r.left && x <= r.right; }));
        if (!col) { tgt = null; return; }
        col.classList.add('dropon');
        const cards = col.querySelector('.cards');
        const cs = [...cards.querySelectorAll('.kcard:not(.dragsrc)')];
        const i = cs.findIndex((k) => { const r = k.getBoundingClientRect(); return y < r.top + r.height / 2; });
        const line = el('<div class="drop-line"></div>'); i < 0 ? cards.append(line) : cards.insertBefore(line, cs[i]);
        tgt = { s: col.dataset.s, before: i < 0 ? null : cs[i].dataset.t };
      },
      cancel: () => { tgt = null; clearDropMarks(); },
      end: () => { clearDropMarks(); const g = tgt; tgt = null; if (g) moveTask(t, g.s, g.before, p, body); },
    });
  });
  body.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => openTaskEditor({ project_id: p.id, status: b.dataset.add })));
  body.querySelector('[data-more]') && (body.querySelector('[data-more]').onclick = () => { S.boardAllDone = { ...(S.boardAllDone || {}), [p.id]: true }; renderBoard(p, body); });
  body.querySelectorAll('[data-quick]').forEach((inp) => inp.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !inp.value.trim()) return;
    await saveTask({ project_id: p.id, title: inp.value.trim(), status: inp.dataset.quick });
    S.focusQuick = true;
  }));
  if (S.focusQuick) { S.focusQuick = false; body.querySelector('[data-quick]')?.focus(); }
}
/** Place la tâche dans la colonne `status`, avant la tâche `beforeId` (ou à la fin). */
async function moveTask(t, status, beforeId, p, body) {
  const sibs = S.tasks.filter((x) => x.project_id === t.project_id && x.status === status && x.id !== t.id).sort((a, b) => a.order - b.order);
  const i = beforeId ? sibs.findIndex((x) => x.id === beforeId) : -1;
  const before = i < 0 ? sibs[sibs.length - 1] : sibs[i - 1]; const after = i < 0 ? null : sibs[i];
  const order = after ? (before ? (before.order + after.order) / 2 : after.order - 1) : (before ? before.order + 1 : 1);
  if (t.status === status && t.order === order) return;
  const was = t.status;
  Object.assign(t, { status, order });
  if (p && body) renderBoard(p, body); else refreshTaskViews();
  await call('task_move', { id: t.id, status, order });
  if (was !== status) toast(tr('« {title} » → {col}', { title: t.title, col: tr(COLS.find((c) => c[0] === status)[1]) }), 'ok');
}
function taskMenuItems(t, p, body) {
  return [
    { label: tr('Déplacer vers') },
    ...COLS.filter(([s]) => s !== t.status).map(([s, l]) => ({ icon: s === 'done' ? 'check' : 'chevr', text: tr(l), run: () => moveTask(t, s, null, p, body) })),
    '-',
    { icon: 'edit', text: tr('Modifier…'), run: () => openTaskEditor(t) },
    t.status !== 'done' && !t.milestone && { icon: 'spark', text: tr('Confier à l’IA'), run: () => confideTask(t) },
    '-',
    { icon: 'trash', text: tr('Supprimer…'), danger: true, run: async () => {
      if (!(await confirmBox(tr('Supprimer la tâche ?'), esc(t.title), tr('Supprimer'), true))) return;
      await call('task_delete', { id: t.id }); S.tasks = S.tasks.filter((x) => x.id !== t.id); refreshTaskViews();
    } },
  ];
}
function taskCard(t) {
  const steps = t.checklist?.length ? `${t.checklist.filter((c) => c.done).length} / ${t.checklist.length}` : '';
  const working = t.assignee === 'ai' && t.status === 'doing' && S.tabs.some((x) => x.taskId === t.id && x.alive);
  return `<div class="kcard ${working ? 'working' : ''} ${t.milestone ? 'kms' : ''}" data-t="${esc(t.id)}">
    <b>${t.milestone ? `<span class="msd"></span>` : ''}${esc(t.title)}</b>
    ${working ? `<div class="work"><i></i>${tr('L’IA travaille dessus')}</div>` : ''}
    ${steps ? `<div class="check">${svg('check')}${tr('{steps} étapes', { steps })}</div>` : ''}
    <div class="ft">${t.tag ? `<span class="pill">${esc(t.tag)}</span>` : ''}${t.due ? `<span class="pill ${dueClass(t.due, t.status === 'done')}">${svg('cal')}${esc(t.status === 'done' ? new Date(t.due + 'T00:00').toLocaleDateString(I18N.locale, { day: 'numeric', month: 'short' }) : dueLabel(t.due))}</span>` : ''}<span class="grow"></span>
      ${t.status !== 'todo' ? `<button class="go mv" data-mv="-1" data-tip="${tr('Colonne précédente')}">${svg('chevr').replace('<svg', '<svg style="transform:rotate(180deg)"')}</button>` : ''}
      ${t.status !== 'done' ? `<button class="go mv" data-mv="1" data-tip="${tr('Colonne suivante')}">${svg('chevr')}</button>` : ''}
      ${t.status !== 'done' && !t.milestone ? `<button class="go" data-go="1" data-tip="${tr('Confier à l’IA')}">${svg('spark')}</button>` : ''}
      ${t.assignee === 'ai' ? `<span class="who ia">${tr('IA')}</span>` : t.assignee === 'me' ? `<span class="who me">${esc(initials(S.settings.user_name || S.account?.name || tr('Moi')))}</span>` : ''}</div></div>`;
}
async function saveTask(t) {
  const saved = await call('task_save', { task: { id: '', notes: '', tag: '', start: null, due: null, assignee: '', milestone: false, checklist: [], order: 0, created: '', updated: '', done_at: null, ...t } });
  const i = S.tasks.findIndex((x) => x.id === saved.id); i >= 0 ? (S.tasks[i] = saved) : S.tasks.push(saved);
  refreshTaskViews();
  return saved;
}
function refreshTaskViews() {
  renderProjects();
  if (S.view !== 'work' || currentTab()) return;
  const p = active();
  if (!p) renderWelcome(); else if (!isPseudo(p)) renderHome();
}
async function confideTask(t) {
  if (!t) return;
  const p = proj(t.project_id); if (!p) return;
  if (S.activeId !== p.id) await selectProject(p.id);
  if (t.assignee !== 'ai') await saveTask({ ...t, assignee: 'ai' });
  openTab('claude', { taskId: t.id, title: t.title });
}
function openTaskEditor(t) {
  if (!t) return;
  const isNew = !t.id;
  const p = proj(t.project_id);
  let steps = (t.checklist || []).map((c) => ({ ...c }));
  let assignee = t.assignee || '', milestone = !!t.milestone;
  const tags = [...new Set(S.tasks.map((x) => x.tag).filter(Boolean))];
  const body = el(`<div class="tedit">
    <input class="inp ttl" id="te-title" placeholder="${tr('Titre de la tâche')}" value="${esc(t.title || '')}">
    <div class="grid3">
      <div class="field"><label>${tr('Statut')}</label><select class="inp" id="te-status">${COLS.map(([s, l]) => `<option value="${s}" ${s === (t.status || 'todo') ? 'selected' : ''}>${tr(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${tr('Début')}</label><input class="inp" type="date" id="te-start" value="${esc(t.start || '')}"></div>
      <div class="field"><label>${tr('Échéance')}</label><input class="inp" type="date" id="te-due" value="${esc(t.due || '')}"></div>
    </div>
    <div class="grid3">
      <div class="field"><label>${tr('Étiquette')}</label><input class="inp" id="te-tag" value="${esc(t.tag || '')}" placeholder="${tr('Visuels, Rédaction…')}" list="te-tl"><datalist id="te-tl">${tags.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <div class="field"><label>${tr('Confiée à')}</label><div class="segm" id="te-who">${[['', 'Personne'], ['me', 'Moi'], ['ai', 'IA']].map(([v, l]) => `<button type="button" data-v="${v}" class="${assignee === v ? 'on' : ''}">${tr(l)}</button>`).join('')}</div></div>
      <div class="field"><label>${tr('Jalon')}</label><div class="row2" id="te-ms" style="height:40px;margin:0"><span class="toggle ${milestone ? 'on' : ''}"></span>${tr('Date clé')}</div></div>
    </div>
    <div class="field"><label>${tr('Détails et consignes')}</label><textarea class="inp" id="te-notes" rows="4" placeholder="${tr('Ce qu’il faut faire, le contexte, le résultat attendu… (l’IA lit ces consignes)')}">${esc(t.notes || '')}</textarea></div>
    <div class="field"><label>${tr('Étapes')}</label><div id="te-steps"></div><input class="inp" id="te-step" placeholder="${tr('+ Ajouter une étape (Entrée)')}"></div>
    ${p ? `<p class="hint" style="margin:0">${tr('Projet : {name}', { name: esc(p.name) })}${t.done_at ? ' · ' + tr('terminée {ago}', { ago: esc(ago(t.done_at)) }) : ''}${t.created ? ' · ' + tr('créée {ago}', { ago: esc(ago(t.created)) }) : ''}</p>` : ''}</div>`);
  const drawSteps = () => {
    const box = body.querySelector('#te-steps'); box.innerHTML = '';
    steps.forEach((c, i) => {
      const r = el(`<div class="step ${c.done ? 'done' : ''}"><button type="button" class="cb ${c.done ? 'on' : ''}">${c.done ? svg('check') : ''}</button><input class="si" value="${esc(c.text)}"><button type="button" class="sq ghost">${svg('x')}</button></div>`);
      r.querySelector('.cb').onclick = () => { c.done = !c.done; drawSteps(); };
      r.querySelector('.si').oninput = (e) => (c.text = e.target.value);
      r.querySelector('.sq').onclick = () => { steps.splice(i, 1); drawSteps(); };
      box.append(r);
    });
  };
  drawSteps();
  body.querySelector('#te-step').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); steps.push({ text: e.target.value.trim(), done: false }); e.target.value = ''; drawSteps(); } });
  body.querySelectorAll('#te-who button').forEach((b) => (b.onclick = () => { assignee = b.dataset.v; body.querySelectorAll('#te-who button').forEach((x) => x.classList.toggle('on', x === b)); }));
  body.querySelector('#te-ms').onclick = (e) => { e.preventDefault(); milestone = !milestone; e.currentTarget.querySelector('.toggle').classList.toggle('on', milestone); };
  const collect = () => ({ ...t, title: body.querySelector('#te-title').value.trim(), status: body.querySelector('#te-status').value, start: body.querySelector('#te-start').value || null, due: body.querySelector('#te-due').value || null, tag: body.querySelector('#te-tag').value.trim(), notes: body.querySelector('#te-notes').value, assignee, milestone, checklist: steps.filter((c) => c.text.trim()) });
  const left = el(`<div style="display:flex;gap:8px">${isNew ? '' : `<button class="btn danger-soft">${ico('trash')}${tr('Supprimer')}</button>`}</div>`);
  const v = modal({ title: isNew ? tr('Nouvelle tâche') : tr('Tâche'), body, size: 'wide', left,
    buttons: [{ label: tr('Annuler') }, ...(milestone ? [] : [{ label: tr('Confier à l’IA'), cls: 'soft', action: async () => { const x = collect(); if (!x.title) { toast(tr('Donne un titre à la tâche.'), 'err'); return false; } const s = await saveTask({ ...x, assignee: 'ai' }); confideTask(s); } }]),
      { label: isNew ? tr('Créer') : tr('Enregistrer'), cls: 'pri', action: async () => { const x = collect(); if (!x.title) { toast(tr('Donne un titre à la tâche.'), 'err'); return false; } await saveTask(x); } }] });
  left.querySelector('.danger-soft') && (left.querySelector('.danger-soft').onclick = async () => {
    if (!(await confirmBox(tr('Supprimer la tâche ?'), esc(t.title), tr('Supprimer'), true))) return;
    await call('task_delete', { id: t.id }); S.tasks = S.tasks.filter((x) => x.id !== t.id); v.close(); refreshTaskViews();
  });
  body.querySelector('#te-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') v.querySelector('.mfoot .btn.pri').click(); });
}

/* ---------- planning (frise) ---------- */
function renderPlan(p, body) {
  const ids = famIds(p);
  const ts = tasksOf(ids).filter((t) => t.start || t.due);
  const undated = tasksOf(ids).filter((t) => !t.start && !t.due && t.status !== 'done');
  if (!ts.length && !p.due) {
    body.innerHTML = `<div class="plan-empty">${svg('cal')}<b>${tr('Rien à planifier pour l’instant')}</b><p>${tr('Ajoute une date de début ou une échéance à tes tâches (ou une échéance au projet) : elles s’afficheront ici sur une frise.')}</p>
      ${undated.length ? `<div class="und">${undated.slice(0, 8).map((t) => `<button class="nx" data-t="${esc(t.id)}"><span class="sdot s-${t.status}"></span><span class="tx">${esc(t.title)}</span><span class="dim">${tr('ajouter une date')}</span></button>`).join('')}</div>` : ''}</div>`;
    hydrate(body);
    body.querySelectorAll('.nx').forEach((b) => (b.onclick = () => openTaskEditor(S.tasks.find((t) => t.id === b.dataset.t))));
    return;
  }
  const dates = ts.flatMap((t) => [t.start, t.due].filter(Boolean)).concat(p.due ? [p.due] : [], [today()]).sort();
  const monday = (d) => { const x = new Date(d + 'T00:00'); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x.toISOString().slice(0, 10); };
  const start = addDays(monday(dates[0]), -7);
  let weeks = Math.max(6, Math.ceil((new Date(dates[dates.length - 1] + 'T00:00') - new Date(start + 'T00:00')) / 864e5 / 7) + 2);
  weeks = Math.min(weeks, 52);
  const days = weeks * 7;
  const pos = (d) => (Math.round((new Date(d + 'T00:00') - new Date(start + 'T00:00')) / 864e5) / days) * 100;
  const wk = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7));
  const fmt = (d) => new Date(d + 'T00:00').toLocaleDateString(I18N.locale, { day: 'numeric', month: 'short' });
  const groups = ids.map((id) => [proj(id), ts.filter((t) => t.project_id === id).sort((a, b) => (a.start || a.due).localeCompare(b.start || b.due))]).filter(([, l]) => l.length);
  const rows = groups.map(([pp, l]) => `${ids.length > 1 ? `<div class="trow grp"><div class="lb"><span class="d" style="background:${esc(pp.color)}"></span>${esc(pp.name)}</div><div class="lane"></div></div>` : ''}
    ${l.map((t) => {
      const a = t.start || t.due, b = t.due || t.start;
      const one = a === b;
      const col = t.status === 'done' ? 'var(--dim)' : pp.color || 'var(--accent)';
      return `<div class="trow"><div class="lb"><span class="sdot s-${t.status}"></span><span class="tx">${esc(t.title)}</span></div><div class="lane">
        ${t.milestone || one ? `<button class="ms" data-t="${esc(t.id)}" style="left:${pos(a)}%;--c:${col}" title="${esc(t.title)} · ${fmt(a)}"></button><span class="msl" style="left:calc(${pos(a)}% + 16px)">${esc(fmt(a))}</span>`
        : `<button class="tbar ${t.status}" data-t="${esc(t.id)}" style="left:${pos(a)}%;width:calc(${pos(addDays(b, 1)) - pos(a)}% - 2px);--c:${col}" title="${esc(t.title)} · ${fmt(a)} → ${fmt(b)}"><span>${esc(t.title)}</span></button>`}</div></div>`;
    }).join('')}`).join('');
  body.innerHTML = `<div class="tplan"><div class="tl">
      <div class="trow head"><div class="lb">${tr('Tâche')}</div><div class="lane">${wk.slice(1).map((w) => `<span style="left:${pos(w)}%">${esc(fmt(w))}</span>`).join('')}</div></div>
      <div class="tlgrid">${wk.map((w) => `<i style="left:${pos(w)}%"></i>`).join('')}<b class="today" style="left:${pos(today())}%"><em>${tr('Aujourd’hui')}</em></b>
        ${p.due ? `<b class="pdue" style="left:${pos(p.due)}%"><em>${tr('Échéance')}</em></b>` : ''}</div>
      ${rows}
    </div>
    <p class="hint">${tr('Glisse une barre pour décaler ses dates, ou clique dessus pour la modifier.')}${undated.length ? ' ' + trn(undated.length, '{n} tâche sans date n’est pas affichée.', '{n} tâches sans date ne sont pas affichées.') : ''}</p></div>`;
  hydrate(body);
  const lanes = body.querySelector('.tl');
  body.querySelectorAll('.tbar,.ms').forEach((b) => {
    const t = S.tasks.find((x) => x.id === b.dataset.t);
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const lane = b.parentElement.getBoundingClientRect(); const sx = e.clientX; let moved = 0;
      b.setPointerCapture(e.pointerId);
      const left0 = parseFloat(b.style.left);
      const mv = (m) => { moved = Math.round(((m.clientX - sx) / lane.width) * days); b.style.left = `calc(${left0}% + ${(moved / days) * 100}%)`; b.classList.toggle('moving', !!moved); };
      const up = async () => {
        b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up);
        if (!moved) return openTaskEditor(t);
        await saveTask({ ...t, start: t.start ? addDays(t.start, moved) : null, due: t.due ? addDays(t.due, moved) : null });
        toast(trn(moved, '« {title} » décalée de {d} jour', '« {title} » décalée de {d} jours', { title: t.title, d: (moved > 0 ? '+' : '') + moved }), 'ok');
      };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up);
    });
  });
  void lanes;
}

/* ---------- conversations ---------- */
function renderConvs(p, body) {
  const d = S.home[p.id]; const sessions = d?.sessions || [];
  const archived = p.status === 'archivé';
  body.innerHTML = `<div class="convs">${d ? sessions.length ? '' : `<div class="dim" style="padding:20px 4px">${tr('Aucune conversation pour l’instant. Lance l’IA avec le bouton en haut à droite.')}</div>` : '<div class="loading"><span class="spin"></span></div>'}<div id="h-sess"></div></div>`;
  const box = body.querySelector('#h-sess');
  for (const s of sessions.slice(0, 60)) {
    const r = el(`<div class="srow"><div class="sm"><div class="stt">${esc(s.title)}</div><div class="ss">${esc(fmtDate(s.modified))} · ${trn(s.messages, '{n} message', '{n} messages')} · ${tr('{n} tokens', { n: fmtTok(s.tokens_in + s.tokens_out) })}${s.model ? ' · ' + esc(s.model.replace('claude-', '')) : ''}</div></div>
      ${archived ? '' : `<button class="btn xs soft">${tr('Reprendre')}</button>`}</div>`);
    const b = r.querySelector('button');
    if (b) { b.onclick = () => openTab('resume', { resume: s.id, title: s.title }); r.ondblclick = b.onclick; }
    box.append(r);
  }
}

/* ============================================================ machines et conversation libre */
function renderMachinePage(m) {
  const h = $('#home');
  const host = (S.env?.ssh?.hosts || []).find((x) => x.name === m.host);
  const st = S.mstat?.[m.host];
  const linked = liveProjects().filter((p) => (p.machines || []).includes(m.host));
  const local = m.host === 'local'; const sessions = S.home[m.id]?.sessions;
  h.innerHTML = `<div class="ppage"><div class="phead"><div class="r1"><span class="picon" style="width:46px;height:46px;border-radius:14px;background:#475569">${svg(local ? 'laptop' : 'server')}</span>
      <div class="tt"><div class="bc">${tr('Machine')}</div><h1>${esc(m.name)}</h1></div>
      ${local ? `<span class="pill ok">● ${tr('en ligne')}</span>` : st ? `<span class="pill ${st.ok ? 'ok' : 'bad'}">● ${st.ok ? tr('joignable') + (st.ms ? ' · ' + st.ms + ' ms' : '') : tr('injoignable')}</span>` : `<span class="pill">${tr('test en cours…')}</span>`}
      <span class="grow"></span>
      ${local ? '' : `<button class="ibtn" id="mp-edit" data-tip="${tr('Modifier l’hôte')}">${svg('edit')}</button><button class="btn" id="mp-test">${ico('bolt')}${tr('Tester')}</button>`}
      <button class="btn ${local ? 'pri' : ''}" id="mp-open">${ico('term')}${tr('Ouvrir un terminal')}</button>${local ? '' : `<button class="btn pri" id="mp-ai">${ico('spark')}${tr('Lancer l’IA')}</button>`}</div></div>
    <div class="pbody"><div class="ov"><div class="ovl">
      ${local ? `<div class="box"><h3>${tr('Cet ordinateur')}</h3><p class="dim" style="margin:0;font-size:13px">${tr('Un terminal ({shell}) ouvert dans ton dossier personnel, sans être rattaché à un projet.', { shell: esc(S.settings.shell_cmd || (OS_NAME === 'Windows' ? 'PowerShell' : 'Terminal')) })}</p></div>`
      : `<div class="box"><h3>${tr('Connexion')}</h3>
        <div class="kvs"><span>${tr('Adresse')}</span><b class="mono">${esc(host?.hostname || m.host)}</b><span>${tr('Utilisateur')}</span><b class="mono">${esc(host?.user || '—')}</b><span>${tr('Port')}</span><b class="mono">${esc(host?.port || '22')}</b><span>${tr('Clé')}</span><b class="mono">${esc(host?.identityfile ? baseName(host.identityfile) : tr('par défaut'))}</b></div>
        ${st && !st.ok ? `<div class="warnbox" style="margin-top:12px">${esc(st.message || tr('Machine injoignable'))}</div>` : ''}</div>
        <div class="box"><h3>${tr('Conversations avec l’IA')}</h3>${sessions?.length ? '' : `<p class="dim" style="margin:0;font-size:13px">${sessions ? tr('Lance l’IA et demande-lui ce que tu veux sur {name} : état du système, mises à jour, installation, dépannage… Elle agit par SSH depuis cet ordinateur : rien à installer sur la machine.', { name: esc(m.name) }) : tr('Chargement…')}</p>`}<div id="h-sess"></div></div>`}
    </div><div class="ovr">
      <div class="box"><h3>${tr('Projets liés')}</h3>${linked.length ? linked.map((p) => `<button class="sub" data-id="${esc(p.id)}">${projIcon(p, 28)}<span class="tx"><b>${esc(p.name)}</b><small>${esc(pathLabel(p) || tr('Sans espace'))}</small></span></button>`).join('') : `<p class="dim" style="margin:0;font-size:13px">${local ? tr('Tous tes projets sont sur cet ordinateur.') : tr('Aucun projet ne l’utilise. Depuis la vue d’ensemble d’un projet, « Machines liées » permet d’en associer une.')}</p>`}</div>
    </div></div></div></div>`;
  hydrate(h);
  $('#mp-open').onclick = () => openTab(local ? 'shell' : 'ssh', { host: local ? null : m.host });
  $('#mp-ai') && ($('#mp-ai').onclick = (e) => busyBtn(e.currentTarget, () => openTab('claude')));
  sessionRows($('#h-sess'), sessions);
  $('#mp-test') && ($('#mp-test').onclick = async () => { S.mstat[m.host] = await call('ssh_test', { name: m.host }); renderMachines(); renderHome(); });
  $('#mp-edit') && ($('#mp-edit').onclick = () => { S.envTab = 'ssh'; LS.set('envTab', 'ssh'); setView('env'); });
  h.querySelectorAll('.sub').forEach((b) => (b.onclick = () => selectProject(b.dataset.id)));
}
function sessionRows(box, sessions) {
  for (const s of box ? (sessions || []).slice(0, 60) : []) {
    const r = el(`<div class="srow"><div class="sm"><div class="stt">${esc(s.title)}</div><div class="ss">${esc(fmtDate(s.modified))} · ${trn(s.messages, '{n} message', '{n} messages')}</div></div><button class="btn xs soft">${tr('Reprendre')}</button></div>`);
    r.querySelector('button').onclick = () => openTab('resume', { resume: s.id, title: s.title });
    box.append(r);
  }
}
async function busyBtn(b, fn) { b.disabled = true; try { await fn(); } finally { b.disabled = false; } }

/** IA sur une machine : elle agit par SSH sans pouvoir taper de mot de passe, il faut donc une clé acceptée. */
async function machineReady(host, then) {
  const r = await invoke('ssh_auth_test', { name: host }).catch((e) => ({ ok: false, message: String(e) }));
  if (r.ok) return true;
  const setup = /permission denied|host key verification/i.test(r.message);
  modal({ title: setup ? tr('Autoriser l’IA sur {name}', { name: host }) : tr('Connexion impossible'), size: 'sm',
    body: setup ? `<p>${tr('L’IA se connecte avec une clé, sans mot de passe. Balise peut l’installer sur {name} : un terminal s’ouvre, tu tapes le mot de passe de la machine une seule fois, puis l’IA démarre.', { name: `<b>${esc(host)}</b>` })}</p><p class="dim" style="font-size:12.5px">${tr('Le mot de passe va directement à la machine : l’IA ne le voit jamais.')}</p>`
      : `<p>${esc(r.message)}</p>`,
    buttons: setup ? [{ label: tr('Annuler') }, { label: tr('Installer la clé'), cls: 'pri', action: () => { openTab('ssh-setup', { host, title: tr('Autorisation'), onExit: async (t) => {
      const ok = await invoke('ssh_auth_test', { name: host }).catch((e) => ({ ok: false, message: String(e) }));
      if (!ok.ok) return toast(tr('La clé n’est pas encore acceptée : {err}', { err: ok.message }), 'err');
      toast(tr('Clé installée sur {name}', { name: host }), 'ok');
      await closeTab(t, true); then();
    } }); } }] : [{ label: tr('Fermer') }] });
  return false;
}
function renderFreePage(p) {
  const h = $('#home');
  const d = S.home[p.id]; const sessions = d?.sessions || [];
  h.innerHTML = `<div class="ppage"><div class="phead"><div class="r1"><span class="picon" style="width:46px;height:46px;border-radius:14px;background:#7C5CFF">${svg('chat')}</span>
      <div class="tt"><div class="bc">${tr('Sans projet')}</div><h1>${tr('Conversations libres')}</h1></div><span class="grow"></span>
      <div class="split"><button id="fp-run">${svg('spark')}${tr('Nouvelle conversation')}</button><button id="fp-run2">${svg('chev')}</button></div></div></div>
    <div class="pbody"><p class="dim" style="margin:0 0 14px">${tr('Pour une idée, une question, un brouillon… sans créer de projet. Les fichiers produits sont rangés dans {path}.', { path: `<span class="mono">${esc(p.path)}</span>` })}</p>
      <div class="convs">${d ? sessions.length ? '' : `<div class="dim">${tr('Aucune conversation libre pour l’instant.')}</div>` : '<div class="loading"><span class="spin"></span></div>'}<div id="h-sess"></div></div></div></div>`;
  hydrate(h);
  sessionRows($('#h-sess'), sessions);
  $('#fp-run').onclick = () => openTab('claude');
  $('#fp-run2').onclick = (e) => showMenu(e.currentTarget, newTabItems(), { alignRight: true });
}

/* ============================================================ vue « Conversations » (toutes) */
function renderConvsView() {
  const v = $('#view-convs');
  const live = S.tabs.filter((t) => t.alive);
  v.innerHTML = `<div class="page-in"><div class="phd"><div><h2>${tr('Conversations')}</h2><p>${tr('Les sessions ouvertes et les conversations récentes, tous projets confondus.')}</p></div>
    <span class="grow"></span><button class="btn pri" id="cv-free">${ico('plus')}${tr('Conversation libre')}</button></div>
    <div class="search-in cv-q"><i data-icon="search"></i><input id="cv-q" placeholder="${tr('Rechercher dans toutes les conversations')}" spellcheck="false"></div>
    <div id="cv-found"></div>
    <div id="cv-lists"><div class="h3">${tr('Ouvertes maintenant')}<em>${live.length}</em></div>
    <div class="clist">${live.length ? live.map((t, i) => `<button class="crow" data-i="${i}"><span class="lico ${t.busy ? 'busy' : ''}">${svg(t.kind === 'ssh' || t.kind === 'shell' ? 'term' : 'chat')}</span><span class="tx"><b>${esc(tabName(t))}</b><small>${esc(whereLabel(t.projectId))}${t.provider ? ' · ' + esc(t.provider.name) : ''}${t.busy ? ' · ' + tr('l’IA travaille') : ''}</small></span><span class="go">${svg('chevr')}</span></button>`).join('') : `<div class="dim" style="padding:14px 16px">${tr('Aucune session ouverte.')}</div>`}</div>
    <div class="h3">${tr('Récentes')}</div><div class="clist" id="cv-rec"><div class="loading" style="padding:14px"><span class="spin"></span></div></div></div></div>`;
  hydrate(v);
  bindConvSearch();
  $('#cv-free').onclick = () => { setView('work'); openFree(true); };
  v.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { goTab(live[+b.dataset.i]); }));
  S.recentLoaded = false;
  loadRecentConvs().then(() => {
    const box = $('#cv-rec'); if (!box) return;
    const l = S.recentConvs || [];
    box.innerHTML = l.length ? l.map((c, i) => `<button class="crow" data-r="${i}"><span class="lico">${svg('chat')}</span><span class="tx"><b>${esc(c.title)}</b><small>${esc(whereLabel(c.pid))} · ${esc(ago(c.modified))}</small></span><span class="btn xs soft">${tr('Reprendre')}</span></button>`).join('') : `<div class="dim" style="padding:14px 16px">${tr('Aucune conversation récente.')}</div>`;
    box.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { const c = l[+b.dataset.r]; setView('work'); selectProject(c.pid || 'free').then(() => openTab('resume', { resume: c.id, title: c.title })); }));
  });
}

/* ============================================================ « À trier » */
async function refreshInbox() {
  S.inbox = await invoke('inbox_list').catch(() => S.inbox || []);
  renderProjects();
  if (!S.activeId && S.view === 'work') renderWelcome();
}
function openInbox() {
  const body = el(`<div class="inbox-m"><div class="loading"><span class="spin"></span> ${tr('Recherche des dossiers…')}</div></div>`);
  const v = modal({ title: tr('Dossiers à trier'), body, size: 'wide', buttons: [{ label: tr('Laisser l’IA trier'), cls: 'soft', action: () => startOrganizer() }, { label: tr('Fermer') }] });
  const draw = () => {
    const l = S.inbox || [];
    if (!l.length) { body.innerHTML = `<div class="plan-empty">${svg('check')}<b>${tr('Tout est trié')}</b><p>${tr('Les nouveaux dossiers où une IA travaille apparaîtront ici.')}</p></div>`; renderProjects(); return; }
    body.innerHTML = `<p class="dim" style="margin:0 0 12px">${tr('Dossiers où une IA a déjà travaillé et qui ne sont pas encore rangés. Pour chacun : en faire un projet, le rattacher à un projet existant (sous-projet), ou l’ignorer.')}</p>
      <div class="ilist">${l.map((d, i) => `<div class="irow3" data-i="${i}"><span class="fi">${svg('folder')}</span><span class="tx"><b>${esc(d.name)}</b><small title="${esc(d.cwd)}">${esc(d.cwd)} · ${trn(d.sessions, '{n} conversation', '{n} conversations')}${d.last_activity ? ' · ' + esc(ago(d.last_activity)) : ''}</small></span>
        <button class="btn xs pri" data-a="new">${tr('Créer le projet')}</button><button class="btn xs soft" data-a="attach">${tr('Rattacher…')}</button><button class="btn xs ghost" data-a="ignore">${tr('Ignorer')}</button></div>`).join('')}</div>`;
    hydrate(body);
    body.querySelectorAll('.irow3').forEach((r) => {
      const d = l[+r.dataset.i];
      r.querySelectorAll('button').forEach((b) => (b.onclick = async (e) => {
        const a = b.dataset.a;
        if (a === 'ignore') { await call('inbox_ignore', { path: d.cwd, ignore: true }); S.inbox = S.inbox.filter((x) => x !== d); toast(tr('Dossier ignoré'), 'ok'); return draw(); }
        if (a === 'new') { v.close(); openNewProject({ path: d.cwd, name: d.name, existing: true, note_path: d.vault_note, onDone: refreshInbox }); return; }
        if (a === 'attach') {
          const tops = liveProjects().filter((p) => !p.parent_id).sort((x, y) => x.name.localeCompare(y.name));
          showMenu(e.currentTarget, [{ label: tr('Devient un sous-projet de…') }, ...tops.map((p) => ({ dot: p.color, icon: 'folder', text: p.name, run: async () => {
            const added = await call('add_projects', { projects: [{ name: d.name, path: d.cwd, tags: [], color: p.color, note_path: d.vault_note, status: 'en cours', parent_id: p.id, space_id: p.space_id }] });
            S.projects.push(...added); S.inbox = S.inbox.filter((x) => x !== d); toast(tr('Rattaché à « {name} »', { name: p.name }), 'ok'); draw(); refreshStats();
          } }))], { alignRight: true });
        }
      }));
    });
  };
  if (S.inbox) draw();
  invoke('inbox_list').then((x) => { S.inbox = x; draw(); }).catch(() => draw());
}

/* ============================================================ création et paramètres de projet */
function spaceSelect(id, cur) {
  return `<select class="inp" id="${id}"><option value="">${tr('Sans espace')}</option>${spacesSorted().map((s) => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="__new">${tr('+ Nouvel espace…')}</option></select>`;
}
function parentSelect(id, cur, exclude) {
  const tops = liveProjects().filter((p) => !p.parent_id && p.id !== exclude).sort((a, b) => a.name.localeCompare(b.name));
  return `<select class="inp" id="${id}"><option value="">${tr('Aucun (projet principal)')}</option>${tops.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
}
function bindSpaceSelect(sel) {
  sel.addEventListener('change', () => {
    if (sel.value !== '__new') return;
    sel.value = '';
    openSpaceEditor(null, (sp) => { sel.insertBefore(new Option(sp.name, sp.id), sel.lastElementChild); sel.value = sp.id; });
  });
}
function iconPicker(cur, color, onPick) {
  const c = el(`<div class="icons-pick">${['', ...PICONS].map((x) => `<button type="button" data-i="${x}" class="${x === (cur || '') ? 'on' : ''}">${x ? svg(x) : '<b>Aa</b>'}</button>`).join('')}</div>`);
  c.querySelectorAll('button').forEach((b) => (b.onclick = () => { c.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onPick(b.dataset.i); }));
  return c;
}
/** Choix d'un logo : l'image est réduite à 128 px et gardée dans les données de Balise (elle suit les sauvegardes et exports). */
function logoPicker(cur, onPick) {
  const c = el('<div class="logo-pick"></div>');
  const draw = () => {
    c.innerHTML = `<span class="lp">${okLogo(cur) ? `<img src="${cur}" alt="">` : svg('img')}</span><button type="button" class="btn soft sm" data-a="pick">${tr('Choisir une image…')}</button>${cur ? `<button type="button" class="btn ghost sm" data-a="del">${tr('Retirer')}</button>` : ''}`;
    c.querySelector('[data-a=pick]').onclick = async () => {
      const f = await call('pick_file', { name: 'Image', exts: ['png', 'jpg', 'jpeg', 'svg', 'webp', 'ico'] }); if (!f) return;
      try { cur = await makeLogo(await invoke('read_data_url', { path: f })); onPick(cur); draw(); }
      catch { toast(tr('Image illisible : essaie un PNG, JPG, SVG ou WebP.'), 'err'); }
    };
    c.querySelector('[data-a=del]') && (c.querySelector('[data-a=del]').onclick = () => { cur = ''; onPick(''); draw(); });
  };
  draw();
  return c;
}
async function makeLogo(url) {
  const img = new Image(); img.src = url; await img.decode();
  const N = 128, w = img.naturalWidth || N, h = img.naturalHeight || N, k = N / Math.max(w, h);
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(img, (N - w * k) / 2, (N - h * k) / 2, w * k, h * k);
  return cv.toDataURL('image/png');
}
function openNewProject(pre = {}) {
  let color = pre.color || COLORS[Math.floor(Math.random() * COLORS.length)], icon = '', logo = '', mode = pre.existing ? 'existing' : 'new';
  const home = ((pre.parent_id && proj(pre.parent_id)?.path) || S.settings.projects_dir || '').trim();
  const body = el(`<div>
    <div class="field"><label>${tr('Nom du projet')}</label><input class="inp" id="np-name" value="${esc(pre.name || '')}" placeholder="${tr('Campagne printemps, Site vitrine, Album photo…')}"></div>
    <div class="grid2"><div class="field"><label>${tr('Espace')}</label>${spaceSelect('np-space', pre.space_id || (LS.get('homeSpace', '') || ''))}</div>
      <div class="field"><label>${tr('Sous-projet de')}</label>${parentSelect('np-parent', pre.parent_id || '')}</div></div>
    <div class="choice ${mode === 'new' ? 'on' : ''}" data-v="new"><span class="rd"></span><div><b>${tr('Nouveau dossier')}</b><small>${tr('{app} crée un dossier pour ranger les fichiers du projet', { app: esc(appName()) })}</small></div></div>
    <div class="choice ${mode === 'existing' ? 'on' : ''}" data-v="existing"><span class="rd"></span><div><b>${tr('Dossier existant')}</b><small>${tr('Le projet utilise un dossier déjà présent sur le disque')}</small></div></div>
    <div class="field" style="margin-top:12px"><label id="np-loc-l">${mode === 'new' ? tr('Créer dans') : tr('Dossier')}</label><div class="irow"><input class="inp" id="np-loc" value="${esc(pre.path || (mode === 'new' ? home : ''))}" placeholder="${OS_NAME === 'Windows' ? 'C:\\…' : '~/…'}"><button class="btn soft" id="np-pick">${tr('Parcourir…')}</button></div></div>
    <div class="grid2"><div class="field"><label>${tr('Échéance')} <span class="dim" style="font-weight:400">${tr('— facultatif')}</span></label><input class="inp" type="date" id="np-due"></div>
      <div class="field"><label>${tr('Description')}</label><input class="inp" id="np-desc" placeholder="${tr('Facultatif')}"></div></div>
    <div class="field"><label>${tr('Logo')} <span class="dim" style="font-weight:400">${tr('— facultatif')}</span></label><div id="np-logo"></div></div>
    <div class="field"><label>${tr('Couleur et icône')}</label><div id="np-col"></div><div id="np-ico" style="margin-top:8px"></div></div>
    <label class="check"><input type="checkbox" id="np-note"> ${tr('Créer des notes de projet (objectif, décisions, prochaines étapes)')}</label>
    <label class="check"><input type="checkbox" id="np-launch"> ${tr('Lancer l’IA tout de suite')}</label></div>`);
  body.querySelector('#np-col').append(colorPicker(color, (c) => (color = c)));
  body.querySelector('#np-logo').append(logoPicker('', (l) => (logo = l)));
  body.querySelector('#np-ico').append(iconPicker('', color, (i) => (icon = i)));
  bindSpaceSelect(body.querySelector('#np-space'));
  body.querySelector('#np-parent').onchange = (e) => {
    const par = proj(e.target.value); if (!par) return;
    body.querySelector('#np-space').value = par.space_id || '';
    if (mode === 'new') body.querySelector('#np-loc').value = par.path;
  };
  choices(body, (v) => {
    mode = v; body.querySelector('#np-loc-l').textContent = v === 'new' ? tr('Créer dans') : tr('Dossier');
    const loc = body.querySelector('#np-loc'); if (v === 'new' && !loc.value) loc.value = home;
  });
  body.querySelector('#np-pick').onclick = async () => {
    const f = await call('pick_folder'); if (!f) return;
    body.querySelector('#np-loc').value = f;
    if (mode === 'existing' && !body.querySelector('#np-name').value) body.querySelector('#np-name').value = baseName(f);
  };
  modal({ title: pre.parent_id ? tr('Nouveau sous-projet') : tr('Nouveau projet'), body, buttons: [{ label: tr('Annuler') }, { label: tr('Créer le projet'), cls: 'pri', action: async () => {
    const name = body.querySelector('#np-name').value.trim(); let path = body.querySelector('#np-loc').value.trim().replace(/[\\/]+$/, '');
    if (!name) { toast(tr('Donne un nom au projet.'), 'err'); return false; }
    if (!path) { toast(mode === 'new' ? tr('Choisis où créer le dossier du projet.') : tr('Choisis le dossier du projet.'), 'err'); return false; }
    if (mode === 'new') path = path.replace(/[\\/]+$/, '') + SEP + name.replace(/[<>:"/\\|?*]/g, '-');
    const space_id = body.querySelector('#np-space').value.replace('__new', ''); const parent_id = body.querySelector('#np-parent').value;
    let p = await call('create_project', { req: { name, path, tags: [], color, description: body.querySelector('#np-desc').value, create_folder: mode === 'new', create_note: body.querySelector('#np-note').checked, space_id, parent_id, icon } });
    const due = body.querySelector('#np-due').value;
    if (due || logo || pre.note_path) { p = { ...p, logo, due: due || null, note_path: p.note_path || pre.note_path || null }; await invoke('update_project', { project: p }); }
    if (mode === 'new' && !S.settings.projects_dir && !parent_id) { S.settings.projects_dir = body.querySelector('#np-loc').value.trim(); invoke('save_settings', { settings: S.settings }).catch(() => {}); }
    S.projects.push(p); await selectProject(p.id); setView('work');
    pre.onDone && pre.onDone();
    if (body.querySelector('#np-launch').checked) openTab('claude');
  } }] });
}
function openProjectSettings(p) {
  let color = p.color; let fav = p.favorite; let icon = p.icon || '', logo = p.logo || '';
  const archived = p.status === 'archivé';
  const body = el(`<div>
    <div class="field"><label>${tr('Nom')}</label><input class="inp" id="ps-name" value="${esc(p.name)}"></div>
    <div class="grid2"><div class="field"><label>${tr('Espace')}</label>${spaceSelect('ps-space', p.space_id)}</div>
      <div class="field"><label>${tr('Sous-projet de')}</label>${kidsOf(p.id).length ? `<select class="inp" disabled><option>${tr('A lui-même des sous-projets')}</option></select>` : parentSelect('ps-parent', p.parent_id, p.id)}</div></div>
    <div class="field"><label>${tr('Description')}</label><textarea class="inp" id="ps-desc" rows="2">${esc(p.description)}</textarea></div>
    <div class="grid3">
      <div class="field"><label>${tr('Statut')}</label><select class="inp" id="ps-status" ${archived ? 'disabled' : ''}>${(archived ? ['archivé'] : STATUSES).map((s) => `<option value="${esc(s)}" ${s === p.status ? 'selected' : ''}>${esc(tr(s))}</option>`).join('')}</select></div>
      <div class="field"><label>${tr('Échéance')}</label><input class="inp" type="date" id="ps-due" value="${esc(p.due || '')}"></div>
      <div class="field"><label>${tr('Épinglé')}</label><div class="row2" id="ps-fav" style="height:40px;margin:0"><span class="toggle ${fav ? 'on' : ''}"></span>${tr('En premier')}</div></div></div>
    <div class="field"><label>${tr('Étiquettes')} <span class="dim" style="font-weight:400">${tr('— séparées par des virgules')}</span></label><input class="inp" id="ps-tags" value="${esc(p.tags.join(', '))}"></div>
    <div class="field"><label>${tr('Logo')} <span class="dim" style="font-weight:400">${tr('— remplace l’icône')}</span></label><div id="ps-logo"></div></div>
    <div class="field"><label>${tr('Couleur et icône')}</label><div id="ps-col"></div><div id="ps-ico" style="margin-top:8px"></div></div>
    <div class="field"><label>${tr('Dossier')}</label><div class="irow"><input class="inp" value="${esc(p.path)}" readonly><button class="btn soft" id="ps-move">${tr('Changer…')}</button></div><div class="hint">${tr('Créé le {date}', { date: esc(fmtDate(p.created)) })}</div></div>
    <div class="zone"><h5>${tr('Sauvegarde et cycle de vie')}</h5><p>${tr('L’export contient le dossier, les conversations, les notes et les aperçus.')}</p>
      <div class="acts"><button class="btn sm soft" id="ps-exp">${ico('download')}${tr('Exporter')}</button>${archived ? `<button class="btn sm soft" id="ps-rest">${ico('upload')}${tr('Restaurer')}</button>` : `<button class="btn sm soft" id="ps-arch">${ico('archive')}${tr('Archiver')}</button>`}<button class="btn sm soft" id="ps-notp">${ico('inbox')}${tr('Ce n’est pas un projet')}</button><button class="btn sm danger-soft" id="ps-del">${ico('trash')}${tr('Supprimer…')}</button></div></div></div>`);
  body.querySelector('#ps-col').append(colorPicker(color, (c) => (color = c)));
  body.querySelector('#ps-logo').append(logoPicker(logo, (l) => (logo = l)));
  body.querySelector('#ps-ico').append(iconPicker(icon, color, (i) => (icon = i)));
  bindSpaceSelect(body.querySelector('#ps-space'));
  body.querySelector('#ps-fav').onclick = (e) => { e.preventDefault(); fav = !fav; e.currentTarget.querySelector('.toggle').classList.toggle('on', fav); };
  const v = modal({ title: tr('Paramètres du projet'), body, buttons: [{ label: tr('Annuler') }, { label: tr('Enregistrer'), cls: 'pri', action: async () => {
    const parent_id = body.querySelector('#ps-parent')?.value ?? p.parent_id;
    const space_id = body.querySelector('#ps-space').value.replace('__new', '');
    await saveProject({ ...p, name: body.querySelector('#ps-name').value.trim() || p.name, tags: splitTags(body.querySelector('#ps-tags').value), description: body.querySelector('#ps-desc').value.trim(), status: archived ? p.status : body.querySelector('#ps-status').value, color, favorite: fav, icon, logo, due: body.querySelector('#ps-due').value || null, space_id, parent_id });
    for (const k of kidsOf(p.id)) if (k.space_id !== space_id) await saveProject({ ...k, space_id });
    toast(tr('Projet enregistré'), 'ok');
  } }] });
  body.querySelector('#ps-move').onclick = async () => { const f = await call('pick_folder'); if (f) { await saveProject({ ...p, path: f }); delete S.git[p.id]; v.close(); selectProject(p.id); } };
  body.querySelector('#ps-exp').onclick = () => { v.close(); openExport([p.id]); };
  body.querySelector('#ps-arch') && (body.querySelector('#ps-arch').onclick = () => { v.close(); archiveProject(p); });
  body.querySelector('#ps-rest') && (body.querySelector('#ps-rest').onclick = () => { v.close(); restoreProject(p); });
  body.querySelector('#ps-notp').onclick = () => { v.close(); notAProject(p); };
  body.querySelector('#ps-del').onclick = () => { v.close(); openDelete(p); };
}
/** Retire le projet de la liste sans rien supprimer : le dossier revient dans « À trier ». */
async function notAProject(p) {
  if (!(await confirmBox(tr('Retirer « {name} » des projets ?', { name: p.name }), tr('Rien n’est supprimé : le dossier, ses conversations et ses notes restent sur le disque. Il retourne dans « À trier » si une IA y a travaillé.'), tr('Retirer')))) return;
  await killProjectTabs(p.id);
  for (const k of kidsOf(p.id)) await saveProject({ ...k, parent_id: '' });
  await call('delete_project', { id: p.id, level: 'list' });
  S.projects = S.projects.filter((x) => x.id !== p.id);
  if (S.activeId === p.id) goHome(); else renderProjects();
  refreshInbox();
}

/* ============================================================ tri automatique */
/** Lance une session IA qui range espaces, projets, sous-projets et notes (consigne générique côté Rust). */
async function startOrganizer() {
  setView('work');
  await selectProject('organizer');
  const t = S.tabs.find((x) => x.projectId === 'organizer' && x.alive);
  if (t) { S.activeTab.organizer = t; renderTabs(); showCurrent(); return; }
  openTab('claude', { title: tr('Tri automatique') });
}
function renderOrganizerPage() {
  const h = $('#home');
  h.innerHTML = `<div class="ppage"><div class="phead"><div class="r1"><span class="picon" style="width:46px;height:46px;border-radius:14px;background:var(--grad)">${svg('spark')}</span>
      <div class="tt"><div class="bc">${tr('Organisation')}</div><h1>${tr('Tri automatique')}</h1></div><span class="grow"></span>
      <button class="btn pri" id="or-run">${ico('spark')}${tr('Lancer le tri')}</button></div></div>
    <div class="pbody"><div class="ov"><div class="ovl"><div class="box"><h3>${tr('Comment ça marche')}</h3>
      <ol class="steps-list">
        <li>${tr('<b>L’IA fait l’inventaire</b> de tes espaces, projets, sous-projets, dossiers « À trier » et notes.')}</li>
        <li>${tr('<b>Elle te propose un plan</b> : espaces à créer, projets à regrouper, sous-projets à rattacher, notes à lier ou à créer. Elle peut te poser deux ou trois questions.')}</li>
        <li>${tr('<b>Tu valides</b> (ou tu ajustes en lui répondant), puis elle applique et te fait un récapitulatif.')}</li>
      </ol></div></div>
      <div class="ovr"><div class="box"><h3>${svg('shield')}${tr('Sans risque')}</h3><p class="dim" style="margin:0;font-size:13px">${tr('Rien n’est supprimé, déplacé ou renommé sur le disque : seule l’organisation dans {app} change. Un élément « qui n’est pas un projet » est simplement retiré de la liste.', { app: esc(appName()) })}</p></div></div>
    </div></div></div>`;
  hydrate(h);
  $('#or-run').onclick = startOrganizer;
}
/** Relit projets, espaces et tâches après un changement fait par l'IA. */
async function reloadOrganization() {
  const st = await invoke('get_state').catch(() => null); if (!st) return;
  S.projects = st.projects; S.spaces = st.spaces || []; S.tasks = st.tasks || [];
  renderProjects(); renderCrumb();
  refreshInbox();
  if (S.view === 'work' && !currentTab()) { const p = active(); if (!p) renderWelcome(); else if (!isPseudo(p)) renderHome(); }
}

/* ---------- Git en un clic : enregistrer, envoyer, récupérer ---------- */
const remoteLabel = (u) => String(u || '').replace(/^[a-z+]+:\/\/([^@/]*@)?/i, '').replace(/^[^@]*@([^:]+):/, '$1/').replace(/\.git$/, '').replace(/^([a-z]:)?[\\/].*[\\/]/i, '');
function gitButtons(g) {
  const out = [];
  if (g.behind) out.push(`<button class="btn sm soft" data-gsync="pull" data-tip="${tr('Récupérer les nouveautés de {r}', { r: esc(remoteLabel(g.remote)) })}">${ico('download')}${trn(g.behind, 'Récupérer {n} nouveauté', 'Récupérer {n} nouveautés')}</button>`);
  if (g.changes.length) out.push(`<button class="btn sm pri" data-gsync="commit">${ico('upload')}${g.remote ? tr('Enregistrer et envoyer') : tr('Enregistrer une version')}</button>`);
  else if (g.remote && (g.ahead || !g.upstream)) out.push(`<button class="btn sm pri" data-gsync="push">${ico('upload')}${g.ahead ? trn(g.ahead, 'Envoyer {n} version', 'Envoyer {n} versions') : tr('Envoyer')}</button>`);
  return out.join('');
}
async function gitSync(p, what) {
  const g = S.git[p.id]; if (!g) return;
  const r = remoteLabel(g.remote);
  const run = async (actions, message) => {
    try {
      await invoke('git_sync', { path: p.path, actions, message: message || null });
      toast(actions.includes('push') ? tr('Envoyé sur {r}', { r }) : actions.includes('pull') ? tr('Projet à jour') : tr('Version enregistrée'), 'ok');
      return true;
    } catch (e) {
      const m = String(e?.message || e);
      const hint = /rejected|fetch first|non-fast-forward/i.test(m) ? tr('Le dépôt distant contient des nouveautés : récupère-les d’abord.')
        : /Authentication|could not read Username|Permission denied|403/i.test(m) ? tr('Connexion refusée : vérifie ton compte dans Outils › Git et GitHub.')
        : /Please tell me who you are|user\.email/i.test(m) ? tr('Git ne connaît pas encore ton nom et ton e-mail : renseigne-les dans Outils › Git et GitHub.')
        : /not possible to fast-forward|diverge/i.test(m) ? tr('Tes modifications et celles du dépôt distant divergent : demande à l’IA de les fusionner.') : '';
      modal({ title: tr('Git n’a pas pu terminer'), size: 'sm', body: `${hint ? `<p>${esc(hint)}</p>` : ''}<pre class="ch-pre" style="max-height:220px">${esc(m.slice(0, 3000))}</pre>`, buttons: [{ label: tr('Fermer') }] });
      return false;
    } finally { loadHome(p); }
  };
  if (what !== 'commit') return run([what]);
  const n = g.changes.length;
  const body = el(`<div>
    <p style="margin-bottom:12px">${trn(n, '{n} fichier modifié sera enregistré dans une nouvelle version du projet.', '{n} fichiers modifiés seront enregistrés dans une nouvelle version du projet.')}</p>
    <div class="field"><label>${tr('Ce qui a changé')}</label><textarea class="inp" rows="3" spellcheck="true"></textarea></div>
    ${g.remote ? `<label class="check" style="margin-top:12px;overflow-wrap:anywhere"><input type="checkbox" checked> ${tr('Envoyer aussi sur {r}', { r: esc(r) })}</label>` : ''}
  </div>`);
  const ta = body.querySelector('textarea');
  ta.value = tr('Mise à jour du {date}', { date: new Date().toLocaleDateString(I18N.lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) });
  const v = modal({ title: tr('Enregistrer une version'), size: 'sm', body, buttons: [{ label: tr('Annuler') }, { label: g.remote ? tr('Enregistrer et envoyer') : tr('Enregistrer'), cls: 'pri', action: async () => {
    const msg = ta.value.trim(); if (!msg) { ta.focus(); return false; }
    const push = body.querySelector('input[type=checkbox]')?.checked;
    await run(push ? ['commit', 'push'] : ['commit'], msg);
  } }] });
  setTimeout(() => { ta.focus(); ta.select(); }, 60);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) v.querySelector('.btn.pri').click(); });
}
