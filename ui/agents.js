/* Agents au travail : ceux que l'IA lance (outil Agent) pendant une session.
   En vue chat, Claude Code annonce chaque agent en direct. Pour l'historique et les sessions en terminal,
   on lit les fichiers que Claude Code garde à côté de la conversation. */
const AG_STATES = { run: 'au travail', done: 'terminé', err: 'en échec', stop: 'arrêté' };
const AG_END = { completed: 'done', failed: 'err', killed: 'stop', stopped: 'stop' };
S.agentDisk = {}; // projet → agents lus sur le disque
const isAgentTool = (n) => n === 'Agent' || n === 'Task';
const agentsRunning = (t) => (t?.chat ? [...t.chat.agents.values()].filter((a) => a.state === 'run') : []);
const agSecs = (a) => Math.max(0, ((a.end || Date.now()) - a.start) / 1000);
const agTokens = (a) => (a.tokens ? tr('{n} tokens', { n: fmtTok(a.tokens) }) : '');
const agName = (a) => a.title || a.type || tr('Agent');
const agIcon = (a) => (a.state === 'run' ? '<i class="spin"></i>' : svg(a.state === 'done' ? 'check' : a.state === 'err' ? 'x' : 'stopsq'));

/** Agents d'un projet, le plus récent d'abord : le direct des chats ouverts complète ce qui est sur le disque. */
function projectAgents(pid) {
  const m = new Map((S.agentDisk[pid] || []).map((a) => [a.id, a]));
  for (const t of S.tabs) if (t.projectId === pid && t.chat) {
    for (const a of m.values()) if (a.state === 'run' && a.session === t.sessionId && !t.chat.agents.has(a.id)) m.set(a.id, { ...a, state: 'stop' });
    for (const a of t.chat.agents.values()) m.set(a.id, { ...m.get(a.id), ...a, session: t.sessionId, tab: t });
  }
  return [...m.values()].sort((a, b) => (b.state === 'run') - (a.state === 'run') || b.start - a.start);
}
async function loadAgents(pid) {
  const p = ctxOf(pid); if (!p?.path) return [];
  const rows = await invoke('agents_history', { path: p.path }).catch(() => []);
  S.agentDisk[pid] = rows.map((r) => ({ ...r, start: Date.parse(r.start) || 0, end: r.state === 'run' ? 0 : Date.parse(r.end) || 0, doing: agDoing(r.last_name, r.last_input, p.path) }));
  return S.agentDisk[pid];
}
function agDoing(name, input, base) { if (!name) return ''; const h = chToolHead(name, input, base); return `${h.verb} ${h.target}`.trim(); }

/* ---------- événements d'une session chat ---------- */
function onAgentEvent(v, ev) {
  const id = ev.task_id; let a = v.agents.get(id);
  if (ev.subtype === 'task_started') {
    if (!ev.subagent_type && !/agent/.test(ev.task_type || '')) return; // commandes en arrière-plan
    a = { tokens: 0, tools: 0, report: '', ...a, id, tool: ev.tool_use_id || a?.tool, title: ev.description || '', type: ev.subagent_type || '', prompt: ev.prompt || '', state: 'run', start: Date.now(), end: 0, doing: '' };
    v.agents.set(id, a);
  } else if (!a) return;
  else if (ev.subtype === 'task_updated') {
    const p = ev.patch || {};
    if (AG_END[p.status]) { a.state = AG_END[p.status]; a.end = p.end_time || Date.now(); }
  } else if (ev.subtype === 'task_notification') {
    a.state = AG_END[ev.status] || 'done'; a.end = a.end || Date.now();
    if (a.state !== 'stop' && ev.summary) a.report = ev.summary;
  }
  if (ev.usage) { a.tokens = ev.usage.total_tokens || a.tokens; a.tools = ev.usage.tool_uses || a.tools; }
  if (ev.subtype === 'task_progress' && !a.doing) a.doing = ev.description || '';
  agentChanged(v, a, ev.subtype !== 'task_progress');
}
/** Action d'un agent (message rattaché à l'outil qui l'a lancé). */
function onAgentAction(v, toolId, uses) {
  const a = [...v.agents.values()].find((x) => x.tool === toolId); if (!a) return;
  const u = uses[uses.length - 1];
  a.doing = agDoing(u.name, u.input, v.p?.path);
  agentChanged(v, a, false);
}
function agentChanged(v, a, state) {
  const c = v.tools.get(a.tool); if (c) (state ? v.paintTool(c) : paintAgentHead(c, a));
  paintAgentStrip(v);
  if (state) { renderOpen(); agentPip(); }
  refreshAgentPanel(v.tab.projectId, state);
}
/** La session s'arrête : ses agents aussi. */
function endAgents(v) {
  for (const a of agentsRunning(v.tab)) { a.state = 'stop'; a.end = Date.now(); agentChanged(v, a, true); }
}
function paintAgentHead(c, a) {
  c.el.querySelector('.tv').textContent = agName(a);
  c.el.querySelector('.tt').textContent = a.state === 'run' ? a.doing || tr('démarre…') : [tr(AG_STATES[a.state]), a.end && a.start ? fmtDur(agSecs(a)) : '', agTokens(a)].filter(Boolean).join(' · ');
}
/** Corps de la carte d'un agent dans la conversation. */
function agentCardBody(a) {
  return `${a.prompt ? `<details class="ag-ask"><summary>${tr('Mission confiée')}</summary><div class="md">${mdSafe(chClip(a.prompt, 3000))}</div></details>` : ''}
    ${a.report ? `<div class="ch-sub md">${mdSafe(chClip(a.report, 4000))}</div>` : ''}<div><button class="btn soft sm ag-open">${ico('eye')}${tr('Voir son travail')}</button></div>`;
}
/** Conversation reprise : retrouve les agents d'alors, avec leur rapport. */
async function adoptAgents(v, sid) {
  const rows = await loadAgents(v.tab.projectId);
  for (const a of rows) {
    if (a.session !== sid || v.agents.has(a.id)) continue;
    const old = { ...a, state: a.state === 'run' ? 'stop' : a.state };
    v.agents.set(a.id, old);
    const c = v.tools.get(a.tool); if (c) v.paintTool(c);
  }
}

/* ---------- bandeau au-dessus de la zone de saisie ---------- */
function paintAgentStrip(v) {
  const box = v.agBox; const run = agentsRunning(v.tab);
  box.classList.toggle('hidden', !run.length);
  clearInterval(v.agT);
  if (!run.length) { box.innerHTML = ''; return; }
  v.agT = setInterval(() => run.forEach((a) => { const e = box.querySelector(`[data-id="${CSS.escape(a.id)}"] .at`); if (e) e.textContent = agMeta(a); }), 1000);
  const sig = run.map((a) => a.id).join();
  if (box.dataset.sig !== sig || !box.innerHTML) {
    box.dataset.sig = sig;
    box.innerHTML = `<div class="agh">${svg('bot')}<b>${trn(run.length, '{n} agent au travail', '{n} agents au travail')}</b><span class="grow"></span><button class="ag-all">${tr('Tous les agents')}</button></div>
      <div class="agl">${run.map((a) => agentRow(a)).join('')}</div>`;
    box.querySelector('.ag-all').onclick = () => toggleAgents(true);
    bindAgentRows(box, () => [...v.agents.values()].map((a) => ({ ...a, session: v.tab.sessionId, tab: v.tab })), v.tab.projectId);
  } else run.forEach((a) => updateAgentRow(box, a));
}
const agMeta = (a) => [a.start && (a.state === 'run' || a.end) ? fmtDur(agSecs(a)) : '', agTokens(a)].filter(Boolean).join(' · ');
const agSub = (a) => (a.state === 'run' ? a.doing || tr('démarre…') : [tr(AG_STATES[a.state]), a.start ? fmtDate(new Date(a.start).toISOString()) : ''].filter(Boolean).join(' · '));
function agentRow(a) {
  return `<div class="agr ${a.state}" data-id="${esc(a.id)}" role="button" tabindex="0" title="${esc(tr('Voir son travail'))}"><span class="ai">${agIcon(a)}</span><span class="ax"><b>${esc(agName(a))}</b><small>${esc(agSub(a))}</small></span><span class="at">${esc(agMeta(a))}</span>${a.state === 'run' && a.tab !== null ? `<button class="ag-stop" aria-label="${esc(tr('Arrêter cet agent'))}" data-tip="${esc(tr('Arrêter cet agent'))}">${svg('stopsq')}</button>` : ''}</div>`;
}
function updateAgentRow(box, a) {
  const r = box.querySelector(`[data-id="${CSS.escape(a.id)}"]`); if (!r) return;
  r.querySelector('small').textContent = agSub(a); r.querySelector('.at').textContent = agMeta(a);
}
function bindAgentRows(box, list, pid) {
  box.querySelectorAll('.agr').forEach((r) => {
    const get = () => list().find((a) => a.id === r.dataset.id);
    r.onclick = (e) => { const a = get(); if (a) e.target.closest('.ag-stop') ? stopAgent(a) : openAgentRun(a, pid); };
    r.onkeydown = (e) => { if (e.key === 'Enter' && e.target === r) { e.preventDefault(); e.stopPropagation(); r.click(); } };
  });
}
async function stopAgent(a) {
  if (!a.tab?.chat) return;
  if (!(await confirmBox(tr('Arrêter cet agent ?'), tr('« {name} » s’arrête là. Le reste de la session continue.', { name: esc(agName(a)) }), tr('Arrêter'), true))) return;
  a.tab.chat.ask('stop_task', { task_id: a.id }).catch((e) => toast(String(e.message || e), 'err'));
}

/* ---------- bouton « Agents » de la barre d'onglets et son panneau ---------- */
let agPanelT = 0, agPollT = 0, agSeq = 0;
/** Nombre d'agents au travail dans le projet, sur le bouton « Agents ». */
function agentPip() {
  const c = $('#btn-agents .agc'); if (!c) return;
  const n = S.tabs.reduce((k, t) => k + (t.projectId === S.activeId ? agentsRunning(t).length : 0), 0);
  c.textContent = n; c.classList.toggle('hidden', !n);
}
const agPanelOn = () => $('#ag-pop').classList.contains('show');
function hideAgents() { $('#ag-pop').classList.remove('show'); }
function toggleAgents(force) {
  if (agPanelOn() && !force) return hideAgents();
  const b = $('#btn-agents'); if (!b) return;
  hidePop(); hideMenu();
  const pop = $('#ag-pop'); const r = b.getBoundingClientRect(); const w = Math.min(420, innerWidth - 24);
  Object.assign(pop.style, { width: w + 'px', top: r.bottom + 8 + 'px', left: Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px', maxHeight: innerHeight - r.bottom - 24 + 'px' });
  pop.classList.add('show');
  renderAgentPanel();
}
document.addEventListener('mousedown', (e) => {
  if (agPanelOn() && e.target instanceof Element && !e.target.closest('#ag-pop, #btn-agents, #menu, #layer, #tip, .ag-all')) hideAgents();
});
function refreshAgentPanel(pid, state) {
  if (!agPanelOn() || pid !== S.activeId || agPanelT) return;
  agPanelT = setTimeout(() => { agPanelT = 0; paintAgentPanel(); }, state ? 80 : 500);
}
async function renderAgentPanel() {
  const pid = S.activeId; const seq = ++agSeq; const p = active();
  agentPip(); paintAgentPanel();
  if (!p?.path) return;
  const [, defs] = await Promise.all([loadAgents(pid), invoke('project_subagents', { path: p.path }).catch(() => [])]);
  if (seq !== agSeq || pid !== S.activeId) return;
  S.agentDefs = { pid, defs };
  paintAgentPanel();
  // Sessions en terminal : rien n'est annoncé en direct, on relit le disque tant que l'onglet est affiché.
  clearInterval(agPollT);
  agPollT = setInterval(() => {
    if (!agPanelOn()) return clearInterval(agPollT);
    if (document.hidden || S.activeId !== pid || !S.tabs.some((t) => t.projectId === pid && t.alive && !t.chat && t.kind !== 'shell' && t.kind !== 'ssh')) return;
    loadAgents(pid).then(() => S.activeId === pid && agPanelOn() && paintAgentPanel());
  }, 4000);
}
function paintAgentPanel() {
  const box = $('#ag-pop .agp'); const pid = S.activeId; const p = active(); if (!box) return;
  const all = projectAgents(pid); const run = all.filter((a) => a.state === 'run'); const past = all.filter((a) => a.state !== 'run');
  const mine = S.agents.filter((a) => a.project_id === pid); const defs = S.agentDefs?.pid === pid ? S.agentDefs.defs : [];
  const sig = JSON.stringify([pid, I18N.lang, all.map((a) => [a.id, a.state, a.title, !!a.tab]), mine.map((a) => [a.id, a.name, a.description]), defs.map((d) => [d.path, d.description])]);
  if (box.dataset.sig === sig) { all.forEach((a) => updateAgentRow(box, a)); return; }
  box.dataset.sig = sig;
  const sect = (t, n) => `<div class="ags"><span>${t}</span>${n ? `<span class="badge">${n}</span>` : ''}</div>`;
  box.innerHTML = `${sect(tr('Au travail'), run.length)}
    ${run.map((a) => agentRow({ ...a, tab: a.tab || null })).join('') || `<p class="agn">${tr('Aucun agent au travail. Demande par exemple : « Lance deux agents en parallèle pour… »')}</p>`}
    ${past.length ? sect(tr('Précédents'), past.length) + past.slice(0, 40).map((a) => agentRow({ ...a, tab: a.tab || null })).join('') : ''}
    ${p && !isPseudo(p) ? `${sect(tr('Créés pour ce projet'), mine.length + defs.length)}
    ${mine.map((a) => `<div class="agr def">${agentIcon(a, 28)}<span class="ax"><b>${esc(a.name)}</b><small>${esc(a.description || tr('Agent personnalisé'))}</small></span><button class="btn xs soft" data-run="${esc(a.id)}">${tr('Lancer')}</button></div>`).join('')}
    ${defs.map((d, i) => `<div class="agr def"><span class="ai">${svg('bot')}</span><span class="ax"><b>${esc(d.name)}</b><small>${esc(d.description || '')}</small></span><button class="btn xs soft" data-def="${i}">${tr('Voir')}</button></div>`).join('')}
    ${mine.length + defs.length ? '' : `<p class="agn">${tr('Aucun agent réservé à ce projet.')}</p>`}
    <button class="btn soft sm" data-new>${ico('plus')}${tr('Nouvel agent')}</button>` : ''}`;
  bindAgentRows(box, () => projectAgents(pid), pid);
  box.querySelectorAll('[data-run]').forEach((b) => (b.onclick = () => { hideAgents(); runAgent(S.agents.find((a) => a.id === b.dataset.run), b); }));
  box.querySelectorAll('[data-def]').forEach((b) => (b.onclick = () => { const d = defs[+b.dataset.def]; modal({ title: d.name, size: 'wide', body: `<div class="md">${mdSafe(d.body || '')}</div>`, buttons: [{ label: tr('Fermer') }] }); }));
  const nw = box.querySelector('[data-new]'); if (nw) nw.onclick = () => { hideAgents(); openAgentEditor({ project_id: pid }); };
}

/* ---------- travail d'un agent, en direct ---------- */
function openAgentRun(a0, pid) {
  const p = ctxOf(pid); let timer = 0, sig = '', closed = false;
  const body = el(`<div class="agv"><div class="agv-s"></div><details class="ag-ask"><summary>${tr('Mission confiée')}</summary><div class="md"></div></details><div class="agv-l"><p class="agn">${tr('Chargement…')}</p></div></div>`);
  const m = modal({ title: agName(a0), size: 'wide', body, onClose: () => { closed = true; clearTimeout(timer); }, buttons: [{ label: tr('Fermer') }] });
  const cur = () => projectAgents(pid).find((x) => x.id === a0.id) || a0;
  const scroller = m.querySelector('.mbody');
  const tick = async () => {
    const a = cur();
    body.querySelector('.agv-s').innerHTML = `<span class="ai">${agIcon(a)}</span><b>${esc(tr(AG_STATES[a.state]))}</b><span>${esc([a.type, agMeta(a), a.tools ? trn(a.tools, '{n} action', '{n} actions') : ''].filter(Boolean).join(' · '))}</span>`;
    const rows = a.session ? await invoke('agent_log', { path: p?.path || '', session: a.session, agent: a.id }).catch(() => []) : [];
    if (closed) return;
    const s = rows.length + a.state;
    if (s !== sig) {
      sig = s;
      const low = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
      paintAgentLog(body, rows, a, p);
      if (a.state === 'run' && low) scroller.scrollTop = scroller.scrollHeight;
    }
    if (a.state === 'run') timer = setTimeout(tick, 1500);
  };
  tick();
}
function paintAgentLog(body, rows, a, p) {
  const res = new Map(); const parts = []; let ask = a.prompt || '';
  for (const r of rows) for (const b of Array.isArray(r.message?.content) ? r.message.content : []) if (b.type === 'tool_result') res.set(b.tool_use_id, b);
  rows.forEach((r, i) => {
    const c = r.message?.content;
    if (r.type === 'user') { if (!i) ask = chResultText(c) || ask; return; }
    for (const b of Array.isArray(c) ? c : []) {
      if (b.type === 'text' && b.text?.trim()) parts.push(`<div class="md agv-t">${mdSafe(b.text)}</div>`);
      if (b.type === 'tool_use') {
        const h = chToolHead(b.name, b.input, p?.path); const x = res.get(b.id); const bd = chToolBody(b.name, b.input, x ? x.content : null, !!x?.is_error);
        parts.push(`<details class="ch-tool ${x ? '' : 'run'} ${x?.is_error ? 'err' : ''} ${bd ? '' : 'empty'}"><summary><span class="ti">${svg(h.icon)}</span><span class="tv">${esc(h.verb)}</span><span class="tt mono">${esc(h.target)}</span><span class="ts">${x ? svg(x.is_error ? 'x' : 'check') : a.state === 'run' ? '<i class="spin"></i>' : ''}</span></summary><div class="tb">${bd}</div></details>`);
      }
    }
  });
  if (!rows.length && a.report) parts.push(`<div class="md agv-t">${mdSafe(a.report)}</div>`);
  const q = body.querySelector('.ag-ask'); q.classList.toggle('hidden', !ask); q.querySelector('.md').innerHTML = mdSafe(ask);
  const l = body.querySelector('.agv-l'); const open = new Set([...l.children].map((x, i) => (x.open ? i : -1)));
  l.innerHTML = parts.join('') || `<p class="agn">${a.state === 'run' ? tr('L’agent démarre…') : tr('Rien à afficher.')}</p>`;
  [...l.children].forEach((x, i) => { if (open.has(i)) x.open = true; });
  chImages(l, p?.path); chDecorateCode(l, true);
}
