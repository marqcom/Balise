/* Balise — page Outils : vue d'ensemble, SSH, Git et GitHub, serveurs MCP, skills, plugins. */
'use strict';

// [id, libellé, icône] : le libellé est une clé de traduction (tr() à l'affichage).
const ENV_TABS = [['overview', 'Vue d’ensemble', 'gauge'], ['ssh', 'Machines (SSH)', 'server'], ['github', 'Git et GitHub', 'git'], ['mcp', 'Serveurs MCP', 'plug'], ['skills', 'Skills', 'spark'], ['plugins', 'Plugins', 'puzzle']];
const msAgo = (ms) => (ms ? ago(new Date(ms).toISOString()) : '');
function renderEnv(force) {
  S.envTab ||= LS.get('envTab', 'overview');
  const page = $('#view-env');
  page.innerHTML = `<div class="page-in">
    <div class="ph"><div><h2>${tr('Outils')}</h2><p>${tr('Ce que l’IA peut utiliser sur cet ordinateur : machines distantes (SSH), comptes Git, serveurs MCP, skills et plugins.')}</p></div></div>
    <div class="seg inline envtabs">${ENV_TABS.map(([k, l, i]) => `<button data-k="${k}" class="${S.envTab === k ? 'on' : ''}">${svg(i)}${tr(l)}</button>`).join('')}</div>
    <div id="envbody"><div class="loading"><span class="spin"></span> ${tr('Chargement…')}</div></div></div>`;
  $$('.envtabs button', page).forEach((b) => (b.onclick = () => { S.envTab = b.dataset.k; LS.set('envTab', S.envTab); renderEnv(); }));
  ({ overview: envOverview, ssh: envSsh, github: envGithub, mcp: envMcp, skills: envSkills, plugins: envPlugins })[S.envTab](force);
}
const envBody = () => (S.view === 'env' ? $('#envbody') : null);
function sshConnect(host) {
  if (!active() || active().status === 'archivé') return toast(tr('Choisis d’abord un projet actif : la connexion s’ouvre dans un onglet de ce projet.'), 'info');
  setView('work'); openTab('ssh', { host });
}
const stateBadge = (st, status) => ({ ok: `<span class="badge ok">${tr('Connecté')}</span>`, auth: `<span class="badge warn">${tr('Connexion requise')}</span>`, fail: `<span class="badge bad">${tr('Échec')}</span>` }[st] || `<span class="badge">${esc(status || '?')}</span>`);

/* ---------- vue d'ensemble ---------- */
async function envOverview(force) {
  const [env, act] = await Promise.all([loadEnv(force), invoke('activity').catch(() => null), refreshUsage()]);
  S.activity = act;
  const box = envBody(); if (!box || S.envTab !== 'overview') return;
  const L = limits();
  const trend = (a, b) => { if (!b) return a ? `<span class="trend up">${tr('nouveau')}</span>` : ''; const d = Math.round(((a - b) / b) * 100); return `<span class="trend ${d > 2 ? 'up' : d < -2 ? 'down' : 'flat'}">${d > 0 ? '↑' : d < 0 ? '↓' : '='} ${Math.abs(d)} %</span>`; };
  const qcard = (x, label, icon) => `<div class="card stat"><div class="si">${svg(icon)}</div><div class="l">${label}</div>
    ${x ? `<div class="v">${tr('{pct} % restant', { pct: Math.round(x.left) })}</div><div class="bar ${x.left < 15 ? 'bad' : x.left < 35 ? 'warn' : ''}"><i style="width:${x.left}%"></i></div><div class="f">${x.reset ? tr('Réinitialisation {when}', { when: esc(fmtReset(x.reset)) }) : ''}</div>`
      : `<div class="v" style="color:var(--dim)">—</div><div class="f">${tr('Disponible après une session lancée depuis {app}', { app: esc(appName()) })}</div>`}</div>`;
  const days = act?.days || [];
  const maxT = Math.max(1, ...days.map((d) => d.tokens_in + d.tokens_out));
  const today = new Date().toISOString().slice(0, 10);
  const chart = days.map((d) => { const t = d.tokens_in + d.tokens_out; const dt = new Date(d.day + 'T12:00'); return `<div class="col ${d.day === today ? 'today' : ''}"><span class="tipv">${dt.toLocaleDateString(I18N.locale, { day: 'numeric', month: 'short' })} · ${trn(d.sessions, '{n} session', '{n} sessions')} · ${tr('{n} tokens', { n: fmtTok(t) })}</span><div class="b" style="height:${Math.max(3, (t / maxT) * 100)}%"></div><span class="lbl">${dt.toLocaleDateString(I18N.locale, { weekday: 'narrow' })}</span></div>`; }).join('');
  const n = { ssh: env?.ssh?.hosts?.length || 0, mcp: Math.max(0, (env?.mcp || []).length - 1), skills: env?.skills?.length || 0, plugins: env?.plugins?.length || 0 };
  const jump = (k, icon, title, sub) => `<button class="card jump" data-k="${k}"><span class="hi">${svg(icon)}</span><div><b>${title}</b><small>${sub}</small></div>${svg('chevr')}</button>`;
  box.innerHTML = `<div class="stats">
      ${qcard(L?.five, tr('Forfait · fenêtre de 5 h'), 'clock')}${qcard(L?.week, tr('Forfait · semaine'), 'cal')}
      <div class="card stat"><div class="si">${svg('chat')}</div><div class="l">${tr('Conversations · 7 jours')}</div><div class="v">${fmtNum(act?.week?.sessions)}</div><div class="f">${tr('vs 7 jours précédents')} ${trend(act?.week?.sessions || 0, act?.prev?.sessions || 0)}</div></div>
      <div class="card stat"><div class="si">${svg('bolt')}</div><div class="l">${tr('Tokens · 7 jours')}</div><div class="v">${fmtTok(act?.week?.tokens)}</div><div class="f">${tr('hors lecture du cache')} ${trend(act?.week?.tokens || 0, act?.prev?.tokens || 0)}</div></div></div>
    <div class="grid">
      <div class="card pc span2"><h3><span class="hi">${svg('bolt')}</span>${tr('Activité des 14 derniers jours')}<span class="grow"></span><span class="badge">${tr('tokens par jour')}</span></h3><div class="chart">${chart || `<div class="dim">${tr('Aucune donnée.')}</div>`}</div></div>
      <div class="card pc"><h3><span class="hi">${svg('spark')}</span>${tr('Outil Claude Code')}</h3>
        <div class="li"><span class="dot ${env?.claude?.version ? '' : 'off'}"></span><div class="lt"><b>${esc(env?.claude?.version || tr('Introuvable'))}</b><small>${esc(env?.claude?.path || '')}</small></div></div>
        <div class="li"><span class="dot ${S.port ? '' : 'off'}"></span><div class="lt"><b>${tr('Aperçu intégré')}</b><small>${S.port ? tr('Serveur local actif · port {port}', { port: S.port }) : tr('Indisponible')}</small></div></div>
        <div class="li"><span class="dot ${S.usage?.sessions?.length ? '' : 'warn'}"></span><div class="lt"><b>${tr('Suivi de l’utilisation')}</b><small>${S.usage?.sessions?.length ? tr('Reçu {ago}', { ago: esc(ago(S.usage.sessions[0].at)) }) : tr('En attente d’une session')}</small></div></div></div>
    </div>
    <div class="jumps">${jump('ssh', 'server', tr('Machines (SSH)'), trn(n.ssh, '{n} machine · tester, ajouter, gérer les clés', '{n} machines · tester, ajouter, gérer les clés'))}${jump('github', 'git', tr('Git et GitHub'), esc((env?.git?.github || []).join(', ')) || tr('Aucun compte connecté'))}${jump('mcp', 'plug', tr('Serveurs MCP'), trn(n.mcp, '{n} serveur · état réel, ajouter, désactiver', '{n} serveurs · état réel, ajouter, désactiver'))}${jump('skills', 'spark', tr('Skills'), trn(n.skills, '{n} skill perso · utilisation, détails, suppression', '{n} skills perso · utilisation, détails, suppression'))}${jump('plugins', 'puzzle', tr('Plugins'), trn(n.plugins, '{n} plugin · activer, désinstaller', '{n} plugins · activer, désinstaller'))}</div>`;
  $$('.jump', box).forEach((b) => (b.onclick = () => { S.envTab = b.dataset.k; LS.set('envTab', S.envTab); renderEnv(); }));
}

/* ---------- SSH ---------- */
const sshTests = {};
const keyOf = (h) => (h.identityfile || '').replace(/^.*[\\/]/, '');
async function envSsh() {
  const d = await invoke('ssh_detail').catch((e) => { toast(String(e), 'err'); return null; });
  const box = envBody(); if (!box || S.envTab !== 'ssh' || !d) return;
  S.sshDetail = d;
  const hostRow = (h) => `<div class="tr" data-n="${esc(h.name)}"><span class="sdot ${h.pattern ? 'off' : 'wait'}" data-dot></span>
      <div class="lt"><b>${esc(h.name)}</b><small>${esc([h.user, h.hostname].filter(Boolean).join('@') || (h.pattern ? tr('règle générique') : ''))}${h.port ? ':' + esc(h.port) : ''}${h.identityfile ? ' · ' + tr('clé {name}', { name: esc(keyOf(h)) }) : ''}</small></div>
      <div class="tst" data-st></div>
      ${h.pattern ? `<span class="badge">${tr('règle')}</span>` : `<button class="btn xs soft" data-a="go">${tr('Connecter')}</button><button class="ibtn sm" data-a="more" aria-label="${esc(tr('Plus d’actions'))}">${svg('more')}</button>`}</div>`;
  const keyCard = (k) => { const used = d.hosts.filter((h) => keyOf(h) === k.name).map((h) => h.name); return `<div class="keyc" data-k="${esc(k.name)}">
      <div class="kh"><span class="kt">${esc((k.type || '?').toUpperCase())}</span><b>${esc(k.name)}</b><span class="grow"></span><button class="ibtn sm" data-a="del" data-tip="${esc(tr('Mettre à la Corbeille'))}">${svg('trash')}</button></div>
      <small class="mono">${esc(k.fingerprint || '')}</small><small>${esc(k.comment || tr('sans commentaire'))}${k.modified ? ' · ' + tr('créée il y a {ago}', { ago: esc(ago(k.modified)) }) : ''}</small>
      <small>${used.length ? tr('Utilisée par : {hosts}', { hosts: esc(used.join(', ')) }) : tr('Utilisée par aucun hôte de la config')}${k.private ? '' : ` · <span style="color:var(--warn)">${tr('clé privée absente')}</span>`}</small>
      <button class="btn xs soft" data-a="copy">${ico('copy')}${tr('Copier la clé publique')}</button></div>`; };
  box.innerHTML = `<div class="card pc"><h3><span class="hi">${svg('server')}</span>${tr('Hôtes')}<span class="badge">${d.hosts.length}</span><span class="grow"></span>
      <button class="btn sm soft" id="ssh-testall">${ico('bolt')}${tr('Tout tester')}</button><button class="btn sm pri" id="ssh-add">${ico('plus')}${tr('Ajouter un hôte')}</button></h3>
    ${d.client ? '' : `<div class="warnbox">${tr('Le client SSH (OpenSSH) n’est pas installé sur cet ordinateur.')}${OS_NAME === 'Windows' ? ' ' + tr('Installe-le depuis Paramètres › Applications › Fonctionnalités facultatives › Client OpenSSH.') : ''}</div>`}
    <div class="tbl">${d.hosts.map(hostRow).join('') || `<div class="dim" style="font-size:13px;padding:8px 0">${tr('Aucun hôte dans ~/.ssh/config.')}</div>`}</div>
    <div class="hint">${tr('Le test est réel : résolution de l’adresse, ouverture du port, puis réponse du serveur SSH. « Tester aussi l’authentification » vérifie en plus que ta clé est acceptée.')}</div></div>
    <div class="card pc" style="margin-top:14px"><h3><span class="hi">${svg('key')}</span>${tr('Clés')}<span class="badge">${d.keys.length}</span><span class="grow"></span>
      <button class="btn sm soft" id="ssh-dir">${ico('folder')}${tr('Ouvrir le dossier')}</button><button class="btn sm pri" id="ssh-gen">${ico('plus')}${tr('Générer une clé')}</button></h3>
      <div class="keys">${d.keys.map(keyCard).join('') || `<div class="dim" style="font-size:13px">${tr('Aucune clé.')}</div>`}</div>
      <div class="hint">${trn(d.known_hosts, '{n} serveur connu dans known_hosts.', '{n} serveurs connus dans known_hosts.')} ${tr('Pour autoriser une clé sur un serveur, ajoute sa clé publique dans le fichier ~/.ssh/authorized_keys du serveur.')}</div></div>`;
  hydrate(box);
  $('#ssh-add').onclick = () => openHostEditor();
  $('#ssh-gen').onclick = openKeygen;
  $('#ssh-dir').onclick = () => call('open_path', { target: d.dir });
  $('#ssh-testall').onclick = () => d.hosts.filter((h) => !h.pattern).forEach((h) => testHost(h.name));
  $$('.tr[data-n]', box).forEach((r) => {
    const h = d.hosts.find((x) => x.name === r.dataset.n);
    const go = r.querySelector('[data-a=go]'); if (go) go.onclick = () => sshConnect(h.name);
    const more = r.querySelector('[data-a=more]');
    if (more) more.onclick = (e) => showMenu(e.currentTarget, [
      { icon: 'bolt', text: tr('Tester la connexion'), run: () => testHost(h.name) },
      { icon: 'shield', text: tr('Tester aussi l’authentification'), run: () => testHost(h.name, true) },
      h.editable && { icon: 'edit', text: tr('Modifier…'), run: () => openHostEditor(h) },
      h.editable && { icon: 'copy', text: tr('Dupliquer…'), run: () => openHostEditor({ ...h, name: h.name + '-copie', _new: true }) },
      h.editable && '-', h.editable && { icon: 'trash', text: tr('Supprimer de la config…'), danger: true, run: async () => {
        if (!(await confirmBox(tr('Supprimer cet hôte ?'), tr('Le bloc « Host {name} » sera retiré de ~/.ssh/config (une copie config.balise.bak est faite avant). Aucune clé n’est supprimée.', { name: esc(h.name) }), tr('Supprimer'), true))) return;
        await call('ssh_delete_host', { name: h.name }); toast(tr('Hôte supprimé'), 'ok'); S.env = null; envSsh(); } },
    ], { alignRight: true });
    if (!h.pattern) { if (sshTests[h.name]) paintTest(h.name); else testHost(h.name); }
  });
  $$('.keyc', box).forEach((c) => {
    const k = d.keys.find((x) => x.name === c.dataset.k);
    c.querySelector('[data-a=copy]').onclick = () => { navigator.clipboard.writeText(k.public); toast(tr('Clé publique copiée'), 'ok'); };
    c.querySelector('[data-a=del]').onclick = async () => {
      const used = d.hosts.filter((h) => keyOf(h) === k.name).map((h) => h.name);
      if (!(await confirmBox(tr('Mettre cette clé à la Corbeille ?'), `${tr('Les fichiers {name} et {name}.pub iront dans la Corbeille (récupérables).', { name: esc(k.name) })}${used.length ? `<br><br>${tr('<b>Attention :</b> elle est utilisée par {hosts}, qui ne pourront plus se connecter.', { hosts: esc(used.join(', ')) })}` : ''}`, tr('Mettre à la Corbeille'), true))) return;
      await call('ssh_delete_key', { name: k.name }); toast(tr('Clé mise à la Corbeille'), 'ok'); envSsh();
    };
  });
}
function paintTest(name) {
  const r = sshTests[name];
  const row = $$('#envbody .tr[data-n]').find((x) => x.dataset.n === name); if (!row || !r) return;
  row.querySelector('[data-dot]').className = 'sdot ' + (r.pending ? 'wait spinning' : r.ok ? 'ok' : 'bad');
  row.querySelector('[data-st]').innerHTML = r.pending ? `<span class="dim">${tr('Test en cours…')}</span>`
    : `<span class="${r.ok ? 'okt' : 'badt'}" title="${esc(r.message)}">${esc(r.message)}</span>${r.auth ? `<small class="${r.auth.ok ? 'okt' : 'badt'}">${esc(r.auth.message)}</small>` : ''}`;
}
async function testHost(name, auth) {
  sshTests[name] = { pending: true }; paintTest(name);
  const r = await invoke('ssh_test', { name }).catch((e) => ({ ok: false, message: String(e) }));
  if (auth && r.ok) r.auth = await invoke('ssh_auth_test', { name }).catch((e) => ({ ok: false, message: String(e) }));
  sshTests[name] = r; paintTest(name);
}
function openHostEditor(h) {
  const isNew = !h || h._new;
  h = h || { name: '', hostname: '', user: '', port: '', identityfile: '', extra: '' };
  const keys = S.sshDetail?.keys || [];
  const body = el(`<div>
    <div class="irow2"><div class="field"><label>${tr('Nom court (alias)')}</label><input class="inp mono" id="he-name" value="${esc(h.name)}" placeholder="${esc(tr('ex. {example}', { example: 'vps' }))}"></div>
      <div class="field"><label>${tr('Adresse (IP ou domaine)')}</label><input class="inp mono" id="he-host" value="${esc(h.hostname || '')}" placeholder="${esc(tr('ex. {example}', { example: '51.38.0.12' }))}"></div></div>
    <div class="irow2"><div class="field"><label>${tr('Utilisateur')}</label><input class="inp mono" id="he-user" value="${esc(h.user || '')}" placeholder="${esc(tr('ex. {example}', { example: 'ubuntu' }))}"></div>
      <div class="field"><label>${tr('Port')}</label><input class="inp mono" id="he-port" value="${esc(h.port || '')}" placeholder="22"></div></div>
    <div class="field"><label>${tr('Clé')}</label><select class="inp" id="he-key"><option value="">${tr('Automatique (clés par défaut)')}</option>${keys.map((k) => `<option value="~/.ssh/${esc(k.name)}" ${keyOf(h) === k.name ? 'selected' : ''}>${esc(k.name)} · ${esc(k.type)}</option>`).join('')}</select></div>
    <div class="field"><label>${tr('Options avancées (une par ligne, facultatif)')}</label><textarea class="inp ta mono" id="he-extra" rows="3" placeholder="${esc(tr('ProxyJump rebond'))}&#10;ServerAliveInterval 60">${esc(h.extra || '')}</textarea></div>
    <div class="hint">${tr('Une copie de sauvegarde de ~/.ssh/config (config.balise.bak) est faite avant chaque modification.')}</div></div>`);
  modal({ title: isNew ? tr('Ajouter un hôte SSH') : tr('Modifier {name}', { name: h.name }), body, buttons: [{ label: tr('Annuler') }, { label: tr('Enregistrer'), cls: 'pri', action: async () => {
    const req = { original: isNew ? null : h.name, name: $('#he-name', body).value.trim(), hostname: $('#he-host', body).value.trim(), user: $('#he-user', body).value.trim(), port: $('#he-port', body).value.trim(), identityfile: $('#he-key', body).value, extra: $('#he-extra', body).value };
    await call('ssh_save_host', { host: req }); toast(tr('Hôte enregistré'), 'ok'); S.env = null; delete sshTests[req.name]; envSsh();
  } }] });
}
function openKeygen() {
  const body = el(`<div><div class="field"><label>${tr('Nom du fichier')}</label><input class="inp mono" id="kg-name" value="id_ed25519_${new Date().getFullYear()}"></div>
    <div class="field"><label>${tr('Commentaire (souvent le nom de l’ordinateur)')}</label><input class="inp" id="kg-com" value=""></div>
    <div class="field"><label>${tr('Type')}</label><div class="seg inline" id="kg-t"><button data-v="ed25519" class="on">${tr('Ed25519 (recommandé)')}</button><button data-v="rsa">RSA 4096</button></div></div>
    <div class="hint">${tr('La clé est créée sans phrase de passe dans ~/.ssh. Copie ensuite la clé publique sur le serveur.')}</div></div>`);
  let t = 'ed25519';
  $$('#kg-t button', body).forEach((b) => (b.onclick = () => { t = b.dataset.v; $$('#kg-t button', body).forEach((x) => x.classList.toggle('on', x === b)); }));
  modal({ title: tr('Générer une clé SSH'), body, size: 'sm', buttons: [{ label: tr('Annuler') }, { label: tr('Générer'), cls: 'pri', action: async () => {
    const k = await call('ssh_keygen', { name: $('#kg-name', body).value.trim(), comment: $('#kg-com', body).value.trim(), kind: t });
    navigator.clipboard.writeText(k.public); toast(tr('Clé créée · clé publique copiée dans le presse-papiers'), 'ok'); envSsh();
  } }] });
}

/* ---------- Git et GitHub ---------- */
async function envGithub() {
  const d = await invoke('github_info').catch(() => null);
  const box = envBody(); if (!box || S.envTab !== 'github' || !d) return;
  const u = d.user; const id = d.identity || {};
  const userBlock = u ? `<div class="ghu">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<div class="avatar">${esc(initials(u.login))}</div>`}<div><b>${esc(u.name || u.login)}</b><small>@${esc(u.login)}${u.company ? ' · ' + esc(u.company) : ''}</small>${u.bio ? `<small>${esc(u.bio)}</small>` : ''}</div></div>
      <div class="kpis"><div><b>${fmtNum(u.public_repos)}</b><small>${tr('dépôts publics')}</small></div><div><b>${u.private_repos != null ? fmtNum(u.private_repos) : '—'}</b><small>${tr('dépôts privés')}</small></div><div><b>${fmtNum(u.followers)}</b><small>${tr('abonnés')}</small></div><div><b>${esc(u.plan || '—')}</b><small>${tr('offre')}</small></div></div>
      <div class="kv">${tr('Membre depuis')}<span class="s">${u.created ? esc(new Date(u.created).toLocaleDateString(I18N.locale, { month: 'long', year: 'numeric' })) : '—'}</span></div>`
    : `<div class="dim" style="font-size:13px;margin-bottom:8px">${tr('Aucun compte GitHub connecté via GitHub CLI.')}</div>`;
  box.innerHTML = `<div class="grid2">
    <div class="card pc"><h3><span class="hi">${svg('git')}</span>${tr('Compte GitHub')}<span class="grow"></span>${d.gh ? `<button class="btn sm pri" id="gh-login">${ico('plus')}${d.accounts.length ? tr('Ajouter un compte') : tr('Se connecter')}</button>` : ''}</h3>
      ${d.gh ? userBlock : `<div class="warnbox">${tr('GitHub CLI (gh) n’est pas installé. Il sert à se connecter à GitHub, créer des dépôts et des pull requests depuis l’IA.')}</div><button class="btn sm pri" id="gh-install">${ico('download')}${tr('Installer GitHub CLI')}</button>`}
      ${d.accounts.map((a) => `<div class="li"><span class="dot ${a.active ? '' : 'off'}"></span><div class="lt"><b>${esc(a.login)}${a.active ? ' · ' + tr('actif') : ''}</b><small>${tr('Autorisations : {scopes}', { scopes: esc(a.scopes || '—') })}</small></div>
        ${u?.url && a.login === u.login ? `<button class="btn xs soft" data-open="${esc(u.url)}">${tr('Profil')}</button>` : ''}<button class="btn xs danger-soft" data-out="${esc(a.login)}">${tr('Déconnecter')}</button></div>`).join('')}
      ${d.gcm.filter((g) => !d.accounts.some((a) => a.login === g)).map((g) => `<div class="li"><span class="dot"></span><div class="lt"><b>${esc(g)}</b><small>${tr('Enregistré dans Git Credential Manager (git push / pull)')}</small></div><button class="btn xs danger-soft" data-out="${esc(g)}">${tr('Déconnecter')}</button></div>`).join('')}
    </div>
    <div class="card pc"><h3><span class="hi">${svg('user')}</span>${tr('Identité Git')}</h3>
      <p class="dim" style="font-size:13px;margin:0 0 12px">${tr('Le nom et l’e-mail inscrits dans chaque commit, sur tous les projets.')}</p>
      <div class="field"><label>${tr('Nom')}</label><input class="inp" id="gi-name" value="${esc(id.name || '')}"></div>
      <div class="field"><label>${tr('E-mail')}</label><input class="inp" id="gi-mail" value="${esc(id.email || '')}"></div>
      <div class="irow"><span class="dim" style="font-size:12.5px">${id.version ? `Git ${esc(id.version)}` : tr('Git non installé')}</span><span class="grow"></span><button class="btn sm pri" id="gi-save">${tr('Enregistrer')}</button></div></div></div>`;
  hydrate(box);
  $('#gh-login') && ($('#gh-login').onclick = () => { call('open_console', { action: 'gh-login' }); toast(tr('Suis les étapes dans la fenêtre qui s’est ouverte, puis rouvre cet onglet.'), 'info'); });
  $('#gh-install') && ($('#gh-install').onclick = () => call('open_console', { action: 'gh-install' }));
  $$('[data-open]', box).forEach((b) => (b.onclick = () => call('open_path', { target: b.dataset.open })));
  $$('[data-out]', box).forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox(tr('Déconnecter ce compte GitHub ?'), tr('« {login} » sera déconnecté de GitHub CLI et de Git Credential Manager sur cet ordinateur.', { login: esc(b.dataset.out) }), tr('Déconnecter'), true))) return;
    await call('github_logout', { login: b.dataset.out }); toast(tr('Compte déconnecté'), 'ok'); S.env = null; envGithub();
  }));
  $('#gi-save').onclick = async () => { await call('git_identity', { name: $('#gi-name').value, email: $('#gi-mail').value }); toast(tr('Identité Git enregistrée'), 'ok'); S.env = null; };
}

/* ---------- MCP ---------- */
async function envMcp(force) {
  const list = await invoke('mcp_list').catch(() => []);
  if (!envBody() || S.envTab !== 'mcp') return;
  if (force || !S.mcpHealth) {
    S.mcpHealth = null;
    invoke('mcp_health').then((h) => { S.mcpHealth = h; if (S.envTab === 'mcp' && envBody()) paintMcp(list); }).catch((e) => { S.mcpHealth = { error: String(e), servers: [] }; });
  }
  paintMcp(list);
}
function paintMcp(list) {
  const box = envBody(); if (!box) return;
  const H = S.mcpHealth?.servers || [];
  const hOf = (n) => H.find((h) => h.name === n);
  const known = new Set(list.map((m) => m.name));
  const extra = H.filter((h) => !known.has(h.name));
  const projName = (path) => S.projects.find((p) => norm(p.path) === norm(path))?.name || path.split(/[\\/]/).pop();
  const badge = (m) => {
    if (!m.enabled) return `<span class="badge">${tr('Désactivé')}</span>`;
    if (!S.mcpHealth) return `<span class="badge"><span class="spin xs"></span> ${tr('Vérification…')}</span>`;
    const h = hOf(m.name);
    if (!h) return `<span class="badge" data-tip="${esc(tr('Seuls les serveurs globaux et ceux du dossier personnel sont vérifiés'))}">${tr('Non vérifié')}</span>`;
    return stateBadge(h.state, h.status);
  };
  box.innerHTML = `<div class="card pc"><h3><span class="hi">${svg('plug')}</span>${tr('Serveurs MCP configurés')}<span class="badge">${list.length}</span><span class="grow"></span>
      <button class="btn sm soft" id="mcp-check">${ico('reload')}${tr('Vérifier l’état')}</button><button class="btn sm pri" id="mcp-add">${ico('plus')}${tr('Ajouter un serveur')}</button></h3>
    <div class="tbl">${list.map((m, i) => `<div class="tr ${m.enabled ? '' : 'off'}" data-i="${i}"><span class="toggle ${m.enabled ? 'on' : ''}" data-a="tog" data-tip="${esc(m.enabled ? tr('Désactiver') : tr('Réactiver'))}"></span>
      <div class="lt"><b>${esc(m.name)}</b><small class="mono" title="${esc(m.target)}">${esc(m.target)}</small></div>
      <span class="scope">${m.scope === 'user' ? tr('Tous les projets') : tr('Projet · {name}', { name: esc(projName(m.path)) })}</span>${badge(m)}
      <button class="ibtn sm" data-a="edit" data-tip="${esc(tr('Modifier'))}">${svg('edit')}</button><button class="ibtn sm" data-a="del" data-tip="${esc(tr('Supprimer'))}">${svg('trash')}</button></div>`).join('') || `<div class="dim" style="font-size:13px;padding:8px 0">${tr('Aucun serveur MCP configuré.')}</div>`}</div>
    ${S.mcpHealth?.error ? `<div class="warnbox">${esc(S.mcpHealth.error)}</div>` : ''}
    <div class="hint">${tr('L’état est vérifié par Claude Code lui-même (il tente une vraie connexion à chaque serveur). Désactiver retire le serveur de Claude Code mais garde sa configuration ici pour le réactiver.')}</div></div>
    ${extra.length ? `<div class="card pc" style="margin-top:14px"><h3><span class="hi">${svg('globe')}</span>${tr('Connecteurs du compte et des plugins')}<span class="badge">${extra.length}</span></h3>
      <div class="tbl">${extra.map((h) => `<div class="tr"><span class="sdot ${h.state === 'ok' ? 'ok' : h.state === 'auth' ? 'warn' : 'bad'}"></span><div class="lt"><b>${esc(h.name)}</b><small class="mono">${esc(h.target)}</small></div>${stateBadge(h.state, h.status)}</div>`).join('')}</div>
      <div class="hint">${tr('Les connecteurs claude.ai (Gmail, Slack, Notion…) se gèrent depuis ton compte sur claude.ai ; ceux des plugins, depuis l’onglet Plugins.')}</div></div>` : ''}`;
  hydrate(box);
  $('#mcp-check').onclick = () => envMcp(true);
  $('#mcp-add').onclick = () => openMcpEditor();
  $$('.tr[data-i]', box).forEach((r) => {
    const m = list[+r.dataset.i];
    r.querySelector('[data-a=tog]').onclick = async () => { await call('mcp_toggle', { name: m.name, scope: m.scope, path: m.path, enable: !m.enabled }); toast(m.enabled ? tr('Serveur désactivé (configuration conservée)') : tr('Serveur réactivé'), 'ok'); S.env = null; envMcp(!m.enabled); };
    r.querySelector('[data-a=edit]').onclick = () => openMcpEditor(m);
    r.querySelector('[data-a=del]').onclick = async () => {
      if (!(await confirmBox(tr('Supprimer ce serveur MCP ?'), tr('« {name} » sera retiré de la configuration de Claude Code. Pour le garder de côté, désactive-le plutôt.', { name: esc(m.name) }), tr('Supprimer'), true))) return;
      await call('mcp_remove', { name: m.name, scope: m.scope, path: m.path, enabled: m.enabled }); toast(tr('Serveur supprimé'), 'ok'); S.env = null; envMcp();
    };
  });
}
function openMcpEditor(m) {
  if (m && !m.enabled) return toast(tr('Réactive d’abord ce serveur pour le modifier.'), 'info');
  const c = m?.config || { type: 'stdio', command: '', args: [] };
  const kvText = (o, sep) => Object.entries(o || {}).map(([k, v]) => `${k}${sep}${v}`).join('\n');
  const body = el(`<div>
    <div class="irow2"><div class="field"><label>${tr('Nom')}</label><input class="inp mono" id="me-name" value="${esc(m?.name || '')}" placeholder="${esc(tr('ex. {example}', { example: 'github' }))}"></div>
      <div class="field"><label>${tr('Disponible dans')}</label><select class="inp" id="me-scope"><option value="user">${tr('Tous les projets')}</option>${S.projects.filter((p) => p.status !== 'archivé').map((p) => `<option value="${esc(p.path)}" ${m?.scope === 'local' && norm(m.path) === norm(p.path) ? 'selected' : ''}>${tr('Projet · {name}', { name: esc(p.name) })}</option>`).join('')}</select></div></div>
    <div class="field"><label>${tr('Type')}</label><div class="seg inline" id="me-type"><button data-v="stdio">${tr('Commande locale')}</button><button data-v="http">${tr('URL (HTTP)')}</button><button data-v="sse">${tr('URL (SSE)')}</button><button data-v="json">${tr('JSON brut')}</button></div></div>
    <div data-p="stdio"><div class="field"><label>${tr('Commande')}</label><input class="inp mono" id="me-cmd" value="${esc(c.command || '')}" placeholder="${esc(tr('ex. {example}', { example: 'npx' }))}"></div>
      <div class="field"><label>${tr('Arguments (un par ligne)')}</label><textarea class="inp ta mono" id="me-args" rows="3" placeholder="-y&#10;${esc(tr('nom-du-paquet'))}">${esc((c.args || []).join('\n'))}</textarea></div>
      <div class="field"><label>${tr('Variables d’environnement (CLÉ=valeur, une par ligne)')}</label><textarea class="inp ta mono" id="me-env" rows="2">${esc(kvText(c.env, '='))}</textarea></div></div>
    <div data-p="url"><div class="field"><label>URL</label><input class="inp mono" id="me-url" value="${esc(c.url || '')}" placeholder="https://…/mcp"></div>
      <div class="field"><label>${tr('En-têtes (Nom: valeur, un par ligne)')}</label><textarea class="inp ta mono" id="me-head" rows="2">${esc(kvText(c.headers, ': '))}</textarea></div></div>
    <div data-p="json"><div class="field"><label>${tr('Configuration JSON')}</label><textarea class="inp ta mono" id="me-json" rows="8">${esc(JSON.stringify(c, null, 2))}</textarea></div></div>
    <div class="hint">${tr('L’enregistrement passe par la commande officielle « claude mcp » : la configuration de Claude Code reste cohérente.')}</div></div>`);
  let t = c.url ? (c.type === 'sse' ? 'sse' : 'http') : 'stdio';
  const show = () => { $$('#me-type button', body).forEach((b) => b.classList.toggle('on', b.dataset.v === t)); $$('[data-p]', body).forEach((p) => (p.style.display = p.dataset.p === (t === 'stdio' ? 'stdio' : t === 'json' ? 'json' : 'url') ? '' : 'none')); };
  $$('#me-type button', body).forEach((b) => (b.onclick = () => { t = b.dataset.v; show(); }));
  show();
  const lines = (id) => $(id, body).value.split('\n').map((x) => x.trim()).filter(Boolean);
  const pairs = (id, sep) => Object.fromEntries(lines(id).filter((l) => l.includes(sep)).map((l) => [l.slice(0, l.indexOf(sep)).trim(), l.slice(l.indexOf(sep) + 1).trim()]));
  modal({ title: m ? tr('Modifier {name}', { name: m.name }) : tr('Ajouter un serveur MCP'), body, size: 'wide', buttons: [{ label: tr('Annuler') }, { label: tr('Enregistrer'), cls: 'pri', action: async () => {
    let config;
    if (t === 'json') { try { config = JSON.parse($('#me-json', body).value); } catch (e) { toast(tr('JSON invalide : {error}', { error: e.message }), 'err'); return false; } }
    else if (t === 'stdio') { config = { type: 'stdio', command: $('#me-cmd', body).value.trim(), args: lines('#me-args') }; const env = pairs('#me-env', '='); if (Object.keys(env).length) config.env = env; }
    else { config = { type: t, url: $('#me-url', body).value.trim() }; const h = pairs('#me-head', ':'); if (Object.keys(h).length) config.headers = h; }
    const sc = $('#me-scope', body).value;
    await call('mcp_save', { req: { original: m ? m.name : null, name: $('#me-name', body).value.trim(), scope: sc === 'user' ? 'user' : 'local', path: sc === 'user' ? '' : sc, config } });
    toast(tr('Serveur enregistré'), 'ok'); S.env = null; envMcp(true);
  } }] });
}

/* ---------- Skills ---------- */
async function envSkills() {
  S.skillSort ||= LS.get('skillSort', 'uses');
  const list = await invoke('skills_list').catch(() => []);
  const box = envBody(); if (!box || S.envTab !== 'skills') return;
  const monthAgo = Date.now() - 30 * 86400e3;
  const never = list.filter((s) => !s.uses).length, recent = list.filter((s) => s.last_used > monthAgo).length;
  box.innerHTML = `<div class="stats three">
      <div class="card stat"><div class="si">${svg('spark')}</div><div class="l">${tr('Skills installés')}</div><div class="v">${list.length}</div><div class="f">${tr('{perso} perso · {plugin} via des plugins', { perso: list.filter((s) => s.source === 'perso').length, plugin: list.filter((s) => s.source === 'plugin').length })}</div></div>
      <div class="card stat"><div class="si">${svg('bolt')}</div><div class="l">${tr('Utilisés ces 30 derniers jours')}</div><div class="v">${recent}</div><div class="f">${tr('d’après le suivi de Claude Code')}</div></div>
      <div class="card stat"><div class="si">${svg('archive')}</div><div class="l">${tr('Jamais utilisés')}</div><div class="v">${never}</div><div class="f">${tr('candidats au rangement')}</div></div></div>
    <div class="card pc"><h3><span class="hi">${svg('spark')}</span>${tr('Skills')}<span class="grow"></span>
      <div class="pfilter mini">${svg('search')}<input id="sk-q" placeholder="${esc(tr('Filtrer'))}" spellcheck="false" value="${esc(S.skillQ || '')}"></div>
      <div class="seg inline" id="sk-sort"><button data-v="uses">${tr('Plus utilisés')}</button><button data-v="recent">${tr('Récents')}</button><button data-v="never">${tr('Jamais utilisés')}</button><button data-v="name">${tr('Nom')}</button></div></h3>
      <div class="tbl" id="sk-list"></div>
      <div class="hint">${tr('Désactiver range le skill de côté (l’IA ne le voit plus) sans le supprimer. Supprimer l’envoie dans la Corbeille. Les skills des plugins se gèrent avec leur plugin.')}</div></div>`;
  hydrate(box);
  const verdict = (s) => !s.uses ? `<span class="badge">${tr('Jamais utilisé')}</span>` : s.last_used > monthAgo ? (s.uses >= 5 ? `<span class="badge ok">${tr('Très utile')}</span>` : `<span class="badge ok">${tr('Utilisé')}</span>`) : `<span class="badge warn">${tr('Plus utilisé')}</span>`;
  const max = Math.max(1, ...list.map((s) => s.uses));
  const draw = () => {
    const q = norm(S.skillQ || '');
    let l = list.filter((s) => !q || norm(s.name + ' ' + (s.description || '') + ' ' + s.plugin).includes(q));
    if (S.skillSort === 'uses') l.sort((a, b) => b.uses - a.uses || (b.last_used || 0) - (a.last_used || 0));
    if (S.skillSort === 'recent') l.sort((a, b) => (b.last_used || 0) - (a.last_used || 0));
    if (S.skillSort === 'never') l = l.filter((s) => !s.uses);
    if (S.skillSort === 'name') l.sort((a, b) => a.name.localeCompare(b.name));
    const lb = $('#sk-list');
    lb.innerHTML = l.map((s, i) => `<div class="tr ${s.enabled ? '' : 'off'}" data-i="${list.indexOf(s)}">
      ${s.source === 'perso' ? `<span class="toggle ${s.enabled ? 'on' : ''}" data-a="tog" data-tip="${esc(s.enabled ? tr('Désactiver') : tr('Réactiver'))}"></span>` : `<span class="toggle on locked" data-tip="${tr('Géré par le plugin {name}', { name: esc(s.plugin) })}"></span>`}
      <div class="lt"><b>${esc(s.name)}</b><small>${esc((s.description || '').slice(0, 150))}</small></div>
      <span class="scope">${s.source === 'perso' ? tr('Perso') : tr('Plugin · {name}', { name: esc(s.plugin.split('@')[0]) })}</span>
      <span class="use" data-tip="${esc(s.uses ? trn(s.uses, '{n} utilisation, dernière il y a {ago}', '{n} utilisations, dernière il y a {ago}', { ago: msAgo(s.last_used) }) : tr('Jamais utilisé'))}"><span class="mini"><i style="width:${(s.uses / max) * 100}%"></i></span>${s.uses || '—'}</span>
      ${verdict(s)}<button class="btn xs soft" data-a="det">${tr('Détails')}</button>
      ${s.source === 'perso' ? `<button class="ibtn sm" data-a="del" data-tip="${esc(tr('Mettre à la Corbeille'))}">${svg('trash')}</button>` : '<span class="ibtn sm ph"></span>'}</div>`).join('') || `<div class="dim" style="font-size:13px;padding:8px 0">${tr('Aucun skill.')}</div>`;
    $$('.tr', lb).forEach((r) => {
      const s = list[+r.dataset.i];
      r.querySelector('[data-a=det]').onclick = () => openSkill(s);
      const tg = r.querySelector('[data-a=tog]'); if (tg) tg.onclick = async () => { await call('skill_toggle', { path: s.path, enable: !s.enabled }); toast(s.enabled ? tr('Skill désactivé (rangé de côté)') : tr('Skill réactivé'), 'ok'); S.env = null; envSkills(); };
      const dl = r.querySelector('[data-a=del]'); if (dl) dl.onclick = () => deleteSkill(s);
    });
  };
  $$('#sk-sort button').forEach((b) => { b.classList.toggle('on', b.dataset.v === S.skillSort); b.onclick = () => { S.skillSort = b.dataset.v; LS.set('skillSort', S.skillSort); $$('#sk-sort button').forEach((x) => x.classList.toggle('on', x === b)); draw(); }; });
  $('#sk-q').oninput = (e) => { S.skillQ = e.target.value; draw(); };
  draw();
}
async function deleteSkill(s) {
  if (!(await confirmBox(tr('Mettre ce skill à la Corbeille ?'), `${tr('Le dossier du skill « {name} » ira dans la Corbeille (récupérable).', { name: esc(s.name) })} ${s.uses ? trn(s.uses, 'Il a été utilisé 1 fois, la dernière il y a {ago}.', 'Il a été utilisé {n} fois, la dernière il y a {ago}.', { ago: esc(msAgo(s.last_used)) }) : tr('Il n’a jamais été utilisé.')}`, tr('Mettre à la Corbeille'), true))) return false;
  await call('skill_delete', { path: s.path }); toast(tr('Skill mis à la Corbeille'), 'ok'); S.env = null; envSkills(); return true;
}
async function openSkill(s) {
  const d = await call('skill_detail', { path: s.path });
  const body = el(`<div><div class="skmeta"><span class="tg">${s.source === 'perso' ? tr('Skill perso') : tr('Plugin {name}', { name: esc(s.plugin) })}</span><span class="tg">${s.uses ? trn(s.uses, '{n} utilisation · dernière il y a {ago}', '{n} utilisations · dernière il y a {ago}', { ago: esc(msAgo(s.last_used)) }) : tr('Jamais utilisé')}</span><span class="tg">${trn(d.files.length, '{n} fichier · {size}', '{n} fichiers · {size}', { size: esc(fmtSize(s.size)) })}</span>${s.enabled ? '' : `<span class="tg">${tr('Désactivé')}</span>`}</div>
    <div class="md skmd">${mdSafe(d.content.replace(/^---[\s\S]*?---\s*/, ''))}</div>
    <details class="skfiles"><summary>${tr('Fichiers')}</summary>${d.files.map((f) => `<div class="kv"><span class="mono">${esc(f.path)}</span><span class="s">${esc(fmtSize(f.size))}</span></div>`).join('')}</details></div>`);
  const left = el(`<div><button class="btn soft">${ico('folder')}${tr('Ouvrir le dossier')}</button></div>`);
  left.firstElementChild.onclick = () => call('open_path', { target: s.path });
  modal({ title: s.name, body, size: 'wide', left, buttons: [
    s.source === 'perso' && { label: s.enabled ? tr('Désactiver') : tr('Réactiver'), action: async () => { await call('skill_toggle', { path: s.path, enable: !s.enabled }); envSkills(); } },
    s.source === 'perso' && { label: tr('Mettre à la Corbeille'), cls: 'danger-soft', action: async () => { await deleteSkill(s); } },
    { label: tr('Fermer'), cls: 'pri' },
  ].filter(Boolean) });
}

/* ---------- Plugins ---------- */
async function envPlugins() {
  const list = await invoke('plugins_list').catch(() => []);
  const box = envBody(); if (!box || S.envTab !== 'plugins') return;
  box.innerHTML = `<div class="card pc"><h3><span class="hi">${svg('puzzle')}</span>${tr('Plugins Claude Code')}<span class="badge">${list.length}</span></h3>
    <div class="tbl">${list.map((p, i) => `<div class="tr ${p.enabled ? '' : 'off'}" data-i="${i}"><span class="toggle ${p.enabled ? 'on' : ''}" data-a="tog" data-tip="${esc(p.enabled ? tr('Désactiver') : tr('Activer'))}"></span>
      <div class="lt"><b>${esc(p.name)} <span class="dim" style="font-weight:400">${p.version ? 'v' + esc(p.version) : ''}</span></b><small>${esc(p.description || p.marketplace)}</small></div>
      <span class="scope">${[p.skills && trn(p.skills, '{n} skill', '{n} skills'), p.agents && trn(p.agents, '{n} agent', '{n} agents'), p.commands && trn(p.commands, '{n} commande', '{n} commandes')].filter(Boolean).join(' · ') || esc(p.marketplace)}</span>
      <span class="use" data-tip="${esc(p.last_used ? tr('Dernière utilisation il y a {ago}', { ago: msAgo(p.last_used) }) : '')}">${p.uses ? tr('{n} util.', { n: fmtNum(p.uses) }) : '—'}</span>
      <button class="ibtn sm" data-a="more" aria-label="${esc(tr('Plus d’actions'))}">${svg('more')}</button></div>`).join('') || `<div class="dim" style="font-size:13px;padding:8px 0">${tr('Aucun plugin installé.')}</div>`}</div>
    <div class="hint">${tr('Activer ou désactiver un plugin prend effet dans les nouvelles sessions.')}</div></div>`;
  hydrate(box);
  $$('.tr[data-i]', box).forEach((r) => {
    const p = list[+r.dataset.i];
    const act = async (a, msg) => { r.style.opacity = 0.5; try { await call('plugin_action', { key: p.key, action: a }); toast(msg, 'ok'); } finally { S.env = null; envPlugins(); } };
    r.querySelector('[data-a=tog]').onclick = () => act(p.enabled ? 'disable' : 'enable', p.enabled ? tr('Plugin désactivé') : tr('Plugin activé'));
    r.querySelector('[data-a=more]').onclick = (e) => showMenu(e.currentTarget, [
      { icon: 'folder', text: tr('Ouvrir le dossier'), run: () => call('open_path', { target: p.path }) },
      '-', { icon: 'trash', text: tr('Désinstaller…'), danger: true, run: async () => { if (await confirmBox(tr('Désinstaller ce plugin ?'), tr('« {name} » et ses skills, agents et commandes seront retirés de Claude Code.', { name: esc(p.name) }), tr('Désinstaller'), true)) act('uninstall', tr('Plugin désinstallé')); } },
    ], { alignRight: true });
  });
}
