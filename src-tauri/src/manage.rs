//! Gestion de l'environnement : hôtes et clés SSH, compte GitHub, serveurs MCP,
//! skills, plugins et sous-agents Claude Code. Toute suppression passe par la Corbeille.
use crate::providers::run_full;
use crate::util::*;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::io::Read;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

fn ssh_dir() -> PathBuf {
    home().join(".ssh")
}
fn claude_dir() -> PathBuf {
    home().join(".claude")
}
fn claude_json() -> Value {
    std::fs::read_to_string(home().join(".claude.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}))
}
fn backup(f: &Path) {
    if f.exists() {
        let _ = std::fs::copy(f, f.with_file_name(format!("{}.balise.bak", f.file_name().unwrap().to_string_lossy())));
    }
}
/// Client SSH présent (intégré à macOS et à la plupart des Linux ; fonctionnalité facultative de Windows).
pub fn ssh_client_present() -> bool {
    resolve_program("ssh").0 != "ssh" || (cfg!(windows) && Path::new(r"C:\Windows\System32\OpenSSH\ssh.exe").exists())
}
fn inside(p: &Path, base: &Path) -> bool {
    is_under(p, base) && !p.to_string_lossy().contains("..")
}
pub fn safe_name(s: &str) -> bool {
    !s.is_empty() && s.len() < 80 && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.@".contains(c)) && !s.starts_with('.') && !s.starts_with('-')
}

// ====================================================================== SSH
struct Block {
    head: String,
    names: Vec<String>,
    lines: Vec<String>,
}

fn kv(line: &str) -> Option<(String, String)> {
    let t = line.trim();
    if t.is_empty() || t.starts_with('#') {
        return None;
    }
    let (k, v) = t.split_once(|c: char| c.is_whitespace() || c == '=').unwrap_or((t, ""));
    Some((k.to_lowercase(), v.trim().trim_start_matches('=').trim().trim_matches('"').to_string()))
}

fn parse_config(text: &str) -> (Vec<String>, Vec<Block>) {
    let mut pre = vec![];
    let mut blocks: Vec<Block> = vec![];
    for raw in text.lines() {
        let line = raw.trim_end_matches('\r').to_string();
        match kv(&line) {
            Some((k, v)) if k == "host" || k == "match" => blocks.push(Block {
                head: line.clone(),
                names: if k == "host" { v.split_whitespace().map(String::from).collect() } else { vec![] },
                lines: vec![],
            }),
            _ => match blocks.last_mut() {
                Some(b) => b.lines.push(line),
                None => pre.push(line),
            },
        }
    }
    (pre, blocks)
}

fn write_config(pre: &[String], blocks: &[Block]) -> Result<(), String> {
    let f = ssh_dir().join("config");
    std::fs::create_dir_all(ssh_dir()).map_err(e2s)?;
    backup(&f);
    let mut out: Vec<String> = pre.to_vec();
    for b in blocks {
        out.push(b.head.clone());
        out.extend(b.lines.iter().cloned());
    }
    let mut s = out.join("\n");
    s = s.trim_end().to_string() + "\n";
    std::fs::write(&f, s).map_err(e2s)
}

fn key_info(pubf: &Path) -> Value {
    let name = pubf.file_stem().unwrap().to_string_lossy().to_string();
    let content = std::fs::read_to_string(pubf).unwrap_or_default().trim().to_string();
    let mut parts = content.splitn(3, ' ');
    let kind = parts.next().unwrap_or("").replace("ssh-", "");
    let _ = parts.next();
    let comment = parts.next().unwrap_or("").to_string();
    let fp = run_full("ssh-keygen", &["-lf", &pubf.to_string_lossy()], None, None)
        .ok()
        .and_then(|(ok, o, _)| if ok { o.split_whitespace().nth(1).map(String::from) } else { None })
        .unwrap_or_default();
    let private = pubf.with_extension("");
    let modified = std::fs::metadata(pubf).and_then(|m| m.modified()).ok().map(|t| chrono::DateTime::<chrono::Local>::from(t).to_rfc3339());
    json!({"name": name, "type": kind, "comment": comment, "fingerprint": fp, "public": content,
           "private": private.exists(), "path": private, "modified": modified})
}

pub fn ssh_detail() -> Value {
    let text = std::fs::read_to_string(ssh_dir().join("config")).unwrap_or_default();
    let (_, blocks) = parse_config(&text);
    let mut hosts = vec![];
    for b in &blocks {
        if b.names.is_empty() {
            continue;
        }
        let mut m: BTreeMap<String, String> = BTreeMap::new();
        let mut extra = vec![];
        for l in &b.lines {
            match kv(l) {
                Some((k, v)) if ["hostname", "user", "port", "identityfile"].contains(&k.as_str()) && !m.contains_key(&k) => {
                    m.insert(k, v);
                }
                _ => {
                    if !l.trim().is_empty() {
                        extra.push(l.trim().to_string());
                    }
                }
            }
        }
        let pattern = b.names.iter().any(|n| n.contains('*') || n.contains('?') || n.starts_with('!'));
        hosts.push(json!({
            "name": b.names.join(" "), "hostname": m.get("hostname"), "user": m.get("user"), "port": m.get("port"),
            "identityfile": m.get("identityfile"), "extra": extra.join("\n"),
            "editable": b.names.len() == 1 && !pattern, "pattern": pattern,
        }));
    }
    let mut keys = vec![];
    if let Ok(rd) = std::fs::read_dir(ssh_dir()) {
        for e in rd.flatten() {
            if e.path().extension().map(|x| x == "pub").unwrap_or(false) {
                keys.push(key_info(&e.path()));
            }
        }
    }
    let known = std::fs::read_to_string(ssh_dir().join("known_hosts")).map(|s| s.lines().filter(|l| !l.trim().is_empty()).count()).unwrap_or(0);
    json!({"hosts": hosts, "keys": keys, "dir": ssh_dir(), "known_hosts": known,
           "client": ssh_client_present()})
}

#[derive(Deserialize)]
pub struct HostReq {
    pub original: Option<String>,
    pub name: String,
    pub hostname: String,
    pub user: String,
    pub port: String,
    pub identityfile: String,
    pub extra: String,
}

pub fn ssh_save_host(h: HostReq) -> Result<(), String> {
    let name = h.name.trim();
    if !safe_name(name) {
        return Err("Nom d'hôte invalide (lettres, chiffres, - _ . uniquement).".into());
    }
    if h.hostname.trim().is_empty() || h.hostname.contains(char::is_whitespace) {
        return Err("Adresse invalide.".into());
    }
    if !h.port.trim().is_empty() && h.port.trim().parse::<u16>().is_err() {
        return Err("Port invalide.".into());
    }
    let text = std::fs::read_to_string(ssh_dir().join("config")).unwrap_or_default();
    let (pre, mut blocks) = parse_config(&text);
    let orig = h.original.clone().unwrap_or_default();
    if blocks.iter().any(|b| b.names.len() == 1 && b.names[0] == name && b.names[0] != orig) {
        return Err(format!("Un hôte « {name} » existe déjà."));
    }
    let mut lines = vec![format!("    HostName {}", h.hostname.trim())];
    if !h.user.trim().is_empty() {
        lines.push(format!("    User {}", h.user.trim()));
    }
    if !h.port.trim().is_empty() && h.port.trim() != "22" {
        lines.push(format!("    Port {}", h.port.trim()));
    }
    if !h.identityfile.trim().is_empty() {
        let f = h.identityfile.trim();
        lines.push(format!("    IdentityFile {}", if f.contains(' ') { format!("\"{f}\"") } else { f.to_string() }));
    }
    for l in h.extra.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if matches!(kv(l), Some((k, _)) if k == "host" || k == "match") {
            return Err("Les options avancées ne peuvent pas contenir « Host » ou « Match ».".into());
        }
        lines.push(format!("    {l}"));
    }
    lines.push(String::new());
    let nb = Block { head: format!("Host {name}"), names: vec![name.to_string()], lines };
    match blocks.iter().position(|b| !orig.is_empty() && b.names.len() == 1 && b.names[0] == orig) {
        Some(i) => blocks[i] = nb,
        None => {
            // Nouveaux hôtes avant les blocs génériques (« Host * »), sinon ils seraient masqués.
            let at = blocks.iter().position(|b| b.names.iter().any(|n| n == "*")).unwrap_or(blocks.len());
            blocks.insert(at, nb);
        }
    }
    write_config(&pre, &blocks)
}

pub fn ssh_delete_host(name: &str) -> Result<(), String> {
    let text = std::fs::read_to_string(ssh_dir().join("config")).map_err(e2s)?;
    let (pre, mut blocks) = parse_config(&text);
    let n = blocks.len();
    blocks.retain(|b| !(b.names.len() == 1 && b.names[0] == name));
    if blocks.len() == n {
        return Err("Hôte introuvable.".into());
    }
    write_config(&pre, &blocks)
}

/// Test réel : résolution DNS, ouverture du port, puis lecture de la bannière SSH.
pub fn ssh_test(name: &str) -> Value {
    if !safe_name(name) {
        return json!({"ok": false, "stage": "config", "message": "Nom invalide"});
    }
    let mut hostname = name.to_string();
    let mut port: u16 = 22;
    let mut jump = String::new();
    let cfg = ssh_dir().join("config").to_string_lossy().to_string();
    let g_args: Vec<&str> = if Path::new(&cfg).exists() { vec!["-G", "-F", &cfg, name] } else { vec!["-G", name] };
    if let Ok((true, out, _)) = run_full("ssh", &g_args, None, None) {
        for l in out.lines() {
            if let Some((k, v)) = l.split_once(' ') {
                match k {
                    "hostname" => hostname = v.to_string(),
                    "port" => port = v.parse().unwrap_or(22),
                    "proxyjump" if v != "none" => jump = v.to_string(),
                    _ => {}
                }
            }
        }
    }
    let t0 = Instant::now();
    let addrs: Vec<_> = match (hostname.as_str(), port).to_socket_addrs() {
        Ok(a) => a.collect(),
        Err(_) => return json!({"ok": false, "stage": "dns", "hostname": hostname, "port": port, "message": format!("Adresse « {hostname} » introuvable (DNS)")}),
    };
    let mut last = String::from("aucune adresse");
    for a in &addrs {
        match TcpStream::connect_timeout(a, Duration::from_secs(4)) {
            Ok(mut s) => {
                let ms = t0.elapsed().as_millis();
                let _ = s.set_read_timeout(Some(Duration::from_millis(2500)));
                let mut buf = [0u8; 256];
                let n = s.read(&mut buf).unwrap_or(0);
                let banner = String::from_utf8_lossy(&buf[..n]).lines().next().unwrap_or("").to_string();
                let ok = banner.starts_with("SSH-");
                return json!({"ok": ok, "stage": if ok { "ok" } else { "banner" }, "hostname": hostname, "port": port, "ip": a.ip().to_string(),
                              "ms": ms, "banner": banner, "jump": jump,
                              "message": if ok { format!("Serveur SSH joignable · {ms} ms") } else { "Le port répond mais ce n'est pas un serveur SSH".to_string() }});
            }
            Err(e) => {
                last = match e.kind() {
                    std::io::ErrorKind::TimedOut => "aucune réponse (serveur éteint, inexistant ou filtré)".to_string(),
                    std::io::ErrorKind::ConnectionRefused => "connexion refusée (port fermé)".to_string(),
                    _ => e.to_string(),
                }
            }
        }
    }
    let note = if jump.is_empty() { String::new() } else { format!(" (passe par le rebond {jump})") };
    json!({"ok": false, "stage": "tcp", "hostname": hostname, "port": port, "jump": jump,
           "message": format!("Injoignable sur {hostname}:{port}{note} : {last}")})
}

/// Test complet avec authentification, sans aucune saisie (BatchMode).
pub fn ssh_auth_test(name: &str) -> Value {
    if !safe_name(name) {
        return json!({"ok": false, "message": "Nom invalide"});
    }
    let cfg = ssh_dir().join("config").to_string_lossy().to_string();
    let mut args = vec!["-o", "BatchMode=yes", "-o", "ConnectTimeout=6"];
    if Path::new(&cfg).exists() {
        args.extend(["-F", cfg.as_str()]);
    }
    args.extend([name, "exit"]);
    match run_full("ssh", &args, None, None) {
        Ok((true, _, _)) => json!({"ok": true, "message": "Connexion et authentification réussies"}),
        Ok((false, _, err)) => {
            let e = err.lines().last().unwrap_or("Échec").to_string();
            let hint = if e.contains("Permission denied") { "Clé refusée par le serveur" } else if e.contains("Host key verification") { "Empreinte du serveur inconnue : connecte-toi une première fois pour l'accepter" } else { "" };
            json!({"ok": false, "message": if hint.is_empty() { e } else { format!("{hint} ({e})") }})
        }
        Err(e) => json!({"ok": false, "message": e}),
    }
}

/// Arguments ssh qui ajoutent la clé publique de cet ordinateur aux clés autorisées d'une machine
/// (comme ssh-copy-id, absent de Windows). Crée une clé ed25519 s'il n'y en a aucune.
pub fn ssh_setup_args(name: &str) -> Result<Vec<String>, String> {
    if !safe_name(name) {
        return Err("Hôte SSH invalide".into());
    }
    let cfg = ssh_dir().join("config").to_string_lossy().to_string();
    let base: Vec<String> = if Path::new(&cfg).exists() { vec!["-F".into(), cfg] } else { vec![] };
    let mut g: Vec<&str> = base.iter().map(String::as_str).collect();
    g.extend(["-G", name]);
    let (_, out, _) = run_full("ssh", &g, None, None)?;
    // Clés que ssh proposera à cette machine, dans l'ordre.
    let ids: Vec<PathBuf> = out.lines().filter_map(|l| l.strip_prefix("identityfile ")).map(|f| {
        let f = f.trim().trim_matches('"');
        match f.strip_prefix("~/").or_else(|| f.strip_prefix("~\\")) { Some(r) => home().join(r), None => PathBuf::from(f) }
    }).collect();
    let public = |p: &Path| PathBuf::from(format!("{}.pub", p.to_string_lossy()));
    let file = match ids.iter().find(|p| p.exists() && public(p).exists()) {
        Some(p) => public(p),
        None if ids.is_empty() || ids.iter().any(|p| p.file_name().map(|n| n == "id_ed25519").unwrap_or(false)) => {
            ssh_keygen("id_ed25519", "balise", "ed25519")?;
            ssh_dir().join("id_ed25519.pub")
        }
        None => return Err("La clé choisie pour cette machine est introuvable : modifie l'hôte dans Outils › Machines (SSH).".into()),
    };
    let key = std::fs::read_to_string(&file).map_err(e2s)?.trim().to_string();
    let mut args = base;
    args.extend([name.to_string(), setup_command(&key)?]);
    Ok(args)
}

/// Commande lancée sur la machine : ajoute la clé si elle n'y est pas déjà, sans toucher aux autres.
fn setup_command(key: &str) -> Result<String, String> {
    if !key.starts_with("ssh-") && !key.starts_with("ecdsa-") && !key.starts_with("sk-") || !key.chars().all(|c| c.is_alphanumeric() || " +/=@._-:".contains(c)) {
        return Err("Clé publique illisible.".into());
    }
    Ok(format!("umask 077; mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && {{ grep -qxF '{key}' ~/.ssh/authorized_keys || printf '\\n%s\\n' '{key}' >> ~/.ssh/authorized_keys; }}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commande_de_depot_de_cle() {
        let c = setup_command("ssh-ed25519 AAAAC3+/x= moi@pc").unwrap();
        assert!(c.contains("grep -qxF 'ssh-ed25519 AAAAC3+/x= moi@pc'") && c.contains(r"printf '\n%s\n'"));
        for bad in ["", "rm -rf /", "ssh-ed25519 AAAA'; reboot; '", "ssh-rsa AAAA $(id)", "ssh-rsa AAAA\nssh-rsa BBBB"] {
            assert!(setup_command(bad).is_err(), "{bad}");
        }
        assert!(ssh_setup_args("-oProxyCommand=x").is_err());
    }
}

pub fn ssh_keygen(name: &str, comment: &str, kind: &str) -> Result<Value, String> {
    if !safe_name(name) {
        return Err("Nom de clé invalide.".into());
    }
    let f = ssh_dir().join(name);
    if f.exists() || f.with_extension("pub").exists() {
        return Err("Une clé porte déjà ce nom.".into());
    }
    std::fs::create_dir_all(ssh_dir()).map_err(e2s)?;
    let t = if kind == "rsa" { "rsa" } else { "ed25519" };
    let fs = f.to_string_lossy().to_string();
    let mut args = vec!["-t", t, "-f", &fs, "-N", "", "-q", "-C", comment];
    if t == "rsa" {
        args.extend(["-b", "4096"]);
    }
    let (ok, _, err) = run_full("ssh-keygen", &args, None, None)?;
    if !ok {
        return Err(format!("ssh-keygen : {err}"));
    }
    Ok(key_info(&f.with_extension("pub")))
}

pub fn ssh_delete_key(name: &str) -> Result<(), String> {
    if !safe_name(name) {
        return Err("Nom invalide.".into());
    }
    let f = ssh_dir().join(name);
    let p = ssh_dir().join(format!("{name}.pub"));
    let targets: Vec<PathBuf> = [f, p].into_iter().filter(|x| x.exists()).collect();
    if targets.is_empty() {
        return Err("Clé introuvable.".into());
    }
    trash::delete_all(&targets).map_err(e2s)
}

// ====================================================================== GitHub
pub fn github_info() -> Value {
    let gh = resolve_program("gh").0 != "gh";
    let git = |a: &[&str]| run_full("git", a, None, None).ok().filter(|r| r.0).map(|r| r.1);
    let identity = json!({"name": git(&["config", "--global", "user.name"]), "email": git(&["config", "--global", "user.email"]), "version": git(&["--version"]).map(|v| v.replace("git version ", ""))});
    let gcm: Vec<String> = git(&["credential-manager", "github", "list"]).map(|s| s.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect()).unwrap_or_default();
    let mut accounts = vec![];
    let mut user = Value::Null;
    if gh {
        if let Ok((_, out, err)) = run_full("gh", &["auth", "status", "-h", "github.com"], None, None) {
            let text = format!("{out}\n{err}");
            let mut cur: Option<Value> = None;
            for l in text.lines().map(str::trim) {
                if let Some(rest) = l.split("Logged in to github.com account ").nth(1) {
                    if let Some(c) = cur.take() {
                        accounts.push(c);
                    }
                    cur = Some(json!({"login": rest.split_whitespace().next().unwrap_or(""), "active": false, "scopes": ""}));
                } else if let Some(c) = cur.as_mut() {
                    if l.contains("Active account: true") {
                        c["active"] = json!(true);
                    }
                    if let Some(s) = l.split("Token scopes: ").nth(1) {
                        c["scopes"] = json!(s.replace('\'', ""));
                    }
                }
            }
            if let Some(c) = cur.take() {
                accounts.push(c);
            }
        }
        if !accounts.is_empty() {
            if let Ok((true, out, _)) = run_full("gh", &["api", "user"], None, None) {
                if let Ok(v) = serde_json::from_str::<Value>(&out) {
                    user = json!({
                        "login": v["login"], "name": v["name"], "avatar": v["avatar_url"], "url": v["html_url"], "bio": v["bio"], "company": v["company"],
                        "public_repos": v["public_repos"], "private_repos": v["total_private_repos"], "followers": v["followers"],
                        "plan": v.pointer("/plan/name"), "created": v["created_at"],
                    });
                }
            }
        }
    }
    json!({"gh": gh, "accounts": accounts, "user": user, "gcm": gcm, "identity": identity})
}

pub fn github_logout(login: &str) -> Result<(), String> {
    if !safe_name(login) {
        return Err("Compte invalide.".into());
    }
    let mut done = false;
    if let Ok((ok, _, _)) = run_full("gh", &["auth", "logout", "-h", "github.com", "-u", login], None, None) {
        done |= ok;
    }
    if let Ok((ok, _, _)) = run_full("git", &["credential-manager", "github", "logout", login], None, None) {
        done |= ok;
    }
    if done { Ok(()) } else { Err("Déconnexion impossible (compte introuvable ?)".into()) }
}

pub fn git_identity(name: &str, email: &str) -> Result<(), String> {
    for (k, v) in [("user.name", name), ("user.email", email)] {
        let (ok, _, err) = run_full("git", &["config", "--global", k, v.trim()], None, None)?;
        if !ok {
            return Err(err);
        }
    }
    Ok(())
}

// ====================================================================== MCP
fn disabled_file() -> PathBuf {
    data_dir().join("mcp-disabled.json")
}
fn disabled() -> Vec<Value> {
    std::fs::read_to_string(disabled_file()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
fn save_disabled(v: &[Value]) -> Result<(), String> {
    std::fs::write(disabled_file(), serde_json::to_string_pretty(v).map_err(e2s)?).map_err(e2s)
}
fn describe(v: &Value) -> String {
    if let Some(u) = v.get("url").and_then(|x| x.as_str()) {
        return u.to_string();
    }
    let c = v.get("command").and_then(|x| x.as_str()).unwrap_or("");
    let a: Vec<String> = v.get("args").and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    format!("{c} {}", a.join(" ")).trim().to_string()
}

pub fn mcp_list() -> Value {
    let cfg = claude_json();
    let mut out = vec![];
    if let Some(m) = cfg.get("mcpServers").and_then(|x| x.as_object()) {
        for (k, v) in m {
            out.push(json!({"name": k, "scope": "user", "path": "", "config": v, "target": describe(v), "enabled": true}));
        }
    }
    if let Some(ps) = cfg.get("projects").and_then(|x| x.as_object()) {
        for (path, pv) in ps {
            if let Some(m) = pv.get("mcpServers").and_then(|x| x.as_object()) {
                for (k, v) in m {
                    out.push(json!({"name": k, "scope": "local", "path": if cfg!(windows) { path.replace('/', "\\") } else { path.clone() }, "config": v, "target": describe(v), "enabled": true}));
                }
            }
        }
    }
    for d in disabled() {
        let mut d = d.clone();
        d["enabled"] = json!(false);
        d["target"] = json!(describe(&d["config"]));
        out.push(d);
    }
    Value::Array(out)
}

/// Santé réelle via « claude mcp list » (Claude Code tente une connexion à chaque serveur).
pub fn mcp_health() -> Value {
    let (_, out, err) = match run_full("claude", &["mcp", "list"], Some(&home().to_string_lossy()), None) {
        Ok(r) => r,
        Err(e) => return json!({"error": e}),
    };
    let mut res = vec![];
    for l in format!("{out}\n{err}").lines() {
        let Some((name, rest)) = l.split_once(": ") else { continue };
        let Some(i) = rest.rfind(" - ") else { continue };
        let (target, status) = (&rest[..i], rest[i + 3..].trim());
        let state = if status.contains('✔') || status.contains('✓') { "ok" } else if status.contains("auth") { "auth" } else if status.contains('✗') || status.contains('✘') || status.contains("Failed") { "fail" } else { "unknown" };
        res.push(json!({"name": name.trim(), "target": target.trim(), "state": state, "status": status.trim_start_matches(['✔', '✓', '✗', '✘', '!', ' '])}));
    }
    json!({"servers": res})
}

fn mcp_cli(args: &[&str], scope: &str, path: &str) -> Result<(), String> {
    let cwd = if scope == "local" { path.to_string() } else { home().to_string_lossy().to_string() };
    let (ok, out, err) = run_full("claude", args, Some(&cwd), None)?;
    if ok { Ok(()) } else { Err(if err.is_empty() { out } else { err }) }
}

#[derive(Deserialize)]
pub struct McpReq {
    pub original: Option<String>,
    pub name: String,
    pub scope: String,
    pub path: String,
    pub config: Value,
}

pub fn mcp_save(r: McpReq) -> Result<(), String> {
    if !safe_name(&r.name) {
        return Err("Nom invalide (lettres, chiffres, - _ . uniquement).".into());
    }
    if r.config.get("command").is_none() && r.config.get("url").is_none() {
        return Err("La configuration doit contenir « command » ou « url ».".into());
    }
    let scope = if r.scope == "local" { "local" } else { "user" };
    if let Some(o) = r.original.as_deref().filter(|o| !o.is_empty()) {
        mcp_cli(&["mcp", "remove", o, "-s", scope], scope, &r.path)?;
    }
    let json = r.config.to_string();
    mcp_cli(&["mcp", "add-json", &r.name, &json, "-s", scope], scope, &r.path)
}

pub fn mcp_remove(name: &str, scope: &str, path: &str, enabled: bool) -> Result<(), String> {
    if !enabled {
        let mut d = disabled();
        d.retain(|x| !(x["name"] == name && x["scope"] == scope && x["path"] == path));
        return save_disabled(&d);
    }
    mcp_cli(&["mcp", "remove", name, "-s", scope], scope, path)
}

pub fn mcp_toggle(name: &str, scope: &str, path: &str, enable: bool) -> Result<(), String> {
    let mut d = disabled();
    if enable {
        let i = d.iter().position(|x| x["name"] == name && x["scope"] == scope && x["path"] == path).ok_or("Serveur introuvable")?;
        let cfg = d[i]["config"].to_string();
        mcp_cli(&["mcp", "add-json", name, &cfg, "-s", scope], scope, path)?;
        d.remove(i);
        save_disabled(&d)
    } else {
        let list = mcp_list();
        let cur = list.as_array().unwrap().iter().find(|x| x["name"] == name && x["scope"] == scope && x["path"] == path && x["enabled"] == true).cloned().ok_or("Serveur introuvable")?;
        d.push(json!({"name": name, "scope": scope, "path": path, "config": cur["config"]}));
        save_disabled(&d)?;
        mcp_cli(&["mcp", "remove", name, "-s", scope], scope, path)
    }
}

// ====================================================================== Skills, plugins, agents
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
fn dir_size(p: &Path) -> (u64, usize) {
    walkdir::WalkDir::new(p).into_iter().flatten().filter(|e| e.file_type().is_file()).fold((0, 0), |(s, n), e| (s + e.metadata().map(|m| m.len()).unwrap_or(0), n + 1))
}
fn skills_off() -> PathBuf {
    claude_dir().join(".balise-disabled").join("skills")
}
fn installed_plugins() -> Vec<(String, PathBuf, String)> {
    let mut out = vec![];
    if let Some(m) = std::fs::read_to_string(claude_dir().join("plugins").join("installed_plugins.json")).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v.get("plugins").and_then(|x| x.as_object()).cloned()) {
        for (k, v) in m {
            let first = v.as_array().and_then(|a| a.first()).cloned().unwrap_or(json!({}));
            let path = first.get("installPath").and_then(|x| x.as_str()).map(PathBuf::from).unwrap_or_default();
            out.push((k, path, first.get("version").and_then(|x| x.as_str()).unwrap_or("").to_string()));
        }
    }
    out
}

pub fn skills_list() -> Value {
    let usage = claude_json().get("skillUsage").cloned().unwrap_or(json!({}));
    let mut out = vec![];
    let scan = |dir: &Path, source: &str, plugin: &str, enabled: bool, out: &mut Vec<Value>| {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let f = e.path().join("SKILL.md");
            let Ok(t) = std::fs::read_to_string(&f) else { continue };
            let fm = frontmatter(&t);
            let name = fm.get("name").cloned().unwrap_or_else(|| e.file_name().to_string_lossy().into());
            let key = if plugin.is_empty() { name.clone() } else { format!("{}:{}", plugin.split('@').next().unwrap_or(plugin), name) };
            let u = usage.get(&key).or_else(|| usage.get(&name)).cloned().unwrap_or(json!({}));
            let (size, files) = dir_size(&e.path());
            out.push(json!({
                "name": name, "key": key, "description": fm.get("description"), "path": e.path(), "source": source, "plugin": plugin,
                "enabled": enabled, "uses": u.get("usageCount").and_then(|x| x.as_u64()).unwrap_or(0),
                "last_used": u.get("lastUsedAt").and_then(|x| x.as_u64()), "size": size, "files": files,
            }));
        }
    };
    scan(&claude_dir().join("skills"), "perso", "", true, &mut out);
    scan(&skills_off(), "perso", "", false, &mut out);
    for (k, path, _) in installed_plugins() {
        scan(&path.join("skills"), "plugin", &k, true, &mut out);
    }
    out.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    Value::Array(out)
}

pub fn skill_detail(path: &str) -> Result<Value, String> {
    let p = Path::new(path);
    let ok = inside(p, &claude_dir().join("skills")) || inside(p, &skills_off()) || inside(p, &claude_dir().join("plugins"));
    if !ok {
        return Err("Chemin non autorisé.".into());
    }
    let content = std::fs::read_to_string(p.join("SKILL.md")).map_err(e2s)?;
    let files: Vec<Value> = walkdir::WalkDir::new(p).max_depth(4).into_iter().flatten().filter(|e| e.file_type().is_file()).take(200)
        .map(|e| json!({"path": e.path().strip_prefix(p).unwrap_or(e.path()).to_string_lossy(), "size": e.metadata().map(|m| m.len()).unwrap_or(0)}))
        .collect();
    Ok(json!({"content": content, "files": files}))
}

fn user_skill(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if (inside(&p, &claude_dir().join("skills")) || inside(&p, &skills_off())) && p.join("SKILL.md").exists() {
        Ok(p)
    } else {
        Err("Seuls les skills personnels peuvent être modifiés ici.".into())
    }
}

pub fn skill_toggle(path: &str, enable: bool) -> Result<String, String> {
    let p = user_skill(path)?;
    let dest_dir = if enable { claude_dir().join("skills") } else { skills_off() };
    std::fs::create_dir_all(&dest_dir).map_err(e2s)?;
    let dest = dest_dir.join(p.file_name().unwrap());
    if dest.exists() {
        return Err("Un skill du même nom existe déjà à destination.".into());
    }
    std::fs::rename(&p, &dest).map_err(e2s)?;
    Ok(dest.to_string_lossy().into())
}

pub fn skill_delete(path: &str) -> Result<(), String> {
    let p = user_skill(path)?;
    trash::delete(&p).map_err(e2s)
}

pub fn plugins_list() -> Value {
    let enabled: Value = std::fs::read_to_string(claude_dir().join("settings.json")).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v.get("enabledPlugins").cloned()).unwrap_or(json!({}));
    let usage = claude_json().get("pluginUsage").cloned().unwrap_or(json!({}));
    let mut out = vec![];
    for (k, path, ver) in installed_plugins() {
        let (name, market) = k.split_once('@').unwrap_or((&k, ""));
        let manifest: Value = std::fs::read_to_string(path.join(".claude-plugin").join("plugin.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}));
        let count = |d: &str| std::fs::read_dir(path.join(d)).map(|r| r.flatten().count()).unwrap_or(0);
        let u = usage.get(&k).cloned().unwrap_or(json!({}));
        out.push(json!({
            "key": k, "name": name, "marketplace": market, "version": ver, "description": manifest.get("description"),
            "enabled": enabled.get(&k).and_then(|x| x.as_bool()).unwrap_or(false),
            "skills": count("skills"), "agents": count("agents"), "commands": count("commands"),
            "uses": u.get("usageCount").and_then(|x| x.as_u64()).unwrap_or(0), "last_used": u.get("lastUsedAt").and_then(|x| x.as_u64()), "path": path,
        }));
    }
    out.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    Value::Array(out)
}

pub fn plugin_action(key: &str, action: &str) -> Result<(), String> {
    if !key.chars().all(|c| c.is_ascii_alphanumeric() || "-_.@:".contains(c)) {
        return Err("Plugin invalide.".into());
    }
    let a = match action {
        "enable" => "enable",
        "disable" => "disable",
        "uninstall" => "uninstall",
        _ => return Err("Action inconnue".into()),
    };
    let (ok, out, err) = run_full("claude", &["plugin", a, key], Some(&home().to_string_lossy()), None)?;
    if ok { Ok(()) } else { Err(if err.is_empty() { out } else { err }) }
}

pub fn subagents() -> Value {
    subagents_in(&claude_dir().join("agents"))
}

/// Sous-agents définis dans un dossier (~/.claude/agents, ou .claude/agents d'un projet).
pub fn subagents_in(dir: &Path) -> Value {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            if e.path().extension().map(|x| x == "md").unwrap_or(false) {
                let t = std::fs::read_to_string(e.path()).unwrap_or_default();
                let fm = frontmatter(&t);
                let body = t.splitn(3, "---").nth(2).unwrap_or("").trim().to_string();
                out.push(json!({"name": fm.get("name").cloned().unwrap_or_else(|| e.path().file_stem().unwrap().to_string_lossy().into()),
                    "description": fm.get("description"), "model": fm.get("model"), "tools": fm.get("tools"), "body": body, "path": e.path()}));
            }
        }
    }
    Value::Array(out)
}

pub fn subagent_delete(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    if !inside(p, &claude_dir().join("agents")) || p.extension().map(|x| x != "md").unwrap_or(true) {
        return Err("Chemin non autorisé.".into());
    }
    trash::delete(p).map_err(e2s)
}

/// Exporte un agent Balise en sous-agent Claude Code (~/.claude/agents/<nom>.md).
pub fn subagent_export(a: &crate::store::Agent) -> Result<String, String> {
    let slug = slugify(&a.name).to_lowercase();
    let dir = claude_dir().join("agents");
    std::fs::create_dir_all(&dir).map_err(e2s)?;
    let f = dir.join(format!("{slug}.md"));
    let one = |s: &str| s.replace('\n', " ").replace('"', "'");
    let mut fm = format!("---\nname: {slug}\ndescription: \"{}\"\n", one(if a.description.is_empty() { &a.name } else { &a.description }));
    if !a.tools.trim().is_empty() {
        fm.push_str(&format!("tools: {}\n", one(&a.tools)));
    }
    if !a.model.trim().is_empty() {
        fm.push_str(&format!("model: {}\n", one(&a.model)));
    }
    fm.push_str("---\n\n");
    fm.push_str(&a.role);
    fm.push('\n');
    std::fs::write(&f, fm).map_err(e2s)?;
    Ok(f.to_string_lossy().into())
}

// ====================================================================== Compte Claude
pub fn claude_account() -> Value {
    let status: Value = run_full("claude", &["auth", "status"], None, None).ok().and_then(|(_, o, _)| serde_json::from_str(&o).ok()).unwrap_or(json!({}));
    let oauth = claude_json().get("oauthAccount").cloned().unwrap_or(json!({}));
    json!({"status": status, "name": oauth.get("displayName").or(oauth.get("fullName")), "role": oauth.get("organizationRole")})
}

pub fn claude_logout() -> Result<(), String> {
    let (ok, out, err) = run_full("claude", &["auth", "logout"], None, None)?;
    if ok { Ok(()) } else { Err(if err.is_empty() { out } else { err }) }
}

/// Ouvre un terminal du système pour les connexions interactives (navigateur, code à saisir…).
pub fn open_console(action: &str) -> Result<(), String> {
    let claude_line;
    let line = match action {
        "claude-login" => {
            // Juste installé, claude n'est pas encore dans le PATH du terminal : on passe son chemin complet.
            let (p, pre) = resolve_program("claude");
            claude_line = if pre.is_empty() && p != "claude" && !p.contains('"') { format!("\"{p}\" auth login") } else { "claude auth login".to_string() };
            claude_line.as_str()
        }
        "gh-login" => "gh auth login --web -h github.com",
        "git-install" if cfg!(windows) => "winget install --id Git.Git -e",
        "gh-install" => {
            if cfg!(windows) { "winget install --id GitHub.cli -e" }
            else if cfg!(target_os = "macos") && resolve_program("brew").0 != "brew" { "brew install gh" }
            else {
                // Pas de gestionnaire de paquets universel : la page officielle explique l'installation.
                return crate::fsops::open_path("https://cli.github.com/", false);
            }
        }
        _ => return Err(tr!("Action inconnue", "Unknown action").into()),
    };
    #[cfg(windows)]
    {
        let mut c = std::process::Command::new("cmd.exe");
        c.args(["/c", "start", "Balise", "cmd", "/k", line]);
        return c.spawn().map(|_| ()).map_err(e2s);
    }
    #[cfg(target_os = "macos")]
    {
        let script = format!("tell application \"Terminal\"\n activate\n do script \"{line}\"\nend tell");
        return std::process::Command::new("osascript").args(["-e", &script]).spawn().map(|_| ()).map_err(e2s);
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let keep = format!("{line}; exec \"${{SHELL:-bash}}\"");
        for (term, flag) in [("x-terminal-emulator", "-e"), ("gnome-terminal", "--"), ("konsole", "-e"), ("xfce4-terminal", "-x"), ("kitty", "-e"), ("alacritty", "-e"), ("xterm", "-e")] {
            if resolve_program(term).0 != term {
                return std::process::Command::new(term).args([flag, "sh", "-c", &keep]).spawn().map(|_| ()).map_err(e2s);
            }
        }
        Err(tr!(format!("Aucun terminal trouvé. Lance cette commande toi-même : {line}"), format!("No terminal found. Run this command yourself: {line}")))
    }
}

// ====================================================================== Installation des outils IA
/// Un outil en ligne de commande est-il installé ? (Git et npm sont aussi signalés : certains outils en ont besoin.)
pub fn tool_status(cmd: &str) -> Value {
    let (p, pre) = resolve_program(cmd);
    let found = p != cmd || !pre.is_empty() || (Path::new(cmd).is_absolute() && Path::new(cmd).exists());
    let version = if found {
        run_full(cmd, &["--version"], None, None).ok().filter(|r| r.0).map(|r| r.1.lines().next().unwrap_or("").trim().to_string()).unwrap_or_default()
    } else { String::new() };
    json!({"found": found, "version": version, "git": resolve_program("git").0 != "git", "npm": resolve_program("npm").0 != "npm"})
}

/// Paquet npm des outils qui s'installent par npm.
fn npm_package(tool: &str) -> Option<&'static str> {
    match tool {
        "codex" => Some("@openai/codex"),
        "gemini" => Some("@google/gemini-cli"),
        "opencode" => Some("opencode-ai"),
        _ => None,
    }
}

/// Installe un outil (installateur officiel, sans droits administrateur) et renvoie chaque ligne de sa sortie
/// par l'événement « tool-install » ; la dernière contient { done, ok, status }.
pub fn tool_install(app: tauri::AppHandle, tool: String) -> Result<(), String> {
    use std::io::BufRead;
    use tauri::Emitter;
    // BALISE_TEST_INSTALL : faux installateur pour les tests, pris en compte seulement dans les versions de développement.
    let test = if cfg!(debug_assertions) { std::env::var("BALISE_TEST_INSTALL").ok() } else { None };
    let mut c = if let Some(t) = &test {
        let mut c = quiet_cmd(if cfg!(windows) { "powershell.exe" } else { "bash" });
        if cfg!(windows) { c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", t]); } else { c.args(["-c", t]); }
        c
    } else if tool == "claude" {
        if cfg!(windows) {
            let mut c = quiet_cmd("powershell.exe");
            c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex"]);
            c
        } else {
            let mut c = quiet_cmd("bash");
            c.args(["-c", "curl -fsSL https://claude.ai/install.sh | bash"]);
            c
        }
    } else if let Some(pkg) = npm_package(&tool) {
        let (npm, pre) = resolve_program("npm");
        if npm == "npm" && pre.is_empty() {
            return Err(tr!("npm est introuvable : installe d’abord Node.js.", "npm not found: install Node.js first.").into());
        }
        let mut c = quiet_cmd(&npm);
        c.args(pre).args(["install", "-g", pkg]);
        c
    } else {
        return Err(tr!("Pas d’installation automatique pour cet outil.", "No automatic installation for this tool.").into());
    };
    c.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).stdin(std::process::Stdio::null());
    let mut child = c.spawn().map_err(e2s)?;
    std::thread::spawn(move || {
        let emit = |v: Value| { let _ = app.emit("tool-install", v); };
        let err = child.stderr.take();
        let app2 = app.clone();
        let t = std::thread::spawn(move || {
            if let Some(e) = err { for l in std::io::BufReader::new(e).lines().map_while(Result::ok) { let _ = app2.emit("tool-install", json!({"line": l})); } }
        });
        if let Some(o) = child.stdout.take() {
            for l in std::io::BufReader::new(o).lines().map_while(Result::ok) { emit(json!({"line": l})); }
        }
        let _ = t.join();
        let code_ok = child.wait().map(|s| s.success()).unwrap_or(false);
        let st = tool_status(&tool);
        emit(json!({"done": true, "ok": code_ok && st["found"] == true, "status": st}));
    });
    Ok(())
}

// ====================================================================== Infos pour un signalement de problème
/// Système et version, sans aucune donnée personnelle (ni nom, ni chemin).
pub fn sys_info() -> Value {
    let os = std::env::consts::OS;
    let version = if cfg!(windows) {
        let q = |v: &str| quiet_cmd("reg").args(["query", r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion", "/v", v]).output().ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).lines().find(|l| l.contains(v)).and_then(|l| l.split_whitespace().last().map(String::from)).unwrap_or_default()).unwrap_or_default();
        let build: u32 = q("CurrentBuildNumber").parse().unwrap_or(0);
        let name = if build >= 22000 { "Windows 11" } else { "Windows 10" };
        format!("{name} {} (build {build})", q("DisplayVersion"))
    } else if cfg!(target_os = "macos") {
        quiet_cmd("sw_vers").arg("-productVersion").output().ok().map(|o| format!("macOS {}", String::from_utf8_lossy(&o.stdout).trim())).unwrap_or_else(|| "macOS".into())
    } else {
        std::fs::read_to_string("/etc/os-release").ok().and_then(|t| t.lines().find(|l| l.starts_with("PRETTY_NAME=")).map(|l| l[12..].trim_matches('"').to_string())).unwrap_or_else(|| "Linux".into())
    };
    json!({"os": os, "version": version, "arch": std::env::consts::ARCH})
}
