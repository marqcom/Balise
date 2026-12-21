/* Balise — pages Connexions, Agents et Outils (chargé avant app.js, utilisé après le démarrage). */
'use strict';

/** Nom du système d'exploitation, pour les rares textes qui doivent le citer. */

/* ============================================================ compte et connexion active */
// label, sub et modelPh sont des clés de traduction : les passer à tr() à l'affichage.
const PROVIDER_KINDS = {
  claude: { label: 'Abonnement Claude', sub: 'Pro, Max, Team ou Enterprise : connexion par ton compte', color: '#D97757', mono: 'C' },
  anthropic: { label: 'Clé API Anthropic', sub: 'Facturation à l’usage, depuis la console Anthropic', color: '#C2410C', mono: 'A', key: true, url: '', modelPh: 'Laisser vide pour le modèle par défaut', keyUrl: 'https://console.anthropic.com/settings/keys' },
  deepseek: { label: 'DeepSeek', sub: 'Modèles DeepSeek via leur API compatible', color: '#4D6BFE', mono: 'Ds', key: true, url: 'https://api.deepseek.com/anthropic', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys' },
  openrouter: { label: 'OpenRouter', sub: 'Des centaines de modèles avec une seule clé', color: '#6467F2', mono: 'OR', key: true, url: 'https://openrouter.ai/api', modelPh: 'ex. vendeur/nom-du-modèle', keyUrl: 'https://openrouter.ai/keys' },
  kimi: { label: 'Kimi (Moonshot)', sub: 'Modèles Kimi via l’API compatible', color: '#111827', mono: 'K', key: true, url: 'https://api.moonshot.ai/anthropic', modelPh: 'Nom du modèle Kimi' },
  zai: { label: 'GLM (Z.ai)', sub: 'Modèles GLM via l’API compatible', color: '#2563EB', mono: 'Z', key: true, url: 'https://api.z.ai/api/anthropic', modelPh: 'Nom du modèle GLM' },
  ollama: { label: 'Ollama (local)', sub: 'Modèles qui tournent sur cet ordinateur, gratuits et privés', color: '#1F2937', mono: 'Ol', key: false, url: 'http://localhost:11434', modelPh: 'Nom d’un modèle installé' },
  compat: { label: 'Autre API compatible Anthropic', sub: 'N’importe quel service qui parle le format Anthropic', color: '#64748B', mono: 'API', key: true, url: '', modelPh: 'Nom du modèle' },
  cli: { label: 'Autre outil en ligne de commande', sub: 'Codex (OpenAI), Gemini CLI, Mistral Vibe, OpenCode…', color: '#0F766E', mono: '>_', key: true },
};
const CLI_PRESETS = [['Codex (OpenAI)', 'codex', 'OPENAI_API_KEY'], ['Gemini CLI (Google)', 'gemini', 'GEMINI_API_KEY'], ['Mistral Vibe', 'vibe', 'MISTRAL_API_KEY'], ['OpenCode', 'opencode', '']];
const providerOf = (id) => S.providers.find((x) => x.id === (id || S.settings.active_provider) && x.enabled) || S.providers.find((x) => x.kind === 'claude');
const activeProvider = () => providerOf(S.settings.active_provider);
const provIcon = (p, size = 36) => { const k = PROVIDER_KINDS[p.kind] || PROVIDER_KINDS.compat; return `<span class="pvi" style="--c:${k.color};width:${size}px;height:${size}px">${esc(k.mono)}</span>`; };

async function loadAccount() {
  S.account = await invoke('claude_account').catch(() => null);
  renderMe();
  if (S.view === 'conn') renderConn();
}
function renderMe() {
  const acc = S.account; const g = S.env?.git;
  const name = S.settings.user_name || acc?.name || g?.github?.[0] || g?.name || tr('Mon compte');
  $('#me-avatar').textContent = initials(name);
  $('#me-name').textContent = name;
  const p = activeProvider();
  const ok = p?.kind === 'claude' ? acc?.status?.loggedIn !== false : p?.last_ok !== false;
  $('#me-sub').innerHTML = `<span class="cdot ${ok ? '' : 'off'}"></span>${esc(p?.name || tr('Aucune connexion'))}`;
}
async function activateProvider(id) {
  await call('provider_activate', { id });
  S.settings.active_provider = id;
  renderMe(); if (S.view === 'conn') renderConn();
  toast(tr('Les nouvelles sessions utiliseront « {name} »', { name: providerOf(id)?.name }), 'ok');
}
function openAccountMenu(anchor) {
  const acc = S.account?.status || {};
  const name = $('#me-name').textContent;
  const plan = { team: 'Team', max: 'Max', pro: 'Pro', enterprise: 'Enterprise', free: tr('Gratuit') }[acc.subscriptionType] || acc.subscriptionType || '';
  const provs = S.providers.filter((x) => x.enabled);
  showMenu(anchor, [
    { html: `<div class="acct"><div class="avatar">${esc(initials(name))}</div><div><b>${esc(name)}</b><small>${esc(acc.email || tr('Aucun abonnement Claude connecté'))}</small>${acc.orgName || plan ? `<small>${esc([acc.orgName, plan && tr('forfait {plan}', { plan })].filter(Boolean).join(' · '))}</small>` : ''}</div></div>` },
    '-', { label: tr('Connexion des nouvelles sessions') },
    ...provs.map((x) => ({ icon: x.id === S.settings.active_provider ? 'check' : 'link', on: x.id === S.settings.active_provider, text: x.name, k: x.kind === 'claude' ? '' : tr((PROVIDER_KINDS[x.kind] || {}).label || '').split(' (')[0] || '', run: () => activateProvider(x.id) })),
    { icon: 'plus', text: tr('Ajouter une connexion…'), run: () => openProviderPicker() },
    '-',
    { icon: 'link', text: tr('Connexions IA'), run: () => setView('conn') },
    { icon: 'env', text: tr('Outils (machines SSH, GitHub, MCP, skills)'), run: () => setView('env') },
    { icon: 'gear', text: tr('Réglages'), k: 'Ctrl ,', run: () => setView('settings') },
    { icon: 'alert', text: tr('Signaler un problème'), run: openReport },
    '-',
    acc.loggedIn
      ? { icon: 'logout', text: tr('Se déconnecter de Claude…'), danger: true, run: claudeLogout }
      : { icon: 'user', text: tr('Se connecter à Claude…'), run: () => { call('open_console', { action: 'claude-login' }); toast(tr('Termine la connexion dans la fenêtre qui vient de s’ouvrir.'), 'info'); } },
  ]);
}
async function claudeLogout() {
  if (!(await confirmBox(tr('Se déconnecter de Claude ?'), tr('Claude Code sera déconnecté de ton compte sur cet ordinateur (pour toutes les applications). Tu pourras te reconnecter depuis Connexions.'), tr('Se déconnecter'), true))) return;
  await call('claude_logout'); toast(tr('Compte Claude déconnecté'), 'ok'); loadAccount();
}

/* ============================================================ page Connexions */
async function renderConn() {
  const page = $('#view-conn');
  const acc = S.account?.status || {};
  const act = activeProvider();
  const card = (p) => {
    const k = PROVIDER_KINDS[p.kind] || PROVIDER_KINDS.compat;
    const isAct = p.id === act?.id;
    let state, detail;
    if (p.kind === 'claude') {
      state = acc.loggedIn ? 'ok' : S.account ? 'off' : 'wait';
      detail = acc.loggedIn ? `${esc(acc.email || '')}${acc.orgName ? ' · ' + esc(acc.orgName) : ''}${acc.subscriptionType ? ' · ' + tr('forfait {plan}', { plan: esc(acc.subscriptionType) }) : ''}` : tr('Non connecté');
    } else {
      state = !p.enabled ? 'off' : p.last_ok === true ? 'ok' : p.last_ok === false ? 'bad' : 'wait';
      detail = [p.kind === 'cli' ? tr('commande « {cmd} »', { cmd: esc(p.cli) }) : esc(p.model || tr('modèle par défaut')), k.key && p.kind !== 'cli' ? (p.has_key ? tr('clé enregistrée') : tr('aucune clé')) : '', p.last_test ? tr('testée {ago}', { ago: esc(ago(p.last_test)) }) : ''].filter(Boolean).join(' · ');
    }
    const stTxt = { ok: tr('Connecté'), bad: tr('Échec du dernier test'), off: p.enabled ? tr('Déconnecté') : tr('Désactivée'), wait: tr('Pas encore testée') }[state];
    return `<div class="card pcard ${isAct ? 'act' : ''} ${p.enabled ? '' : 'disabled'}" data-id="${esc(p.id)}">
      ${provIcon(p, 44)}
      <div class="pc-main"><div class="pc-t"><b>${esc(p.name)}</b>${isAct ? `<span class="badge or">${tr('Utilisée par défaut')}</span>` : ''}</div>
        <small>${esc(tr(p.kind === 'claude' ? k.sub : k.label))}</small><small class="det">${detail}</small>
        <div class="pc-res" id="res-${esc(p.id)}"></div></div>
      <div class="pc-state"><span class="sdot ${state}"></span>${stTxt}</div>
      <div class="pc-acts">
        ${p.kind === 'claude' && !acc.loggedIn && S.account ? `<button class="btn sm pri" data-a="login">${ico('user')}${tr('Se connecter')}</button>` : ''}
        ${!isAct && p.enabled ? `<button class="btn sm soft" data-a="use">${tr('Utiliser')}</button>` : ''}
        <button class="btn sm soft" data-a="test">${ico('bolt')}${tr('Tester')}</button>
        ${p.kind !== 'claude' ? `<button class="btn sm soft" data-a="edit">${ico('edit')}${tr('Modifier')}</button>` : ''}
        <button class="ibtn sm" data-a="more" aria-label="${esc(tr('Plus d’actions'))}">${svg('more')}</button></div></div>`;
  };
  page.innerHTML = `<div class="page-in">
    <div class="ph"><div><h2>${tr('Connexions IA')}</h2><p>${tr('Choisis quelle IA pilote tes sessions. Les clés API sont rangées dans le coffre sécurisé du système, jamais en clair.')}</p></div>
      <button class="btn pri" id="cn-add">${ico('plus')}${tr('Ajouter une connexion')}</button></div>
    <div class="plist2">${S.providers.map(card).join('')}</div>
    <div class="hint" style="max-width:860px;margin-top:18px">${tr('Les sessions lancent Claude Code. Les fournisseurs « compatibles Anthropic » (DeepSeek, OpenRouter, Kimi, GLM, Ollama…) remplacent simplement le modèle utilisé. Pour OpenAI, Google ou Mistral, ajoute leur outil en ligne de commande (Codex, Gemini CLI, Vibe) : il s’ouvrira dans l’onglet à la place de Claude Code. Tu peux choisir une connexion différente par agent.')}</div>
  </div>`;
  hydrate(page);
  $('#cn-add').onclick = () => openProviderPicker();
  $$('.pcard', page).forEach((c) => {
    const p = S.providers.find((x) => x.id === c.dataset.id);
    $$('[data-a]', c).forEach((b) => (b.onclick = (e) => {
      const a = b.dataset.a;
      if (a === 'use') activateProvider(p.id);
      if (a === 'test') testProvider(p, c);
      if (a === 'edit') openProviderEditor(p.kind, p);
      if (a === 'login') { call('open_console', { action: 'claude-login' }); toast(tr('Termine la connexion dans la fenêtre qui vient de s’ouvrir, puis clique sur Tester.'), 'info'); }
      if (a === 'more') showMenu(e.currentTarget, [
        p.kind === 'claude' && acc.loggedIn && { icon: 'logout', text: tr('Se déconnecter de Claude…'), run: claudeLogout },
        p.kind === 'claude' && { icon: 'user', text: acc.loggedIn ? tr('Changer de compte…') : tr('Se connecter…'), run: () => call('open_console', { action: 'claude-login' }) },
        p.kind !== 'claude' && p.has_key && { icon: 'key', text: tr('Oublier la clé API'), run: async () => { await saveProvider(p, ''); toast(tr('Clé supprimée du coffre sécurisé du système'), 'ok'); } },
        p.kind !== 'claude' && { icon: p.enabled ? 'pause' : 'play', text: p.enabled ? tr('Désactiver') : tr('Réactiver'), run: () => saveProvider({ ...p, enabled: !p.enabled }) },
        p.kind !== 'claude' && { icon: 'copy', text: tr('Dupliquer'), run: () => openProviderEditor(p.kind, { ...p, id: '', name: tr('{name} (copie)', { name: p.name }), has_key: false }) },
        p.kind !== 'claude' && '-',
        p.kind !== 'claude' && { icon: 'trash', text: tr('Supprimer…'), danger: true, run: async () => {
          if (!(await confirmBox(tr('Supprimer cette connexion ?'), tr('« {name} » et sa clé API seront supprimées. Les agents qui l’utilisent passeront sur la connexion par défaut.', { name: esc(p.name) }), tr('Supprimer'), true))) return;
          await call('provider_delete', { id: p.id }); await reloadState(); renderConn(); } },
      ], { alignRight: true });
    }));
  });
  if (!S.account) loadAccount();
}
async function reloadState() {
  const st = await invoke('get_state');
  S.providers = localProviders(st.providers); S.agents = st.agents || []; S.settings = st.settings;
  renderMe(); renderAgentCount();
}
async function saveProvider(p, key) {
  const r = await call('provider_save', { provider: p, key: key === undefined ? null : key });
  await reloadState(); if (S.view === 'conn') renderConn();
  return r;
}
async function testProvider(p, cardEl) {
  const res = cardEl?.querySelector('.pc-res');
  if (res) res.innerHTML = `<span class="spin"></span> ${tr('Test en cours…')}`;
  const r = await call('provider_test', { id: p.id }).catch(() => null);
  await reloadState();
  if (S.view === 'conn') renderConn();
  const box = $(`#res-${CSS.escape(p.id)}`);
  if (box && r) box.innerHTML = `<span class="${r.ok ? 'okt' : 'badt'}">${svg(r.ok ? 'check' : 'alert')}${esc(r.message)}</span>${r.models?.length ? `<small class="dim">${tr('Modèles : {list}', { list: esc(r.models.slice(0, 12).join(', ')) })}</small>` : ''}`;
  if (p.kind === 'claude') loadAccount();
  return r;
}
function openProviderPicker() {
  const kinds = Object.entries(PROVIDER_KINDS).filter(([k]) => k !== 'claude');
  const body = el(`<div class="kinds">${kinds.map(([k, d]) => `<button class="kind" data-k="${k}">${provIcon({ kind: k }, 40)}<div><b>${esc(tr(d.label))}</b><small>${esc(tr(d.sub))}</small></div></button>`).join('')}</div>`);
  const v = modal({ title: tr('Ajouter une connexion'), body, size: 'wide', buttons: [{ label: tr('Annuler') }] });
  $$('.kind', body).forEach((b) => (b.onclick = () => { v.close(); openProviderEditor(b.dataset.k); }));
}
function openProviderEditor(kind, cur) {
  const k = PROVIDER_KINDS[kind];
  const p = cur || { id: '', kind, name: tr(k.label), base_url: k.url || '', model: k.model || '', small_model: '', cli: '', cli_args: '', key_env: '', enabled: true, has_key: false };
  const compat = !['claude', 'cli'].includes(kind);
  const body = el(`<div>
    <div class="pv-head">${provIcon(p, 40)}<div><b>${esc(tr(k.label))}</b><small>${esc(tr(k.sub))}</small></div></div>
    <div class="field"><label>${tr('Nom affiché')}</label><input class="inp" id="pe-name" value="${esc(p.name)}"></div>
    ${kind === 'cli' ? `
      <div class="field"><label>${tr('Outil')}</label><div class="chips">${CLI_PRESETS.map(([n, c, e]) => `<button type="button" class="tg tgb" data-c="${c}" data-e="${e}" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div></div>
      <div class="field"><label>${tr('Commande')}</label><input class="inp mono" id="pe-cli" value="${esc(p.cli)}" placeholder="${esc(tr('ex. {example}', { example: 'codex' }))}"></div>
      <div class="field"><label>${tr('Arguments (facultatif)')}</label><input class="inp mono" id="pe-args" value="${esc(p.cli_args)}"></div>
      <div class="field"><label>${tr('Variable d’environnement de la clé (facultatif)')}</label><input class="inp mono" id="pe-env" value="${esc(p.key_env)}" placeholder="${esc(tr('ex. {example}', { example: 'OPENAI_API_KEY' }))}"></div>`
    : `${kind !== 'anthropic' ? `<div class="field"><label>${tr('Adresse du serveur')}</label><input class="inp mono" id="pe-url" value="${esc(p.base_url)}" placeholder="https://…"></div>` : ''}
      <div class="irow2"><div class="field"><label>${tr('Modèle principal')}</label><input class="inp mono" id="pe-model" value="${esc(p.model)}" placeholder="${esc(k.modelPh ? tr(k.modelPh) : '')}"></div>
      <div class="field"><label>${tr('Modèle rapide (facultatif)')}</label><input class="inp mono" id="pe-small" value="${esc(p.small_model)}" placeholder="${esc(tr('Même que le principal'))}"></div></div>`}
    ${k.key || kind === 'cli' ? `<div class="field"><label>${tr('Clé API')} ${k.keyUrl ? `· <a href="#" id="pe-keyurl">${tr('obtenir une clé')}</a>` : ''}</label>
      <input class="inp mono" type="password" id="pe-key" autocomplete="off" placeholder="${esc(p.has_key ? tr('•••••••• enregistrée — laisser vide pour la garder') : tr('Colle ta clé ici'))}">
      <div class="hint">${svg('shield').replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${tr('Stockée dans le coffre sécurisé du système, jamais dans les fichiers de {app}.', { app: esc(appName()) })}</div></div>` : ''}
    ${compat ? `<div class="hint">${tr('Les sessions avec cette connexion utilisent l’outil Claude Code, en redirigeant ses requêtes vers ce fournisseur.')}</div>` : ''}
    ${kind !== 'cli' ? `<details class="adv"><summary>${tr('Options avancées')}</summary>
      <div class="field" style="margin-top:10px"><label>${tr('Commande de lancement')}</label><input class="inp mono" id="pe-ccmd" value="${esc(S.settings.claude_cmd || 'claude')}"></div>
      <div class="field"><label>${tr('Arguments ajoutés à chaque session')}</label><input class="inp mono" id="pe-cargs" value="${esc(S.settings.claude_args || '')}" placeholder="${esc(tr('ex. {example}', { example: '--model opus' }))}"></div>
      <div class="hint">${tr('Communs à l’abonnement Claude et aux connexions compatibles.')}</div></details>` : ''}
  </div>`);
  const saveAdv = () => { const c = $('#pe-ccmd', body); if (!c) return; S.settings.claude_cmd = c.value.trim() || 'claude'; S.settings.claude_args = $('#pe-cargs', body).value.trim(); invoke('save_settings', { settings: S.settings }).catch(() => {}); };
  const collect = () => ({
    ...p, name: $('#pe-name', body).value.trim(),
    base_url: $('#pe-url', body)?.value.trim() ?? p.base_url, model: $('#pe-model', body)?.value.trim() ?? p.model, small_model: $('#pe-small', body)?.value.trim() ?? p.small_model,
    cli: $('#pe-cli', body)?.value.trim() ?? p.cli, cli_args: $('#pe-args', body)?.value.trim() ?? p.cli_args, key_env: $('#pe-env', body)?.value.trim() ?? p.key_env,
  });
  const keyVal = () => { const v = $('#pe-key', body)?.value.trim(); return v ? v : null; };
  $$('.tgb', body).forEach((b) => (b.onclick = () => { $('#pe-cli', body).value = b.dataset.c; $('#pe-env', body).value = b.dataset.e; if (!cur) $('#pe-name', body).value = b.dataset.n; }));
  $('#pe-keyurl', body) && ($('#pe-keyurl', body).onclick = (e) => { e.preventDefault(); call('open_path', { target: k.keyUrl }); });
  modal({ title: cur?.id ? tr('Modifier la connexion') : tr('Nouvelle connexion'), body, buttons: [
    { label: tr('Annuler') },
    { label: tr('Enregistrer'), action: async () => { saveAdv(); await saveProvider(collect(), keyVal() ?? undefined); toast(tr('Connexion enregistrée'), 'ok'); } },
    { label: tr('Enregistrer et tester'), cls: 'pri', action: async () => {
      saveAdv();
      const saved = await saveProvider(collect(), keyVal() ?? undefined);
      // L'outil de la connexion doit être installé avant de pouvoir la tester.
      if (!(await ensureTool(saved))) return;
      const r = await testProvider(saved);
      if (r) toast(r.message, r.ok ? 'ok' : 'err');
      if (r?.ok && !cur && (await confirmBox(tr('Connexion prête'), tr('Utiliser « {name} » par défaut pour les nouvelles sessions ?', { name: esc(saved.name) }), tr('Utiliser par défaut')))) activateProvider(saved.id);
    } },
  ] });
}

/* ============================================================ page Agents */
// name, description, role et prompt sont des clés de traduction : tr() à l'affichage et au pré-remplissage.
const AGENT_TEMPLATES = [
  { name: 'Relecteur de code', icon: 'eye', color: '#2F6BFF', description: 'Relit les changements et signale les bugs', permission_mode: 'plan', tools: 'Read, Grep, Glob, Bash(git diff:*), Bash(git log:*)', role: 'Tu es un relecteur de code exigeant et bienveillant. Analyse les changements en cours (git diff), cherche les bugs, les failles de sécurité, les régressions et le code difficile à maintenir. Classe tes remarques par gravité et propose des corrections concrètes. Ne modifie aucun fichier.', prompt: 'Relis les changements en cours de ce projet.' },
  { name: 'Débogueur', icon: 'bolt', color: '#E5484D', description: 'Trouve la cause d’un bug et la corrige', permission_mode: 'default', tools: 'Read, Grep, Glob', role: 'Tu es un spécialiste du débogage. Reproduis le problème, formule des hypothèses, vérifie-les une par une avec des preuves (logs, tests), puis corrige la cause racine avec le changement le plus petit possible. Explique ce qui s’est passé.', prompt: '' },
  { name: 'Rédacteur de documentation', icon: 'doc', color: '#12B886', description: 'Écrit et met à jour la documentation', permission_mode: 'acceptEdits', tools: 'Read, Grep, Glob, Edit, Write', role: 'Tu rédiges une documentation claire, en français, pour des humains pressés : un README à jour, des exemples qui marchent, pas de jargon inutile.', prompt: 'Mets à jour la documentation de ce projet.' },
  { name: 'Architecte', icon: 'flow', color: '#7C5CFF', description: 'Propose un plan avant de coder', permission_mode: 'plan', tools: 'Read, Grep, Glob', role: 'Tu es un architecte logiciel. Avant tout code, tu explores le projet, tu poses les bonnes questions et tu proposes un plan découpé en étapes, avec les compromis. Utilise l’outil d’aperçu pour dessiner un schéma quand c’est utile.', prompt: '' },
  { name: 'Testeur', icon: 'check', color: '#F5B83D', description: 'Écrit les tests manquants et les fait passer', permission_mode: 'acceptEdits', tools: 'Read, Grep, Glob, Edit, Write', role: 'Tu écris des tests utiles (cas limites, erreurs, régressions), tu les lances et tu corriges jusqu’à ce qu’ils passent, sans jamais affaiblir un test pour le faire passer.', prompt: 'Ajoute les tests qui manquent à ce projet.' },
];
// [id, libellé, description] : libellé et description sont des clés de traduction (tr() à l'affichage).
const PERM_MODES = [['default', 'Demander', 'L’IA demande avant chaque action sensible'], ['acceptEdits', 'Modifs auto', 'Les modifications de fichiers sont acceptées automatiquement'], ['plan', 'Lecture seule', 'Mode plan : analyse et propose, sans rien modifier'], ['bypassPermissions', 'Tout autoriser', 'Aucune confirmation : à réserver aux tâches sans risque']];
const TOOL_CHIPS = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash', 'WebSearch', 'WebFetch'];
function renderAgentCount() { const n = $('#nv-agents'); if (n) n.textContent = ''; }
function agentIcon(a, size = 44) { return `<span class="agi" style="--c:${esc(a.color || '#7C5CFF')};width:${size}px;height:${size}px">${svg(a.icon || 'bot')}</span>`; }
/** Modèle d'agent traduit dans la langue courante, prêt à pré-remplir l'éditeur. */
const agentFromTemplate = (t) => ({ ...t, name: tr(t.name), description: tr(t.description), role: tr(t.role), prompt: t.prompt ? tr(t.prompt) : '' });
async function renderAgents() {
  const page = $('#view-agents');
  const subs = await invoke('subagents').catch(() => []);
  if (S.view !== 'agents') return;
  const pname = (id) => proj(id)?.name;
  page.innerHTML = `<div class="page-in">
    <div class="ph"><div><h2>${tr('Agents')}</h2><p>${tr('Des profils prêts à l’emploi : un rôle, une connexion, un modèle, des autorisations et une consigne de départ. Un clic les lance dans le projet.')}</p></div>
      <button class="btn pri" id="ag-new">${ico('plus')}${tr('Nouvel agent')}</button></div>
    ${S.agents.length ? `<div class="agrid">${S.agents.map((a) => {
      const pv = a.provider_id ? S.providers.find((x) => x.id === a.provider_id) : null;
      const pm = PERM_MODES.find((m) => m[0] === a.permission_mode);
      return `<div class="card agcard" data-id="${esc(a.id)}">
        <div class="ag-top">${agentIcon(a)}<div class="ag-t"><b>${esc(a.name)}</b><small>${esc(a.description || tr('Agent personnalisé'))}</small></div><button class="ibtn sm" data-a="more" aria-label="${esc(tr('Plus d’actions'))}">${svg('more')}</button></div>
        <div class="ag-tags"><span class="tg">${svg('link')}${esc(pv?.name || tr('Connexion par défaut'))}</span>${a.model ? `<span class="tg">${svg('spark')}${esc(a.model)}</span>` : ''}${pm ? `<span class="tg">${svg('shield')}${esc(tr(pm[1]))}</span>` : ''}<span class="tg">${svg('folder')}${esc(a.project_id ? pname(a.project_id) || tr('Projet supprimé') : tr('Tous les projets'))}</span></div>
        <div class="ag-foot"><small class="dim">${a.runs ? trn(a.runs, 'Lancé 1 fois · dernière fois {ago}', 'Lancé {n} fois · dernière fois {ago}', { ago: esc(ago(a.last_run)) }) : tr('Jamais lancé')}</small><span class="grow"></span>
          <button class="btn sm soft" data-a="edit">${tr('Modifier')}</button><button class="btn sm pri" data-a="run">${ico('play')}${tr('Lancer')}</button></div></div>`;
    }).join('')}</div>` : `<div class="card empty-big"><div class="eb-i">${svg('bot')}</div><h3>${tr('Aucun agent pour l’instant')}</h3><p>${tr('Pars d’un modèle ci-dessous ou crée le tien.')}</p></div>`}
    <h3 class="sec-t">${tr('Modèles d’agents')}</h3>
    <div class="tgrid">${AGENT_TEMPLATES.map((t, i) => `<button class="card tpl" data-i="${i}">${agentIcon(t, 36)}<div><b>${esc(tr(t.name))}</b><small>${esc(tr(t.description))}</small></div>${svg('plus')}</button>`).join('')}</div>
    <h3 class="sec-t">${tr('Sous-agents Claude Code')} <span class="badge">${subs.length}</span></h3>
    <p class="dim" style="margin:-4px 0 12px;font-size:13px">${tr('Définis dans ~/.claude/agents : Claude peut les appeler lui-même pendant une session. Tu peux exporter un agent {app} vers ce format, ou importer un sous-agent ici.', { app: esc(appName()) })}</p>
    <div class="card pc">${subs.map((x) => `<div class="li" data-path="${esc(x.path)}">${svg('bot').replace('<svg', '<svg style="width:18px;height:18px;color:var(--mut)"')}<div class="lt"><b>${esc(x.name)}</b><small>${esc(x.description || '')}</small></div>
      <button class="btn xs soft" data-a="view">${tr('Voir')}</button><button class="btn xs soft" data-a="import">${tr('Importer')}</button><button class="ibtn sm" data-a="del" data-tip="${esc(tr('Mettre à la Corbeille'))}">${svg('trash')}</button></div>`).join('') || `<div class="dim" style="font-size:13px">${tr('Aucun sous-agent.')}</div>`}</div>
  </div>`;
  hydrate(page);
  $('#ag-new').onclick = () => openAgentEditor();
  $$('.tpl', page).forEach((b) => (b.onclick = () => openAgentEditor(agentFromTemplate(AGENT_TEMPLATES[+b.dataset.i]))));
  $$('.agcard', page).forEach((c) => {
    const a = S.agents.find((x) => x.id === c.dataset.id);
    $$('[data-a]', c).forEach((b) => (b.onclick = (e) => {
      const act = b.dataset.a;
      if (act === 'run') runAgent(a, b);
      if (act === 'edit') openAgentEditor(a);
      if (act === 'more') showMenu(e.currentTarget, [
        { icon: 'copy', text: tr('Dupliquer'), run: () => openAgentEditor({ ...a, id: '', name: tr('{name} (copie)', { name: a.name }) }) },
        { icon: 'upload', text: tr('Exporter en sous-agent Claude Code'), run: async () => { const f = await call('agent_export', { id: a.id }); toast(tr('Exporté : {file}', { file: f }), 'ok'); renderAgents(); } },
        '-', { icon: 'trash', text: tr('Supprimer…'), danger: true, run: async () => { if (await confirmBox(tr('Supprimer cet agent ?'), tr('« {name} » sera supprimé de {app}.', { name: esc(a.name), app: esc(appName()) }), tr('Supprimer'), true)) { await call('agent_delete', { id: a.id }); await reloadState(); renderAgents(); } } },
      ], { alignRight: true });
    }));
  });
  $$('.li[data-path]', page).forEach((r) => {
    const x = subs.find((s) => s.path === r.dataset.path);
    r.querySelector('[data-a=view]').onclick = () => modal({ title: x.name, size: 'wide', body: `<div class="md">${mdSafe(x.body || '')}</div>`, buttons: [{ label: tr('Fermer') }] });
    r.querySelector('[data-a=import]').onclick = () => openAgentEditor({ name: x.name, description: x.description || '', role: x.body || '', model: ['opus', 'sonnet', 'haiku'].includes(x.model) ? x.model : '', tools: x.tools || '', icon: 'bot', color: '#7C5CFF' });
    r.querySelector('[data-a=del]').onclick = async () => { if (await confirmBox(tr('Mettre ce sous-agent à la Corbeille ?'), tr('Le fichier {path} ira dans la Corbeille (récupérable).', { path: esc(x.path) }), tr('Mettre à la Corbeille'), true)) { await call('subagent_delete', { path: x.path }); renderAgents(); } };
  });
}
function runAgent(a, anchor) {
  const go = (pid) => { selectProject(pid); setView('work'); setTimeout(() => openTab('claude', { agentId: a.id }), 60); };
  if (a.project_id && proj(a.project_id)) return go(a.project_id);
  const list = S.projects.filter((p) => p.status !== 'archivé').sort((x, y) => (lastActivity(y) || '').localeCompare(lastActivity(x) || ''));
  if (!list.length) return toast(tr('Crée d’abord un projet.'), 'info');
  showMenu(anchor, [{ label: tr('Lancer dans le projet…') }, ...list.slice(0, 12).map((p) => ({ icon: p.id === S.activeId ? 'check' : 'folder', text: p.name, run: () => go(p.id) }))], { alignRight: true });
}
function openAgentEditor(cur) {
  const a = { id: '', name: '', description: '', color: '#7C5CFF', icon: 'bot', role: '', provider_id: '', model: '', tools: '', permission_mode: 'default', project_id: '', prompt: '', ...(cur || {}) };
  const ICONSET = ['bot', 'spark', 'eye', 'bolt', 'doc', 'flow', 'check', 'code', 'globe', 'shield', 'server', 'book'];
  const body = el(`<div class="agedit">
    <div class="irow2"><div class="field"><label>${tr('Nom')}</label><input class="inp" id="ae-name" value="${esc(a.name)}" placeholder="${esc(tr('ex. {example}', { example: tr('Relecteur de code') }))}"></div>
      <div class="field"><label>${tr('Description courte')}</label><input class="inp" id="ae-desc" value="${esc(a.description)}" placeholder="${esc(tr('Ce que fait l’agent'))}"></div></div>
    <div class="field"><label>${tr('Apparence')}</label><div class="irow" style="gap:16px;flex-wrap:wrap"><div class="icons-pick">${ICONSET.map((i) => `<button type="button" data-i="${i}" class="${i === a.icon ? 'on' : ''}">${svg(i)}</button>`).join('')}</div><div id="ae-colors"></div></div></div>
    <div class="field"><label>${tr('Rôle et instructions')}</label><textarea class="inp ta" id="ae-role" rows="6" placeholder="${esc(tr('Tu es… Ton objectif est… Règles à respecter…'))}">${esc(a.role)}</textarea></div>
    <div class="field"><label>${tr('Consigne de départ (facultatif)')}</label><input class="inp" id="ae-prompt" value="${esc(a.prompt)}" placeholder="${esc(tr('Premier message envoyé au lancement'))}"></div>
    <div class="irow2"><div class="field"><label>${tr('Connexion')}</label><select class="inp" id="ae-prov"><option value="">${tr('Connexion par défaut ({name})', { name: esc(activeProvider()?.name || '') })}</option>${S.providers.filter((x) => x.enabled).map((x) => `<option value="${esc(x.id)}" ${x.id === a.provider_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="field"><label>${tr('Modèle (facultatif)')}</label><input class="inp mono" id="ae-model" list="ae-models" value="${esc(a.model)}" placeholder="opus, sonnet, haiku…"><datalist id="ae-models"><option value="opus"><option value="sonnet"><option value="haiku"></datalist></div></div>
    <div class="field"><label>${tr('Autorisations')}</label><div class="perm">${PERM_MODES.map(([v, l, d]) => `<button type="button" data-v="${v}" class="${v === (a.permission_mode || 'default') ? 'on' : ''} ${v === 'bypassPermissions' ? 'risky' : ''}"><b>${tr(l)}</b><small>${tr(d)}</small></button>`).join('')}</div></div>
    <div class="field"><label>${tr('Outils autorisés sans confirmation')}</label><input class="inp mono" id="ae-tools" value="${esc(a.tools)}" placeholder="${esc(tr('ex. {example}', { example: 'Read, Grep, Bash(npm test:*)' }))}"><div class="chips" style="margin-top:8px">${TOOL_CHIPS.map((t) => `<button type="button" class="tg tgb" data-t="${t}">+ ${t}</button>`).join('')}</div></div>
    <div class="field"><label>${tr('Projet')}</label><select class="inp" id="ae-proj"><option value="">${tr('Tous les projets (choisi au lancement)')}</option>${S.projects.filter((p) => p.status !== 'archivé').map((p) => `<option value="${esc(p.id)}" ${p.id === a.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
  </div>`);
  let icon = a.icon, color = a.color, perm = a.permission_mode || 'default';
  $('#ae-colors', body).append(colorPicker(color, (c) => (color = c)));
  $$('.icons-pick button', body).forEach((b) => (b.onclick = () => { icon = b.dataset.i; $$('.icons-pick button', body).forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('.perm button', body).forEach((b) => (b.onclick = () => { perm = b.dataset.v; $$('.perm button', body).forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('[data-t]', body).forEach((b) => (b.onclick = () => { const i = $('#ae-tools', body); const cur = i.value.split(',').map((x) => x.trim()).filter(Boolean); if (!cur.includes(b.dataset.t)) cur.push(b.dataset.t); i.value = cur.join(', '); }));
  const collect = () => ({ ...a, name: $('#ae-name', body).value.trim(), description: $('#ae-desc', body).value.trim(), icon, color, role: $('#ae-role', body).value.trim(), prompt: $('#ae-prompt', body).value.trim(),
    provider_id: $('#ae-prov', body).value, model: $('#ae-model', body).value.trim(), permission_mode: perm, tools: $('#ae-tools', body).value.trim(), project_id: $('#ae-proj', body).value });
  modal({ title: a.id ? tr('Modifier l’agent') : tr('Nouvel agent'), body, size: 'wide', buttons: [
    { label: tr('Annuler') },
    { label: tr('Enregistrer'), cls: 'pri', action: async () => { await call('agent_save', { agent: collect() }); await reloadState(); toast(tr('Agent enregistré'), 'ok'); if (S.view === 'agents') renderAgents(); } },
  ] });
}
