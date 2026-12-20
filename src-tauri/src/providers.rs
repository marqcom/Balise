//! Connexions aux fournisseurs d'IA : clés API dans le Gestionnaire d'identification
//! Windows, variables d'environnement injectées dans les sessions, tests de connexion.
//!
//! Le terminal lance Claude Code ; les fournisseurs « compatibles Anthropic »
//! (DeepSeek, OpenRouter, Kimi, Z.ai, Ollama…) passent par ANTHROPIC_BASE_URL.
//! Le type « cli » lance un autre outil en ligne de commande (Codex, Gemini CLI…).
use crate::store::Provider;
use crate::util::*;
use serde_json::{json, Value};
use std::io::Write;
use std::process::Stdio;

const SERVICE: &str = "Balise";

fn entry(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, &format!("provider:{id}")).map_err(e2s)
}
pub fn set_key(id: &str, key: &str) -> Result<(), String> {
    entry(id)?.set_password(key).map_err(e2s)
}
pub fn get_key(id: &str) -> Option<String> {
    entry(id).ok()?.get_password().ok().filter(|k| !k.is_empty())
}
pub fn delete_key(id: &str) {
    if let Ok(e) = entry(id) {
        let _ = e.delete_credential();
    }
}

pub fn is_compat(kind: &str) -> bool {
    matches!(kind, "deepseek" | "openrouter" | "kimi" | "zai" | "ollama" | "compat")
}

/// Variables d'environnement à injecter dans la session pour cette connexion.
pub fn env_for(p: &Provider) -> Vec<(String, String)> {
    let key = get_key(&p.id);
    let mut env: Vec<(String, String)> = vec![];
    let mut put = |k: &str, v: &str| env.push((k.to_string(), v.to_string()));
    match p.kind.as_str() {
        "claude" => {}
        "anthropic" => {
            if let Some(k) = &key {
                put("ANTHROPIC_API_KEY", k);
            }
            if !p.model.is_empty() {
                put("ANTHROPIC_MODEL", &p.model);
            }
        }
        k if is_compat(k) => {
            put("ANTHROPIC_BASE_URL", p.base_url.trim_end_matches('/'));
            put("ANTHROPIC_AUTH_TOKEN", key.as_deref().unwrap_or(if k == "ollama" { "ollama" } else { "" }));
            put("ANTHROPIC_API_KEY", "");
            if !p.model.is_empty() {
                for v in ["ANTHROPIC_MODEL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL"] {
                    put(v, &p.model);
                }
            }
            let small = if p.small_model.is_empty() { &p.model } else { &p.small_model };
            if !small.is_empty() {
                put("ANTHROPIC_SMALL_FAST_MODEL", small);
                put("ANTHROPIC_DEFAULT_HAIKU_MODEL", small);
            }
            put("API_TIMEOUT_MS", "600000");
            put("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1");
        }
        "cli" => {
            if let (Some(k), false) = (&key, p.key_env.trim().is_empty()) {
                put(p.key_env.trim(), k);
            }
        }
        _ => {}
    }
    env
}

/// Exécute un programme et renvoie (succès, stdout, stderr).
pub fn run_full(program: &str, args: &[&str], cwd: Option<&str>, stdin: Option<&str>) -> Result<(bool, String, String), String> {
    let (prog, mut pre) = resolve_program(program);
    pre.extend(args.iter().map(|s| s.to_string()));
    let pre = cmd_safe_args(&prog, pre);
    let mut c = quiet_cmd(&prog);
    c.args(&pre).stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() });
    if let Some(d) = cwd.filter(|d| std::path::Path::new(d).is_dir()) {
        c.current_dir(d);
    }
    // Mode test : les outils lancés (claude, ssh, git…) utilisent aussi le dossier personnel factice.
    if let Some(h) = std::env::var_os("BALISE_HOME") {
        c.env("USERPROFILE", &h).env("HOME", &h);
    }
    let mut child = c.spawn().map_err(|e| format!("Impossible de lancer « {program} » : {e}"))?;
    if let (Some(s), Some(mut si)) = (stdin, child.stdin.take()) {
        let _ = si.write_all(s.as_bytes());
    }
    let out = child.wait_with_output().map_err(e2s)?;
    Ok((out.status.success(), String::from_utf8_lossy(&out.stdout).trim().to_string(), String::from_utf8_lossy(&out.stderr).trim().to_string()))
}

fn curl() -> String {
    // Windows : le curl du système (pile TLS de Windows, compatible avec les antivirus qui inspectent le trafic).
    let sys = r"C:\Windows\System32\curl.exe";
    if cfg!(windows) && std::path::Path::new(sys).exists() { sys.into() } else { "curl".into() }
}

/// Requête HTTP via curl.exe (pile TLS de Windows, compatible avec l'antivirus).
/// Les en-têtes (dont la clé) passent par stdin pour ne pas apparaître dans la ligne de commande.
fn http(method: &str, url: &str, headers: &[(&str, String)], body: Option<&str>) -> Result<(u16, String), String> {
    let mut cfg = String::new();
    for (k, v) in headers {
        cfg.push_str(&format!("header = \"{}: {}\"\n", k, v.replace('\\', "\\\\").replace('"', "\\\"")));
    }
    let mut args = vec!["-sS", "-m", "25", "-X", method, "-K", "-", "-w", "\n%{http_code}"];
    if let Some(b) = body {
        args.push("--data-raw");
        args.push(b);
    }
    args.push(url);
    let (_, out, err) = run_full(&curl(), &args, None, Some(&cfg))?;
    let (text, code) = out.rsplit_once('\n').unwrap_or(("", out.as_str()));
    let code: u16 = code.trim().parse().unwrap_or(0);
    if code == 0 {
        return Err(if err.is_empty() { "aucune réponse".into() } else { err.trim_start_matches("curl: ").chars().take(160).collect() });
    }
    Ok((code, text.to_string()))
}

fn api_error(text: &str) -> String {
    serde_json::from_str::<Value>(text)
        .ok()
        .and_then(|v| v.pointer("/error/message").or_else(|| v.get("message")).or_else(|| v.get("error")).and_then(|x| x.as_str().map(String::from)))
        .unwrap_or_else(|| text.chars().take(200).collect())
}

/// Teste une connexion. Renvoie {ok, message, models?}.
pub fn test(p: &Provider) -> Value {
    match p.kind.as_str() {
        "claude" => match run_full("claude", &["auth", "status"], None, None) {
            Ok((_, out, _)) => {
                let v: Value = serde_json::from_str(&out).unwrap_or(json!({}));
                if v.get("loggedIn").and_then(|x| x.as_bool()).unwrap_or(false) {
                    let who = v.get("email").and_then(|x| x.as_str()).unwrap_or("");
                    let plan = v.get("subscriptionType").and_then(|x| x.as_str()).unwrap_or("");
                    json!({"ok": true, "message": format!("Connecté{}{}", if who.is_empty() { String::new() } else { format!(" : {who}") }, if plan.is_empty() { String::new() } else { format!(" · forfait {plan}") })})
                } else {
                    json!({"ok": false, "message": "Non connecté. Utilise « Se connecter »."})
                }
            }
            Err(e) => json!({"ok": false, "message": e}),
        },
        "cli" => {
            let found = resolve_program(&p.cli).0 != p.cli || std::path::Path::new(&p.cli).exists();
            if !found {
                return json!({"ok": false, "message": format!("Commande « {} » introuvable dans le PATH", p.cli)});
            }
            let v = run_full(&p.cli, &["--version"], None, None).ok().map(|(_, o, e)| if o.is_empty() { e } else { o }).unwrap_or_default();
            json!({"ok": true, "message": format!("Commande trouvée{}", if v.is_empty() { String::new() } else { format!(" · {}", v.lines().next().unwrap_or("")) })})
        }
        "ollama" => {
            let base = p.base_url.trim_end_matches('/');
            match http("GET", &format!("{base}/api/tags"), &[], None) {
                Ok((200, text)) => {
                    let models: Vec<String> = serde_json::from_str::<Value>(&text)
                        .ok()
                        .and_then(|v| v.get("models").and_then(|m| m.as_array().cloned()))
                        .unwrap_or_default()
                        .iter()
                        .filter_map(|m| m.get("name").and_then(|x| x.as_str()).map(String::from))
                        .collect();
                    let missing = !p.model.is_empty() && !models.iter().any(|m| m == &p.model || m.starts_with(&format!("{}:", p.model)));
                    json!({"ok": !missing, "models": models, "message": if missing { format!("Ollama répond, mais le modèle « {} » n'est pas installé", p.model) } else { format!("Ollama répond · {} modèle(s) installé(s)", models.len()) }})
                }
                Ok((c, t)) => json!({"ok": false, "message": format!("Erreur {c} : {}", api_error(&t))}),
                Err(e) => json!({"ok": false, "message": format!("Ollama injoignable ({e})")}),
            }
        }
        _ => {
            let key = get_key(&p.id);
            if key.is_none() {
                return json!({"ok": false, "message": "Aucune clé API enregistrée"});
            }
            let key = key.unwrap();
            let base = if p.kind == "anthropic" && p.base_url.is_empty() { "https://api.anthropic.com".to_string() } else { p.base_url.trim_end_matches('/').to_string() };
            if base.is_empty() {
                return json!({"ok": false, "message": "Adresse du serveur manquante"});
            }
            let model = if p.model.is_empty() && p.kind == "anthropic" { "claude-haiku-4-5".to_string() } else { p.model.clone() };
            if model.is_empty() {
                return json!({"ok": false, "message": "Indique un modèle pour pouvoir tester"});
            }
            let body = json!({"model": model, "max_tokens": 1, "messages": [{"role": "user", "content": "ping"}]}).to_string();
            let mut h = vec![("content-type", "application/json".to_string()), ("anthropic-version", "2023-06-01".to_string())];
            if p.kind == "anthropic" {
                h.push(("x-api-key", key));
            } else {
                h.push(("authorization", format!("Bearer {key}")));
                h.push(("x-api-key", key));
            }
            match http("POST", &format!("{base}/v1/messages"), &h, Some(&body)) {
                Ok((200, _)) => json!({"ok": true, "message": format!("Connexion réussie · modèle {model}")}),
                Ok((401, t)) | Ok((403, t)) => json!({"ok": false, "message": format!("Clé refusée : {}", api_error(&t))}),
                Ok((404, t)) => json!({"ok": false, "message": format!("Adresse ou modèle introuvable : {}", api_error(&t))}),
                Ok((c, t)) => json!({"ok": false, "message": format!("Erreur {c} : {}", api_error(&t))}),
                Err(e) => json!({"ok": false, "message": format!("Serveur injoignable ({e})")}),
            }
        }
    }
}
