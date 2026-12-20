//! Inventaire de l'environnement : Git/GitHub, SSH, MCP, skills, plugins, agents,
//! activité Claude des 14 derniers jours et utilisation remontée par la statusline.
use crate::util::*;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader};
use std::time::{Duration, SystemTime};

fn run(program: &str, args: &[&str]) -> Option<String> {
    let (prog, mut pre) = resolve_program(program);
    pre.extend(args.iter().map(|s| s.to_string()));
    let pre = cmd_safe_args(&prog, pre);
    let out = quiet_cmd(&prog).args(&pre).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

fn frontmatter(text: &str) -> BTreeMap<String, String> {
    let mut m = BTreeMap::new();
    let t = text.trim_start_matches('\u{feff}');
    if let Some(rest) = t.strip_prefix("---") {
        if let Some(end) = rest.find("\n---") {
            for line in rest[..end].lines() {
                if let Some((k, v)) = line.split_once(':') {
                    if !k.starts_with(' ') {
                        m.insert(k.trim().to_string(), v.trim().trim_matches('"').trim_matches('\'').to_string());
                    }
                }
            }
        }
    }
    m
}

fn git() -> Value {
    let version = run("git", &["--version"]).map(|v| v.replace("git version ", ""));
    let name = run("git", &["config", "--global", "user.name"]);
    let email = run("git", &["config", "--global", "user.email"]);
    let mut github: Vec<String> = run("git", &["credential-manager", "github", "list"])
        .map(|s| s.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect())
        .unwrap_or_default();
    github.dedup();
    let gh = resolve_program("gh").0 != "gh";
    let gh_user = if gh { run("gh", &["api", "user", "--jq", ".login"]) } else { None };
    if let Some(u) = &gh_user {
        if !github.contains(u) {
            github.push(u.clone());
        }
    }
    json!({"installed": version.is_some(), "version": version, "name": name, "email": email, "github": github, "gh": gh})
}

fn ssh() -> Value {
    let dir = home().join(".ssh");
    let mut hosts: Vec<Value> = vec![];
    if let Ok(cfg) = std::fs::read_to_string(dir.join("config")) {
        let mut cur: Option<(Vec<String>, BTreeMap<String, String>)> = None;
        let push = |c: Option<(Vec<String>, BTreeMap<String, String>)>, hosts: &mut Vec<Value>| {
            if let Some((names, kv)) = c {
                for n in names {
                    if n.contains('*') || n.contains('?') || hosts.iter().any(|h| h["name"] == n.as_str()) {
                        continue;
                    }
                    hosts.push(json!({"name": n, "hostname": kv.get("hostname"), "user": kv.get("user"), "port": kv.get("port")}));
                }
            }
        };
        for raw in cfg.lines() {
            let line = raw.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            let (k, v) = line.split_once(|c: char| c.is_whitespace() || c == '=').unwrap_or((line, ""));
            let k = k.to_lowercase();
            let v = v.trim().trim_start_matches('=').trim().to_string();
            match k.as_str() {
                "host" => {
                    push(cur.take(), &mut hosts);
                    cur = Some((v.split_whitespace().map(|s| s.to_string()).collect(), BTreeMap::new()));
                }
                "match" => {
                    push(cur.take(), &mut hosts);
                }
                _ => {
                    if let Some((_, kv)) = cur.as_mut() {
                        kv.entry(k).or_insert(v);
                    }
                }
            }
        }
        push(cur.take(), &mut hosts);
    }
    let mut keys = vec![];
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if let Some(k) = n.strip_suffix(".pub") {
                keys.push(k.to_string());
            }
        }
    }
    let ssh_ok = crate::manage::ssh_client_present();
    json!({"hosts": hosts, "keys": keys, "client": ssh_ok, "dir": dir})
}

fn mcp(deck_port: u16) -> Value {
    let mut out: Vec<Value> = vec![json!({"name": "balise", "scope": "Balise", "detail": "Aperçu intégré", "ok": deck_port > 0})];
    let describe = |v: &Value| -> String {
        if let Some(u) = v.get("url").and_then(|x| x.as_str()) {
            return u.to_string();
        }
        let c = v.get("command").and_then(|x| x.as_str()).unwrap_or("");
        let a: Vec<String> = v.get("args").and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
        format!("{c} {}", a.join(" ")).trim().chars().take(90).collect()
    };
    if let Some(cfg) = std::fs::read_to_string(home().join(".claude.json")).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
        if let Some(m) = cfg.get("mcpServers").and_then(|x| x.as_object()) {
            for (k, v) in m {
                out.push(json!({"name": k, "scope": "Tous les projets", "detail": describe(v)}));
            }
        }
        if let Some(ps) = cfg.get("projects").and_then(|x| x.as_object()) {
            for (path, pv) in ps {
                if let Some(m) = pv.get("mcpServers").and_then(|x| x.as_object()) {
                    for (k, v) in m {
                        out.push(json!({"name": k, "scope": if cfg!(windows) { path.replace('/', "\\") } else { path.clone() }, "detail": describe(v)}));
                    }
                }
            }
        }
    }
    Value::Array(out)
}

fn skills() -> Value {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(home().join(".claude").join("skills")) {
        for e in rd.flatten() {
            let f = e.path().join("SKILL.md");
            if let Ok(t) = std::fs::read_to_string(&f) {
                let fm = frontmatter(&t);
                let name = fm.get("name").cloned().unwrap_or_else(|| e.file_name().to_string_lossy().into());
                out.push(json!({"name": name, "description": fm.get("description").map(|d| d.chars().take(220).collect::<String>()), "path": e.path()}));
            }
        }
    }
    out.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    Value::Array(out)
}

fn agents() -> Value {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(home().join(".claude").join("agents")) {
        for e in rd.flatten() {
            if e.path().extension().map(|x| x == "md").unwrap_or(false) {
                let t = std::fs::read_to_string(e.path()).unwrap_or_default();
                let fm = frontmatter(&t);
                out.push(json!({"name": fm.get("name").cloned().unwrap_or_else(|| e.path().file_stem().unwrap().to_string_lossy().into()), "description": fm.get("description"), "path": e.path()}));
            }
        }
    }
    Value::Array(out)
}

fn plugins() -> Value {
    let base = home().join(".claude");
    let enabled: Value = std::fs::read_to_string(base.join("settings.json")).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v.get("enabledPlugins").cloned()).unwrap_or(json!({}));
    let mut out = vec![];
    if let Some(m) = std::fs::read_to_string(base.join("plugins").join("installed_plugins.json")).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v.get("plugins").cloned()).and_then(|v| v.as_object().cloned()) {
        for (k, v) in m {
            let (name, market) = k.split_once('@').unwrap_or((&k, ""));
            let ver = v.as_array().and_then(|a| a.first()).and_then(|x| x.get("version")).and_then(|x| x.as_str()).unwrap_or("");
            out.push(json!({"name": name, "marketplace": market, "version": ver, "enabled": enabled.get(&k).and_then(|x| x.as_bool()).unwrap_or(false)}));
        }
    }
    Value::Array(out)
}

/// Activité des 14 derniers jours (sessions et tokens par jour, toutes sessions confondues).
pub fn activity() -> Value {
    let now = chrono::Local::now();
    let since = SystemTime::now() - Duration::from_secs(15 * 86400);
    let mut days: BTreeMap<String, (u64, u64, std::collections::BTreeSet<String>)> = BTreeMap::new();
    for i in 0..14 {
        days.insert((now - chrono::Duration::days(i)).format("%Y-%m-%d").to_string(), (0, 0, Default::default()));
    }
    if let Ok(rd) = std::fs::read_dir(claude_projects_dir()) {
        for d in rd.flatten() {
            let Ok(files) = std::fs::read_dir(d.path()) else { continue };
            for f in files.flatten() {
                let p = f.path();
                if !p.extension().map(|x| x == "jsonl").unwrap_or(false) {
                    continue;
                }
                if f.metadata().and_then(|m| m.modified()).map(|t| t < since).unwrap_or(true) {
                    continue;
                }
                let sid = p.file_stem().unwrap().to_string_lossy().to_string();
                let Ok(fh) = std::fs::File::open(&p) else { continue };
                for line in BufReader::new(fh).lines().map_while(Result::ok) {
                    if !line.contains("\"usage\"") {
                        continue;
                    }
                    let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                    let Some(u) = v.pointer("/message/usage") else { continue };
                    let Some(ts) = v.get("timestamp").and_then(|x| x.as_str()).and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok()) else { continue };
                    let day = ts.with_timezone(&chrono::Local).format("%Y-%m-%d").to_string();
                    if let Some(e) = days.get_mut(&day) {
                        let g = |k: &str| u.get(k).and_then(|x| x.as_u64()).unwrap_or(0);
                        e.0 += g("input_tokens") + g("cache_creation_input_tokens");
                        e.1 += g("output_tokens");
                        e.2.insert(sid.clone());
                    }
                }
            }
        }
    }
    let today = now.date_naive();
    let mut week = (0u64, std::collections::BTreeSet::<String>::new());
    let mut prev = (0u64, std::collections::BTreeSet::<String>::new());
    for (d, (i, o, s)) in &days {
        let age = chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").map(|x| (today - x).num_days()).unwrap_or(99);
        let w = if age < 7 { &mut week } else { &mut prev };
        w.0 += i + o;
        w.1.extend(s.iter().cloned());
    }
    json!({
        "days": days.into_iter().map(|(d, (i, o, s))| json!({"day": d, "tokens_in": i, "tokens_out": o, "sessions": s.len()})).collect::<Vec<_>>(),
        "week": {"tokens": week.0, "sessions": week.1.len()},
        "prev": {"tokens": prev.0, "sessions": prev.1.len()},
    })
}

/// Dernières infos remontées par la statusline de Claude Code (limites du forfait, contexte…).
pub fn usage() -> Value {
    let dir = data_dir().join("status");
    let mut files: Vec<(SystemTime, Value)> = vec![];
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let t = e.metadata().and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
            if let Some(v) = std::fs::read_to_string(e.path()).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
                files.push((t, v));
            }
        }
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    let limits = files.iter().find_map(|(t, v)| v.get("rate_limits").filter(|x| x.is_object()).map(|r| json!({"rate_limits": r, "at": chrono::DateTime::<chrono::Local>::from(*t).to_rfc3339()})));
    let sessions: Vec<Value> = files.iter().take(30).map(|(t, v)| {
        let mut v = v.clone();
        v["at"] = json!(chrono::DateTime::<chrono::Local>::from(*t).to_rfc3339());
        v
    }).collect();
    json!({"limits": limits, "sessions": sessions})
}

pub fn env_info(deck_port: u16) -> Value {
    let claude = {
        let (p, _) = resolve_program("claude");
        json!({"path": p, "version": run("claude", &["--version"])})
    };
    json!({
        "claude": claude,
        "git": git(),
        "ssh": ssh(),
        "mcp": mcp(deck_port),
        "skills": skills(),
        "agents": agents(),
        "plugins": plugins(),
    })
}

/// Point d'entrée « statusline » : Claude Code envoie son état en JSON sur stdin.
/// On le range dans data/status/<projet>.json et on affiche une ligne discrète.
pub fn statusline_main(project_id: &str) {
    use std::io::Read;
    let mut input = String::new();
    let _ = std::io::stdin().read_to_string(&mut input);
    let v: Value = serde_json::from_str(&input).unwrap_or(json!({}));
    let dir = data_dir().join("status");
    let _ = std::fs::create_dir_all(&dir);
    let safe: String = project_id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    let mut stored = v.clone();
    stored["project_id"] = json!(safe);
    let tmp = dir.join(format!("{safe}.tmp"));
    if std::fs::write(&tmp, stored.to_string()).is_ok() {
        let _ = std::fs::rename(&tmp, dir.join(format!("{safe}.json")));
    }
    let model = v.pointer("/model/display_name").and_then(|x| x.as_str()).unwrap_or("");
    let ctx = v.pointer("/context_window/used_percentage").and_then(|x| x.as_f64());
    let mut parts = vec![];
    if !model.is_empty() {
        parts.push(model.to_string());
    }
    if let Some(c) = ctx {
        parts.push(format!("contexte {} %", c.round()));
    }
    if let Some(r) = v.pointer("/rate_limits/five_hour/used_percentage").and_then(|x| x.as_f64()) {
        parts.push(format!("forfait 5 h : {} % restant", (100.0 - r).max(0.0).round()));
    }
    print!("{}", parts.join(" · "));
}
