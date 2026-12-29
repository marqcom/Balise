#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[macro_use]
mod i18n_macros {
    /// Message dans la langue de l'utilisateur : tr!("français", "english").
    macro_rules! tr {
        ($fr:expr, $en:expr) => {
            if crate::util::is_en() { $en } else { $fr }
        };
    }
}
mod archive;
mod updater;
mod automations;
mod backup;
mod organize;
mod claude_data;
mod envinfo;
mod fsops;
mod gitinfo;
mod manage;
mod mcp;
mod providers;
mod pty;
mod chat;
mod store;
mod util;

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use store::{Agent, Project, Provider, Settings};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use util::*;

pub struct AppState {
    pub store: Mutex<store::Store>,
    pub ptys: pty::PtyManager,
    pub chats: chat::Chats,
    pub port: Mutex<u16>,
}

type St<'a> = State<'a, Arc<AppState>>;

fn project(st: &AppState, id: &str) -> Result<Project, String> {
    st.store.lock().unwrap().get(id).cloned().ok_or_else(|| "Projet introuvable".to_string())
}
/// Contexte d'une session : un projet, une machine (« machine:<hôte> ») ou une conversation libre (« free »).
fn context(st: &AppState, id: &str) -> Result<Project, String> {
    if let Some(host) = id.strip_prefix("machine:") {
        return Ok(Project { id: id.into(), name: host.into(), path: home().to_string_lossy().into(), ..Default::default() });
    }
    if id == organize::ORGANIZER_ID {
        // Dossier de travail dédié (le dossier personnel déclencherait l'avertissement de confiance à chaque fois).
        let d = data_dir().join("organizer");
        let _ = std::fs::create_dir_all(&d);
        return Ok(Project { id: id.into(), name: "Tri automatique".into(), path: d.to_string_lossy().into(), ..Default::default() });
    }
    if id == "free" {
        let d = data_dir().join("conversations");
        let _ = std::fs::create_dir_all(&d);
        return Ok(Project { id: "free".into(), name: "Conversation libre".into(), path: d.to_string_lossy().into(), ..Default::default() });
    }
    project(st, id)
}
fn note_shared(st: &St, p: &Project) -> bool {
    let Some(n) = &p.note_path else { return false };
    st.store.lock().unwrap().projects.iter().any(|x| x.id != p.id && x.note_path.as_ref().map(|m| norm(Path::new(m)) == norm(Path::new(n))).unwrap_or(false))
}
fn used_notes(st: &St) -> Vec<String> {
    st.store.lock().unwrap().projects.iter().filter_map(|p| p.note_path.clone()).collect()
}
fn settings(st: &St) -> Settings {
    st.store.lock().unwrap().settings.clone()
}
fn save(st: &St) -> Result<(), String> {
    st.store.lock().unwrap().save()
}

// ---------- État & projets ----------
#[tauri::command]
fn get_state(st: St) -> Value {
    let s = st.store.lock().unwrap();
    json!({"projects": s.projects, "settings": s.settings, "onboarded": s.onboarded, "port": *st.port.lock().unwrap(), "data_dir": data_dir(),
           "providers": s.providers, "agents": s.agents, "spaces": s.spaces, "tasks": s.tasks, "version": env!("CARGO_PKG_VERSION")})
}

/// Note de cette version, embarquée à la compilation : lisible sans connexion.
#[tauri::command]
fn release_notes() -> &'static str {
    updater::NOTES
}

#[tauri::command]
async fn project_stats(st: St<'_>) -> Result<HashMap<String, claude_data::Stats>, String> {
    let ps: Vec<Project> = st.store.lock().unwrap().projects.clone();
    Ok(ps.iter().map(|p| (p.id.clone(), claude_data::stats_for(&p.path))).collect())
}

#[tauri::command]
async fn discover(st: St<'_>) -> Result<Vec<claude_data::Discovered>, String> {
    let s = settings(&st);
    Ok(claude_data::discover(&s.vault_path, &s.vault_projects_dir))
}

#[tauri::command]
fn add_projects(st: St, projects: Vec<Project>) -> Result<Vec<Project>, String> {
    let mut out = vec![];
    {
        let mut s = st.store.lock().unwrap();
        for mut p in projects {
            if s.projects.iter().any(|x| norm(Path::new(&x.path)) == norm(Path::new(&p.path))) {
                continue;
            }
            p.id = uuid::Uuid::new_v4().to_string();
            p.created = now_iso();
            if p.status.is_empty() {
                p.status = "en cours".into();
            }
            s.projects.push(p.clone());
            out.push(p);
        }
        s.onboarded = true;
    }
    save(&st)?;
    Ok(out)
}

fn note_template(p: &Project) -> String {
    let mut tags = vec!["projet".to_string()];
    tags.extend(p.tags.iter().map(|t| slugify(t).to_lowercase()));
    format!(
        "---\ntitle: {}\nupdated: {}\nstatus: en-cours\ntags: [{}]\n---\n\n# {}\n\nDossier : `{}`\n\n## Objectif\n{}\n\n## État actuel\n\n## Décisions\n\n## Prochaines étapes\n\n## Infos techniques\n",
        p.name,
        chrono::Local::now().format("%Y-%m-%d"),
        tags.join(", "),
        p.name,
        p.path,
        p.description
    )
}

fn make_note(p: &mut Project, s: &Settings) -> Result<(), String> {
    // Sans Vault Obsidian, les notes vivent dans les données de Balise (Obsidian reste facultatif).
    let d = if s.vault_path.is_empty() { data_dir().join("notes").join(slugify(&p.name)) } else { Path::new(&s.vault_path).join(&s.vault_projects_dir).join(slugify(&p.name)) };
    let f = d.join("README.md");
    if !f.exists() {
        fsops::write_text(&f.to_string_lossy(), &note_template(p))?;
    }
    p.note_path = Some(f.to_string_lossy().into());
    Ok(())
}

#[derive(Deserialize)]
struct NewProject {
    name: String,
    path: String,
    tags: Vec<String>,
    color: String,
    description: String,
    create_folder: bool,
    create_note: bool,
    #[serde(default)]
    space_id: String,
    #[serde(default)]
    parent_id: String,
    #[serde(default)]
    icon: String,
}

#[tauri::command]
fn create_project(st: St, req: NewProject) -> Result<Project, String> {
    let path = Path::new(&req.path);
    if !path.exists() {
        if req.create_folder {
            std::fs::create_dir_all(path).map_err(e2s)?;
        } else {
            return Err("Le dossier n'existe pas.".into());
        }
    }
    if st.store.lock().unwrap().projects.iter().any(|x| norm(Path::new(&x.path)) == norm(path)) {
        return Err("Ce dossier est déjà un projet.".into());
    }
    let s = settings(&st);
    let mut p = Project {
        id: uuid::Uuid::new_v4().to_string(),
        name: req.name,
        path: req.path,
        tags: req.tags,
        color: req.color,
        description: req.description,
        space_id: req.space_id,
        parent_id: req.parent_id,
        icon: req.icon,
        status: "en cours".into(),
        created: now_iso(),
        ..Default::default()
    };
    p.note_path = claude_data::find_vault_note(&s.vault_path, &s.vault_projects_dir, &p.name);
    if req.create_note && p.note_path.is_none() {
        make_note(&mut p, &s)?;
    }
    st.store.lock().unwrap().upsert(p.clone());
    save(&st)?;
    Ok(p)
}

#[tauri::command]
fn update_project(st: St, project: Project) -> Result<(), String> {
    st.store.lock().unwrap().upsert(project);
    save(&st)
}

#[tauri::command]
fn mark_opened(st: St, id: String) -> Result<(), String> {
    if let Some(p) = st.store.lock().unwrap().projects.iter_mut().find(|p| p.id == id) {
        p.last_opened = Some(now_iso());
    }
    save(&st)
}

#[tauri::command]
fn set_onboarded(st: St) -> Result<(), String> {
    st.store.lock().unwrap().onboarded = true;
    save(&st)
}

#[tauri::command]
fn save_settings(st: St, settings: Settings) -> Result<(), String> {
    st.store.lock().unwrap().settings = settings;
    save(&st)
}

#[tauri::command]
fn create_note(st: St, id: String) -> Result<Project, String> {
    let mut p = project(&st, &id)?;
    make_note(&mut p, &settings(&st))?;
    st.store.lock().unwrap().upsert(p.clone());
    save(&st)?;
    Ok(p)
}

// ---------- Terminal ----------
#[derive(Deserialize)]
struct SpawnReq {
    project_id: String,
    kind: String,
    resume: Option<String>,
    cols: u16,
    rows: u16,
    #[serde(default)]
    agent_id: Option<String>,
    #[serde(default)]
    provider_id: Option<String>,
    #[serde(default)]
    task_id: Option<String>,
    /// Vue chat : mode de travail de départ (ignoré si un agent impose le sien).
    #[serde(default)]
    mode: Option<String>,
}

fn deck_prompt(p: &Project, app_name: &str) -> String {
    let mut s = format!(
        "Tu es lancé depuis {}, l'interface de l'utilisateur. Contexte actif : « {} » ({}).{} ",
        app_name,
        p.name,
        p.path,
        if p.tags.is_empty() { String::new() } else { format!(" Tags : {}.", p.tags.join(", ")) }
    );
    s.push_str("APERÇU VISUEL : tu disposes de l'outil MCP mcp__balise__show qui affiche du contenu dans le panneau Aperçu à droite du terminal. Utilise-le spontanément dès qu'un visuel aide l'utilisateur : schéma d'architecture ou d'infrastructure (préfère kind=html avec un SVG inline soigné : blocs arrondis, icônes, couleurs par rôle, flèches légendées, fond sombre #0f1117), flux simple (kind=mermaid), maquette ou comparatif (kind=html), image ou capture (kind=image + path), page web ou site local (kind=url), document (kind=markdown). Après l'affichage, dis simplement que c'est visible dans l'Aperçu. ");
    if p.id == organize::ORGANIZER_ID {
        s.push_str(organize::organizer_system());
    } else if p.id != "free" && !p.id.starts_with("machine:") {
        s.push_str("TÂCHES : le projet a un tableau de tâches dans l'interface. Outils MCP : mcp__balise__tasks (lister), mcp__balise__task_update (statut, étapes, compte rendu), mcp__balise__task_add (ajouter). ");
    }
    if let Some(n) = &p.note_path {
        s.push_str(&format!("CONTEXTE : la fiche de contexte du projet est dans le Vault Obsidian : {n}. Ne la lis que si tu as besoin de contexte sur le projet (économie de tokens). Quand l'utilisateur demande de résumer ou sauvegarder la session, mets cette fiche à jour de façon concise (remplace l'obsolète, n'empile pas)."));
    }
    s.push_str(&format!("LANGUE : l'interface de l'utilisateur est en {} ; réponds dans cette langue, sauf s'il t'écrit dans une autre.", lang_name()));
    s
}

/// Consigne d'une session IA ouverte sur une machine distante.
fn machine_prompt(host: &str, dir: &str, app_name: &str) -> String {
    format!(
        "Tu es lancé depuis {app_name} pour administrer la machine distante « {host} » par SSH. Tu tournes sur l'ordinateur de l'utilisateur, PAS sur {host} : tout ce qu'il te demande concerne {host}, sauf s'il parle explicitement de son ordinateur.\n\
        ACCÈS : passe par ton outil de commandes, avec `ssh -o BatchMode=yes -o ConnectTimeout=10 {host} '<commande>'`. L'hôte est déjà configuré (adresse, utilisateur, clé). Pour un script, envoie-le sur l'entrée standard : `ssh -o BatchMode=yes {host} 'bash -s' <<'EOF'`. Pour un fichier : lis-le avec ssh, prépare la nouvelle version dans ton dossier de travail local ({dir}), puis copie-la avec scp. Tes outils de lecture et d'écriture de fichiers n'agissent que sur l'ordinateur local. Ne lance rien d'interactif (éditeur, top, menu) ; pour une tâche longue, utilise nohup ou systemd-run avec un journal.\n\
        PRUDENCE : commence par regarder (système, services, espace disque) avant de modifier. Donne à chaque commande une description courte et claire : l'utilisateur la lit pour l'autoriser. Avant de modifier un fichier de configuration, fais-en une copie datée à côté. Vérifie la syntaxe avant de recharger un service (nginx -t, sshd -t…). Demande avant toute action destructrice ou qui coupe un service, et avant un redémarrage. Ne touche jamais à SSH, au pare-feu ou au réseau sans garantir que la connexion actuelle restera possible. À la fin, vérifie le résultat et résume ce qui a changé et comment revenir en arrière.\n\
        SUDO : essaie `sudo -n`. S'il faut un mot de passe, ne le demande JAMAIS dans la conversation et ne contourne pas : donne la commande exacte à l'utilisateur, il la lancera dans un terminal ouvert sur {host} depuis {app_name}. Si la connexion SSH est refusée, dis-le simplement et propose de relancer l'autorisation depuis la page de la machine.\n\
        LANGUE : l'interface de l'utilisateur est en {} ; réponds dans cette langue, sauf s'il t'écrit dans une autre.",
        lang_name()
    )
}

/// Ce qu'il faut lancer pour une session : programme, arguments, dossier, environnement.
/// `first` : consigne de départ (agent, tâche, tri), envoyée comme premier message ; `claude` : vrai Claude Code.
/// `own_models` : modèles d'Anthropic (abonnement ou clé), sans modèle imposé par un agent.
struct Plan { prog: String, args: Vec<String>, cwd: String, env: Vec<(String, String)>, first: Option<String>, claude: bool, own_models: bool }

/// `chat` : session affichée en conversation (consigne adaptée : images en ligne, pas de terminal).
fn launch_plan(st: &St, req: SpawnReq, chat: bool) -> Result<Plan, String> {
    let mut p = context(&st, &req.project_id)?;
    let s = settings(&st);
    let task = req.task_id.as_ref().and_then(|id| st.store.lock().unwrap().tasks.iter().find(|t| &t.id == id && t.project_id == p.id).cloned());
    let task_prompt = task.as_ref().map(|t| {
        let mut x = format!("Tâche confiée depuis le tableau du projet : « {} » (id {}).", t.title, t.id);
        if !t.notes.trim().is_empty() { x.push_str(&format!("\nDétails : {}", t.notes.trim())); }
        if !t.checklist.is_empty() {
            x.push_str("\nÉtapes :");
            for (i, c) in t.checklist.iter().enumerate() { x.push_str(&format!("\n{}. [{}] {}", i, if c.done { "x" } else { " " }, c.text)); }
        }
        x.push_str("\nCommence par passer la tâche en « doing » avec l'outil task_update, coche les étapes au fur et à mesure, puis passe-la en « review » quand c'est terminé, avec une note courte de compte rendu.");
        x
    });
    let port = *st.port.lock().unwrap();
    if req.kind == "shell" {
        // macOS / Linux : shell de connexion, pour retrouver le même environnement qu'un terminal ouvert à la main.
        let shell_args = if cfg!(windows) { vec![] } else { vec!["-l".to_string()] };
        return Ok(Plan { prog: s.shell_cmd.clone(), args: shell_args, cwd: p.path.clone(), env: vec![], first: None, claude: false, own_models: false });
    }
    if req.kind == "ssh" {
        let host = req.resume.clone().unwrap_or_default();
        if host.is_empty() || host.starts_with('-') || host.contains(char::is_whitespace) {
            return Err("Hôte SSH invalide".into());
        }
        return Ok(Plan { prog: "ssh".into(), args: vec![host], cwd: p.path.clone(), env: vec![], first: None, claude: false, own_models: false });
    }
    // Première connexion de l'IA à une machine : dépose la clé publique (mot de passe demandé une fois, dans le terminal).
    if req.kind == "ssh-setup" {
        let args = manage::ssh_setup_args(&req.resume.clone().unwrap_or_default())?;
        return Ok(Plan { prog: "ssh".into(), args, cwd: p.path.clone(), env: vec![], first: None, claude: false, own_models: false });
    }
    // IA sur une machine distante : elle tourne ici, dans un dossier dédié (historique propre à la machine), et agit par SSH.
    let machine = p.id.strip_prefix("machine:").filter(|h| *h != "local").map(String::from);
    if let Some(host) = &machine {
        if !manage::safe_name(host) {
            return Err("Hôte SSH invalide".into());
        }
        let d = data_dir().join("machines").join(id_dir(host));
        std::fs::create_dir_all(&d).map_err(e2s)?;
        p.path = d.to_string_lossy().into();
    }
    // Agent et connexion : l'agent impose sa connexion, sinon celle demandée, sinon la connexion active.
    let (agent, prov) = {
        let g = st.store.lock().unwrap();
        let agent: Option<Agent> = req.agent_id.as_ref().and_then(|id| g.agents.iter().find(|a| &a.id == id).cloned());
        let want = agent.as_ref().map(|a| a.provider_id.clone()).filter(|x| !x.is_empty())
            .or(req.provider_id.clone()).unwrap_or_else(|| g.settings.active_provider.clone());
        let prov = g.providers.iter().find(|x| x.id == want && x.enabled).or_else(|| g.providers.iter().find(|x| x.kind == "claude")).cloned();
        (agent, prov)
    };
    let prov = prov.unwrap_or_default();
    let env = providers::env_for(&prov);
    if req.agent_id.is_some() && agent.is_none() {
        return Err("Agent introuvable".into());
    }
    if let Some(a) = &agent {
        let mut g = st.store.lock().unwrap();
        if let Some(x) = g.agents.iter_mut().find(|x| x.id == a.id) {
            x.runs += 1;
            x.last_run = Some(now_iso());
        }
        let _ = g.save();
    }
    let organizer = p.id == organize::ORGANIZER_ID;
    if organizer && prov.kind == "cli" {
        return Err(format!("Le tri automatique a besoin d'une connexion qui gère les outils de {} : abonnement Claude ou API compatible. Choisis-en une dans le menu de la session.", s.app_name));
    }
    if machine.is_some() && prov.kind == "cli" {
        return Err("Sur une machine, l'IA a besoin d'une connexion Claude (abonnement ou API compatible). Choisis-en une dans le menu de la session.".into());
    }
    // Autre outil en ligne de commande (Codex, Gemini CLI…) : lancé tel quel.
    if prov.kind == "cli" {
        let mut args: Vec<String> = prov.cli_args.split_whitespace().map(String::from).collect();
        let first = [agent.as_ref().map(|a| a.prompt.trim().to_string()).unwrap_or_default(), task.as_ref().map(|t| format!("Tâche : {}. {}", t.title, t.notes.trim())).unwrap_or_default()]
            .into_iter().filter(|x| !x.trim().is_empty()).collect::<Vec<_>>().join("\n\n");
        if !first.is_empty() {
            args.push(first);
        }
        return Ok(Plan { prog: prov.cli.clone(), args, cwd: p.path.clone(), env, first: None, claude: false, own_models: false });
    }
    let mut args: Vec<String> = vec![];
    // La consigne de départ d'un agent passe en premier (avant les options à valeurs multiples).
    let org_prompt = if organizer && req.kind == "claude" { organize::organizer_prompt(&s.app_name) } else { String::new() };
    let first = [agent.as_ref().map(|a| a.prompt.trim().to_string()).unwrap_or_default(), task_prompt.clone().unwrap_or_default(), org_prompt]
        .into_iter().filter(|x| !x.trim().is_empty()).collect::<Vec<_>>().join("\n\n");
    let first = Some(first).filter(|x| !x.is_empty());
    match req.kind.as_str() {
        "resume" => {
            if let Some(r) = req.resume {
                args.push("--resume".into());
                args.push(r);
            }
        }
        "continue" => args.push("--continue".into()),
        _ => {}
    }
    let mut allowed = vec![];
    if port > 0 && machine.is_none() {
        let cfg = data_dir().join("mcp").join(format!("{}.json", p.id));
        let _ = std::fs::create_dir_all(cfg.parent().unwrap());
        let url = format!("http://127.0.0.1:{port}/mcp/{}/{}", mcp::token(), p.id);
        // Passerelle stdio intégrée à l'exe (voir mcp::bridge_main) ; repli HTTP direct si l'exe est introuvable.
        let server = match self_exe() {
            Some(exe) => json!({"type": "stdio", "command": exe.to_string_lossy(), "args": ["--mcp-bridge"], "env": {"BALISE_MCP_URL": url}}),
            None => json!({"type": "http", "url": url}),
        };
        std::fs::write(&cfg, json!({"mcpServers": {"balise": server}}).to_string()).map_err(e2s)?;
        args.push("--mcp-config".into());
        args.push(cfg.to_string_lossy().into());
        allowed.push("mcp__balise__show".to_string());
        allowed.push("mcp__balise__list_previews".to_string());
        if organizer {
            for t in ["org_overview", "org_space_save", "org_space_delete", "org_project_update", "org_project_add", "org_project_unlist", "org_folder_ignore", "org_note_create"] {
                allowed.push(format!("mcp__balise__{t}"));
            }
            // Lecture seule des dossiers pour comprendre de quoi parle chaque projet.
            allowed.extend(["Read", "Glob", "Grep"].map(String::from));
        } else if p.id != "free" && !p.id.starts_with("machine:") {
            for t in ["tasks", "task_update", "task_add"] {
                allowed.push(format!("mcp__balise__{t}"));
            }
        }
    }
    // Statusline : Claude Code nous transmet l'utilisation (forfait, contexte) à chaque rafraîchissement.
    if let Some(exe) = self_exe().filter(|_| safe_id(&p.id)) {
        let set = data_dir().join("mcp").join(format!("{}.settings.json", p.id));
        // Commande exécutée par un shell : guillemets adaptés au système.
        let q = if cfg!(windows) { format!("\"{}\"", exe.to_string_lossy().replace('\\', "/")) } else { format!("'{}'", exe.to_string_lossy().replace('\'', "'\\''")) };
        let cmd = format!("{q} --statusline {}", p.id);
        if std::fs::write(&set, json!({"statusLine": {"type": "command", "command": cmd, "padding": 0}}).to_string()).is_ok() {
            args.push("--settings".into());
            args.push(set.to_string_lossy().into());
        }
    }
    let mut sys = match &machine {
        Some(h) => machine_prompt(h, &p.path, &s.app_name),
        None => deck_prompt(&p, &s.app_name),
    };
    if chat {
        sys.push_str("\n\nAFFICHAGE : l'utilisateur te voit dans une interface de conversation (pas un terminal) qui affiche le Markdown. Pour lui montrer une image (fichier du projet, capture, image que tu viens de créer), écris-la en Markdown avec son chemin : ![description](chemin/vers/image.png) ; elle s'affiche directement dans la conversation. Les schémas en bloc ```mermaid sont dessinés aussi.");
    }
    if let Some(a) = &agent {
        sys.push_str(&format!("\n\nRÔLE — tu incarnes l'agent « {} ». {}", a.name, a.role));
        if !a.model.trim().is_empty() {
            args.push("--model".into());
            args.push(a.model.trim().into());
        }
        if ["acceptEdits", "plan", "bypassPermissions", "default"].contains(&a.permission_mode.as_str()) {
            args.push("--permission-mode".into());
            args.push(a.permission_mode.clone());
        }
        allowed.extend(a.tools.split(',').map(|t| t.trim().to_string()).filter(|t| !t.is_empty()));
    } else if chat {
        if let Some(m) = req.mode.as_deref().filter(|m| ["acceptEdits", "bypassPermissions"].contains(m)) {
            args.push("--permission-mode".into());
            args.push(m.into());
        }
    }
    if !allowed.is_empty() {
        args.push("--allowedTools".into());
        args.push(allowed.join(","));
    }
    // Consigne système dans un fichier : jamais interprétée par un shell, et les retours à la ligne sont conservés.
    let sys_file = data_dir().join("mcp").join(format!("{}.system.md", id_dir(&p.id)));
    if std::fs::write(&sys_file, &sys).is_ok() {
        args.push("--append-system-prompt-file".into());
        args.push(sys_file.to_string_lossy().into());
    } else {
        args.push("--append-system-prompt".into());
        args.push(sys);
    }
    for extra in s.claude_args.split_whitespace() {
        args.push(extra.to_string());
    }
    let own_models = agent.is_none() && matches!(prov.kind.as_str(), "claude" | "anthropic");
    Ok(Plan { prog: s.claude_cmd.clone(), args, cwd: p.path.clone(), env, first, claude: true, own_models })
}

#[tauri::command]
fn pty_spawn(app: AppHandle, st: St, req: SpawnReq) -> Result<String, String> {
    let (cols, rows) = (req.cols, req.rows);
    let mut pl = launch_plan(&st, req, false)?;
    // En terminal, la consigne de départ est le premier argument de Claude Code.
    if let Some(f) = pl.first.take() {
        pl.args.insert(0, f);
    }
    st.ptys.spawn(app, &pl.prog, pl.args, &pl.cwd, cols, rows, pl.env)
}

/// Notification du système (centre de notifications Windows, macOS ou Linux), quand Balise n'est pas au premier plan.
/// Notification maison (petite fenêtre aux couleurs de Balise, en bas à droite de l'écran) :
/// les notifications du système affichent « PowerShell » hors installation et ne se personnalisent pas.
#[derive(serde::Serialize, Deserialize, Clone, Default)]
#[serde(default)]
struct NotifyReq {
    kind: String,
    title: String,
    body: String,
    excerpt: String,
    project: String,
    color: String,
    key: String,
    app_name: String,
    theme: String,
    accent: String,
    logo: String,
    lang: String,
}
static NOTIFY: std::sync::Mutex<Option<NotifyReq>> = std::sync::Mutex::new(None);
const NOTIFY_W: f64 = 392.0;

fn notify_place(app: &AppHandle, w: &tauri::WebviewWindow, h: f64) {
    let mon = app.get_webview_window("main").and_then(|m| m.current_monitor().ok().flatten()).or_else(|| app.primary_monitor().ok().flatten());
    if let Some(m) = mon {
        let sf = m.scale_factor();
        let wa = m.work_area();
        let (pw, ph) = ((NOTIFY_W * sf) as i32, (h * sf) as i32);
        let x = wa.position.x + wa.size.width as i32 - pw - (8.0 * sf) as i32;
        let y = wa.position.y + wa.size.height as i32 - ph - (8.0 * sf) as i32;
        let _ = w.set_size(tauri::PhysicalSize::new(pw as u32, ph as u32));
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    }
}

#[tauri::command]
async fn notify_os(app: AppHandle, n: NotifyReq) -> Result<(), String> {
    *NOTIFY.lock().unwrap() = Some(n.clone());
    if let Some(w) = app.get_webview_window("notify") {
        let _ = w.emit("notify-update", n);
        let _ = w.show();
        return Ok(());
    }
    let w = tauri::WebviewWindowBuilder::new(&app, "notify", tauri::WebviewUrl::App("notify.html".into()))
        .title("Balise")
        .inner_size(NOTIFY_W, 140.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .build()
        .map_err(e2s)?;
    notify_place(&app, &w, 140.0);
    Ok(())
}
#[tauri::command]
fn notify_get() -> Option<NotifyReq> {
    NOTIFY.lock().unwrap().clone()
}
/// La page de notification annonce sa hauteur : on ajuste la fenêtre pour ne pas bloquer les clics autour.
#[tauri::command]
fn notify_ready(app: AppHandle, height: f64) {
    if let Some(w) = app.get_webview_window("notify") {
        notify_place(&app, &w, height.clamp(60.0, 400.0));
        let _ = w.show();
    }
}
#[tauri::command]
fn notify_close(app: AppHandle, open: bool) {
    let key = NOTIFY.lock().unwrap().as_ref().map(|n| n.key.clone()).unwrap_or_default();
    if let Some(w) = app.get_webview_window("notify") {
        let _ = w.close();
    }
    if open {
        if let Some(m) = app.get_webview_window("main") {
            let _ = m.show();
            let _ = m.unminimize();
            let _ = m.set_focus();
            let _ = m.emit("notify-open", key);
        }
    }
}

/// Session IA en vue chat. Erreur « chat-unsupported » si la connexion n'est pas Claude Code
/// (autre outil en ligne de commande) : l'interface ouvre alors un terminal.
#[tauri::command]
fn chat_spawn(app: AppHandle, st: St, req: SpawnReq) -> Result<Value, String> {
    let pl = launch_plan(&st, req, true)?;
    if !pl.claude {
        return Err("chat-unsupported".into());
    }
    let mut args: Vec<String> = chat::CHAT_ARGS.iter().map(|x| x.to_string()).collect();
    args.extend(pl.args);
    let id = st.chats.spawn(app, &pl.prog, args, &pl.cwd, pl.env)?;
    // Avant tout message : liste des commandes et des modèles, puis modèle et effort retenus par l'utilisateur.
    // Une version de Claude Code qui ne connaît pas une demande y répond par une erreur, sans gêner la session.
    let control = |rid: &str, request: Value| st.chats.send(&id, &json!({"type": "control_request", "request_id": rid, "request": request}));
    control("balise-init", json!({"subtype": "initialize"}))?;
    if pl.own_models {
        let s = settings(&st);
        if !s.chat_model.is_empty() {
            control("balise-model", json!({"subtype": "set_model", "model": s.chat_model}))?;
        }
        if !s.chat_effort.is_empty() {
            control("balise-effort", json!({"subtype": "apply_flag_settings", "settings": {"effortLevel": s.chat_effort}}))?;
        }
    }
    let mut turn = 0;
    if let Some(f) = &pl.first {
        turn = st.chats.user(&id, &chat::user_message(f, &[]))?;
    }
    Ok(json!({"id": id, "first": pl.first, "turn": turn}))
}

#[derive(Deserialize)]
struct ChatImage {
    media: String,
    data: String,
}

#[tauri::command]
fn chat_send(st: St, id: String, text: String, images: Option<Vec<ChatImage>>) -> Result<u32, String> {
    let imgs: Vec<(String, String)> = images.unwrap_or_default().into_iter()
        .filter(|i| ["image/png", "image/jpeg", "image/gif", "image/webp"].contains(&i.media.as_str()))
        .map(|i| (i.media, i.data)).collect();
    st.chats.user(&id, &chat::user_message(&text, &imgs))
}

/// « Annuler les changements de cette réponse » : restaure les fichiers modifiés par les outils d'édition.
#[tauri::command]
fn chat_undo(st: St, id: String, turn: u32) -> Result<Value, String> {
    st.chats.undo(&id, turn)
}

/// Réponse à une demande de permission, ou interruption (« Stop »).
#[tauri::command]
fn chat_control(st: St, id: String, msg: Value) -> Result<(), String> {
    let t = msg.get("type").and_then(|x| x.as_str()).unwrap_or("");
    if t != "control_response" && t != "control_request" {
        return Err("Message refusé".into());
    }
    st.chats.send(&id, &msg)
}

#[tauri::command]
async fn chat_history(path: String, id: String) -> Result<Vec<Value>, String> {
    Ok(claude_data::history(&path, &id))
}

#[tauri::command]
async fn agents_history(path: String) -> Result<Vec<Value>, String> {
    Ok(claude_data::agents_history(&path))
}

/// Recherche dans les conversations de plusieurs dossiers (projets, machines, conversations libres).
#[tauri::command]
async fn search_conversations(query: String, paths: Vec<String>) -> Result<Vec<Value>, String> {
    Ok(claude_data::search(&query, &paths))
}

#[tauri::command]
async fn agent_log(path: String, session: String, agent: String) -> Result<Vec<Value>, String> {
    Ok(claude_data::agent_log(&path, &session, &agent))
}

#[tauri::command]
async fn project_subagents(path: String) -> Result<Value, String> {
    Ok(manage::subagents_in(&std::path::Path::new(&path).join(".claude").join("agents")))
}

#[tauri::command]
fn chat_kill(st: St, id: String) {
    st.chats.kill(&id)
}

#[tauri::command]
fn pty_write(st: St, id: String, data: String) -> Result<(), String> {
    st.ptys.write(&id, &data)
}
#[tauri::command]
fn pty_resize(st: St, id: String, cols: u16, rows: u16) -> Result<(), String> {
    st.ptys.resize(&id, cols, rows)
}
#[tauri::command]
fn pty_kill(st: St, id: String) {
    st.ptys.kill(&id)
}

// ---------- Sessions, fichiers, git ----------
#[tauri::command]
async fn list_sessions(path: String) -> Result<Vec<claude_data::SessionInfo>, String> {
    Ok(claude_data::list_sessions(&path))
}
#[tauri::command]
fn list_dir(path: String, hidden: bool) -> Result<Vec<fsops::Entry>, String> {
    fsops::list_dir(&path, hidden)
}
#[tauri::command]
async fn read_data_url(path: String) -> Result<String, String> {
    fsops::read_data_url(&path)
}
#[tauri::command]
async fn read_text(path: String, max: Option<usize>) -> Result<String, String> {
    fsops::read_text(&path, max.unwrap_or(2_000_000))
}
#[tauri::command]
fn write_text(path: String, content: String) -> Result<(), String> {
    fsops::write_text(&path, &content)
}
#[tauri::command]
fn save_capture(data: String, ext: String) -> Result<String, String> {
    fsops::save_capture(&data, &ext)
}
#[tauri::command]
fn copy_into(paths: Vec<String>, dest: String) -> Result<Vec<String>, String> {
    fsops::copy_into(paths, &dest)
}
#[tauri::command]
fn open_path(target: String, reveal: Option<bool>) -> Result<(), String> {
    fsops::open_path(&target, reveal.unwrap_or(false))
}
#[tauri::command]
async fn git_info(path: String) -> Result<gitinfo::GitInfo, String> {
    Ok(gitinfo::info(&path))
}
#[tauri::command]
async fn git_fetch(path: String) -> bool {
    gitinfo::fetch(&path)
}
#[tauri::command]
async fn git_sync(path: String, actions: Vec<String>, message: Option<String>) -> Result<String, String> {
    gitinfo::sync(&path, &actions, message.as_deref().unwrap_or(""))
}
#[tauri::command]
async fn git_diff(path: String, file: String) -> Result<String, String> {
    Ok(gitinfo::diff(&path, &file))
}

// ---------- Aperçus ----------
#[tauri::command]
fn list_previews(project_id: String) -> Vec<mcp::Preview> {
    mcp::list_previews(&project_id)
}
#[tauri::command]
fn get_preview(project_id: String, id: String) -> Result<mcp::Preview, String> {
    mcp::get_preview(&project_id, &id)
}
#[tauri::command]
fn delete_preview(project_id: String, id: String) -> Result<(), String> {
    mcp::delete_preview(&project_id, &id)
}
#[tauri::command]
fn add_preview(app: AppHandle, preview: mcp::Preview) -> Result<mcp::Preview, String> {
    mcp::save_preview(&app, preview)
}
#[tauri::command]
async fn open_url_window(app: AppHandle, url: String, title: String) -> Result<(), String> {
    let u: tauri::Url = url.parse().map_err(e2s)?;
    let label = format!("web-{}", &uuid::Uuid::new_v4().to_string()[..8]);
    tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(u))
        .title(title)
        .inner_size(1280.0, 860.0)
        .build()
        .map_err(e2s)?;
    Ok(())
}

// ---------- Environnement, utilisation, ouvrir avec ----------
#[tauri::command]
async fn env_info(st: St<'_>) -> Result<Value, String> {
    let port = *st.port.lock().unwrap();
    Ok(envinfo::env_info(port))
}
#[tauri::command]
async fn activity() -> Result<Value, String> {
    Ok(envinfo::activity())
}
#[tauri::command]
fn usage() -> Value {
    envinfo::usage()
}
#[tauri::command]
fn serve_url(path: String) -> Result<String, String> {
    mcp::serve_url(&path)
}
#[tauri::command]
async fn open_with_apps(ext: String) -> Result<Vec<fsops::App>, String> {
    Ok(fsops::open_with_apps(&ext.to_lowercase()))
}
#[tauri::command]
fn open_with(exe: String, path: String) -> Result<(), String> {
    fsops::open_with(&exe, &path)
}
#[tauri::command]
fn file_meta(path: String) -> fsops::Meta {
    fsops::file_meta(&path)
}
#[tauri::command]
async fn latest_mtime(path: String) -> Result<u64, String> {
    Ok(fsops::latest_mtime(&path))
}
#[tauri::command]
fn open_with_dialog(path: String) -> Result<(), String> {
    fsops::open_with_dialog(&path)
}

// ---------- Dialogues ----------
#[tauri::command]
async fn pick_folder(app: AppHandle) -> Result<Option<String>, String> {
    Ok(app.dialog().file().blocking_pick_folder().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into()))
}
#[tauri::command]
async fn pick_file(app: AppHandle, name: String, exts: Vec<String>) -> Result<Option<String>, String> {
    let e: Vec<&str> = exts.iter().map(|s| s.as_str()).collect();
    let mut d = app.dialog().file();
    if !e.is_empty() {
        d = d.add_filter(name, &e);
    }
    Ok(d.blocking_pick_file().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into()))
}
#[tauri::command]
async fn save_file(app: AppHandle, default_name: String) -> Result<Option<String>, String> {
    Ok(app
        .dialog()
        .file()
        .add_filter("Archive Balise", &["zip"])
        .set_file_name(default_name)
        .blocking_save_file()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().into()))
}

// ---------- Export / import / archive / suppression ----------
#[tauri::command]
async fn export_projects(st: St<'_>, ids: Vec<String>, dest: String, light: bool) -> Result<String, String> {
    let ps: Vec<Project> = ids.iter().filter_map(|i| st.store.lock().unwrap().get(i).cloned()).collect();
    archive::export(&ps, &dest, light)
}

#[tauri::command]
async fn import_zip(st: St<'_>, zip: String, dest_parent: String) -> Result<Vec<Project>, String> {
    let s = settings(&st);
    let ps = archive::import(&zip, &dest_parent, &s, None, &used_notes(&st))?;
    {
        let mut g = st.store.lock().unwrap();
        for p in &ps {
            g.upsert(p.clone());
        }
    }
    save(&st)?;
    Ok(ps)
}

#[tauri::command]
async fn archive_project(st: St<'_>, id: String) -> Result<Project, String> {
    let mut p = project(&st, &id)?;
    let zip = archive::archive(&p, &settings(&st))?;
    p.status = "archivé".into();
    p.archive_zip = Some(zip);
    st.store.lock().unwrap().upsert(p.clone());
    save(&st)?;
    Ok(p)
}

#[tauri::command]
async fn restore_project(st: St<'_>, id: String) -> Result<Project, String> {
    let p = project(&st, &id)?;
    let zip = p.archive_zip.clone().ok_or("Aucune archive pour ce projet")?;
    let s = settings(&st);
    let mut ps = archive::import(&zip, "", &s, Some((p.id.clone(), p.path.clone())), &[])?;
    let mut np = ps.pop().ok_or("Archive vide")?;
    np.note_path = p.note_path.clone().filter(|n| Path::new(n).exists()).or(np.note_path);
    st.store.lock().unwrap().upsert(np.clone());
    save(&st)?;
    Ok(np)
}

#[tauri::command]
fn delete_plan(st: St, id: String, level: String) -> Result<Vec<String>, String> {
    let p = project(&st, &id)?;
    Ok(archive::delete_plan(&p, &level, note_shared(&st, &p)))
}

#[tauri::command]
async fn delete_project(st: St<'_>, id: String, level: String) -> Result<(), String> {
    let p = project(&st, &id)?;
    archive::delete(&p, &level, &settings(&st), note_shared(&st, &p))?;
    st.store.lock().unwrap().projects.retain(|x| x.id != id);
    save(&st)
}

// ---------- Espaces, tâches, « À trier » ----------
#[tauri::command]
fn space_save(app: AppHandle, space: store::Space) -> Result<store::Space, String> {
    organize::space_save(&app, space)
}
#[tauri::command]
fn space_delete(app: AppHandle, id: String) -> Result<(), String> {
    organize::space_delete(&app, &id)
}
#[tauri::command]
fn space_order(app: AppHandle, ids: Vec<String>) -> Result<(), String> {
    organize::space_order(&app, ids)
}
#[tauri::command]
fn tasks_list(app: AppHandle, project_id: Option<String>) -> Vec<store::Task> {
    organize::tasks(&app, project_id.as_deref())
}
#[tauri::command]
fn task_save(app: AppHandle, task: store::Task) -> Result<store::Task, String> {
    organize::task_save(&app, task)
}
#[tauri::command]
fn task_delete(app: AppHandle, id: String) -> Result<(), String> {
    organize::task_delete(&app, &id)
}
#[tauri::command]
fn task_move(app: AppHandle, id: String, status: String, order: f64) -> Result<(), String> {
    organize::task_move(&app, &id, &status, order)
}
#[tauri::command]
async fn inbox_list(app: AppHandle, st: St<'_>) -> Result<Vec<claude_data::Discovered>, String> {
    let s = settings(&st);
    let found = tauri::async_runtime::spawn_blocking(move || claude_data::discover(&s.vault_path, &s.vault_projects_dir)).await.map_err(e2s)?;
    Ok(organize::inbox(&app, found))
}
#[tauri::command]
fn inbox_ignore(app: AppHandle, path: String, ignore: bool) -> Result<(), String> {
    organize::ignore_path(&app, &path, ignore)
}

// ---------- Connexions (fournisseurs d'IA) ----------
#[tauri::command]
fn provider_save(st: St, provider: Provider, key: Option<String>) -> Result<Provider, String> {
    let mut p = provider;
    if p.id.is_empty() {
        p.id = uuid::Uuid::new_v4().to_string();
    }
    if p.kind != "claude" && p.name.trim().is_empty() {
        return Err("Donne un nom à la connexion.".into());
    }
    if p.kind == "cli" && p.cli.trim().is_empty() {
        return Err("Indique la commande à lancer.".into());
    }
    if let Some(k) = key {
        if k.trim().is_empty() {
            providers::delete_key(&p.id);
            p.has_key = false;
        } else {
            providers::set_key(&p.id, k.trim())?;
            p.has_key = true;
        }
    }
    {
        let mut g = st.store.lock().unwrap();
        if let Some(x) = g.providers.iter_mut().find(|x| x.id == p.id) {
            *x = p.clone();
        } else {
            g.providers.push(p.clone());
        }
    }
    save(&st)?;
    Ok(p)
}

#[tauri::command]
fn provider_delete(st: St, id: String) -> Result<(), String> {
    if id == "claude" {
        return Err("L'abonnement Claude ne peut pas être supprimé : déconnecte-le plutôt.".into());
    }
    providers::delete_key(&id);
    {
        let mut g = st.store.lock().unwrap();
        g.providers.retain(|x| x.id != id);
        if g.settings.active_provider == id {
            g.settings.active_provider = "claude".into();
        }
        for a in g.agents.iter_mut().filter(|a| a.provider_id == id) {
            a.provider_id.clear();
        }
    }
    save(&st)
}

#[tauri::command]
async fn provider_test(st: St<'_>, id: String) -> Result<Value, String> {
    let p = st.store.lock().unwrap().providers.iter().find(|x| x.id == id).cloned().ok_or("Connexion introuvable")?;
    let r = tauri::async_runtime::spawn_blocking(move || providers::test(&p)).await.map_err(e2s)?;
    {
        let mut g = st.store.lock().unwrap();
        if let Some(x) = g.providers.iter_mut().find(|x| x.id == id) {
            x.last_test = Some(now_iso());
            x.last_ok = r.get("ok").and_then(|v| v.as_bool());
        }
    }
    save(&st)?;
    Ok(r)
}

#[tauri::command]
fn provider_activate(st: St, id: String) -> Result<(), String> {
    {
        let mut g = st.store.lock().unwrap();
        if !g.providers.iter().any(|x| x.id == id) {
            return Err("Connexion introuvable".into());
        }
        g.settings.active_provider = id;
    }
    save(&st)
}

// ---------- Agents ----------
#[tauri::command]
fn agent_save(st: St, agent: Agent) -> Result<Agent, String> {
    let mut a = agent;
    if a.name.trim().is_empty() {
        return Err("Donne un nom à l'agent.".into());
    }
    if a.id.is_empty() {
        a.id = uuid::Uuid::new_v4().to_string();
        a.created = now_iso();
    }
    {
        let mut g = st.store.lock().unwrap();
        if let Some(x) = g.agents.iter_mut().find(|x| x.id == a.id) {
            a.runs = x.runs;
            a.last_run = x.last_run.clone();
            *x = a.clone();
        } else {
            g.agents.push(a.clone());
        }
    }
    save(&st)?;
    Ok(a)
}
#[tauri::command]
fn agent_delete(st: St, id: String) -> Result<(), String> {
    st.store.lock().unwrap().agents.retain(|a| a.id != id);
    save(&st)
}
#[tauri::command]
fn agent_export(st: St, id: String) -> Result<String, String> {
    let a = st.store.lock().unwrap().agents.iter().find(|a| a.id == id).cloned().ok_or("Agent introuvable")?;
    manage::subagent_export(&a)
}

// ---------- Gestion de l'environnement ----------
macro_rules! blocking {
    ($e:expr) => {
        tauri::async_runtime::spawn_blocking(move || $e).await.map_err(e2s)?
    };
}
#[tauri::command]
async fn ssh_detail() -> Result<Value, String> { Ok(blocking!(manage::ssh_detail())) }
#[tauri::command]
async fn ssh_test(name: String) -> Result<Value, String> { Ok(blocking!(manage::ssh_test(&name))) }
#[tauri::command]
async fn ssh_auth_test(name: String) -> Result<Value, String> { Ok(blocking!(manage::ssh_auth_test(&name))) }
#[tauri::command]
fn ssh_save_host(host: manage::HostReq) -> Result<(), String> { manage::ssh_save_host(host) }
#[tauri::command]
fn ssh_delete_host(name: String) -> Result<(), String> { manage::ssh_delete_host(&name) }
#[tauri::command]
async fn ssh_keygen(name: String, comment: String, kind: String) -> Result<Value, String> { blocking!(manage::ssh_keygen(&name, &comment, &kind)) }
#[tauri::command]
fn ssh_delete_key(name: String) -> Result<(), String> { manage::ssh_delete_key(&name) }
#[tauri::command]
async fn github_info() -> Result<Value, String> { Ok(blocking!(manage::github_info())) }
#[tauri::command]
async fn github_logout(login: String) -> Result<(), String> { blocking!(manage::github_logout(&login)) }
#[tauri::command]
async fn git_identity(name: String, email: String) -> Result<(), String> { blocking!(manage::git_identity(&name, &email)) }
#[tauri::command]
fn mcp_list() -> Value { manage::mcp_list() }
#[tauri::command]
async fn mcp_health() -> Result<Value, String> { Ok(blocking!(manage::mcp_health())) }
#[tauri::command]
async fn mcp_save(req: manage::McpReq) -> Result<(), String> { blocking!(manage::mcp_save(req)) }
#[tauri::command]
async fn mcp_remove(name: String, scope: String, path: String, enabled: bool) -> Result<(), String> { blocking!(manage::mcp_remove(&name, &scope, &path, enabled)) }
#[tauri::command]
async fn mcp_toggle(name: String, scope: String, path: String, enable: bool) -> Result<(), String> { blocking!(manage::mcp_toggle(&name, &scope, &path, enable)) }
#[tauri::command]
async fn skills_list() -> Result<Value, String> { Ok(blocking!(manage::skills_list())) }
#[tauri::command]
async fn skill_detail(path: String) -> Result<Value, String> { blocking!(manage::skill_detail(&path)) }
#[tauri::command]
fn skill_toggle(path: String, enable: bool) -> Result<String, String> { manage::skill_toggle(&path, enable) }
#[tauri::command]
fn skill_delete(path: String) -> Result<(), String> { manage::skill_delete(&path) }
#[tauri::command]
async fn plugins_list() -> Result<Value, String> { Ok(blocking!(manage::plugins_list())) }
#[tauri::command]
async fn plugin_action(key: String, action: String) -> Result<(), String> { blocking!(manage::plugin_action(&key, &action)) }
#[tauri::command]
fn subagents() -> Value { manage::subagents() }
#[tauri::command]
fn subagent_delete(path: String) -> Result<(), String> { manage::subagent_delete(&path) }
#[tauri::command]
async fn claude_account() -> Result<Value, String> { Ok(blocking!(manage::claude_account())) }
#[tauri::command]
async fn claude_logout() -> Result<(), String> { blocking!(manage::claude_logout()) }
#[tauri::command]
async fn tool_status(cmd: String) -> Value { manage::tool_status(&cmd) }
#[tauri::command]
fn tool_install(app: AppHandle, tool: String) -> Result<(), String> { manage::tool_install(app, tool) }
#[tauri::command]
async fn sys_info() -> Value { manage::sys_info() }
#[tauri::command]
fn open_console(action: String) -> Result<(), String> { manage::open_console(&action) }

// ---------- Personnalisation ----------
#[tauri::command]
fn set_icon(app: AppHandle, png: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(png.trim_start_matches("data:image/png;base64,")).map_err(e2s)?;
    let img = tauri::image::Image::from_bytes(&bytes).map_err(e2s)?;
    let w = app.get_webview_window("main").ok_or("Fenêtre introuvable")?;
    w.set_icon(img).map_err(e2s)
}
#[tauri::command]
fn save_logo(src: String) -> Result<String, String> {
    let p = Path::new(&src);
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !["png", "jpg", "jpeg", "svg", "webp", "ico"].contains(&ext.as_str()) {
        return Err("Format non pris en charge (PNG, JPG, SVG, WebP).".into());
    }
    if std::fs::metadata(p).map(|m| m.len()).unwrap_or(0) > 5_000_000 {
        return Err("Image trop lourde (5 Mo maximum).".into());
    }
    let dest = data_dir().join(format!("logo.{ext}"));
    std::fs::copy(p, &dest).map_err(e2s)?;
    Ok(dest.to_string_lossy().into())
}

// ---------- Automatisations ----------
#[tauri::command]
fn automations_list(st: St) -> Vec<Value> {
    st.store.lock().unwrap().automations.iter().map(automations::view).collect()
}
#[tauri::command]
fn automation_save(st: St, mut a: store::Automation) -> Result<Value, String> {
    if a.prompt.trim().is_empty() {
        return Err("Écris ce que l'IA doit faire.".into());
    }
    if a.name.trim().is_empty() {
        a.name = a.prompt.chars().take(40).collect();
    }
    if !a.project_id.is_empty() {
        context(&st, &a.project_id)?;
    }
    if !["read", "edit", "full"].contains(&a.access.as_str()) {
        a.access = "read".into();
    }
    if a.schedule.kind == "interval" {
        a.schedule.every_min = a.schedule.every_min.max(5);
    }
    a.armed = now_iso();
    let mut g = st.store.lock().unwrap();
    if a.id.is_empty() {
        a.id = uuid::Uuid::new_v4().to_string();
        a.created = now_iso();
        g.automations.push(a.clone());
    } else if let Some(x) = g.automations.iter_mut().find(|x| x.id == a.id) {
        // Les compteurs restent ceux du moteur.
        a.last_run = x.last_run.clone();
        a.last_status = x.last_status.clone();
        a.last_summary = x.last_summary.clone();
        a.runs = x.runs;
        a.created = x.created.clone();
        *x = a.clone();
    } else {
        return Err("Automatisation introuvable".into());
    }
    g.save()?;
    Ok(automations::view(&a))
}
#[tauri::command]
fn automation_delete(st: St, id: String) -> Result<(), String> {
    let mut g = st.store.lock().unwrap();
    g.automations.retain(|a| a.id != id);
    g.save()?;
    automations::delete_runs(&id);
    Ok(())
}
#[tauri::command]
fn automation_run(app: AppHandle, st: St, id: String) -> Result<(), String> {
    let a = st.store.lock().unwrap().automations.iter().find(|a| a.id == id).cloned().ok_or("Automatisation introuvable")?;
    if automations::is_running(&id) {
        return Err("Elle est déjà en cours.".into());
    }
    automations::launch(app, a, "manuel");
    Ok(())
}
#[tauri::command]
fn automation_runs(id: String) -> Vec<Value> {
    automations::runs(&id)
}
#[tauri::command]
async fn automation_draft(st: St<'_>, request: String, project_id: String) -> Result<Value, String> {
    let st: Arc<AppState> = st.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pname = if project_id.is_empty() || project_id == "free" { "aucun projet en particulier".to_string() } else {
            context(&st, &project_id).map(|p| format!("{} (dossier {})", p.name, p.path)).unwrap_or_default()
        };
        automations::draft(&st, &request, &pname)
    }).await.map_err(e2s)?
}

// ---------- Sauvegarde complète ----------
#[tauri::command]
async fn backup_export(app: AppHandle, st: St<'_>, dest: String, opts: backup::Options) -> Result<Value, String> {
    let st: Arc<AppState> = st.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let snapshot: store::Store = serde_json::from_value(serde_json::to_value(&*st.store.lock().unwrap()).map_err(e2s)?).map_err(e2s)?;
        backup::export_all(&snapshot, &dest, opts, |i, n, what| {
            let _ = app.emit("backup-progress", json!({"done": i, "total": n, "what": what}));
        })
    }).await.map_err(e2s)?
}
#[tauri::command]
async fn backup_inspect(zip: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || backup::inspect(&zip)).await.map_err(e2s)?
}
#[tauri::command]
async fn backup_restore(app: AppHandle, st: St<'_>, zip: String, dest_parent: String, original_places: bool) -> Result<Value, String> {
    let st: Arc<AppState> = st.inner().clone();
    let r = tauri::async_runtime::spawn_blocking(move || {
        let mut g = st.store.lock().unwrap();
        backup::restore(&mut g, &zip, &dest_parent, original_places)
    }).await.map_err(e2s)??;
    let _ = app.emit("organize-changed", json!({}));
    Ok(r)
}
#[tauri::command]
fn set_ui_lang(st: St, lang: String) {
    set_lang(&lang);
    let mut g = st.store.lock().unwrap();
    if g.settings.last_lang != lang {
        g.settings.last_lang = lang;
        let _ = g.save();
    }
}
#[tauri::command]
fn backup_default_name() -> String {
    format!("Sauvegarde-Balise-{}.zip", chrono::Local::now().format("%Y-%m-%d"))
}

// ---------- Arrière-plan ----------
/// Lancement à l'ouverture de session : clé « Run » (Windows), LaunchAgent (macOS), fichier .desktop (Linux).
#[cfg(target_os = "macos")]
fn autostart_file() -> std::path::PathBuf { home().join("Library/LaunchAgents/app.balise.desktop.plist") }
#[cfg(all(unix, not(target_os = "macos")))]
fn autostart_file() -> std::path::PathBuf { dirs::config_dir().unwrap_or_else(|| home().join(".config")).join("autostart/balise.desktop") }

#[tauri::command]
fn autostart_get() -> bool {
    #[cfg(windows)]
    {
        return quiet_cmd("reg").args(["query", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "/v", "Balise"]).output().map(|o| o.status.success()).unwrap_or(false);
    }
    #[cfg(unix)]
    {
        return autostart_file().exists();
    }
}
#[tauri::command]
fn autostart_set(on: bool) -> Result<(), String> {
    let exe = self_exe().ok_or_else(|| tr!("Exécutable introuvable", "Executable not found").to_string())?;
    #[cfg(windows)]
    {
        let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        let out = if on {
            quiet_cmd("reg").args(["add", key, "/v", "Balise", "/t", "REG_SZ", "/d", &format!("\"{}\" --hidden", exe.display()), "/f"]).output()
        } else {
            quiet_cmd("reg").args(["delete", key, "/v", "Balise", "/f"]).output()
        }.map_err(e2s)?;
        return if out.status.success() || !on { Ok(()) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_string()) };
    }
    #[cfg(unix)]
    {
        let f = autostart_file();
        if !on {
            let _ = std::fs::remove_file(&f);
            return Ok(());
        }
        let _ = std::fs::create_dir_all(f.parent().unwrap());
        let xml = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        #[cfg(target_os = "macos")]
        let body = format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict>\n<key>Label</key><string>app.balise.desktop</string>\n<key>ProgramArguments</key><array><string>{}</string><string>--hidden</string></array>\n<key>RunAtLoad</key><true/>\n</dict></plist>\n", xml(&exe.to_string_lossy()));
        #[cfg(not(target_os = "macos"))]
        let body = {
            let _ = xml;
            // AppImage lancée sans FUSE 2 (mode extraction) : le démarrage automatique doit garder ce mode.
            let env = if std::env::var_os("APPIMAGE_EXTRACT_AND_RUN").is_some() { "env APPIMAGE_EXTRACT_AND_RUN=1 " } else { "" };
            format!("[Desktop Entry]\nType=Application\nName=Balise\nExec={env}\"{}\" --hidden\nX-GNOME-Autostart-enabled=true\nNoDisplay=false\n", exe.to_string_lossy().replace('"', "\\\""))
        };
        return std::fs::write(&f, body).map_err(e2s);
    }
}

/// Vrai si l'icône de la zone de notification existe (absente sur certains bureaux Linux, GNOME sans extension).
static TRAY_OK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

// ---------- Mises à jour ----------
#[tauri::command]
async fn update_check(app: AppHandle) -> Result<Value, String> {
    updater::check(&app).await
}
#[tauri::command]
async fn update_install(app: AppHandle) -> Result<(), String> {
    updater::install(app).await
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn main() {
    // Mode statusline (appelé par Claude Code, sans interface).
    let argv: Vec<String> = std::env::args().collect();
    // macOS / Linux : PATH du shell de connexion (claude, node, git… installés via Homebrew, nvm, etc.).
    #[cfg(unix)]
    {
        if argv.get(1).map(|a| a != "--statusline" && a != "--mcp-bridge").unwrap_or(true) {
            import_login_path();
        }
    }
    if argv.get(1).map(|a| a == "--statusline").unwrap_or(false) {
        envinfo::statusline_main(argv.get(2).map(|s| s.as_str()).unwrap_or("inconnu"));
        return;
    }
    if argv.get(1).map(|a| a == "--mcp-bridge").unwrap_or(false) {
        mcp::bridge_main(argv.get(2).map(|s| s.as_str()).unwrap_or(""));
        return;
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let store = store::Store::load();
            // Langue connue avant que l'interface ne s'affiche (démarrage discret, automatisations).
            set_lang(if !store.settings.language.is_empty() { &store.settings.language } else if !store.settings.last_lang.is_empty() { &store.settings.last_lang } else { "fr" });
            let pref = store.settings.mcp_port;
            let state = Arc::new(AppState { store: Mutex::new(store), ptys: pty::PtyManager::default(), chats: chat::Chats::default(), port: Mutex::new(0) });
            app.manage(state.clone());
            let port = mcp::start(app.handle().clone(), pref);
            *state.port.lock().unwrap() = port;
            automations::start(app.handle().clone());
            // Zone de notification : Balise peut continuer à tourner fenêtre fermée.
            {
                use tauri::menu::{Menu, MenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
                let open = MenuItem::with_id(app, "open", "Ouvrir", true, None::<&str>)?;
                let quit = MenuItem::with_id(app, "quit", "Quitter complètement", true, None::<&str>)?;
                let menu = Menu::with_items(app, &[&open, &quit])?;
                let mut tray = TrayIconBuilder::with_id("main").tooltip("Balise").menu(&menu).show_menu_on_left_click(false)
                    .on_menu_event(|app, ev| match ev.id.as_ref() {
                        "open" => show_main(app),
                        "quit" => app.exit(0),
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, ev| {
                        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                            show_main(tray.app_handle());
                        }
                    });
                if let Some(icon) = app.default_window_icon() {
                    tray = tray.icon(icon.clone());
                }
                TRAY_OK.store(tray.build(app).is_ok(), std::sync::atomic::Ordering::Relaxed);
            }
            if std::env::args().any(|a| a == "--hidden") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            Ok(())
        })
        .on_window_event(|w, ev| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                let st = w.app_handle().state::<Arc<AppState>>();
                let g = st.store.lock().unwrap();
                // Fermer la fenêtre la réduit dans la zone de notification si des automatisations sont actives.
                // Sans icône de notification, on ne cache pas la fenêtre : on ne pourrait plus la rouvrir.
                if g.settings.keep_running && g.automations.iter().any(|a| a.enabled) && TRAY_OK.load(std::sync::atomic::Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state, release_notes, project_stats, discover, add_projects, create_project, update_project, mark_opened,
            set_onboarded, save_settings, notify_os, notify_get, notify_ready, notify_close, create_note, pty_spawn, pty_write, pty_resize, pty_kill, chat_spawn, chat_send, chat_control, chat_kill, chat_undo, chat_history, agents_history, agent_log, search_conversations, project_subagents,
            list_sessions, list_dir, read_data_url, read_text, write_text, save_capture, copy_into, open_path,
            git_info, git_diff, git_sync, git_fetch, list_previews, get_preview, delete_preview, add_preview, open_url_window,
            pick_folder, pick_file, save_file, export_projects, import_zip, archive_project, restore_project,
            delete_plan, delete_project, env_info, activity, usage, serve_url, open_with_apps, open_with,
            open_with_dialog, file_meta, latest_mtime, provider_save, provider_delete, provider_test, provider_activate,
            agent_save, agent_delete, agent_export, ssh_detail, ssh_test, ssh_auth_test, ssh_save_host, ssh_delete_host,
            ssh_keygen, ssh_delete_key, github_info, github_logout, git_identity, mcp_list, mcp_health, mcp_save, mcp_remove,
            mcp_toggle, skills_list, skill_detail, skill_toggle, skill_delete, plugins_list, plugin_action, subagents,
            subagent_delete, claude_account, claude_logout, open_console, tool_status, tool_install, sys_info, set_icon, save_logo,
            space_save, space_delete, space_order, tasks_list, task_save, task_delete, task_move, inbox_list, inbox_ignore,
            automations_list, automation_save, automation_delete, automation_run, automation_runs, automation_draft,
            backup_export, backup_inspect, backup_restore, backup_default_name, autostart_get, autostart_set, set_ui_lang, update_check, update_install
        ])
        .build(tauri::generate_context!())
        .expect("Erreur au démarrage de Balise");
    app.run(|h, ev| match ev {
        tauri::RunEvent::Exit => {
            if let Some(st) = h.try_state::<Arc<AppState>>() {
                st.ptys.kill_all();
                st.chats.kill_all();
            }
        }
        // macOS : clic sur l'icône du Dock alors que la fenêtre est cachée.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => show_main(h),
        _ => {}
    });
}
