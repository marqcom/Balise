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
    read_messages(&d.join(format!("{id}.jsonl")), false)
}

/// Messages d'un fichier de conversation. `agent` : fichier d'un sous-agent, dont toutes les lignes sont « sidechain ».
fn read_messages(file: &Path, agent: bool) -> Vec<Value> {
    let Ok(f) = std::fs::File::open(file) else { return vec![] };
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
        if (!agent && v.get("isSidechain").and_then(|x| x.as_bool()) == Some(true)) || v.get("isMeta").and_then(|x| x.as_bool()) == Some(true) {
            continue;
        }
        let Some(mut msg) = v.get("message").cloned() else { continue };
        clip(&mut msg);
        out.push(serde_json::json!({"type": t, "message": msg, "timestamp": v.get("timestamp")}));
    }
    let n = out.len();
    if n > 600 {
        out.drain(0..n - 600);
    }
    out
}

// ---------- Agents lancés par l'IA pendant une session ----------
/// Claude Code range chaque agent dans « <session>/subagents/ » : un journal .jsonl et une fiche .meta.json.
fn agent_metas(session_dir: &Path) -> Vec<PathBuf> {
    walkdir::WalkDir::new(session_dir.join("subagents")).max_depth(4).into_iter().flatten()
        .map(|e| e.into_path())
        .filter(|p| p.file_name().map(|n| { let n = n.to_string_lossy(); n.starts_with("agent-") && n.ends_with(".meta.json") }).unwrap_or(false))
        .collect()
}

fn agent_log_file(meta: &Path) -> PathBuf {
    PathBuf::from(meta.to_string_lossy().trim_end_matches(".meta.json").to_string() + ".jsonl")
}

fn agent_summary(session: &str, meta: &Path, log: &Path, mtime: SystemTime) -> Option<Value> {
    let m: Value = serde_json::from_str(&std::fs::read_to_string(meta).ok()?).ok()?;
    let id = log.file_stem()?.to_string_lossy().trim_start_matches("agent-").to_string();
    let (mut start, mut end) = (Value::Null, Value::Null);
    let (mut tokens, mut tools) = (0u64, 0u64);
    let (mut last_name, mut last_input) = (Value::Null, Value::Null);
    let (mut report, mut prompt) = (String::new(), String::new());
    let (mut answered, mut stopped) = (false, false);
    let mut seen = std::collections::HashSet::new();
    for line in BufReader::new(std::fs::File::open(log).ok()?).lines().map_while(Result::ok) {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        let t = v.get("type").and_then(|x| x.as_str()).unwrap_or("");
        if t != "user" && t != "assistant" {
            continue;
        }
        if let Some(ts) = v.get("timestamp") {
            if start.is_null() {
                start = ts.clone();
            }
            end = ts.clone();
        }
        let content = v.pointer("/message/content").unwrap_or(&Value::Null);
        let text = text_of(content).unwrap_or_default();
        if t == "user" {
            answered = false;
            stopped = text.starts_with("[Request interrupted");
            if prompt.is_empty() {
                prompt = text;
            }
            continue;
        }
        stopped = false;
        if let Some(u) = v.pointer("/message/usage") {
            let g = |k: &str| u.get(k).and_then(|x| x.as_u64()).unwrap_or(0);
            tokens = g("input_tokens") + g("cache_creation_input_tokens") + g("cache_read_input_tokens") + g("output_tokens");
        }
        let mut used = false;
        for b in content.as_array().into_iter().flatten().filter(|b| b.get("type").and_then(|x| x.as_str()) == Some("tool_use")) {
            used = true;
            if seen.insert(b.get("id").map(|x| x.to_string()).unwrap_or_default()) {
                tools += 1;
            }
            last_name = b.get("name").cloned().unwrap_or(Value::Null);
            // De quoi décrire l'action, sans le contenu des fichiers écrits.
            last_input = b.get("input").and_then(|i| i.as_object()).map(|o| Value::Object(o.iter()
                .filter(|(_, v)| v.as_str().map(|s| s.len() < 400).unwrap_or(false)).map(|(k, v)| (k.clone(), v.clone())).collect())).unwrap_or(Value::Null);
        }
        if !text.trim().is_empty() {
            report = text;
            answered = !used;
        } else if used {
            answered = false;
        }
    }
    let finished = m.get("finished").and_then(|x| x.as_bool()) == Some(true);
    let idle = mtime.elapsed().map(|d| d.as_secs()).unwrap_or(0);
    // Sans marque de fin : au travail si le journal bouge encore (une commande peut durer quelques minutes).
    let state = if stopped { "stop" } else if finished { "done" } else if idle < 600 && !(answered && idle > 20) { "run" } else if answered { "done" } else { "stop" };
    let clip = |s: String| s.chars().take(4000).collect::<String>();
    Some(serde_json::json!({
        "id": id, "session": session, "tool": m.get("toolUseId"), "title": m.get("description"), "type": m.get("agentType"),
        "state": state, "start": start, "end": end, "tokens": tokens, "tools": tools, "last_name": last_name, "last_input": last_input,
        "prompt": clip(prompt), "report": if answered { clip(report) } else { String::new() },
    }))
}

/// Agents lancés dans un projet, toutes sessions confondues (les 60 plus récents).
pub fn agents_history(path: &str) -> Vec<Value> {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    // Un journal terminé ne change plus : on ne le relit pas à chaque affichage.
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, (SystemTime, u64, Value)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    let Some(d) = sessions_dir_for(path) else { return vec![] };
    let mut files = vec![];
    for e in std::fs::read_dir(&d).into_iter().flatten().flatten().filter(|e| e.path().is_dir()) {
        let session = e.file_name().to_string_lossy().to_string();
        for meta in agent_metas(&e.path()) {
            let log = agent_log_file(&meta);
            if let Ok(m) = log.metadata() {
                files.push((m.modified().unwrap_or(SystemTime::UNIX_EPOCH), m.len(), session.clone(), meta, log));
            }
        }
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    files.truncate(60);
    files.into_iter().filter_map(|(t, len, session, meta, log)| {
        if let Some((ct, cl, v)) = cache.lock().ok()?.get(&log) {
            if *ct == t && *cl == len {
                return Some(v.clone());
            }
        }
        let v = agent_summary(&session, &meta, &log, t)?;
        if v["state"] != "run" {
            cache.lock().ok()?.insert(log, (t, len, v.clone()));
        }
        Some(v)
    }).collect()
}

/// Déroulé d'un agent : ses messages et ses actions.
pub fn agent_log(path: &str, session: &str, agent: &str) -> Vec<Value> {
    if !crate::util::safe_id(session) || !crate::util::safe_id(agent) {
        return vec![];
    }
    let Some(d) = sessions_dir_for(path) else { return vec![] };
    let name = format!("agent-{agent}.meta.json");
    match agent_metas(&d.join(session)).into_iter().find(|p| p.file_name().map(|n| n.to_string_lossy() == name).unwrap_or(false)) {
        Some(meta) => read_messages(&agent_log_file(&meta), true),
        None => vec![],
    }
}

// ---------- Recherche dans toutes les conversations ----------
/// Minuscules sans accents, pour comparer (« Déploiement » = « deploiement »).
fn fold(s: &str) -> String {
    s.chars().flat_map(char::to_lowercase).filter_map(|c| Some(match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => 'a',
        'ç' => 'c',
        'è' | 'é' | 'ê' | 'ë' => 'e',
        'ì' | 'í' | 'î' | 'ï' => 'i',
        'ñ' => 'n',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' => 'o',
        'ù' | 'ú' | 'û' | 'ü' => 'u',
        'ý' | 'ÿ' => 'y',
        '’' => '\'',
        '\u{300}'..='\u{36f}' => return None,
        _ => c,
    })).collect()
}

/// Ce que l'utilisateur et l'IA se sont dit : ni résultats d'outils, ni messages internes.
fn spoken(v: &Value) -> Option<String> {
    let yes = |k: &str| v.get(k).and_then(|x| x.as_bool()) == Some(true);
    if yes("isSidechain") || yes("isMeta") || yes("isCompactSummary") {
        return None;
    }
    let t = match v.pointer("/message/content")? {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter(|b| b.get("type").and_then(|x| x.as_str()) == Some("text"))
            .filter_map(|b| b.get("text").and_then(|x| x.as_str())).filter(|s| !s.starts_with('<')).collect::<Vec<_>>().join("\n"),
        _ => return None,
    };
    (!t.trim().is_empty() && !t.starts_with('<')).then_some(t)
}

/// Extrait autour du premier mot trouvé.
fn excerpt(text: &str, word: &str) -> String {
    let flat: Vec<char> = text.split_whitespace().collect::<Vec<_>>().join(" ").chars().collect();
    // Position en caractères : le repli peut raccourcir le texte, on compare donc fenêtre par fenêtre.
    let n = word.chars().count();
    let at = (0..flat.len()).find(|&i| fold(&flat[i..(i + n).min(flat.len())].iter().collect::<String>()) == word).unwrap_or(0);
    let (a, b) = (at.saturating_sub(60), (at + 140).min(flat.len()));
    format!("{}{}{}", if a > 0 { "…" } else { "" }, flat[a..b].iter().collect::<String>(), if b < flat.len() { "…" } else { "" })
}

fn search_file(file: &Path, words: &[String]) -> Option<Value> {
    let (mut hits, mut last, mut title, mut custom) = (0usize, Value::Null, String::new(), String::new());
    for line in BufReader::with_capacity(1 << 18, std::fs::File::open(file).ok()?).lines().map_while(Result::ok) {
        // Écarte sans l'analyser tout ce qui n'est pas un échange : l'essentiel du volume.
        let msg = line.contains("\"type\":\"user\"") || line.contains("\"type\":\"assistant\"");
        let named = line.contains("\"customTitle\"") && line.len() < 4000;
        if !named && (!msg || line.contains("\"tool_use_id\"")) {
            continue;
        }
        let want_title = title.is_empty() && line.contains("\"type\":\"user\"");
        if !named && !want_title {
            let f = fold(&line);
            if !words.iter().all(|w| f.contains(w.as_str())) {
                continue;
            }
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(c) = v.get("customTitle").and_then(|x| x.as_str()) {
            custom = c.to_string();
        }
        let Some(text) = spoken(&v) else { continue };
        let user = v.get("type").and_then(|x| x.as_str()) == Some("user");
        if title.is_empty() && user {
            title = text.trim().chars().take(140).collect();
        }
        let f = fold(&text);
        if words.iter().all(|w| f.contains(w.as_str())) {
            hits += 1;
            last = serde_json::json!({"excerpt": excerpt(&text, &words[0]), "user": user, "when": v.get("timestamp")});
        }
    }
    let name = if custom.is_empty() { title } else { custom };
    if hits == 0 {
        let f = fold(&name);
        if name.is_empty() || !words.iter().all(|w| f.contains(w.as_str())) {
            return None;
        }
        last = serde_json::json!({"excerpt": "", "user": true, "when": null});
    }
    last["title"] = name.into();
    last["hits"] = hits.into();
    last["id"] = file.file_stem()?.to_string_lossy().into();
    Some(last)
}

/// Conversations dont un même message contient tous les mots cherchés, la plus récente d'abord.
pub fn search(query: &str, paths: &[String]) -> Vec<Value> {
    let words: Vec<String> = fold(query).split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect();
    if words.iter().map(|w| w.chars().count()).sum::<usize>() < 2 {
        return vec![];
    }
    let mut files = vec![];
    let mut seen = std::collections::HashSet::new();
    for p in paths {
        let Some(d) = sessions_dir_for(p) else { continue };
        if seen.insert(d.clone()) {
            files.extend(jsonl_files(&d).into_iter().map(|(f, t, _)| (f, t, p.as_str())));
        }
    }
    files.sort_by(|a, b| b.1.cmp(&a.1));
    let next = std::sync::atomic::AtomicUsize::new(0);
    let out = std::sync::Mutex::new(vec![]);
    let n = std::thread::available_parallelism().map(|n| n.get() / 2).unwrap_or(2).clamp(1, 6);
    std::thread::scope(|s| {
        for _ in 0..n {
            s.spawn(|| while let Some((f, t, p)) = files.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
                if let Some(mut v) = search_file(f, &words) {
                    v["path"] = (*p).into();
                    v["modified"] = to_iso(*t).into();
                    out.lock().unwrap().push((*t, v));
                }
            });
        }
    });
    let mut out = out.into_inner().unwrap();
    out.sort_by(|a, b| b.0.cmp(&a.0));
    out.into_iter().take(60).map(|x| x.1).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cherche_dans_une_conversation() {
        let f = std::env::temp_dir().join(format!("balise-cherche-{}.jsonl", std::process::id()));
        std::fs::write(&f, [
            r#"{"type":"user","message":{"content":"Règle le problème de DNS du serveur"}}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Le Déploiement est prêt, l’adresse \"A\" pointe bien."}]}}"#,
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"x","content":"motsecret"}]}}"#,
            r#"{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"sousagent"}]}}"#,
        ].join("\n")).unwrap();
        let s = |q: &str| search_file(&f, &fold(q).split(' ').map(String::from).collect::<Vec<_>>());
        let v = s("deploiement pret").unwrap();
        assert_eq!((v["hits"].as_u64(), v["user"].as_bool(), v["title"].as_str()), (Some(1), Some(false), Some("Règle le problème de DNS du serveur")));
        assert!(v["excerpt"].as_str().unwrap().contains("Déploiement est prêt"));
        assert_eq!(s("PROBLÈME dns").unwrap()["user"], true);
        for no in ["motsecret", "sousagent", "dns deploiement"] {
            assert!(s(no).is_none(), "{no}");
        }
        assert!(search("a", &[]).is_empty());
        let _ = std::fs::remove_file(&f);
    }

    /// Mesure sur les vraies conversations de ce poste (lecture seule) : cargo test -- --ignored mesure
    #[test]
    #[ignore]
    fn mesure_recherche() {
        let dirs: Vec<_> = std::fs::read_dir(claude_projects_dir()).unwrap().flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        let files: Vec<_> = dirs.iter().flat_map(|d| jsonl_files(d)).collect();
        let t = std::time::Instant::now();
        let n = files.iter().filter(|f| search_file(&f.0, &["serveur".into(), "erreur".into()]).is_some()).count();
        println!("{} fichiers, {} Mo, {n} trouvés, {} ms sur un seul fil", files.len(), files.iter().map(|f| f.2).sum::<u64>() / 1_000_000, t.elapsed().as_millis());
    }

    #[test]
    fn resume_un_agent() {
        let d = std::env::temp_dir().join(format!("balise-agent-{}", std::process::id()));
        std::fs::create_dir_all(d.join("subagents")).unwrap();
        let meta = d.join("subagents").join("agent-abc.meta.json");
        let log = d.join("subagents").join("agent-abc.jsonl");
        let ask = r#"{"type":"user","isSidechain":true,"timestamp":"2026-12-29T10:00:00Z","message":{"content":"Lis a.txt"}}"#;
        let act = r#"{"type":"assistant","isSidechain":true,"timestamp":"2026-12-29T10:00:01Z","message":{"content":[{"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"a.txt"}}],"usage":{"input_tokens":10,"output_tokens":5}}}"#;
        let end = r#"{"type":"assistant","isSidechain":true,"timestamp":"2026-12-29T10:00:02Z","message":{"content":[{"type":"text","text":"Fini"}],"usage":{"input_tokens":20,"output_tokens":5}}}"#;
        let cut = r#"{"type":"user","isSidechain":true,"message":{"content":[{"type":"text","text":"[Request interrupted by user for tool use]"}]}}"#;
        let run = |lines: &[&str], m: &str, t: SystemTime| {
            std::fs::write(&meta, m).unwrap();
            std::fs::write(&log, lines.join("\n")).unwrap();
            agent_summary("s", &meta, &log, t).unwrap()
        };
        let (now, old) = (SystemTime::now(), SystemTime::UNIX_EPOCH);
        let open = r#"{"agentType":"general-purpose","description":"Lire","toolUseId":"x"}"#;
        let v = run(&[ask, act], open, now);
        assert_eq!((v["id"].as_str(), v["state"].as_str(), v["tools"].as_u64(), v["last_name"].as_str()), (Some("abc"), Some("run"), Some(1), Some("Read")));
        assert_eq!(run(&[ask, act], open, old)["state"], "stop");
        assert_eq!(run(&[ask, act, cut], open, now)["state"], "stop");
        let v = run(&[ask, act, end], r#"{"finished":true}"#, now);
        assert_eq!((v["state"].as_str(), v["report"].as_str(), v["tokens"].as_u64()), (Some("done"), Some("Fini"), Some(25)));
        assert_eq!(run(&[ask, act, end], open, old)["state"], "done");
        assert_eq!(agent_metas(&d).len(), 1);
        assert_eq!(read_messages(&log, true).len(), 3);
        assert_eq!(read_messages(&log, false).len(), 0);
        let _ = std::fs::remove_dir_all(&d);
    }
}
