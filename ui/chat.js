/* ============================================================ vue chat
   Les sessions IA s'affichent en conversation (bulles, actions lisibles, demandes de permission en cartes)
   au lieu d'un terminal. Moteur : le Claude Code de l'utilisateur en mode sans terminal (voir src-tauri/src/chat.rs).
   Réglages › Apparence › Sessions IA permet de revenir au terminal. */

/** Vrai si cette session s'ouvre en chat (sinon terminal). */
function useChat(kind, provider, opts = {}) {
  if (opts.view === 'terminal') return false;
  if (kind === 'shell' || kind === 'ssh') return false;
  if (provider?.kind === 'cli') return false;
  return (S.settings.session_view || 'chat') !== 'terminal';
}

/** Modes de travail : [icône, libellé, explication]. */
const CH_MODES = {
  default: ['shield', 'Demande avant d’agir', 'L’IA te demande l’autorisation avant de modifier un fichier ou de lancer une commande.'],
  acceptEdits: ['check', 'Modifications acceptées', 'L’IA modifie les fichiers sans demander, mais demande avant chaque commande (installer, lancer, supprimer…).'],
  bypassPermissions: ['bolt', 'Tout autoriser', 'Aucune demande : l’IA va jusqu’au bout de sa tâche sans s’arrêter.'],
  plan: ['board', 'Planifier d’abord', 'L’IA étudie et te propose un plan, sans rien modifier tant que tu ne l’as pas approuvé.'],
};
/** Modes retenus pour les nouvelles sessions (le mode « plan » ne l'est pas : il sert ponctuellement). */
const CH_KEEP = ['default', 'acceptEdits', 'bypassPermissions'];
/** Suggestions de l'écran d'accueil : [icône, libellé, demande, à compléter par l'utilisateur]. */
const CH_SUGG = [
  ['book', 'Explique-moi ce projet', 'Explique-moi ce projet : à quoi il sert, comment il est organisé, et par où commencer.'],
  ['search', 'Trouve les bugs', 'Relis le code du projet, trouve les bugs probables et propose des corrections, sans rien modifier pour l’instant.'],
  ['plus', 'Ajoute une fonctionnalité', 'Ajoute une fonctionnalité : ', true],
  ['doc', 'Rédige un README clair', 'Rédige ou améliore le README du projet pour qu’un nouveau venu comprenne vite à quoi il sert et comment l’utiliser.'],
];
/** Retire la note ajoutée par Balise après une annulation (invisible pour l'utilisateur). */
const chStripNote = (t) => String(t || '').replace(/^\[Balise\][^\n]*\n\n/, '');

/* ---------- outils : libellés et détails lisibles ---------- */
const CH_TOOLS = {
  Read: ['file', 'Lit'], Write: ['file', 'Crée'], Edit: ['edit', 'Modifie'], MultiEdit: ['edit', 'Modifie'], NotebookEdit: ['edit', 'Modifie'],
  Bash: ['term', 'Exécute'], PowerShell: ['term', 'Exécute'], BashOutput: ['term', 'Lit la sortie'], KillShell: ['term', 'Arrête une commande'],
  Glob: ['search', 'Cherche des fichiers'], Grep: ['search', 'Cherche'], LS: ['folder', 'Liste'],
  WebFetch: ['globe', 'Consulte'], WebSearch: ['globe', 'Recherche sur le web'],
  Task: ['bot', 'Confie à un sous-agent'], Agent: ['bot', 'Confie à un sous-agent'],
  TodoWrite: ['check', 'Met à jour sa liste de tâches'], AskUserQuestion: ['chat', 'Te pose une question'],
  ExitPlanMode: ['board', 'Propose un plan'], Skill: ['puzzle', 'Utilise une compétence'], SlashCommand: ['puzzle', 'Lance une commande'],
};
const CH_BALISE = { show: ['eye', 'Affiche dans l’aperçu'], list_previews: ['eye', 'Consulte les aperçus'], tasks: ['board', 'Lit les tâches du projet'], task_update: ['board', 'Met à jour une tâche'], task_add: ['board', 'Ajoute une tâche'] };

function chRel(path, base) {
  const p = String(path || ''); const b = String(base || '').replace(/[\\/]+$/, '');
  if (b && p.toLowerCase().startsWith(b.toLowerCase() + SEP)) return p.slice(b.length + 1);
  if (b && p.toLowerCase().startsWith(b.toLowerCase() + '/')) return p.slice(b.length + 1);
  return p;
}
function chToolHead(name, input, base) {
  const i = input || {};
  let icon = 'puzzle', verb = name, target = '';
  if (CH_TOOLS[name]) [icon, verb] = CH_TOOLS[name];
  else if (name.startsWith('mcp__')) {
    const [, server, tool] = name.split('__');
    if (server === 'balise' && CH_BALISE[tool]) [icon, verb] = CH_BALISE[tool];
    else { icon = 'plug'; verb = tr('Outil {tool}', { tool }); target = server; }
  }
  if (i.file_path || i.notebook_path) target = chRel(i.file_path || i.notebook_path, base);
  else if (i.command && (name === 'Bash' || name === 'PowerShell')) target = i.description || String(i.command).split('\n')[0];
  else if (i.pattern) target = i.pattern + (i.path ? ' · ' + chRel(i.path, base) : '');
  else if (i.url) { try { target = new URL(i.url).host; } catch { target = i.url; } }
  else if (i.query) target = i.query;
  else if (i.description) target = i.description;
  else if (i.skill || i.command) target = i.skill || i.command;
  else if (i.title) target = i.title;
  else if (i.path) target = chRel(i.path, base);
  return { icon, verb: tr(verb), target: String(target || '').slice(0, 160) };
}
/** Texte d'un résultat d'outil (chaîne, ou liste de blocs). */
function chResultText(c) {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((b) => (b.type === 'text' ? b.text : b.type === 'image' ? tr('[image]') : '')).filter(Boolean).join('\n');
  return JSON.stringify(c, null, 2);
}
const chClip = (s, n = 6000) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '\n…' : s; };
function chDiff(oldS, newS) {
  const o = String(oldS || '').split('\n'), n = String(newS || '').split('\n');
  const rows = [...o.slice(0, 80).map((l) => `<div class="dl del">- ${esc(l)}</div>`), ...(o.length > 80 ? ['<div class="dl">…</div>'] : []),
    ...n.slice(0, 80).map((l) => `<div class="dl add">+ ${esc(l)}</div>`), ...(n.length > 80 ? ['<div class="dl">…</div>'] : [])];
  return `<div class="ch-diff mono">${rows.join('')}</div>`;
}
function chToolBody(name, input, result, isErr) {
  const i = input || {};
  let h = '';
  if (name === 'Read' && CH_IMG_EXT.test(i.file_path || '')) h += `<img class="ch-img-file" src="#bimg=${encodeURIComponent(i.file_path)}" alt="">`;
  if (name === 'Edit') h += chDiff(i.old_string, i.new_string);
  else if (name === 'MultiEdit') h += (i.edits || []).slice(0, 10).map((e) => chDiff(e.old_string, e.new_string)).join('');
  else if (name === 'Write') h += `<pre class="ch-pre">${esc(chClip(i.content, 4000))}</pre>`;
  else if (name === 'Bash' || name === 'PowerShell') h += `<pre class="ch-pre cmd">$ ${esc(i.command || '')}</pre>`;
  else if (name === 'TodoWrite') h += `<ul class="ch-todos">${(i.todos || []).map((t) => `<li class="${t.status}">${svg(t.status === 'completed' ? 'check' : t.status === 'in_progress' ? 'play' : 'pause')}<span>${esc(t.content || t.activeForm || '')}</span></li>`).join('')}</ul>`;
  else if (name === 'Task' || name === 'Agent') h += i.prompt ? `<div class="ch-sub md">${mdSafe(chClip(i.prompt, 3000))}</div>` : '';
  else if (!['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'].includes(name) && Object.keys(i).length) h += `<pre class="ch-pre">${esc(chClip(JSON.stringify(i, null, 2), 3000))}</pre>`;
  if (result != null) {
    const txt = chResultText(result).trim();
    const imgRead = name === 'Read' && CH_IMG_EXT.test(i.file_path || '');
    if (txt && !(name === 'Edit' || name === 'Write' || name === 'MultiEdit' || name === 'TodoWrite' || imgRead) || isErr) h += `<pre class="ch-pre out ${isErr ? 'err' : ''}">${esc(chClip(txt || tr('(aucune sortie)')))}</pre>`;
  }
  return h;
}

/* ---------- la vue ---------- */
class ChatView {
  constructor(tab, project) {
    this.tab = tab; this.p = project;
    this.msgs = new Map(); // id message → { el, blocks: Map(index → bloc) }
    this.tools = new Map(); // id outil → carte
    this.queue = []; this.images = [];
    this.slash = []; this.model = ''; this.apiKey = false; this.ctx = null; this.cost = 0;
    this.historyLoaded = false; this.gotResult = false;
    const pane = el(`<div class="chat-pane">
      <div class="ch-find hidden"><span class="fi">${svg('search')}</span><input placeholder="${tr('Rechercher dans la conversation')}"><span class="n"></span><button data-d="-1" data-tip="${tr('Précédent')}">${svg('chev')}</button><button data-d="1" data-tip="${tr('Suivant')}">${svg('chev')}</button><button data-d="0" data-tip="${tr('Fermer')}">${svg('x')}</button></div>
      <div class="ch-scroll"><div class="ch-list"></div><div class="ch-typing hidden"><i></i><i></i><i></i></div></div>
      <div class="ch-compose">
        <div class="ch-dock hidden"></div>
        <div class="ch-imgs"></div>
        <div class="ch-slash hidden"></div>
        <div class="ch-box">
          <textarea rows="1" placeholder="${tr('Écris ton message…  (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)')}"></textarea>
          <div class="ch-row">
            <button class="ch-mode"></button>
            <span class="ch-ctx hidden"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/><circle class="v" cx="10" cy="10" r="8"/></svg><span></span></span>
            <button class="ch-compact hidden" data-tip="${tr('Résume la conversation pour libérer de la mémoire, sans perdre le fil')}">${svg('archive')}<span>${tr('Résumer')}</span></button>
            <span class="grow"></span>
            <button class="ch-ib ch-findbtn" data-tip="${tr('Rechercher dans la conversation')} (${IS_MAC ? '⌘' : 'Ctrl'}+F)">${svg('search')}</button>
            <button class="ch-ib ch-term" data-tip="${tr('Ouvrir cette conversation dans un terminal')}">${svg('term')}</button>
            <button class="ch-send" data-tip="${tr('Envoyer')}">${svg('send')}</button>
          </div>
        </div>
      </div>
      <div class="tfoot"></div>
    </div>`);
    this.pane = pane;
    this.scroll = pane.querySelector('.ch-scroll'); this.list = pane.querySelector('.ch-list');
    this.typing = pane.querySelector('.ch-typing'); this.ta = pane.querySelector('textarea');
    this.sendBtn = pane.querySelector('.ch-send'); this.imgs = pane.querySelector('.ch-imgs'); this.slashBox = pane.querySelector('.ch-slash');
    this.ta.addEventListener('input', () => { this.grow(); this.updateSlash(); });
    this.ta.addEventListener('keydown', (e) => this.onKey(e));
    this.ta.addEventListener('paste', (e) => this.onPaste(e));
    this.sendBtn.onclick = () => (this.tab.busy && !this.ta.value.trim() ? this.stop() : this.submit());
    pane.querySelector('.ch-term').onclick = () => chatToTerminal(this.tab);
    pane.querySelector('.ch-findbtn').onclick = () => this.openFind();
    this.modeBtn = pane.querySelector('.ch-mode'); this.modeBtn.onclick = () => this.modeMenu();
    this.ctxEl = pane.querySelector('.ch-ctx'); this.compactBtn = pane.querySelector('.ch-compact');
    this.compactBtn.onclick = () => this.send('/compact');
    this.dockEl = pane.querySelector('.ch-dock'); this.pend = [];
    this.mode = !tab.agent && CH_KEEP.includes(S.settings.chat_mode) ? S.settings.chat_mode : 'default'; this.paintMode();
    this.turn = 0; this.turnFiles = new Map(); this.editPending = new Map();
    this.setupFind();
    if (!this.tab.resumeHistory) this.welcome();
  }
  welcome() {
    const a = this.tab.agent;
    this.list.append(el(`<div class="ch-hello"><div class="mark brand-mark"></div><h3>${a ? esc(a.name) : tr('Que veux-tu faire dans « {name} » ?', { name: esc(this.p?.name || '') })}</h3>
      <p>${a ? esc(a.role || '').slice(0, 200) : tr('Décris ta demande : l’IA lit le projet, modifie les fichiers et lance les commandes. Elle te demande la permission avant toute action sensible.')}</p>
      ${a ? '' : `<div class="ch-sugg">${CH_SUGG.map(([icon, label], i) => `<button data-i="${i}">${svg(icon)}<span>${tr(label)}</span></button>`).join('')}</div>`}</div>`));
    this.list.querySelectorAll('.brand-mark').forEach((m) => typeof paintMark === 'function' && paintMark(m));
    this.list.querySelectorAll('.ch-sugg button').forEach((b) => (b.onclick = () => {
      const [, , prompt, fillOnly] = CH_SUGG[+b.dataset.i];
      if (fillOnly) { this.ta.value = tr(prompt); this.grow(); this.focus(); this.ta.selectionStart = this.ta.selectionEnd = this.ta.value.length; }
      else this.send(tr(prompt));
    }));
  }
  focus() { this.ta.focus(); }
  grow() { const ta = this.ta; ta.style.height = 'auto'; const max = parseFloat(getComputedStyle(ta).maxHeight) || 240; ta.style.height = Math.min(ta.scrollHeight + 1, max) + 'px'; ta.style.overflowY = ta.scrollHeight > max ? 'auto' : 'hidden'; }
  nearBottom() { const s = this.scroll; return s.scrollHeight - s.scrollTop - s.clientHeight < 120; }
  stick(force) { if (force || this.wasNear) requestAnimationFrame(() => { this.scroll.scrollTop = this.scroll.scrollHeight; }); }
  add(node, force) { this.wasNear = this.nearBottom(); this.list.querySelector('.ch-hello')?.remove(); this.list.append(node); this.stick(force); return node; }
  setBusy(b) {
    const t = this.tab;
    if (b && !t.busy) t.busySince = Date.now();
    t.busy = b;
    this.typing.classList.toggle('hidden', !b);
    this.sendBtn.innerHTML = b && !this.ta.value.trim() ? svg('stopsq') : svg('send');
    this.sendBtn.dataset.tip = b && !this.ta.value.trim() ? tr('Arrêter') : tr('Envoyer');
    this.sendBtn.classList.toggle('stop', b && !this.ta.value.trim());
    renderTabs(); renderProjects();
  }

  /* ---------- saisie ---------- */
  onKey(e) {
    if (!this.slashBox.classList.contains('hidden')) {
      const items = [...this.slashBox.querySelectorAll('button')];
      let i = items.findIndex((b) => b.classList.contains('on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[i]?.classList.remove('on'); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[i]?.classList.add('on'); items[i]?.scrollIntoView({ block: 'nearest' }); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && items[i]) { e.preventDefault(); items[i].click(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.slashBox.classList.add('hidden'); return; }
    }
    if (this.pend.length && this.dockKey(e)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.submit(); return; }
    if (e.key === 'Escape' && this.tab.busy) { e.preventDefault(); e.stopPropagation(); this.stop(); }
  }
  updateSlash() {
    const v = this.ta.value;
    const m = /^\/([\w:.-]*)$/.exec(v);
    this.setBusy(this.tab.busy);
    if (!m || !this.slash.length) { this.slashBox.classList.add('hidden'); return; }
    const q = m[1].toLowerCase();
    const hits = this.slash.filter((c) => c.toLowerCase().includes(q)).slice(0, 12);
    if (!hits.length) { this.slashBox.classList.add('hidden'); return; }
    this.slashBox.innerHTML = hits.map((c, i) => `<button class="${i === 0 ? 'on' : ''}" data-c="${esc(c)}">/${esc(c)}</button>`).join('');
    this.slashBox.querySelectorAll('button').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); this.ta.value = '/' + b.dataset.c + ' '; this.slashBox.classList.add('hidden'); this.grow(); this.ta.focus(); }));
    this.slashBox.classList.remove('hidden');
  }
  async onPaste(e) {
    const items = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (!items.length) return;
    e.preventDefault(); e.stopPropagation();
    for (const it of items.slice(0, 5)) {
      const f = it.getAsFile(); if (!f || f.size > 8 * 1024 * 1024) { toast(tr('Image trop lourde (8 Mo maximum).'), 'err'); continue; }
      const buf = new Uint8Array(await f.arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      this.images.push({ media: f.type, data: btoa(bin) });
    }
    this.renderImgs();
  }
  renderImgs() {
    this.imgs.innerHTML = this.images.map((im, i) => `<span class="ch-thumb"><img src="data:${im.media};base64,${im.data}"><button data-i="${i}">${svg('x')}</button></span>`).join('');
    this.imgs.querySelectorAll('button').forEach((b) => (b.onclick = () => { this.images.splice(+b.dataset.i, 1); this.renderImgs(); }));
  }
  insert(text) {
    const ta = this.ta; const s = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + text + ta.value.slice(ta.selectionEnd ?? s);
    ta.selectionStart = ta.selectionEnd = s + text.length; this.grow(); ta.focus();
  }
  async submit() {
    const text = this.ta.value.trim(); const images = this.images;
    if (!text && !images.length) return;
    if (!this.tab.alive || !this.tab.id) { toast(tr('Cette session est terminée : relance-la pour continuer.'), 'info'); return; }
    this.ta.value = ''; this.images = []; this.renderImgs(); this.grow(); this.slashBox.classList.add('hidden');
    this.userBubble(text, images.map((i) => `data:${i.media};base64,${i.data}`));
    this.autoTitle(text);
    this.setBusy(true);
    this.turnFiles = new Map();
    // Si l'utilisateur a annulé des changements, l'IA doit le savoir pour ne pas raisonner sur des fichiers périmés.
    let sent = text;
    if (this.undoNote) { sent = this.undoNote + '\n\n' + text; this.undoNote = ''; }
    try { this.turn = await invoke('chat_send', { id: this.tab.id, text: sent, images }); }
    catch (e) { this.setBusy(false); this.note(tr('Message non envoyé : {err}', { err: e }), 'err'); }
  }
  send(text) { this.ta.value = text; return this.submit(); }
  autoTitle(text) {
    const t = this.tab;
    if (this.titled || t.agent || t.taskId || t.kind !== 'claude' || text.startsWith('/')) return;
    this.titled = true;
    const clean = text.replace(/\s+/g, ' ').trim();
    t.title = clean.length > 34 ? clean.slice(0, 33) + '…' : clean;
    renderTabs();
  }
  /** Fichiers déposés : les images sont jointes au message, les autres chemins insérés dans le texte. */
  async dropPaths(paths) {
    const imgs = paths.filter((p) => /\.(png|jpe?g|gif|webp)$/i.test(p));
    const rest = paths.filter((p) => !imgs.includes(p));
    for (const p of imgs.slice(0, 5)) {
      const url = await invoke('read_data_url', { path: p }).catch(() => '');
      const m = /^data:(image\/[\w+.-]+);base64,(.*)$/.exec(url);
      if (!m) { rest.push(p); continue; }
      if (m[2].length * 0.75 > 8 * 1024 * 1024) { toast(tr('Image trop lourde (8 Mo maximum).'), 'err'); continue; }
      this.images.push({ media: m[1].replace('image/jpg', 'image/jpeg'), data: m[2] });
    }
    this.renderImgs();
    if (rest.length) insertPaths(rest); else this.focus();
  }

  /* ---------- mode de travail ---------- */
  paintMode() {
    const m = CH_MODES[this.mode] || CH_MODES.default;
    this.modeBtn.innerHTML = `${svg(m[0])}<span>${tr(m[1])}</span>${svg('chev')}`;
    this.modeBtn.className = 'ch-mode m-' + this.mode;
    this.modeBtn.dataset.tip = tr(m[2]);
  }
  modeMenu() {
    showMenu(this.modeBtn, [{ label: tr('Mode de travail · retenu pour les prochaines sessions') },
      ...Object.entries(CH_MODES).map(([k, [icon, label, sub]]) => ({ icon, text: tr(label), sub: tr(sub), on: k === this.mode, run: () => this.chooseMode(k) }))]);
  }
  /** Choix de l'utilisateur : avertissement la première fois pour « Tout autoriser », puis mémorisé. */
  async chooseMode(k) {
    if (k === 'bypassPermissions' && !S.settings.chat_bypass_ok) {
      const ok = await confirmBox(tr('Tout autoriser ?'), tr('L’IA pourra modifier, créer ou supprimer des fichiers et lancer n’importe quelle commande sans te demander, jusqu’au bout de sa tâche. À réserver aux projets sauvegardés (Git ou sauvegarde Balise). Tu peux revenir à un mode plus prudent à tout moment.'), tr('Tout autoriser'), true);
      if (!ok) return false;
      S.settings.chat_bypass_ok = true;
    }
    if (CH_KEEP.includes(k)) S.settings.chat_mode = k;
    invoke('save_settings', { settings: S.settings }).catch(() => {});
    await this.setMode(k);
    return true;
  }
  async setMode(mode) {
    const prev = this.mode; this.mode = mode; this.paintMode();
    if (!this.tab.id || !this.tab.alive) { this.modeWanted = true; return; }
    try {
      await invoke('chat_control', { id: this.tab.id, msg: { type: 'control_request', request_id: 'mode-' + Date.now(), request: { subtype: 'set_permission_mode', mode } } });
    } catch (e) { this.mode = prev; this.paintMode(); toast(String(e), 'err'); }
  }

  /** Change de modèle sans quitter la conversation (control_request set_model de Claude Code). */
  async setModel(model) {
    if (!this.tab.id || !this.tab.alive) { toast(tr('La session n’est pas encore prête.'), 'err'); return; }
    try {
      await invoke('chat_control', { id: this.tab.id, msg: { type: 'control_request', request_id: 'model-' + Date.now(), request: { subtype: 'set_model', model } } });
      this.model = model; renderTermFoot(this.tab);
      toast(tr('Modèle : {m}', { m: prettyModel(model) }), 'ok');
    } catch (e) { toast(String(e?.message || e), 'err'); }
  }

  /* ---------- mémoire de la conversation ---------- */
  paintCtx() {
    if (this.ctx == null) return;
    const pct = Math.round(this.ctx);
    this.ctxEl.classList.remove('hidden');
    this.ctxEl.classList.toggle('warn', pct >= 60); this.ctxEl.classList.toggle('full', pct >= 85);
    const c = 2 * Math.PI * 8;
    this.ctxEl.querySelector('.v').style.strokeDasharray = `${(c * pct) / 100} ${c}`;
    this.ctxEl.querySelector('span').textContent = pct + ' %';
    this.ctxEl.dataset.tip = tr('Mémoire de la conversation utilisée : {pct} %. Au-delà, l’IA résume automatiquement les échanges les plus anciens.', { pct });
    this.compactBtn.classList.toggle('hidden', pct < 60);
  }

  /* ---------- récapitulatif des fichiers modifiés et annulation ---------- */
  trackEdits(content) {
    for (const b of content || []) {
      if (b.type !== 'tool_use' || !['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(b.name)) continue;
      const p = b.input?.file_path || b.input?.notebook_path;
      if (p) this.editPending.set(b.id, p);
    }
  }
  recap() {
    if (!this.turnFiles.size) return;
    const files = [...this.turnFiles.keys()];
    const turn = this.turn;
    this.turnFiles = new Map();
    this.list.querySelectorAll('.ch-recap .undo').forEach((b) => b.remove());
    const box = el(`<div class="ch-recap"><div class="rh">${svg('edit')}<b>${trn(files.length, '{n} fichier modifié', '{n} fichiers modifiés')}</b><span class="grow"></span>
      ${this.tab.id ? `<button class="btn soft sm undo">${svg('undo')}${tr('Annuler ces changements')}</button>` : ''}</div>
      <div class="rf">${files.map((f) => `<button class="chip" data-p="${esc(f)}" data-tip="${tr('Voir dans l’aperçu')}">${svg('file')}<span>${esc(chRel(f, this.p?.path))}</span></button>`).join('')}</div></div>`);
    box.querySelectorAll('.chip').forEach((b) => (b.onclick = () => {
      const p = b.dataset.p; const full = /^([a-z]:|[\\/])/i.test(p) ? p : (this.p?.path || '') + SEP + p;
      previewFile(full);
    }));
    const u = box.querySelector('.undo');
    if (u) u.onclick = async () => {
      const ok = await confirmBox(tr('Annuler ces changements ?'), tr('Les fichiers modifiés par l’IA pendant cette réponse retrouvent leur état d’avant. Les changements faits par des commandes (terminal) ne sont pas annulés.'), tr('Annuler les changements'), true);
      if (!ok) return;
      try {
        const r = await invoke('chat_undo', { id: this.tab.id, turn });
        u.remove();
        const back = (r.restored || []).map((f) => chRel(f, this.p?.path));
        box.classList.add('undone');
        box.querySelector('.rh b').textContent = trn(back.length, '{n} fichier restauré', '{n} fichiers restaurés');
        if (r.skipped?.length) this.note(tr('Non restaurés (trop lourds ou verrouillés) : {list}', { list: r.skipped.map((f) => chRel(f, this.p?.path)).join(', ') }), 'err');
        this.undoNote = tr('[Balise] Note : j’ai annulé tes dernières modifications. Ces fichiers sont revenus à leur état d’avant : {list}. Tiens-en compte.', { list: back.join(', ') });
        if (typeof renderExplorer === 'function' && S.ipanel === 'files') renderExplorer();
      } catch (e) { toast(String(e), 'err'); }
    };
    this.wasNear = this.nearBottom();
    this.aiBox().append(box);
    this.stick();
  }
  async stop() {
    if (!this.tab.id) return;
    this.stopping = true;
    this.clearAsks(tr('Annulé'));
    await invoke('chat_control', { id: this.tab.id, msg: { type: 'control_request', request_id: 'stop-' + Date.now(), request: { subtype: 'interrupt' } } }).catch(() => {});
  }

  /* ---------- affichage ---------- */
  userBubble(text, imgs = []) {
    this.add(el(`<div class="ch-msg mine"><div class="ch-bub">${imgs.map((s) => `<img class="ch-img" src="${esc(s)}">`).join('')}${text ? `<div class="ch-txt">${esc(text)}</div>` : ''}</div></div>`), true);
  }
  note(text, kind = '') { return this.add(el(`<div class="ch-note ${kind}">${kind === 'err' ? svg('alert') : svg('info')}<span>${esc(text)}</span></div>`)); }
  aiBox() {
    // Les blocs d'une même réponse s'enchaînent dans un seul conteneur, jusqu'au prochain message de l'utilisateur.
    const last = this.list.lastElementChild;
    if (last?.classList.contains('ch-msg') && last.classList.contains('bot')) return last.querySelector('.ch-body');
    const m = this.add(el(`<div class="ch-msg bot"><div class="ch-av">${svg('spark')}</div><div class="ch-body"></div></div>`));
    return m.querySelector('.ch-body');
  }
  textBlock() { const d = el('<div class="md ch-md"></div>'); this.wasNear = this.nearBottom(); this.aiBox().append(d); return d; }
  renderMd(b) {
    if (b.raf) { if (!b.done) return; cancelAnimationFrame(b.raf); }
    b.raf = requestAnimationFrame(() => {
      b.raf = 0; this.wasNear = this.nearBottom();
      b.el.innerHTML = mdSafe(chImgMd(b.text));
      chDecorateCode(b.el, b.done); chImages(b.el, this.p?.path);
      this.stick();
    });
  }
  toolCard(id, name, input) {
    let c = this.tools.get(id);
    if (!c) {
      c = { id, name, input: input || {}, el: el(`<details class="ch-tool run"><summary><span class="ti"></span><span class="tv"></span><span class="tt mono"></span><span class="ts"></span></summary><div class="tb"></div></details>`) };
      this.tools.set(id, c);
      this.wasNear = this.nearBottom();
      this.aiBox().append(c.el);
      this.stick();
    }
    if (input) c.input = input;
    this.paintTool(c);
    return c;
  }
  paintTool(c) {
    const h = chToolHead(c.name, c.input, this.p?.path);
    c.el.querySelector('.ti').innerHTML = svg(h.icon);
    c.el.querySelector('.tv').textContent = h.verb;
    c.el.querySelector('.tt').textContent = h.target;
    c.el.querySelector('.ts').innerHTML = c.done ? (c.err ? svg('x') : svg('check')) : '<i class="spin"></i>';
    c.el.classList.toggle('run', !c.done); c.el.classList.toggle('err', !!c.err);
    const body = chToolBody(c.name, c.input, c.done ? c.result : null, c.err);
    c.el.querySelector('.tb').innerHTML = body;
    chImages(c.el, this.p?.path);
    if (c.name === 'Read' && CH_IMG_EXT.test(c.input?.file_path || '') && !c.el.dataset.opened) { c.el.open = true; c.el.dataset.opened = '1'; }
    c.el.classList.toggle('empty', !body);
    if (c.name === 'TodoWrite' && !c.el.dataset.opened) { c.el.open = true; c.el.dataset.opened = '1'; }
  }

  /* ---------- événements de Claude Code ---------- */
  onEvent(ev) {
    switch (ev.type) {
      case 'system': return this.onSystem(ev);
      case 'stream_event': if (!ev.parent_tool_use_id) this.onStream(ev.event); return;
      case 'assistant': return this.onAssistant(ev);
      case 'user': return this.onUser(ev);
      case 'control_request': return this.onControl(ev);
      case 'control_cancel_request': return this.dropAsk((x) => x.reqId === ev.request_id, tr('Annulé'));
      case 'result': return this.onResult(ev);
      case 'rate_limit_event': {
        const r = ev.rate_limit_info || {};
        if (r.status && r.status !== 'allowed' && r.status !== 'allowed_warning') this.note(tr('Limite d’utilisation atteinte. Réessaie plus tard ({when}).', { when: r.resetsAt ? new Date(r.resetsAt * 1000).toLocaleTimeString(I18N.locale, { hour: 'numeric', minute: '2-digit' }) : '?' }), 'err');
        return;
      }
      case 'raw': if (ev.text) this.note(ev.text); return;
    }
  }
  onSystem(ev) {
    if (ev.subtype === 'init') {
      this.slash = ev.slash_commands || [];
      this.model = ev.model || this.model;
      this.apiKey = ev.apiKeySource && ev.apiKeySource !== 'none';
      if (ev.permissionMode && CH_MODES[ev.permissionMode] && ev.permissionMode !== this.mode) {
        // Mode choisi avant que la session ne soit prête : on l'applique maintenant.
        if (this.modeWanted) { this.modeWanted = false; this.setMode(this.mode); } else { this.mode = ev.permissionMode; this.paintMode(); }
      }
      if (ev.session_id) this.tab.sessionId = ev.session_id;
      renderTermFoot(this.tab);
    } else if (ev.subtype === 'api_retry') this.note(tr('Connexion difficile, nouvelle tentative…'));
    else if (ev.subtype === 'compact_boundary') this.add(el(`<div class="ch-sep"><span>${tr('Conversation résumée pour libérer de la place')}</span></div>`));
  }
  onStream(e) {
    if (e.type === 'message_start') {
      const id = e.message?.id || 'm' + Date.now();
      this.cur = { id, blocks: new Map() }; this.msgs.set(id, this.cur);
      if (e.message?.usage) this.usage = e.message.usage;
      return;
    }
    const m = this.cur; if (!m) return;
    if (e.type === 'content_block_start') {
      const cb = e.content_block || {};
      if (cb.type === 'text') { const b = { type: 'text', text: cb.text || '' }; b.el = this.textBlock(); m.blocks.set(e.index, b); if (b.text) this.renderMd(b); }
      else if (cb.type === 'thinking') { const b = { type: 'thinking', text: '' }; b.el = el(`<details class="ch-think"><summary>${svg('spark')}<span>${tr('Réflexion…')}</span></summary><div class="md"></div></details>`); this.aiBox().append(b.el); m.blocks.set(e.index, b); }
      else if (cb.type === 'tool_use') { m.blocks.set(e.index, { type: 'tool', id: cb.id, json: '' }); this.toolCard(cb.id, cb.name, null); }
    } else if (e.type === 'content_block_delta') {
      const b = m.blocks.get(e.index); const d = e.delta || {}; if (!b) return;
      if (d.type === 'text_delta') { b.text += d.text || ''; this.renderMd(b); }
      else if (d.type === 'thinking_delta') { b.text += d.thinking || ''; b.el.querySelector('.md').textContent = b.text; }
      else if (d.type === 'input_json_delta') b.json += d.partial_json || '';
    } else if (e.type === 'content_block_stop') {
      const b = m.blocks.get(e.index); if (!b) return;
      if (b.type === 'thinking') { b.el.querySelector('summary span').textContent = tr('Réflexion'); if (!b.text.trim()) b.el.remove(); }
      if (b.type === 'text') { b.done = true; this.renderMd(b); }
      if (b.type === 'tool') { try { const c = this.tools.get(b.id); if (c && b.json) { c.input = JSON.parse(b.json); this.paintTool(c); } } catch {} }
    } else if (e.type === 'message_delta' && e.usage) this.usage = { ...this.usage, ...e.usage };
  }
  onAssistant(ev) {
    const msg = ev.message || {};
    this.trackEdits(msg.content);
    if (ev.parent_tool_use_id) { // sous-agent : ses actions s'affichent dans la carte de la tâche confiée
      const parent = this.tools.get(ev.parent_tool_use_id);
      const uses = (msg.content || []).filter((b) => b.type === 'tool_use');
      if (parent && uses.length) { parent.sub = (parent.sub || 0) + uses.length; const h = chToolHead(uses[uses.length - 1].name, uses[uses.length - 1].input, this.p?.path); parent.el.querySelector('.tt').textContent = `${h.verb} ${h.target}`.trim(); }
      return;
    }
    if (msg.usage) this.usage = msg.usage;
    const streamed = this.msgs.has(msg.id);
    for (const b of msg.content || []) {
      if (b.type === 'tool_use') this.toolCard(b.id, b.name, b.input);
      else if (!streamed && b.type === 'text' && b.text) { const d = this.textBlock(); d.innerHTML = mdSafe(chImgMd(b.text)); chDecorateCode(d, true); chImages(d, this.p?.path); }
    }
  }
  onUser(ev) {
    const c = ev.message?.content;
    if (!Array.isArray(c)) return;
    for (const b of c) {
      if (b.type !== 'tool_result') continue;
      const edited = this.editPending.get(b.tool_use_id);
      if (edited) { this.editPending.delete(b.tool_use_id); if (!b.is_error && !this.replaying) this.turnFiles.set(edited, true); }
      const card = this.tools.get(b.tool_use_id);
      if (card) { card.done = true; card.err = !!b.is_error; card.result = b.content; this.paintTool(card); }
      this.dropAsk((x) => x.toolId === b.tool_use_id);
    }
    if (this.tab.taskId && c.some((b) => b.type === 'tool_result')) clearTimeout(this.taskT), (this.taskT = setTimeout(() => reloadTasks().then(refreshTaskViews), 800));
  }
  onResult(ev) {
    this.gotResult = true;
    this.setBusy(false);
    if (typeof ev.total_cost_usd === 'number') this.cost = ev.total_cost_usd;
    const mu = ev.modelUsage && Object.values(ev.modelUsage)[0];
    if (this.usage && mu?.contextWindow) {
      const u = this.usage; const used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
      this.ctx = Math.min(100, (used / mu.contextWindow) * 100);
    }
    if (this.stopping) { this.stopping = false; this.note(tr('Réponse arrêtée.')); }
    else if (ev.is_error) {
      const txt = String(ev.result || (ev.errors || []).join('\n') || tr('Erreur inconnue'));
      const login = /log ?in|login|authenticat|api key/i.test(txt);
      const n = this.note(login ? tr('Claude Code n’est pas connecté. Ouvre la session dans un terminal et suis les instructions de connexion.') : txt, 'err');
      if (login) { const b = el(`<button class="btn soft sm">${ico('term')}${tr('Ouvrir dans un terminal')}</button>`); b.onclick = () => chatToTerminal(this.tab); n.append(b); }
    } else if (ev.subtype && ev.subtype !== 'success') this.note(ev.subtype === 'error_max_turns' ? tr('Arrêt : nombre maximal d’étapes atteint.') : tr('Réponse interrompue.'));
    renderTermFoot(this.tab);
    this.paintCtx();
    this.recap();
    // Notification si la réponse a pris du temps et que l'onglet n'est pas sous les yeux.
    const t = this.tab;
    const long = Date.now() - (t.busySince || Date.now()) > 12000;
    const hidden = !document.hasFocus() || currentTab() !== t || S.view !== 'work';
    if (long && hidden && S.settings.notify !== false) {
      const p = ctxOf(t.projectId);
      const msg = t.agent ? tr('{ai} a terminé dans « {name} »', { ai: t.agent.name, name: p?.name }) : tr('Tâche terminée dans « {name} »', { name: p?.name });
      toast(msg, 'ok', () => { selectProject(t.projectId); setView('work'); S.activeTab[t.projectId] = t; renderTabs(); showCurrent(); });
      osNotify({ kind: 'done', title: t.agent ? tr('{ai} a terminé', { ai: t.agent.name }) : tr('Tâche terminée'), excerpt: [...this.list.querySelectorAll('.ch-md')].pop()?.innerText || '', tab: t });
      if (!document.hasFocus()) WIN.requestUserAttention(2).catch(() => {});
    }
    if (t.taskId) reloadTasks().then(refreshTaskViews);
  }
  onExit({ code, stderr }) {
    const t = this.tab; t.alive = false; this.setBusy(false);
    this.clearAsks(tr('Annulé'));
    const err = String(stderr || '').trim();
    if (!this.gotResult && err) this.note(err.split('\n').slice(-6).join('\n'), 'err');
    const n = this.add(el(`<div class="ch-end"><span>${code ? tr('Session terminée (code {code}).', { code }) : tr('Session terminée.')}</span></div>`));
    if (t.sessionId) {
      const b = el(`<button class="btn soft sm">${ico('reload')}${tr('Reprendre la conversation')}</button>`);
      b.onclick = () => { closeTab(t, true); openTab('resume', { resume: t.sessionId, title: t.title }); };
      n.append(b);
    }
    this.ta.placeholder = tr('Session terminée');
    renderTabs(); renderProjects(); renderTermFoot(t);
  }

  /* ---------- recherche dans la conversation ---------- */
  setupFind() {
    const bar = this.pane.querySelector('.ch-find'); const inp = bar.querySelector('input');
    this.findBar = bar; this.findInp = inp; this.hits = []; this.hitAt = -1;
    inp.addEventListener('input', () => this.runFind());
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.stepFind(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeFind(); }
    });
    bar.querySelectorAll('button').forEach((b) => (b.onclick = () => (+b.dataset.d ? this.stepFind(+b.dataset.d) : this.closeFind())));
  }
  openFind() {
    this.findBar.classList.remove('hidden');
    const sel = String(getSelection() || '').trim();
    if (sel && sel.length < 80 && !sel.includes('\n')) this.findInp.value = sel;
    this.findInp.focus(); this.findInp.select(); this.runFind();
  }
  closeFind() { this.findBar.classList.add('hidden'); this.hits = []; this.paintFind(); this.focus(); }
  runFind() {
    const q = this.findInp.value.trim().toLocaleLowerCase();
    this.hits = [];
    if (q.length >= 1) {
      const w = document.createTreeWalker(this.list, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.parentElement?.closest('details:not([open]) > :not(summary)') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      for (let n; (n = w.nextNode()) && this.hits.length < 500;) {
        const t = n.data.toLocaleLowerCase(); let i = 0;
        while ((i = t.indexOf(q, i)) !== -1 && this.hits.length < 500) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + q.length); this.hits.push(r); i += q.length; }
      }
    }
    this.hitAt = this.hits.length ? this.hits.length - 1 : -1; // on part de la fin : le plus récent d'abord
    this.paintFind(true);
  }
  stepFind(d) { if (!this.hits.length) return; this.hitAt = (this.hitAt + d + this.hits.length) % this.hits.length; this.paintFind(true); }
  paintFind(scroll) {
    const n = this.findBar.querySelector('.n');
    n.textContent = this.findInp.value.trim() ? (this.hits.length ? `${this.hitAt + 1} / ${this.hits.length}` : tr('Aucun résultat')) : '';
    if (!window.CSS?.highlights) return;
    CSS.highlights.set('ch-find', new Highlight(...this.hits));
    CSS.highlights.set('ch-find-cur', new Highlight(...(this.hits[this.hitAt] ? [this.hits[this.hitAt]] : [])));
    const cur = this.hits[this.hitAt];
    if (scroll && cur) {
      const r = cur.getBoundingClientRect(), box = this.scroll.getBoundingClientRect();
      if (r.top < box.top + 60 || r.bottom > box.bottom - 20) this.scroll.scrollTop += r.top - box.top - box.height / 3;
    }
  }

  /* ---------- permissions et questions ---------- */
  reply(reqId, response) {
    return invoke('chat_control', { id: this.tab.id, msg: { type: 'control_response', response: { subtype: 'success', request_id: reqId, response } } }).catch((e) => toast(String(e), 'err'));
  }
  onControl(ev) {
    const r = ev.request || {};
    if (r.subtype !== 'can_use_tool') return;
    const input = r.input || {};
    const toolId = r.tool_use_id || 'perm-' + ev.request_id;
    const card = this.toolCard(toolId, r.tool_name, input);
    const base = { reqId: ev.request_id, toolId, card };
    if (r.tool_name === 'AskUserQuestion') return this.askQuestion(base, input);
    if (r.tool_name === 'ExitPlanMode') return this.askPlan(base, input);
    const h = chToolHead(r.tool_name, input, this.p?.path);
    const detail = r.tool_name === 'Bash' ? String(input.command || '') : h.target;
    const sugg = Array.isArray(r.permission_suggestions) && r.permission_suggestions.length ? r.permission_suggestions : null;
    const mod = IS_MAC ? '⌘' : 'Ctrl';
    const desc = r.tool_name === 'Bash' && input.description ? String(input.description) : '';
    const box = el(`<div class="ch-perm"><div class="pq">${svg('shield')}<span>${tr('L’IA demande ton accord')} · <b>${esc(h.verb)}</b>${desc ? `<span class="dsc"> — ${esc(desc)}</span>` : ''}</span><span class="cnt"></span></div>
      ${detail ? `<pre class="pd">${esc(detail)}</pre>` : ''}
      <div class="pa"><button class="btn pri sm" data-a="yes">${tr('Autoriser')}<kbd>↵</kbd></button>${sugg ? `<button class="btn soft sm" data-a="always">${tr('Toujours pour cette session')}<kbd>${mod}+↵</kbd></button>` : ''}<button class="btn soft sm" data-a="no">${tr('Refuser')}<kbd>${tr('Échap')}</kbd></button>
        <span class="grow"></span>${this.mode !== 'bypassPermissions' ? `<button class="btn ghost sm" data-a="all" data-tip="${tr('Plus aucune demande dans cette session : l’IA va jusqu’au bout de sa tâche.')}">${ico('bolt')}${tr('Tout autoriser')}</button>` : ''}</div>
      <div class="ph">${tr('Pour refuser en expliquant quoi faire à la place, écris-le dans la zone de saisie puis appuie sur Échap.')}</div></div>`);
    const item = { ...base, kind: 'perm', box };
    item.yes = async (always = false) => {
      this.doneAsk(item, 'check', always ? tr('Autorisé pour cette session') : tr('Autorisé'));
      await this.reply(item.reqId, { behavior: 'allow', updatedInput: input, ...(always && sugg ? { updatedPermissions: sugg } : {}) });
    };
    item.always = () => item.yes(true);
    item.no = async () => {
      const why = this.takeText();
      this.doneAsk(item, 'x', tr('Refusé'));
      await this.reply(item.reqId, { behavior: 'deny', message: why || tr('L’utilisateur a refusé cette action.') });
    };
    box.querySelector('[data-a=yes]').onclick = () => item.yes();
    box.querySelector('[data-a=always]')?.addEventListener('click', () => item.always());
    box.querySelector('[data-a=no]').onclick = () => item.no();
    box.querySelector('[data-a=all]')?.addEventListener('click', async () => {
      if (!(await this.chooseMode('bypassPermissions'))) return;
      for (const x of this.pend.filter((y) => y.kind === 'perm')) x.yes();
    });
    this.pushAsk(item);
  }
  /* ---------- demandes en attente : affichées au-dessus de la zone de saisie, une à la fois ---------- */
  pushAsk(item) {
    item.wait = el(`<div class="ch-wait">${svg('clock')}<span>${tr('En attente de ta réponse, juste au-dessus de la zone de saisie')}</span></div>`);
    item.card?.el.after(item.wait);
    this.pend.push(item);
    this.paintDock();
    this.bell();
    const a = document.activeElement;
    if (this.pane.offsetParent && (!a || a === document.body || a === this.ta)) this.ta.focus();
  }
  doneAsk(item, icon, text) {
    if (item.wait) { item.wait.className = 'ch-wait dim'; item.wait.innerHTML = `${svg(icon)}<span>${esc(text)}</span>`; }
    this.pend = this.pend.filter((x) => x !== item);
    this.paintDock();
  }
  dropAsk(match, text) {
    for (const x of this.pend.filter(match)) { if (text) this.doneAsk(x, 'x', text); else { x.wait?.remove(); this.pend = this.pend.filter((y) => y !== x); } }
    this.paintDock();
  }
  clearAsks(text) { this.dropAsk(() => true, text); }
  paintDock() {
    const cur = this.pend[0];
    this.dockEl.classList.toggle('hidden', !cur);
    if (!cur) { this.dockEl.replaceChildren(); return; }
    if (this.dockEl.firstChild !== cur.box) this.dockEl.replaceChildren(cur.box);
    const cnt = cur.box.querySelector('.cnt');
    if (cnt) cnt.textContent = this.pend.length > 1 ? tr('{i} sur {n}', { i: 1, n: this.pend.length }) : '';
  }
  /** Texte tapé dans la zone de saisie, transmis avec un refus (puis effacé). */
  takeText() {
    const t = this.ta.value.trim();
    if (t) { this.ta.value = ''; this.grow(); this.setBusy(this.tab.busy); }
    return t;
  }
  /** Raccourcis de la demande affichée : Entrée = oui, Ctrl/⌘+Entrée = toujours, Échap = non, 1-9 = choix. */
  dockKey(e) {
    const cur = this.pend[0];
    if (!cur || e.isComposing) return false;
    const empty = !this.ta.value.trim();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cur.no(); return true; }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); (cur.always || cur.yes)(); return true; }
      if (empty) { e.preventDefault(); cur.yes(); return true; }
      if (cur.answerText) { e.preventDefault(); cur.answerText(this.takeText()); return true; }
      return false;
    }
    if (cur.pick && empty && /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); cur.pick(+e.key - 1); return true; }
    return false;
  }
  bell() {
    const t = this.tab;
    if (!document.hasFocus() || currentTab() !== t || S.view !== 'work') {
      const p = ctxOf(t.projectId);
      const msg = tr('L’IA attend ta réponse dans « {name} »', { name: p?.name || '' });
      toast(msg, 'info', () => { selectProject(t.projectId); setView('work'); S.activeTab[t.projectId] = t; renderTabs(); showCurrent(); });
      osNotify({ kind: 'wait', title: tr('L’IA attend ta réponse'), excerpt: this.pend[0]?.summary || this.dockEl?.querySelector('.ph, .pd, .dsc')?.innerText || '', tab: t });
      if (!document.hasFocus()) WIN.requestUserAttention(2).catch(() => {});
    }
  }
  askQuestion(base, input) {
    const qs = input.questions || [];
    const box = el(`<div class="ch-ask"><div class="pq">${svg('info')}<span>${tr('L’IA te pose une question')}</span><span class="cnt"></span></div>${qs.map((q, qi) => `<div class="aq" data-q="${qi}"><b>${esc(q.question || '')}</b>
      <div class="ao">${(q.options || []).map((o, oi) => `<button class="opt" data-o="${oi}"><span>${qs.length === 1 && oi < 9 ? `<kbd>${oi + 1}</kbd>` : ''}${esc(o.label)}</span>${o.description ? `<small>${esc(o.description)}</small>` : ''}</button>`).join('')}</div>
      <input class="inp sm" placeholder="${tr('Autre réponse…')}"></div>`).join('')}
      <div class="pa"><button class="btn pri sm" data-a="send">${tr('Répondre')}<kbd>↵</kbd></button><button class="btn soft sm" data-a="skip">${tr('Ignorer')}<kbd>${tr('Échap')}</kbd></button></div></div>`);
    const item = { ...base, kind: 'ask', box };
    const collect = (extra) => {
      const answers = {};
      box.querySelectorAll('.aq').forEach((aq, i) => {
        const q = qs[+aq.dataset.q];
        const picked = [...aq.querySelectorAll('.opt.on')].map((b) => q.options[+b.dataset.o].label);
        const other = (i === 0 && extra) || aq.querySelector('input').value.trim();
        if (other) picked.push(other);
        if (picked.length) answers[q.question] = picked.join(', ');
      });
      return answers;
    };
    const send = async (extra) => {
      const answers = collect(extra);
      if (!Object.keys(answers).length) { box.querySelector('.ao')?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], 180); return; }
      this.doneAsk(item, 'check', Object.values(answers).join(' · '));
      await this.reply(item.reqId, { behavior: 'allow', updatedInput: { ...input, answers } });
    };
    item.yes = () => send();
    item.answerText = (txt) => send(txt);
    item.no = async () => {
      this.doneAsk(item, 'x', tr('Question ignorée'));
      await this.reply(item.reqId, { behavior: 'deny', message: tr('L’utilisateur préfère ne pas répondre ; continue avec ton meilleur choix.') });
    };
    // Une seule question à choix unique : le chiffre répond directement.
    item.pick = (i) => {
      const aq = box.querySelector('.aq'); const b = aq?.querySelectorAll('.opt')[i];
      if (!b) return;
      b.click();
      if (qs.length === 1 && !qs[0].multiSelect) send();
    };
    box.querySelectorAll('.aq').forEach((aq) => {
      const q = qs[+aq.dataset.q];
      aq.querySelectorAll('.opt').forEach((b) => (b.onclick = () => {
        if (!q.multiSelect) aq.querySelectorAll('.opt').forEach((x) => x !== b && x.classList.remove('on'));
        b.classList.toggle('on');
      }));
      aq.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); item.no(); } });
    });
    box.querySelector('[data-a=send]').onclick = () => send();
    box.querySelector('[data-a=skip]').onclick = () => item.no();
    this.pushAsk(item);
  }
  askPlan(base, input) {
    const box = el(`<div class="ch-plan"><div class="pq">${svg('board')}<span>${tr('L’IA propose un plan')}</span><span class="cnt"></span></div><div class="md">${mdSafe(input.plan || '')}</div>
      <div class="pa"><button class="btn pri sm" data-a="ok">${tr('Approuver le plan')}<kbd>↵</kbd></button><button class="btn soft sm" data-a="no">${tr('Continuer à planifier')}<kbd>${tr('Échap')}</kbd></button></div>
      <div class="ph">${tr('Pour demander des changements, écris-les dans la zone de saisie puis appuie sur Échap.')}</div></div>`);
    base.card.el.querySelector('.tb').innerHTML = `<div class="md">${mdSafe(input.plan || '')}</div>`;
    const item = { ...base, kind: 'plan', box };
    item.yes = async () => {
      this.doneAsk(item, 'check', tr('Plan approuvé'));
      await this.reply(item.reqId, { behavior: 'allow', updatedInput: input });
      // Après le plan, on reprend le mode de travail habituel de l'utilisateur.
      const next = CH_KEEP.includes(S.settings.chat_mode) ? S.settings.chat_mode : 'default';
      if (next !== 'default') this.setMode(next); else if (this.mode === 'plan') { this.mode = 'default'; this.paintMode(); }
    };
    item.no = async () => {
      const why = this.takeText();
      this.doneAsk(item, 'edit', tr('Plan à revoir'));
      await this.reply(item.reqId, { behavior: 'deny', message: why || tr('L’utilisateur veut affiner le plan avant de commencer.') });
    };
    box.querySelector('[data-a=ok]').onclick = () => item.yes();
    box.querySelector('[data-a=no]').onclick = () => item.no();
    this.pushAsk(item);
  }

  /* ---------- reprise : conversation existante ---------- */
  async loadHistory(sid) {
    this.historyLoaded = true; this.replaying = true;
    const rows = await invoke('chat_history', { path: this.p?.path || '', id: sid }).catch(() => []);
    if (!rows.length) { this.welcome(); return; }
    const mark = el(`<div class="ch-sep"><span>${tr('Conversation reprise')}</span></div>`);
    const holder = this.list; const keep = [...holder.childNodes];
    holder.innerHTML = '';
    for (const r of rows) {
      const c = r.message?.content;
      if (r.type === 'user') {
        if (typeof c === 'string') { const u = chStripNote(c); if (!u.startsWith('<') && u.trim()) this.userBubble(u); continue; }
        if (Array.isArray(c)) {
          const txt = chStripNote(c.filter((b) => b.type === 'text' && !String(b.text).startsWith('<')).map((b) => b.text).join('\n')).trim();
          if (txt) this.userBubble(txt);
          this.onUser({ message: { content: c } });
        }
      } else if (r.type === 'assistant' && Array.isArray(c)) {
        this.trackEdits(c);
        for (const b of c) {
          if (b.type === 'text' && b.text) { const d = this.textBlock(); d.innerHTML = mdSafe(chImgMd(b.text)); chDecorateCode(d, true); chImages(d, this.p?.path); }
          else if (b.type === 'tool_use') { const card = this.toolCard(b.id, b.name, b.input); card.done = true; this.paintTool(card); }
        }
      }
    }
    holder.append(mark, ...keep);
    this.replaying = false; this.editPending.clear();
    this.stick(true);
  }
}

/* ---------- images dans la conversation ---------- */
const CH_IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
/** Les images Markdown pointant vers un fichier local (C:\…, chemin relatif…) sont marquées « #bimg= » :
 *  le filtre de sécurité retirerait sinon les chemins Windows, et la page ne peut pas lire le disque directement. */
function chImgMd(text) {
  return String(text || '').split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part.replace(/!\[([^\]\n]*)\]\(\s*<?([^)\n]+?)>?(?:\s+"[^"\n]*")?\s*\)/g, (m, alt, url) => {
    if (/^(https?:|data:|#)/i.test(url)) return m;
    return `![${alt}](#bimg=${encodeURIComponent(url.trim())})`;
  }))).join('');
}
const chImgCache = new Map();
function chImgPath(raw, base) {
  let p = decodeURIComponent(raw).replace(/^file:\/+/i, '');
  if (!/^([a-z]:[\\/]|[\\/]|~)/i.test(p) && base) p = base.replace(/[\\/]+$/, '') + SEP + p.replace(/^\.[\\/]/, '');
  return SEP === '\\' ? p.replace(/\//g, '\\') : p;
}
/** Charge les images locales (#bimg=) d'un bloc ; un clic les ouvre dans l'aperçu. */
function chImages(root, base) {
  root.querySelectorAll('img[src^="#bimg="]').forEach((img) => {
    const path = chImgPath(img.getAttribute('src').slice(6), base);
    img.removeAttribute('src');
    img.classList.add('ch-pic'); img.dataset.tip = tr('Ouvrir dans l’aperçu');
    img.onclick = () => previewFile(path);
    const done = (url) => { if (url) img.src = url; else img.replaceWith(el(`<span class="ch-pic-miss">${svg('img')}${esc(chRel(path, base))}</span>`)); };
    if (chImgCache.has(path)) return done(chImgCache.get(path));
    invoke('read_data_url', { path }).then((u) => { if (chImgCache.size > 60) chImgCache.clear(); chImgCache.set(path, u); done(u); }, () => done(''));
  });
  // Images en ligne : bloquées par la politique de sécurité de Balise (rien n'est chargé sans ton accord) → simple lien.
  root.querySelectorAll('img[src^="http"]').forEach((img) => {
    const a = el(`<a class="ch-pic-miss" href="${esc(img.src)}">${svg('globe')}${esc(img.alt || img.src)}</a>`);
    a.onclick = (e) => { e.preventDefault(); invoke('open_path', { target: img.src, reveal: false }).catch(() => {}); };
    img.replaceWith(a);
  });
}

/* ---------- blocs de code : couleurs, bouton Copier, schémas Mermaid ---------- */
const CH_KW = 'const let var function return if else for while do switch case break continue new class extends implements import from export default async await try catch finally throw throws typeof instanceof in of this super null undefined true false def lambda pass yield with as elif except raise global nonlocal None True False self fn pub mut impl struct enum trait use mod match loop where crate type interface package func go defer chan range public private protected static void int string bool float double char long final echo then fi done esac local readonly select insert update delete into values create table and or not order by group limit join on set begin end';
const CH_HASH = /^(py|python|sh|bash|shell|zsh|ps1|powershell|pwsh|yaml|yml|toml|rb|ruby|r|conf|ini|dockerfile|make|makefile|perl|pl|nginx)$/;
const chHlCache = {};
function chHlRe(lang) {
  const hash = CH_HASH.test(lang);
  const key = (hash ? 'h' : 'c') + (lang === 'sql' ? 'i' : '');
  if (chHlCache[key]) return chHlCache[key];
  const com = hash ? String.raw`#[^\n]*` : String.raw`\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*`;
  const re = new RegExp(String.raw`(${com}${lang === 'sql' ? String.raw`|--[^\n]*` : ''})|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + '`' + String.raw`(?:[^` + '`' + String.raw`\\]|\\.)*` + '`' + String.raw`)|\b(\d+(?:\.\d+)?)\b|\b(${CH_KW.split(' ').join('|')})\b|\b([A-Za-z_]\w*)(?=\s*\()`, 'g' + (lang === 'sql' ? 'i' : ''));
  return (chHlCache[key] = re);
}
function chHighlight(code, lang) {
  const src = code.textContent;
  if (src.length > 30000) return;
  const re = chHlRe(lang); re.lastIndex = 0;
  let out = '', last = 0;
  for (const m of src.matchAll(re)) {
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : m[4] ? 'k' : 'f';
    out += esc(src.slice(last, m.index)) + `<span class="hl-${cls}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  code.innerHTML = out + esc(src.slice(last));
}
let chMmdSeq = 0;
async function chMermaid(pre, src) {
  try {
    const { svg: out } = await mermaid.render('chmmd' + ++chMmdSeq, src);
    const box = el(`<div class="ch-mmd"><div class="in"></div><button class="btn soft sm">${svg('expand')}${tr('Ouvrir dans l’aperçu')}</button></div>`);
    box.querySelector('.in').innerHTML = svgSafe(out);
    box.querySelector('button').onclick = () => { if (S.ipanel !== 'preview') showIPanel('preview'); renderPreview({ kind: 'mermaid', title: tr('Schéma'), content: src, transient: true }); };
    if (pre.isConnected) pre.replaceWith(box);
  } catch { document.getElementById('dchmmd' + chMmdSeq)?.remove(); }
}
/** `final` : le bloc est complet (les schémas ne sont dessinés qu'à ce moment-là). */
function chDecorateCode(root, final = false) {
  root.querySelectorAll('pre').forEach((pre) => {
    const code = pre.querySelector('code');
    const lang = (/language-([\w+#-]+)/.exec(code?.className || '') || [])[1]?.toLowerCase() || '';
    if (lang === 'mermaid' && code) { if (final) chMermaid(pre, code.textContent); return; }
    if (code && lang && !['text', 'txt', 'plaintext', 'console', 'output', 'log'].includes(lang)) chHighlight(code, lang);
    if (lang) pre.dataset.lang = lang;
    if (pre.querySelector('.cp')) return;
    const b = document.createElement('button'); b.className = 'cp'; b.innerHTML = svg('copy'); b.dataset.tip = tr('Copier');
    b.onclick = () => { navigator.clipboard.writeText(code?.innerText || pre.innerText); b.innerHTML = svg('check'); setTimeout(() => (b.innerHTML = svg('copy')), 1200); };
    pre.append(b);
  });
  root.querySelectorAll('a[href]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); invoke('open_path', { target: a.href, reveal: false }).catch(() => {}); }; });
}

/** Ouvre une session IA en vue chat (appelée par openTab). */
async function openChatTab(p, kind, opts, agent, provider, title) {
  // « Dernière conversation » : on retrouve son identifiant pour pouvoir afficher l'historique.
  if (kind === 'continue') {
    const last = (await invoke('list_sessions', { path: p.path }).catch(() => []))[0];
    if (last) { kind = 'resume'; opts = { ...opts, resume: last.id }; title = last.title ? last.title.slice(0, 40) : title; }
  }
  const tab = { id: null, projectId: p.id, kind, title, taskId: opts.taskId || null, sessionId: opts.resume || null, pane: null, alive: true, busy: false, busySince: 0, started: Date.now(), agent, provider, isChat: true, resumeHistory: kind === 'resume' || kind === 'continue' };
  const view = new ChatView(tab, p);
  tab.chat = view; tab.pane = view.pane;
  $('#terms').append(view.pane);
  S.tabs.push(tab); S.activeTab[p.id] = tab;
  renderTabs(); showCurrent(); renderTermFoot(tab);
  if (opts.resume) await view.loadHistory(opts.resume);
  let r;
  try {
    r = await invoke('chat_spawn', { req: { project_id: p.id, kind, resume: opts.resume || null, cols: 120, rows: 40, agent_id: agent?.id || null, provider_id: opts.providerId || null, task_id: opts.taskId || null, mode: agent ? null : view.mode } });
  } catch (e) {
    if (String(e) === 'chat-unsupported') { closeTab(tab, true); return openTab(kind, { ...opts, view: 'terminal' }); }
    const prov = tab.provider || activeProvider(); const cmd = toolOf(prov);
    const st = cmd ? await invoke('tool_status', { cmd }).catch(() => null) : null;
    if (st && !st.found) { view.note(tr('L’outil « {tool} » n’est pas installé sur cet ordinateur.', { tool: AI_TOOLS[toolKey(cmd)]?.name || cmd }), 'err'); ensureTool(prov, st); }
    else view.note(tr('Impossible de démarrer : {err}', { err: e }), 'err');
    tab.alive = false; renderTabs();
    return;
  }
  tab.id = r.id; view.turn = r.turn || 0;
  (S.chatPending[r.id] || []).forEach((ev) => view.onEvent(ev)); delete S.chatPending[r.id];
  if (r.first) { view.userBubble(r.first.length > 600 ? r.first.slice(0, 600) + '…' : r.first); view.setBusy(true); }
  renderProjects();
  view.focus();
}

function onChatEvent({ id, ev }) {
  const t = S.tabs.find((x) => x.id === id);
  if (!t) { (S.chatPending[id] ||= []).push(ev); return; }
  t.chat.onEvent(ev);
}
function onChatExit(p) {
  const t = S.tabs.find((x) => x.id === p.id); if (!t?.chat) return;
  t.chat.onExit(p);
}

/** Ouvre la même conversation dans un terminal (commandes propres au terminal, connexion…). */
async function chatToTerminal(t) {
  const sid = t.sessionId;
  await closeTab(t, true);
  if (sid) openTab('resume', { resume: sid, title: t.title, view: 'terminal' });
  else openTab('claude', { view: 'terminal', agentId: t.agent?.id, providerId: t.provider?.id });
}

document.addEventListener('keydown', (e) => {
  if (!modKey(e) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f') return;
  const t = S.view === 'work' && currentTab();
  if (!t?.chat) return;
  e.preventDefault(); e.stopPropagation();
  t.chat.openFind();
}, true);

/* Raccourcis des demandes de l'IA (Entrée, Échap, Ctrl/⌘+Entrée, 1-9), même quand le curseur n'est pas dans la zone de saisie. */
document.addEventListener('keydown', (e) => {
  const v = currentTab()?.chat;
  if (!v || !v.pend.length || S.view !== 'work' || !v.pane.offsetParent) return;
  if ($('#menu').classList.contains('show') || $('#layer').children.length) return;
  const t = e.target;
  if (t === v.ta || (t instanceof Element && t.closest('input, textarea, select, [contenteditable]'))) return;
  v.dockKey(e);
});

/* Clic droit dans la conversation : copier la sélection ou le message entier. */
document.addEventListener('contextmenu', (e) => {
  const sc = e.target instanceof Element && e.target.closest('.ch-scroll');
  if (!sc || e.target.closest('a, button')) return;
  e.preventDefault();
  const sel = String(getSelection() || '');
  const msg = e.target.closest('.ch-msg');
  const msgText = msg && (msg.querySelector('.ch-md, .ch-txt')?.innerText || msg.innerText || '').trim();
  const copy = (t) => { navigator.clipboard.writeText(t); toast(tr('Copié'), 'ok'); };
  showMenu({ x: e.clientX, y: e.clientY }, [
    sel.trim() && { icon: 'copy', text: tr('Copier'), k: IS_MAC ? '⌘C' : 'Ctrl+C', run: () => copy(sel) },
    msgText && { icon: 'copy', text: tr('Copier tout le message'), run: () => copy(msgText) },
    { icon: 'check', text: tr('Tout sélectionner'), run: () => { const r = document.createRange(); r.selectNodeContents(sc.querySelector('.ch-list') || sc); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); } },
  ]);
});
