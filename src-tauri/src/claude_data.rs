use crate::util::*;
use serde::Serialize;
use serde_json::Value;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Serialize, Clone, Debug)]
pub struct Discovered {
    pub generic: bool,
    pub cwd: String,
    pub name: String,
    pub sessions: usize,
    pub last_activity: Option<String>,
    pub exists: bool,
    pub is_temp: bool,
    pub suggested_tag: Option<String>,
    pub vault_note: Option<String>,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct SessionInfo {
    pub id: String,
    pub title: String,
    pub modified: String,
    pub size: u64,
    pub messages: usize,
    pub tokens_in: u64,
    pub tokens_out: u64,
    pub model: String,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Stats {
    pub sessions: usize,
    pub last_activity: Option<String>,
}

fn to_iso(t: SystemTime) -> String {
    chrono::DateTime::<chrono::Local>::from(t).to_rfc3339()
}

fn jsonl_files(dir: &Path) -> Vec<(PathBuf, SystemTime, u64)> {
    let mut v = vec![];
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().map(|x| x == "jsonl").unwrap_or(false) {
                if let Ok(m) = e.metadata() {
                    v.push((p, m.modified().unwrap_or(SystemTime::UNIX_EPOCH), m.len()));
                }
            }
        }
    }
    v.sort_by(|a, b| b.1.cmp(&a.1));
    v
}

pub fn sessions_dir_for(path: &str) -> Option<PathBuf> {
    let enc = encode_path(path.trim_end_matches(['\\', '/']));
    let base = claude_projects_dir();
    let d = base.join(&enc);
    if d.is_dir() {
        return Some(d);
    }
    if let Ok(rd) = std::fs::read_dir(&base) {
        for e in rd.flatten() {
            // Systèmes de fichiers insensibles à la casse (Windows, macOS) : même dossier écrit autrement.
            if !cfg!(all(unix, not(target_os = "macos"))) && e.file_name().to_string_lossy().eq_ignore_ascii_case(&enc) {
                return Some(e.path());
            }
        }
    }
    None
}

pub fn stats_for(path: &str) -> Stats {
    match sessions_dir_for(path) {
        Some(d) => {
            let f = jsonl_files(&d);
            Stats { sessions: f.len(), last_activity: f.first().map(|x| to_iso(x.1)) }
        }
        None => Stats::default(),
    }
}

fn find_cwd(files: &[(PathBuf, SystemTime, u64)]) -> Option<String> {
    for (p, _, _) in files.iter().take(5) {
        let Ok(f) = std::fs::File::open(p) else { continue };
        for line in BufReader::new(f).lines().take(400).flatten() {
            if !line.contains("\"cwd\"") {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if let Some(c) = v.get("cwd").and_then(|c| c.as_str()) {
                    return Some(c.to_string());
                }
            }
        }
    }
    None
}

pub fn find_vault_note(vault: &str, sub: &str, name: &str) -> Option<String> {
    if vault.is_empty() {
        return None;
    }
    let root = Path::new(vault).join(sub);
    let target = slugify(name).to_lowercase();
    for e in walkdir::WalkDir::new(&root).min_depth(1).max_depth(3).into_iter().flatten() {
        if e.file_type().is_dir() && slugify(&e.file_name().to_string_lossy()).to_lowercase() == target {
            let r = e.path().join("README.md");
            if r.exists() {
                return Some(r.to_string_lossy().into());
            }
        }
    }
    None
}

/// Reconstruit un chemin réel à partir du nom encodé (« C--Users-x-Mon-Projet »)
/// en parcourant le disque : chaque segment encodé doit correspondre à un dossier existant.
fn decode_dir(enc: &str) -> Option<String> {
    // Windows : « C--Users-x » ; macOS / Linux : « -Users-x » (le « / » initial devient « - »).
    let (root, rest): (PathBuf, String) = if cfg!(windows) {
        let mut chars = enc.chars();
        let drive = chars.next()?;
        let rest: String = chars.collect();
        (PathBuf::from(format!("{}:\\", drive.to_ascii_uppercase())), rest.strip_prefix("--")?.to_string())
    } else {
        (PathBuf::from("/"), enc.strip_prefix('-')?.to_string())
    };
    let rest = rest.as_str();
    fn walk(dir: &Path, remaining: &str, depth: usize) -> Option<PathBuf> {
        if depth > 12 {
            return None;
        }
        let rd = std::fs::read_dir(dir).ok()?;
        let mut kids: Vec<(String, PathBuf)> = rd
            .flatten()
            .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .map(|e| (encode_path(&e.file_name().to_string_lossy()), e.path()))
            .collect();
        kids.sort_by(|a, b| b.0.len().cmp(&a.0.len()));
        for (k, p) in &kids {
            if k.eq_ignore_ascii_case(remaining) {
                return Some(p.clone());
            }
        }
        for (k, p) in &kids {
            if remaining.len() > k.len() + 1 && remaining[..k.len()].eq_ignore_ascii_case(k) && &remaining[k.len()..k.len() + 1] == "-" {
                if let Some(f) = walk(p, &remaining[k.len() + 1..], depth + 1) {
                    return Some(f);
                }
            }
        }
        None
    }
    if rest.is_empty() {
        return None;
    }
    walk(&root, rest, 0).map(|p| p.to_string_lossy().to_string())
}

pub fn discover(vault: &str, sub: &str) -> Vec<Discovered> {
    let mut out = vec![];
    let home_n = norm(&home());
    let Ok(rd) = std::fs::read_dir(claude_projects_dir()) else { return out };
    for e in rd.flatten() {
        if !e.path().is_dir() {
            continue;
        }
        let files = jsonl_files(&e.path());
        let dir_name = e.file_name().to_string_lossy().to_string();
        let Some(cwd) = find_cwd(&files).or_else(|| decode_dir(&dir_name)) else { continue };
        let dir_mtime = e.metadata().ok().and_then(|m| m.modified().ok());
        let p = Path::new(&cwd);
        let is_temp = is_under(p, &std::env::temp_dir()) || {
            let low = norm(p);
            ["/tmp/", "/private/var/folders/", "/var/folders/", "\\temp\\"].iter().any(|t| low.contains(t))
        };
        let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or(cwd.clone());
        let suggested_tag = p.parent().and_then(|par| {
            let pn = norm(par);
            let generic_parent = par.parent().map(|g| norm(g) == home_n).unwrap_or(false)
                && par.file_name().map(|f| ["desktop", "documents", "downloads", "bureau"].contains(&f.to_string_lossy().to_lowercase().as_str())).unwrap_or(false);
            if pn == home_n || generic_parent || par.components().count() < 3 {
                None
            } else {
                par.file_name().map(|s| s.to_string_lossy().to_string())
            }
        });
        let pn = norm(p);
        let generic = pn == home_n || (p.parent().map(|g| norm(g) == home_n).unwrap_or(false)
            && p.file_name().map(|f| ["desktop", "documents", "downloads", "pictures", "videos", "movies", "music", "bureau"].contains(&f.to_string_lossy().to_lowercase().as_str())).unwrap_or(false));
        out.push(Discovered {
            generic,
            vault_note: find_vault_note(vault, sub, &name),
            name,
            sessions: files.len(),
            last_activity: files.first().map(|x| to_iso(x.1)).or(dir_mtime.map(to_iso)),
            exists: p.exists(),
            is_temp,
            suggested_tag,
            cwd,
        });
    }
    out.sort_by(|a, b| b.last_activity.cmp(&a.last_activity));
    out
}

fn text_of(content: &Value) -> Option<String> {
    match content {
        Value::String(s) => Some(s.clone()),
        Value::Array(a) => a.iter().find_map(|x| {
            if x.get("type").and_then(|t| t.as_str()) == Some("text") {
                x.get("text").and_then(|t| t.as_str()).map(|s| s.to_string())
            } else {
                None
            }
        }),
        _ => None,
    }
}

pub fn list_sessions(path: &str) -> Vec<SessionInfo> {
    let Some(d) = sessions_dir_for(path) else { return vec![] };
    let mut out = vec![];
    for (p, t, size) in jsonl_files(&d) {
        let mut s = SessionInfo {
            id: p.file_stem().unwrap().to_string_lossy().into(),
            modified: to_iso(t),
            size,
            ..Default::default()
        };
        let mut first_prompt: Option<String> = None;
        let mut custom: Option<String> = None;
        let mut summary: Option<String> = None;
        if let Ok(f) = std::fs::File::open(&p) {
            for line in BufReader::new(f).lines().flatten() {
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                match v.get("type").and_then(|t| t.as_str()).unwrap_or("") {
                    "user" => {
                        if v.get("isSidechain").and_then(|x| x.as_bool()) == Some(true) {
                            continue;
                        }
                        if let Some(c) = v.pointer("/message/content") {
                            if let Some(txt) = text_of(c) {
                                s.messages += 1;
                                let t = txt.trim();
                                if first_prompt.is_none() && !t.is_empty() && !t.starts_with('<') && !t.starts_with("Caveat:") {
                                    first_prompt = Some(t.chars().take(140).collect());
                                }
                            }
                        }
                    }
                    "assistant" => {
                        if let Some(u) = v.pointer("/message/usage") {
                            let g = |k: &str| u.get(k).and_then(|x| x.as_u64()).unwrap_or(0);
                            s.tokens_in += g("input_tokens") + g("cache_creation_input_tokens") + g("cache_read_input_tokens");
                            s.tokens_out += g("output_tokens");
                        }
                        if let Some(m) = v.pointer("/message/model").and_then(|x| x.as_str()) {
                            if !m.starts_with('<') {
                                s.model = m.to_string();
                            }
                        }
                    }
                    "summary" => {
                        if let Some(x) = v.get("summary").and_then(|x| x.as_str()) {
                            summary = Some(x.to_string());
                        }
                    }
                    "custom-title" => {
                        if let Some(x) = v.get("customTitle").and_then(|x| x.as_str()) {
                            custom = Some(x.to_string());
                        }
                    }
                    _ => {}
                }
            }
        }
        s.title = custom.or(summary).or(first_prompt).unwrap_or_else(|| "(session sans message)".into());
        if s.messages == 0 && s.tokens_out == 0 {
            continue;
        }
        out.push(s);
    }
    out
}

/// Messages d'une conversation existante, pour l'afficher dans la vue chat à la reprise
/// (Claude Code ne les renvoie pas en mode sans terminal). Gros contenus tronqués, 600 derniers échanges.
pub fn history(path: &str, id: &str) -> Vec<Value> {
    if !crate::util::safe_id(id) {
        return vec![];
    }
    let Some(d) = sessions_dir_for(path) else { return vec![] };
    let Ok(f) = std::fs::File::open(d.join(format!("{id}.jsonl"))) else { return vec![] };
    fn clip(v: &mut Value) {
        match v {
            Value::String(s) if s.chars().count() > 4000 => {
                let t: String = s.chars().take(4000).collect();
                *s = format!("{t}\n…");
            }
            Value::Array(a) => a.iter_mut().for_each(clip),
            Value::Object(o) => {
                // Images collées : inutile de recharger leurs données.
                if o.get("type").and_then(|x| x.as_str()) == Some("image") {
                    o.remove("source");
                }
                o.values_mut().for_each(clip)
            }
            _ => {}
        }
    }
    let mut out: Vec<Value> = vec![];
    for line in BufReader::new(f).lines().flatten() {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        let t = v.get("type").and_then(|t| t.as_str()).unwrap_or("");
        if t != "user" && t != "assistant" {
            continue;
        }
        if v.get("isSidechain").and_then(|x| x.as_bool()) == Some(true) || v.get("isMeta").and_then(|x| x.as_bool()) == Some(true) {
            continue;
        }
        let Some(mut msg) = v.get("message").cloned() else { continue };
        clip(&mut msg);
        out.push(serde_json::json!({"type": t, "message": msg}));
    }
    let n = out.len();
    if n > 600 {
        out.drain(0..n - 600);
    }
    out
}
