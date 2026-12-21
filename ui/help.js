/* ============================================================ aide : choisir son IA, installer son outil, signaler un problème */

/* ---------- Outils en ligne de commande utilisés par les connexions (tous au même niveau) ---------- */
// auto : Balise sait lancer l'installateur officiel de l'outil.
const AI_TOOLS = {
  claude: { name: 'Claude Code', by: 'Anthropic', auto: true },
  codex: { name: 'Codex CLI', by: 'OpenAI', auto: true, npm: true },
  gemini: { name: 'Gemini CLI', by: 'Google', auto: true, npm: true },
  opencode: { name: 'OpenCode', by: 'SST', auto: true, npm: true },
  vibe: { name: 'Mistral Vibe', by: 'Mistral AI' },
};
/** Commande lancée par une connexion : son propre outil (Codex, Gemini…) ou le moteur des API compatibles. */
function toolOf(p) {
  if (p?.kind === 'cli') return (p.cli || '').trim().split(/\s+/)[0] || '';
  return (S.settings.claude_cmd || 'claude').trim().split(/\s+/)[0];
}
const toolKey = (cmd) => cmd.split(/[\\/]/).pop().replace(/\.(exe|cmd|bat)$/i, '').toLowerCase();

let setupAsked = false;
/** Au démarrage : si l'outil de la connexion active manque, aider à choisir et installer (une fois par lancement). */
async function checkSetup() {
  if (setupAsked) return; setupAsked = true;
  const p = activeProvider(); const cmd = toolOf(p); if (!cmd) return;
  const st = await invoke('tool_status', { cmd }).catch(() => null);
  if (!st || st.found) return;
  // Rien de configuré (premier lancement) : on laisse choisir l'IA, sans en imposer aucune.
  const fresh = !S.providers.some((x) => x.kind !== 'claude');
  if (fresh && p.kind === 'claude') openWelcome(); else ensureTool(p, st);
}

/** Écran « Choisis ton IA » : toutes les connexions présentées à égalité. */
function openWelcome() {
  if ($('#layer .wel')) return;
  // Chaque outil en ligne de commande a sa propre carte, au même rang que les autres connexions.
  const CLI_CARDS = { codex: ['#10A37F', 'Cx', 'GPT et modèles OpenAI'], gemini: ['#4285F4', 'G', 'Modèles Gemini de Google'], vibe: ['#FA520F', 'M', 'Modèles Mistral AI'], opencode: ['#111827', 'OC', 'Outil libre, compatible avec de nombreux fournisseurs'] };
  const card = (attrs, icon, label, sub) => `<button class="kind" ${attrs}>${icon}<div><b>${esc(label)}</b><small>${esc(sub)}</small></div></button>`;
  const cards = [
    ...Object.entries(PROVIDER_KINDS).filter(([k]) => k !== 'cli').map(([k, d]) => card(`data-k="${k}"`, provIcon({ kind: k }, 40), tr(d.label), tr(d.sub))),
    ...CLI_PRESETS.map(([n, c]) => { const [col, mono, sub] = CLI_CARDS[c] || ['#0F766E', '>_', '']; return card(`data-k="cli" data-c="${c}"`, `<span class="pvi" style="--c:${col};width:40px;height:40px">${esc(mono)}</span>`, n, tr(sub)); }),
    card('data-k="cli"', provIcon({ kind: 'cli' }, 40), tr(PROVIDER_KINDS.cli.label), tr('Tout autre outil IA qui se lance dans un terminal')),
  ];
  const body = el(`<div class="wel">
    <p class="wel-intro">${tr('{app} fonctionne avec l’IA de ton choix : abonnement, clé API, modèle local ou outil en ligne de commande. Tu pourras en ajouter d’autres et changer à tout moment.', { app: esc(appName()) })}</p>
    <div class="kinds">${cards.join('')}</div>
  </div>`);
  const v = modal({ title: tr('Avec quelle IA veux-tu travailler ?'), body, size: 'wide', buttons: [{ label: tr('Plus tard') }] });
  $$('.kind', body).forEach((b) => (b.onclick = async () => {
    v.close();
    const k = b.dataset.k;
    if (k === 'claude') {
      const p = S.providers.find((x) => x.kind === 'claude');
      if (p && S.settings.active_provider !== p.id) await activateProvider(p.id);
      if (await ensureTool(p)) claudeLogin();
    } else {
      openProviderEditor(k);
      // Outil choisi sur l'écran d'accueil : on présélectionne son modèle dans le formulaire.
      if (b.dataset.c) [...document.querySelectorAll(`#layer .tgb[data-c="${b.dataset.c}"]`)].pop()?.click();
    }
  }));
}

function claudeLogin() {
  call('open_console', { action: 'claude-login' });
  toast(tr('Termine la connexion dans la fenêtre qui vient de s’ouvrir.'), 'info');
  setTimeout(loadAccount, 20000);
}

/** Vérifie que l'outil d'une connexion est installé ; sinon propose de l'installer. Renvoie true s'il est prêt. */
async function ensureTool(p, st) {
  const cmd = toolOf(p); if (!cmd) return true;
  st ||= await invoke('tool_status', { cmd }).catch(() => null);
  if (!st || st.found) return true;
  return new Promise((done) => openToolInstall(p, cmd, st, done));
}

function openToolInstall(p, cmd, st, done) {
  const key = toolKey(cmd); const t = AI_TOOLS[key] || { name: cmd };
  const compat = p.kind !== 'claude' && p.kind !== 'cli';
  const needGit = key === 'claude' && OS_NAME === 'Windows' && !st.git;
  const needNode = t.npm && !st.npm;
  const canAuto = t.auto && !needNode;
  const body = el(`<div class="ci">
    <div class="ci-hero">${provIcon(p, 40)}<p>${tr('La connexion <b>{conn}</b> fonctionne avec l’outil <b>{tool}</b>{by}, qui n’est pas encore installé sur cet ordinateur.', { conn: esc(p.name), tool: esc(t.name), by: t.by ? ` (${esc(t.by)})` : '' })}</p></div>
    ${compat ? `<p class="ci-note">${svg('info')}<span>${tr('Il sert uniquement de moteur pour piloter l’IA dans tes dossiers : c’est bien {conn} qui répond, et aucun compte {by} n’est nécessaire.', { conn: esc(p.name), by: esc(t.by) })}</span></p>` : ''}
    ${canAuto ? `<ul class="ci-pts">
      <li>${svg('shield')}<span>${tr('Installateur officiel de l’outil')}</span></li>
      <li>${svg('clock')}<span>${tr('Environ une minute, sans droits administrateur')}</span></li>
    </ul>` : ''}
    ${needNode ? `<div class="ci-warn">${svg('alert')}<span>${tr('{tool} s’installe avec <b>Node.js</b>, qui n’est pas installé.', { tool: esc(t.name) })} <button class="lnk" id="ci-node">${tr('Télécharger Node.js')}</button></span></div>` : ''}
    ${!t.auto ? `<p class="ci-note">${svg('info')}<span>${tr('Installe {tool} en suivant sa documentation, puis relance la session.', { tool: esc(t.name) })}</span></p>` : ''}
    ${needGit ? `<div class="ci-warn">${svg('alert')}<span>${tr('Sous Windows, cet outil a besoin de <b>Git</b> pour exécuter des commandes, et il n’est pas installé.')} <button class="lnk" id="ci-git">${tr('Installer Git')}</button></span></div>` : ''}
    <pre class="ci-log" hidden></pre>
  </div>`);
  const log = body.querySelector('.ci-log');
  body.querySelector('#ci-git')?.addEventListener('click', () => { call('open_console', { action: 'git-install' }); toast(tr('Suis l’installation dans la fenêtre qui vient de s’ouvrir.'), 'info'); });
  body.querySelector('#ci-node')?.addEventListener('click', () => call('open_path', { target: 'https://nodejs.org/', reveal: false }));
  let ok = false;
  const v = modal({ title: tr('Préparer la connexion {conn}', { conn: p.name }), body, onClose: () => done(ok), buttons: [
    { label: tr('Plus tard') },
    canAuto && { label: tr('Installer {tool}', { tool: t.name }), cls: 'pri', action: async () => {
      log.hidden = false; log.textContent = tr('Lancement de l’installateur…') + '\n';
      const r = await new Promise((res) => {
        let un = null;
        listen('tool-install', (e) => {
          const d = e.payload || {};
          if (d.line) { log.textContent += d.line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '') + '\n'; log.scrollTop = log.scrollHeight; }
          if (d.done) { un && un(); res(d); }
        }).then((f) => { un = f; invoke('tool_install', { tool: key }).catch((e) => { un && un(); res({ ok: false, error: String(e) }); }); });
      });
      if (!r.ok) {
        log.textContent += '\n' + (r.error || tr('L’installation n’a pas abouti.'));
        toast(tr('L’installation de {tool} n’a pas abouti.', { tool: t.name }), 'err');
        return false;
      }
      ok = true;
      toast(tr('{tool} est installé{v}.', { tool: t.name, v: r.status?.version ? ` (${r.status.version})` : '' }), 'ok');
    } },
  ].filter(Boolean) });
}

/* ---------- Signaler un problème : ticket GitHub prérempli, sans donnée personnelle ---------- */
async function openReport() {
  const prov = providerOf(null);
  const cmd = toolOf(prov);
  const [sys, cl] = await Promise.all([invoke('sys_info').catch(() => ({})), cmd ? invoke('tool_status', { cmd }).catch(() => null) : null]);
  const info = [
    ['Balise', S.version || '?'],
    [tr('Système'), [sys.version, sys.arch].filter(Boolean).join(' · ') || OS_NAME],
    [tr('Langue'), I18N.lang],
    [tr('Affichage des sessions'), S.settings.session_view === 'terminal' ? 'terminal' : 'chat'],
    // Le type de connexion seulement : son nom peut avoir été personnalisé.
    [tr('Connexion IA'), prov ? prov.kind : '—'],
    [tr('Outil de la connexion'), cmd ? `${AI_TOOLS[toolKey(cmd)]?.name || toolKey(cmd)} : ${cl?.found ? cl.version || tr('installé') : tr('non installé')}` : '—'],
  ];
  const body = el(`<div class="rp">
    <div class="field"><label>${tr('Que s’est-il passé ?')}</label><textarea class="inp" rows="3" id="rp-what" placeholder="${tr('Ex. : le bouton « Envoyer » ne fait rien quand…')}"></textarea></div>
    <div class="field"><label>${tr('Comment le reproduire ?')} <span class="dim">${tr('— facultatif')}</span></label><textarea class="inp" rows="3" id="rp-steps" placeholder="${tr('1. J’ouvre un projet\n2. Je clique sur…')}"></textarea></div>
    <div class="rp-info"><b>${svg('shield')}${tr('Infos jointes automatiquement')}</b><small>${tr('Aucune donnée personnelle : ni nom, ni e-mail, ni chemin de fichier.')}</small>
      <dl>${info.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
    <p class="dim" style="font-size:12.5px;margin-top:10px">${tr('Le ticket s’ouvre sur GitHub (un compte gratuit est nécessaire). Tu pourras le relire avant de l’envoyer. Évite d’y mettre des informations privées : les tickets sont publics.')}</p>
  </div>`);
  const text = () => {
    const what = body.querySelector('#rp-what').value.trim(), steps = body.querySelector('#rp-steps').value.trim();
    const md = `### ${tr('Ce qui s’est passé')}\n${what || '…'}\n\n### ${tr('Comment le reproduire')}\n${steps || '…'}\n\n### ${tr('Infos techniques')}\n${info.map(([k, v]) => `- **${k}** : ${v}`).join('\n')}\n`;
    const title = (what.split('\n')[0] || tr('Problème')).slice(0, 90);
    return { md, title };
  };
  modal({ title: tr('Signaler un problème'), body, buttons: [
    { label: tr('Copier le texte'), action: () => { navigator.clipboard.writeText(text().md); toast(tr('Copié'), 'ok'); return false; } },
    { label: tr('Ouvrir sur GitHub'), cls: 'pri', action: () => {
      const { md, title } = text();
      const url = `https://github.com/marqcom/Balise/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(md)}`;
      invoke('open_path', { target: url.slice(0, 7800), reveal: false }).catch(() => {});
    } },
  ] });
}
