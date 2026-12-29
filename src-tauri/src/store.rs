use crate::util::*;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
    pub tags: Vec<String>,
    pub color: String,
    pub status: String,
    pub favorite: bool,
    pub description: String,
    pub note_path: Option<String>,
    pub created: String,
    pub last_opened: Option<String>,
    pub archive_zip: Option<String>,
    /// Espace (grand ensemble : client, univers…) auquel appartient le projet.
    pub space_id: String,
    /// Projet parent quand c'est un sous-projet.
    pub parent_id: String,
    /// Icône courte (nom d'icône de l'interface) ; vide = initiales.
    pub icon: String,
    /// Logo du projet : petite image PNG en data URL (réduite par l'interface), prioritaire sur l'icône ; vide = aucun.
    pub logo: String,
    /// Échéance du projet (AAAA-MM-JJ).
    pub due: Option<String>,
    /// Machines (hôtes SSH) liées au projet.
    pub machines: Vec<String>,
}

/// Espace : regroupe des projets (un client, une activité, « Perso »…).
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Space {
    pub id: String,
    pub name: String,
    pub color: String,
    pub order: i32,
    /// Logo de l'espace (même format que celui d'un projet) ; vide = initiale.
    pub logo: String,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct CheckItem {
    pub text: String,
    pub done: bool,
}

/// Tâche d'un projet (tableau et planning). Statuts : todo, doing, review, done.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Task {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub notes: String,
    pub status: String,
    pub tag: String,
    pub start: Option<String>,
    pub due: Option<String>,
    /// "" (personne), "me" (moi) ou "ai" (confiée à l'IA).
    pub assignee: String,
    pub milestone: bool,
    pub checklist: Vec<CheckItem>,
    pub order: f64,
    pub created: String,
    pub updated: String,
    pub done_at: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Settings {
    pub vault_path: String,
    pub vault_projects_dir: String,
    pub archive_dir: String,
    pub claude_cmd: String,
    pub claude_args: String,
    pub shell_cmd: String,
    pub mcp_port: u16,
    pub font_size: u16,
    pub theme: String,
    pub default_device: String,
    pub notify: bool,
    /// Personnalisation : nom affiché, couleur principale, logo (vide = logo Balise), nom de l'utilisateur.
    pub app_name: String,
    pub accent: String,
    pub logo: String,
    pub user_name: String,
    /// Connexion utilisée par défaut pour les nouvelles sessions.
    pub active_provider: String,
    /// Terminal : « auto » (suit le thème) ou « dark ».
    pub term_theme: String,
    /// Sessions IA : « chat » (par défaut) ou « terminal ».
    pub session_view: String,
    /// Mode de travail des nouvelles sessions chat (« default », « acceptEdits » ou « bypassPermissions »).
    pub chat_mode: String,
    /// L'utilisateur a lu l'avertissement du mode « Tout autoriser ».
    pub chat_bypass_ok: bool,
    /// Modèle et effort choisis dans le chat, repris par les nouvelles sessions (vide = réglage de Claude Code).
    pub chat_model: String,
    pub chat_effort: String,
    /// Fermer la fenêtre la réduit dans la zone de notification (les automatisations continuent).
    pub keep_running: bool,
    /// Sessions ouvertes à la fermeture : « ask » (proposer), « always » (rouvrir) ou « never ».
    pub reopen: String,
    /// Dernière version dont les nouveautés ont été présentées (vide = jamais).
    pub seen_version: String,
    /// Langue choisie : « » (automatique, selon le système), « fr » ou « en ».
    pub language: String,
    /// Dernière langue effective de l'interface (utilisée avant son affichage).
    pub last_lang: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            vault_path: detect_obsidian_vault(),
            vault_projects_dir: "Balise".into(),
            archive_dir: data_dir().join("archives").to_string_lossy().into(),
            claude_cmd: "claude".into(),
            claude_args: String::new(),
            shell_cmd: default_shell(),
            mcp_port: 47821,
            font_size: 14,
            theme: "system".into(),
            default_device: "pc".into(),
            notify: true,
            app_name: "Balise".into(),
            accent: "#FF5F1F".into(),
            logo: String::new(),
            user_name: String::new(),
            active_provider: "claude".into(),
            term_theme: "auto".into(),
            session_view: "chat".into(),
            chat_mode: "default".into(),
            chat_bypass_ok: false,
            chat_model: String::new(),
            chat_effort: String::new(),
            keep_running: true,
            reopen: "ask".into(),
            seen_version: String::new(),
            language: String::new(),
            last_lang: String::new(),
        }
    }
}

/// Une connexion à un fournisseur d'IA. La clé API n'est jamais stockée ici :
/// elle vit dans le Gestionnaire d'identification Windows (voir providers.rs).
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Provider {
    pub id: String,
    /// claude (abonnement), anthropic, deepseek, openrouter, kimi, zai, ollama, compat, cli
    pub kind: String,
    pub name: String,
    pub base_url: String,
    pub model: String,
    pub small_model: String,
    /// Pour kind = cli : commande, arguments et variable d'environnement de la clé.
    pub cli: String,
    pub cli_args: String,
    pub key_env: String,
    pub enabled: bool,
    pub has_key: bool,
    pub last_test: Option<String>,
    pub last_ok: Option<bool>,
}

/// Un agent : un profil réutilisable (rôle, connexion, modèle, outils, consigne de départ).
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub description: String,
    pub color: String,
    pub icon: String,
    pub role: String,
    pub provider_id: String,
    pub model: String,
    pub tools: String,
    pub permission_mode: String,
    pub project_id: String,
    pub prompt: String,
    pub created: String,
    pub last_run: Option<String>,
    pub runs: u32,
}

/// Quand une automatisation se déclenche.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Schedule {
    /// « interval » (toutes les N minutes), « daily » (à heure fixe, certains jours), « manual » (à la demande).
    pub kind: String,
    pub every_min: u32,
    /// « HH:MM », heure locale.
    pub time: String,
    /// Jours autorisés, 1 = lundi … 7 = dimanche ; vide = tous les jours.
    pub days: Vec<u8>,
}
impl Default for Schedule {
    fn default() -> Self {
        Schedule { kind: "daily".into(), every_min: 60, time: "09:00".into(), days: vec![] }
    }
}

/// Une automatisation : une consigne exécutée par l'IA sans fenêtre, selon un planning.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Automation {
    pub id: String,
    pub name: String,
    /// Ce que l'IA doit faire à chaque passage.
    pub prompt: String,
    /// Projet concerné, « free » (aucun projet) ou « machine:local ».
    pub project_id: String,
    pub schedule: Schedule,
    /// « read » (lecture seule), « edit » (modifier les fichiers du projet), « full » (tout, y compris les commandes).
    pub access: String,
    /// Connexion IA (vide = connexion par défaut).
    pub provider_id: String,
    pub model: String,
    pub enabled: bool,
    pub icon: String,
    pub color: String,
    pub created: String,
    /// Date de la dernière modification : le planning compte à partir d'elle (pas de rattrapage).
    pub armed: String,
    pub last_run: Option<String>,
    /// « ok », « error » ou vide.
    pub last_status: String,
    pub last_summary: String,
    pub runs: u32,
}

#[derive(Serialize, Deserialize, Default, Debug)]
#[serde(default)]
pub struct Store {
    pub projects: Vec<Project>,
    pub settings: Settings,
    pub onboarded: bool,
    pub providers: Vec<Provider>,
    pub agents: Vec<Agent>,
    pub spaces: Vec<Space>,
    pub tasks: Vec<Task>,
    /// Dossiers que l'utilisateur a choisi de ne pas suivre (boîte « À trier »).
    pub ignored_paths: Vec<String>,
    pub layout_v4: bool,
    pub automations: Vec<Automation>,
}

fn store_file() -> PathBuf {
    data_dir().join("data.json")
}

impl Store {
    pub fn load() -> Store {
        let mut s: Store = std::fs::read_to_string(store_file())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        // Données d'une version antérieure : champs de personnalisation absents → valeurs par défaut.
        let d = Settings::default();
        if s.settings.app_name.is_empty() { s.settings.app_name = d.app_name; }
        if s.settings.accent.is_empty() { s.settings.accent = d.accent; }
        if s.settings.active_provider.is_empty() { s.settings.active_provider = d.active_provider; }
        if s.settings.term_theme.is_empty() { s.settings.term_theme = d.term_theme; }
        if !s.providers.iter().any(|p| p.kind == "claude") {
            s.providers.insert(0, Provider { id: "claude".into(), kind: "claude".into(), name: "Abonnement Claude".into(), enabled: true, ..Default::default() });
        }
        // Passage aux espaces : chaque premier tag devient un espace.
        if !s.layout_v4 {
            const COLORS: [&str; 8] = ["#FF5F1F", "#2F6BFF", "#7A3BE0", "#12A15A", "#E5484D", "#0B8A91", "#C77700", "#D6409F"];
            let mut names: Vec<String> = vec![];
            for p in &s.projects {
                if let Some(t) = p.tags.first() {
                    if !t.trim().is_empty() && !names.iter().any(|n| n.eq_ignore_ascii_case(t)) {
                        names.push(t.trim().to_string());
                    }
                }
            }
            for (i, n) in names.iter().enumerate() {
                if !s.spaces.iter().any(|x| x.name.eq_ignore_ascii_case(n)) {
                    s.spaces.push(Space { id: new_id(), name: n.clone(), color: COLORS[i % COLORS.len()].into(), order: i as i32, ..Default::default() });
                }
            }
            for p in s.projects.iter_mut() {
                if p.space_id.is_empty() {
                    if let Some(t) = p.tags.first() {
                        if let Some(sp) = s.spaces.iter().find(|x| x.name.eq_ignore_ascii_case(t.trim())) {
                            p.space_id = sp.id.clone();
                            p.tags.remove(0);
                        }
                    }
                }
            }
            // Un projet rangé dans le dossier d'un autre devient son sous-projet (un seul niveau).
            let key = |p: &str| norm(Path::new(p));
            let tops: Vec<(String, String, String)> = s.projects.iter().map(|p| (p.id.clone(), key(&p.path), p.space_id.clone())).collect();
            for p in s.projects.iter_mut() {
                if !p.parent_id.is_empty() {
                    continue;
                }
                let me = key(&p.path);
                let parent = tops
                    .iter()
                    .filter(|(id, path, _)| *id != p.id && !path.is_empty() && me.starts_with(&format!("{path}{SEP}")))
                    .max_by_key(|(_, path, _)| path.len());
                if let Some((id, _, space)) = parent {
                    p.parent_id = id.clone();
                    p.space_id = space.clone();
                }
            }
            // Pas de petits-enfants : un parent qui est lui-même enfant redevient principal.
            let kids: std::collections::HashSet<String> = s.projects.iter().filter(|p| !p.parent_id.is_empty()).map(|p| p.parent_id.clone()).collect();
            for p in s.projects.iter_mut() {
                if kids.contains(&p.id) {
                    p.parent_id.clear();
                }
            }
            s.layout_v4 = true;
            let _ = s.save();
        }
        s
    }
    pub fn save(&self) -> Result<(), String> {
        let f = store_file();
        let tmp = f.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(self).map_err(e2s)?).map_err(e2s)?;
        if f.exists() {
            let _ = std::fs::copy(&f, f.with_extension("json.bak"));
        }
        std::fs::rename(&tmp, &f).map_err(e2s)
    }
    pub fn get(&self, id: &str) -> Option<&Project> {
        self.projects.iter().find(|p| p.id == id)
    }
    pub fn upsert(&mut self, p: Project) {
        if let Some(x) = self.projects.iter_mut().find(|x| x.id == p.id) {
            *x = p;
        } else {
            self.projects.push(p);
        }
    }
}

/// Terminal par défaut : PowerShell sous Windows, le shell de l'utilisateur ailleurs (zsh sur macOS, bash sur Linux).
pub fn default_shell() -> String {
    if cfg!(windows) {
        return "powershell.exe".into();
    }
    std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| if cfg!(target_os = "macos") { "/bin/zsh".into() } else { "/bin/bash".into() })
}

/// Coffre Obsidian de l'utilisateur, lu dans la configuration d'Obsidian (même emplacement relatif sur les 3 systèmes) :
/// le coffre ouvert en dernier, sinon le plus récent. Vide si Obsidian n'est pas installé.
pub fn detect_obsidian_vault() -> String {
    if std::env::var_os("BALISE_HOME").is_some() {
        return String::new();
    }
    let Some(cfg) = dirs::config_dir().map(|d| d.join("obsidian").join("obsidian.json")) else { return String::new() };
    let Some(v) = std::fs::read_to_string(cfg).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()) else { return String::new() };
    let mut vaults: Vec<(bool, i64, String)> = v["vaults"].as_object().map(|m| m.values().filter_map(|x| {
        let p = x["path"].as_str()?.to_string();
        Path::new(&p).is_dir().then(|| (x["open"].as_bool().unwrap_or(false), x["ts"].as_i64().unwrap_or(0), p))
    }).collect()).unwrap_or_default();
    vaults.sort();
    vaults.pop().map(|x| x.2).unwrap_or_default()
}

