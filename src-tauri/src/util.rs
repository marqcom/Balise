use std::path::{Path, PathBuf};
use std::process::Command;

pub fn e2s<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

pub fn data_dir() -> PathBuf {
    let d = match std::env::var_os("BALISE_DATA") {
        Some(v) => PathBuf::from(v),
        None => dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join("Balise"),
    };
    if !d.exists() {
        let _ = std::fs::create_dir_all(&d);
        // macOS / Linux : dossier de données lisible par l'utilisateur seul.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o700));
        }
    }
    d
}

/// Dossier personnel. BALISE_HOME permet de tester sur des données isolées.
pub fn home() -> PathBuf {
    if let Some(h) = std::env::var_os("BALISE_HOME") {
        return PathBuf::from(h);
    }
    dirs::home_dir().unwrap_or_else(|| std::env::temp_dir())
}

pub fn claude_projects_dir() -> PathBuf {
    home().join(".claude").join("projects")
}

/// Claude Code encode le chemin de travail : tout caractère non alphanumérique devient '-'.
pub fn encode_path(p: &str) -> String {
    p.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}

pub fn now_iso() -> String {
    chrono::Local::now().to_rfc3339()
}

pub fn slugify(s: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in s.chars() {
        let c = match c {
            'à' | 'â' | 'ä' | 'á' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' | 'í' => 'i',
            'ô' | 'ö' | 'ó' => 'o',
            'ù' | 'û' | 'ü' | 'ú' => 'u',
            'ç' => 'c',
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
            dash = false;
        } else if !dash && !out.is_empty() {
            out.push('-');
            dash = true;
        }
    }
    let out = out.trim_end_matches('-').to_string();
    if out.is_empty() { "projet".into() } else { out }
}

/// Commande sans fenêtre console (application GUI).
pub fn quiet_cmd(program: &str) -> Command {
    let mut c = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c
}

/// Forme comparable d'un chemin : sans séparateur final ; insensible à la casse sous Windows seulement.
pub fn norm(p: &Path) -> String {
    #[cfg(windows)]
    {
        let s = p.to_string_lossy().replace('/', "\\");
        s.trim_end_matches('\\').to_lowercase()
    }
    #[cfg(not(windows))]
    {
        let s = p.to_string_lossy();
        let t = s.trim_end_matches('/');
        if t.is_empty() { "/".to_string() } else { t.to_string() }
    }
}
/// Séparateur de chemins du système.
pub const SEP: &str = std::path::MAIN_SEPARATOR_STR;
/// Vrai si `child` est strictement à l'intérieur de `parent`.
pub fn is_under(child: &Path, parent: &Path) -> bool {
    let p = norm(parent);
    let p = if p.ends_with(SEP) { p } else { p + SEP };
    norm(child).starts_with(&p)
}
/// Chemin de l'exécutable de l'application (AppImage : chemin stable du fichier, pas du montage temporaire).
pub fn self_exe() -> Option<PathBuf> {
    std::env::var_os("APPIMAGE").map(PathBuf::from).or_else(|| std::env::current_exe().ok())
}

/// Résout un exécutable dans le PATH (et les emplacements d'installation courants).
/// Retourne (programme, arguments préfixes) : sous Windows, les scripts .cmd/.bat passent par cmd.exe.
pub fn resolve_program(name: &str) -> (String, Vec<String>) {
    let p = Path::new(name);
    let wrap = |path: PathBuf| -> (String, Vec<String>) {
        let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        if cfg!(windows) && (ext == "cmd" || ext == "bat") {
            // Lanceur npm (« claude.cmd ») : on appelle directement node + le script, sans passer par cmd.exe,
            // dont l'analyse des guillemets permettrait d'injecter des commandes via les arguments.
            if let Some((node, script)) = npm_shim_target(&path) {
                return (node, vec![script]);
            }
            ("cmd.exe".into(), vec!["/c".into(), path.to_string_lossy().into()])
        } else {
            (path.to_string_lossy().into(), vec![])
        }
    };
    if p.is_absolute() && p.exists() {
        return wrap(p.to_path_buf());
    }
    let mut dirs_list: Vec<PathBuf> = std::env::var_os("PATH").map(|v| std::env::split_paths(&v).collect()).unwrap_or_default();
    let h = home();
    dirs_list.push(h.join(".local").join("bin"));
    dirs_list.push(h.join(".claude").join("local"));
    #[cfg(windows)]
    {
        if let Some(a) = dirs::data_dir() {
            dirs_list.push(a.join("npm"));
        }
    }
    #[cfg(not(windows))]
    {
        for d in [".npm-global/bin", ".bun/bin", ".volta/bin", ".cargo/bin"] {
            dirs_list.push(h.join(d));
        }
        for d in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"] {
            dirs_list.push(PathBuf::from(d));
        }
    }
    let exts: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ".bat", ""] } else { &[""] };
    for d in dirs_list {
        for e in exts {
            let cand = d.join(format!("{name}{e}"));
            if cand.is_file() && (cfg!(not(windows)) || !e.is_empty() || cand.extension().is_some()) && is_executable(&cand) {
                return wrap(cand);
            }
        }
    }
    (name.to_string(), vec![])
}
/// Lit un lanceur .cmd généré par npm et retourne (node, script .js) s'il est reconnu.
fn npm_shim_target(cmd: &Path) -> Option<(String, String)> {
    let text = std::fs::read_to_string(cmd).ok()?;
    let dir = cmd.parent()?;
    let start = text.find("\"%dp0%\\").or_else(|| text.find("\"%~dp0\\"))?;
    let rest = &text[start + 1..];
    let end = rest.find('"')?;
    let rel = rest[..end].trim_start_matches("%dp0%\\").trim_start_matches("%~dp0\\");
    if !(rel.ends_with(".js") || rel.ends_with(".mjs") || rel.ends_with(".cjs")) || rel.contains('%') {
        return None;
    }
    let script = dir.join(rel);
    if !script.is_file() {
        return None;
    }
    let local_node = dir.join("node.exe");
    let node = if local_node.is_file() { local_node.to_string_lossy().to_string() } else { resolve_program("node").0 };
    if !Path::new(&node).is_absolute() {
        return None;
    }
    Some((node, script.to_string_lossy().to_string()))
}

/// Dernier recours quand un programme passe malgré tout par cmd.exe : neutralise les caractères
/// que cmd interprète (guillemets, %, ^, &, |, <, >, retours à la ligne).
pub fn cmd_safe_args(prog: &str, args: Vec<String>) -> Vec<String> {
    if !prog.to_lowercase().ends_with("cmd.exe") {
        return args;
    }
    args.into_iter().enumerate().map(|(i, a)| {
        if i < 2 { return a; } // « /c » et le chemin du script
        a.chars().map(|c| match c { '"' => '\'', '\r' | '\n' => ' ', '%' | '^' | '&' | '|' | '<' | '>' => ' ', c => c }).collect()
    }).collect()
}

#[cfg(unix)]
fn is_executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false)
}
#[cfg(not(unix))]
fn is_executable(_: &Path) -> bool {
    true
}

/// macOS et Linux : une application lancée depuis le Finder ou un menu n'hérite pas du PATH du terminal
/// (claude, node, git, brew… introuvables). On reprend celui du shell de connexion de l'utilisateur.
#[cfg(unix)]
pub fn import_login_path() {
    if std::env::var_os("BALISE_HOME").is_some() {
        return;
    }
    let sh = std::env::var("SHELL").unwrap_or_else(|_| if cfg!(target_os = "macos") { "/bin/zsh".into() } else { "/bin/bash".into() });
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let out = Command::new(&sh).args(["-ilc", "printf '__BALISE_PATH__%s__BALISE_PATH__' \"$PATH\""])
            .stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null()).output();
        let _ = tx.send(out);
    });
    if let Ok(Ok(o)) = rx.recv_timeout(std::time::Duration::from_secs(4)) {
        let s = String::from_utf8_lossy(&o.stdout);
        if let Some(p) = s.split("__BALISE_PATH__").nth(1).filter(|p| !p.is_empty()) {
            std::env::set_var("PATH", p);
        }
    }
    // Sans langue définie, les terminaux affichent mal les accents.
    if std::env::var_os("LANG").is_none() && std::env::var_os("LC_ALL").is_none() {
        std::env::set_var("LANG", if cfg!(target_os = "macos") { "en_US.UTF-8" } else { "C.UTF-8" });
    }
}

/// Refuse toute suppression d'un dossier système/personnel critique.
pub fn guard_delete(path: &Path, vault: &str) -> Result<(), String> {
    let n = norm(path);
    let comps = path.components().count();
    let h = home();
    let mut protected: Vec<String> = vec![norm(&h)];
    let mut subs = vec!["Desktop", "Documents", "Downloads", "Pictures", "Music", ".claude", ".ssh", "Obsidian"];
    if cfg!(windows) {
        subs.extend(["Videos", "AppData", "OneDrive"]);
    } else if cfg!(target_os = "macos") {
        subs.extend(["Movies", "Library", "Applications", "Public"]);
    } else {
        subs.extend(["Videos", ".config", ".local", ".cache", "snap"]);
    }
    for sub in subs {
        protected.push(norm(&h.join(sub)));
    }
    #[cfg(not(windows))]
    for r in ["/", "/Users", "/home", "/root", "/etc", "/usr", "/bin", "/var", "/opt", "/System", "/Applications", "/Library", "/Volumes", "/mnt", "/media", "/tmp", "/private"] {
        protected.push(r.to_string());
    }
    if !vault.is_empty() {
        protected.push(norm(Path::new(vault)));
    }
    let root_msg = || tr!(format!("Suppression refusée : « {} » est un dossier racine protégé.", path.display()), format!("Deletion refused: “{}” is a protected root folder.", path.display()));
    if comps < 3 {
        return Err(root_msg());
    }
    for p in &protected {
        // Le dossier lui-même, ou un de ses parents.
        if &n == p || is_under(Path::new(p), path) {
            return Err(tr!(format!("Suppression refusée : « {} » est un dossier protégé.", path.display()), format!("Deletion refused: “{}” is a protected folder.", path.display())));
        }
    }
    let claude = h.join(".claude");
    if is_under(path, &claude) && !is_under(path, &claude.join("projects")) {
        return Err(tr!("Suppression refusée : configuration Claude protégée.", "Deletion refused: Claude configuration is protected.").into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn identifiants_et_chemins_surs() {
        assert!(safe_id("3f2a-9c_1"));
        for bad in ["", "..", "a/b", "a\\b", "x & calc", "C:", "a.b", &"x".repeat(65)] {
            assert!(!safe_id(bad), "{bad}");
        }
        assert_eq!(id_dir("../../Startup"), "______Startup");
        assert!(safe_rel("Projets/Mon projet/README.md"));
        for bad in ["../x.md", "/etc/passwd", "a/../../b", "", "C:\\x.md"] {
            assert!(!safe_rel(bad), "{bad}");
        }
    }
    #[test]
    fn arguments_neutralises_pour_cmd() {
        let a = cmd_safe_args("C:\\Windows\\System32\\cmd.exe", vec!["/c".into(), "x.cmd".into(), "titre\" & calc & \"%PATH%\n".into()]);
        assert_eq!(a[2], "titre'   calc   ' PATH  ");
        let b = cmd_safe_args("/usr/bin/claude", vec!["a & b".into()]);
        assert_eq!(b[0], "a & b");
    }
    #[test]
    fn protege_les_dossiers_critiques() {
        let h = home();
        let vault = h.join("Notes").join("Vault");
        let v = vault.to_string_lossy().to_string();
        let root = if cfg!(windows) { PathBuf::from("C:\\") } else { PathBuf::from("/") };
        let users = if cfg!(windows) { PathBuf::from("C:\\Users") } else { PathBuf::from("/home") };
        for p in [root, users, h.clone(), h.join("Desktop"), h.join("Documents"), h.join("Downloads"),
                  h.join(".claude"), h.join(".claude").join("projects"), h.join(".claude").join("settings.json"), vault.clone(), h.join("Notes")] {
            assert!(guard_delete(&p, &v).is_err(), "devrait être protégé : {}", p.display());
        }
        for p in [h.join("Projects").join("Website"), h.join("Desktop").join("Book"), h.join(".claude").join("projects").join("C--x"), vault.join("03-Projets").join("X")] {
            assert!(guard_delete(&p, &v).is_ok(), "devrait être autorisé : {}", p.display());
        }
    }
    #[test]
    fn encodage_claude() {
        assert_eq!(encode_path("C:\\Users\\alex\\My Projects\\Landing PAGE"), "C--Users-alex-My-Projects-Landing-PAGE");
        assert_eq!(encode_path("/Users/alex/My Proj/site.fr"), "-Users-alex-My-Proj-site-fr");
    }
    #[test]
    fn inclusion_de_chemins() {
        let base = home().join("a");
        assert!(is_under(&base.join("b"), &base));
        assert!(!is_under(&base, &base));
        assert!(!is_under(&home().join("ab"), &base));
    }
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

// ---------- Langue ----------
static LANG_EN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Langue de l'interface (« fr » ou « en »), transmise par l'interface au démarrage.
pub fn set_lang(lang: &str) {
    LANG_EN.store(lang != "fr", std::sync::atomic::Ordering::Relaxed);
}
pub fn is_en() -> bool {
    LANG_EN.load(std::sync::atomic::Ordering::Relaxed)
}
/// Nom de la langue, pour demander à l'IA de répondre dans la langue de l'utilisateur.
pub fn lang_name() -> &'static str {
    if is_en() { "English" } else { "français" }
}

/// Identifiant sûr (lettres, chiffres, « - », « _ ») : utilisé dans des noms de dossiers et des lignes de commande.
pub fn safe_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}
/// Variante d'un identifiant utilisable comme nom de dossier (jamais de « .. », « / », « \\ », « : »).
pub fn id_dir(s: &str) -> String {
    let v: String = s.chars().take(64).map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    if v.is_empty() { "_".into() } else { v }
}

/// Refuse les archives démesurées (« bombes » de décompression) avant toute extraction.
pub fn check_zip_limits<R: std::io::Read + std::io::Seek>(za: &mut zip::ZipArchive<R>) -> Result<(), String> {
    const MAX_ENTRIES: usize = 500_000;
    const MAX_TOTAL: u64 = 200 << 30; // 200 Go décompressés
    if za.len() > MAX_ENTRIES {
        return Err(tr!("Archive refusée : trop de fichiers.", "Archive rejected: too many files.").into());
    }
    let mut total = 0u64;
    for i in 0..za.len() {
        if let Ok(f) = za.by_index_raw(i) {
            total = total.saturating_add(f.size());
            // Taux de compression aberrant sur un gros fichier : signature typique d'une bombe.
            if f.size() > (1 << 30) && f.compressed_size() > 0 && f.size() / f.compressed_size() > 1000 {
                return Err(tr!("Archive refusée : contenu suspect.", "Archive rejected: suspicious content.").into());
            }
        }
    }
    if total > MAX_TOTAL {
        return Err(tr!("Archive refusée : trop volumineuse une fois décompressée.", "Archive rejected: too large once extracted.").into());
    }
    Ok(())
}

/// Chemin relatif sûr (pas de « .. », pas de racine, pas de lecteur).
pub fn safe_rel(rel: &str) -> bool {
    !rel.is_empty() && Path::new(rel).components().all(|c| matches!(c, std::path::Component::Normal(_)))
        && !rel.split(['/', '\\']).any(|x| x == "..") && !rel.contains(':') && !rel.starts_with(['/', '\\'])
}

