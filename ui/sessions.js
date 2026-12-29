/* Sessions d'une fois sur l'autre : rouvrir celles qui étaient ouvertes, et chercher dans toutes les conversations. */

/* ---------- réouverture au démarrage (réglage « reopen » : ask, always, never) ---------- */
const lastTabs = () => { const l = LS.get('openTabs', []); return Array.isArray(l) ? l.filter((x) => x && x.id && x.pid) : []; };
/** Garde la liste des conversations ouvertes ; celles qu'on propose encore de rouvrir y restent. */
function rememberTabs() {
  if (!S.reopenReady) return;
  const open = S.tabs.filter((t) => t.isChat && t.sessionId).map((t) => ({ id: t.sessionId, pid: t.projectId, title: tabName(t), renamed: !!t.customTitle, agent: t.agent?.id || '', provider: t.provider?.id || '' }));
  const wait = (S.toReopen || []).filter((x) => !open.some((o) => o.id === x.id));
  LS.set('openTabs', [...open, ...wait].slice(0, 30));
}
function startReopen() {
  const mode = S.settings.reopen || 'ask';
  S.toReopen = mode === 'never' ? [] : (S.toReopen || []).filter((x) => { const p = ctxOf(x.pid); return p && p.status !== 'archivé'; });
  S.reopenReady = true;
  if (mode === 'always') return reopenTabs();
  paintReopen(); renderOpen();
}
function paintReopen(busy) {
  const box = $('#reopen'); const l = S.toReopen || [];
  box.innerHTML = l.length ? `<div class="reo" title="${esc(l.map((x) => `${x.title} · ${whereLabel(x.pid)}`).join('\n'))}"><b>${trn(l.length, '{n} session de la dernière fois', '{n} sessions de la dernière fois')}</b>
    <div>${busy ? '<span class="spin"></span>' : `<button class="btn xs pri" data-a="yes">${tr('Rouvrir')}</button><button class="btn xs soft" data-a="no">${tr('Ne pas rouvrir')}</button>`}</div></div>` : '';
  if (busy || !l.length) return;
  box.querySelector('[data-a=yes]').onclick = () => reopenTabs();
  box.querySelector('[data-a=no]').onclick = () => { S.toReopen = []; paintReopen(); renderOpen(); };
}
/** Une par une : chaque conversation lance son propre Claude Code. */
async function reopenTabs() {
  while (S.toReopen.length) {
    paintReopen(true);
    const x = S.toReopen[0]; const p = ctxOf(x.pid);
    if (p && !S.tabs.some((t) => t.sessionId === x.id)) {
      const agent = S.agents.find((a) => a.id === x.agent) || null;
      const provider = providerOf(agent?.provider_id || x.provider);
      const cur = S.activeTab[p.id];
      await openChatTab(p, 'resume', { resume: x.id, providerId: x.provider || undefined, quiet: true }, agent, provider, x.title).catch((e) => console.error(e));
      const t = S.tabs.find((y) => y.sessionId === x.id); if (t && x.renamed) t.customTitle = x.title;
      if (cur && S.tabs.includes(cur)) S.activeTab[p.id] = cur; // ne prend pas la place d'une session ouverte entre-temps
    }
    S.toReopen.shift(); renderTabs();
  }
  paintReopen(); renderOpen(); showCurrent();
}

/* ---------- recherche dans toutes les conversations ---------- */
function searchPlaces() {
  const m = new Map();
  for (const p of S.projects) if (p.path && p.status !== 'archivé') m.set(p.path, p.id);
  for (const x of machineList()) if (!x.local) m.set(ctxOf('machine:' + x.name).path, 'machine:' + x.name);
  m.set(ctxOf('free').path, 'free');
  return m;
}
/** Recherche lancée quand la frappe s'arrête ; seule la dernière demande est affichée. */
function searchLater(done, wait) {
  let timer = 0, seq = 0;
  return (text) => {
    clearTimeout(timer); const n = ++seq; const q = text.trim();
    if (q.length < 3) return done(q, []);
    wait?.();
    timer = setTimeout(async () => {
      const places = searchPlaces();
      const rows = await invoke('search_conversations', { query: q, paths: [...places.keys()] }).catch(() => []);
      if (n === seq) done(q, rows.map((r) => ({ ...r, pid: places.get(r.path) })));
    }, 280);
  };
}
/** Texte échappé, mots cherchés surlignés (sans tenir compte des accents). */
function markWords(text, q) {
  const words = norm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean); const chars = [...String(text || '')];
  let flat = ''; const at = []; chars.forEach((c, i) => { const f = norm(c); for (let k = 0; k < f.length; k++) at.push(i); flat += f; });
  const on = new Set();
  for (const w of words) for (let i = -1; (i = flat.indexOf(w, i + 1)) !== -1;) for (let k = 0; k < w.length; k++) on.add(at[i + k]);
  let h = '', open = false;
  chars.forEach((c, i) => { if (on.has(i) !== open) { h += open ? '</mark>' : '<mark>'; open = !open; } h += esc(c); });
  return h + (open ? '</mark>' : '');
}
function foundRow(c, q) {
  const sub = [whereLabel(c.pid), ago(c.modified), c.hits > 1 ? tr('{n} passages', { n: c.hits }) : ''].filter(Boolean).join(' · ');
  return `<b>${markWords(c.title, q)}</b><small>${esc(sub)}</small>${c.excerpt ? `<em>${c.user ? `${tr('Toi')} : ` : ''}${markWords(c.excerpt, q)}</em>` : ''}`;
}
/** Ouvre la conversation trouvée et y surligne le premier mot cherché. */
async function openFound(c, q) {
  let t = S.tabs.find((x) => x.sessionId === c.id && x.chat);
  if (t) goTab(t);
  else {
    setView('work'); await selectProject(c.pid);
    await openTab('resume', { resume: c.id, title: c.title });
    t = S.tabs.find((x) => x.sessionId === c.id && x.chat);
  }
  if (!t) return;
  // La recherche du chat compare le texte exact : on lui donne le mot tel qu'il est écrit dans l'extrait.
  const hit = el(`<i>${markWords(c.excerpt || c.title, q)}</i>`).querySelector('mark')?.textContent || q;
  getSelection()?.removeAllRanges(); t.chat.findInp.value = hit; t.chat.openFind();
}
function bindConvSearch() {
  const inp = $('#cv-q'), box = $('#cv-found'), lists = $('#cv-lists');
  const show = (h) => { box.innerHTML = h; lists.classList.toggle('hidden', !!h); };
  const look = searchLater((q, rows) => {
    if (!inp.isConnected) return;
    if (q.length < 3) return show('');
    show(`<div class="h3">${rows.length ? trn(rows.length, '{n} conversation trouvée', '{n} conversations trouvées') : ''}</div><div class="clist">${rows.map((c, i) => `<button class="crow found" data-f="${i}"><span class="lico">${svg('chat')}</span><span class="tx">${foundRow(c, q)}</span><span class="go">${svg('chevr')}</span></button>`).join('') || `<div class="dim" style="padding:14px 16px">${tr('Aucune conversation ne contient ces mots.')}</div>`}</div>`);
    box.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => openFound(rows[+b.dataset.f], q)));
  }, () => { if (!box.innerHTML) show(`<div class="dim" style="padding:14px 16px">${tr('Recherche…')}</div>`); });
  inp.oninput = () => look(inp.value);
  inp.onkeydown = (e) => { if (e.key === 'Enter') box.querySelector('[data-f]')?.click(); if (e.key === 'Escape' && inp.value) { e.stopPropagation(); inp.value = ''; look(''); } };
  inp.focus();
}
