//! Automatisations : des consignes exécutées par l'IA sans fenêtre (`claude -p`), selon un planning,
//! tant que l'application tourne (fenêtre ouverte ou réduite dans la zone de notification).
use crate::store::{Automation, Project, Provider};
use crate::util::*;
use crate::AppState;
use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};

/// Durée maximale d'une exécution.
const TIMEOUT_MIN: i64 = 30;
/// Nombre d'exécutions gardées dans l'historique de chaque automatisation.
const KEEP_RUNS: usize = 40;

fn running() -> &'static Mutex<HashSet<String>> {
    static R: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    R.get_or_init(|| Mutex::new(HashSet::new()))
}
pub fn is_running(id: &str) -> bool {
    running().lock().unwrap().contains(id)
}

fn runs_dir(id: &str) -> PathBuf {
    data_dir().join("automations").join(id)
}

fn parse_time(s: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&Local))
}

/// Prochain passage prévu (None = en pause ou à la demande).
pub fn next_run(a: &Automation) -> Option<DateTime<Local>> {
    if !a.enabled || a.schedule.kind == "manual" {
        return None;
    }
    // On compte à partir du dernier passage, ou de la dernière modification : modifier une
    // automatisation ne déclenche pas de rattrapage des passages manqués.
    let base = [a.last_run.as_deref().and_then(parse_time), parse_time(&a.armed)].into_iter().flatten().max().unwrap_or_else(Local::now);
    if a.schedule.kind == "interval" {
        return Some(base + Duration::minutes(a.schedule.every_min.max(5) as i64));
    }
    let t = NaiveTime::parse_from_str(a.schedule.time.trim(), "%H:%M").unwrap_or(NaiveTime::from_hms_opt(9, 0, 0).unwrap());
    for d in 0..=8 {
        let date = base.date_naive() + Duration::days(d);
        let wd = date.weekday().number_from_monday() as u8;
        if !a.schedule.days.is_empty() && !a.schedule.days.contains(&wd) {
            continue;
        }
        if let Some(c) = Local.from_local_datetime(&date.and_time(t)).earliest() {
            if c > base {
                return Some(c);
            }
        }
    }
    None
}

/// Vue enrichie envoyée à l'interface.
pub fn view(a: &Automation) -> Value {
    let mut v = serde_json::to_value(a).unwrap_or(json!({}));
    v["next_run"] = json!(next_run(a).map(|d| d.to_rfc3339()));
    v["running"] = json!(is_running(&a.id));
    v
}

fn changed(app: &AppHandle, extra: Value) {
    let _ = app.emit("automations-changed", extra);
}

/// Boucle du planificateur : vérifie toutes les 20 secondes ce qui doit partir.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(20));
        let Some(st) = app.try_state::<Arc<AppState>>() else { continue };
        let now = Local::now();
        let due: Vec<Automation> = st.store.lock().unwrap().automations.iter()
            .filter(|a| !is_running(&a.id) && next_run(a).map(|t| t <= now).unwrap_or(false))
            .cloned().collect();
        for a in due {
            launch(app.clone(), a, "planifié");
        }
    });
}

/// Fichier de configuration MCP : donne à l'IA les outils de l'application (tâches, aperçu).
fn mcp_config(port: u16, id: &str) -> Option<String> {
    if port == 0 {
        return None;
    }
    let cfg = data_dir().join("mcp").join(format!("auto-{id}.json"));
    let _ = std::fs::create_dir_all(cfg.parent()?);
    let url = format!("http://127.0.0.1:{port}/mcp/{}/{}", crate::mcp::token(), id);
    let server = match self_exe() {
        Some(exe) => json!({"type": "stdio", "command": exe.to_string_lossy(), "args": ["--mcp-bridge"], "env": {"BALISE_MCP_URL": url}}),
        None => json!({"type": "http", "url": url}),
    };
    std::fs::write(&cfg, json!({"mcpServers": {"balise": server}}).to_string()).ok()?;
    Some(cfg.to_string_lossy().into())
}

fn provider_for(st: &AppState, want: &str) -> Provider {
    let g = st.store.lock().unwrap();
    let want = if want.is_empty() { g.settings.active_provider.clone() } else { want.to_string() };
    g.providers.iter().find(|x| x.id == want && x.enabled).or_else(|| g.providers.iter().find(|x| x.kind == "claude")).cloned().unwrap_or_default()
}

/// Lance `claude -p` : la consigne passe par l'entrée standard, la consigne système par un fichier
/// (aucun souci de guillemets ni de longueur de ligne de commande sous Windows).
fn run_claude(st: &AppState, cwd: &str, prompt: &str, mut args: Vec<String>, system: &str, prov: &Provider, timeout: Duration) -> Result<Value, String> {
    let s = st.store.lock().unwrap().settings.clone();
    let sys_file = data_dir().join("automations").join(format!("system-{}.md", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(sys_file.parent().unwrap());
    std::fs::write(&sys_file, system).map_err(e2s)?;
    args.splice(0..0, ["-p".to_string(), "--output-format".into(), "json".into(), "--append-system-prompt-file".into(), sys_file.to_string_lossy().into()]);
    let (prog, mut pre) = resolve_program(&s.claude_cmd);
    pre.extend(args);
    let pre = cmd_safe_args(&prog, pre);
    let mut cmd = quiet_cmd(&prog);
    cmd.args(&pre).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).env("BALISE", "1");
    if std::path::Path::new(cwd).is_dir() {
        cmd.current_dir(cwd);
    }
    for (k, v) in crate::providers::env_for(prov) {
        cmd.env(k, v);
    }
    let res = (|| {
        let mut child = cmd.spawn().map_err(|e| format!("Impossible de lancer {} : {e}", s.claude_cmd))?;
        if let Some(mut i) = child.stdin.take() {
            let _ = i.write_all(prompt.as_bytes());
        }
        let mut out = child.stdout.take().unwrap();
        let mut err = child.stderr.take().unwrap();
        let ho = std::thread::spawn(move || { let mut b = String::new(); let _ = out.read_to_string(&mut b); b });
        let he = std::thread::spawn(move || { let mut b = String::new(); let _ = err.read_to_string(&mut b); b });
        let deadline = Local::now() + timeout;
        loop {
            if child.try_wait().map_err(e2s)?.is_some() {
                break;
            }
            if Local::now() > deadline {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Arrêtée : plus de {} minutes d'exécution.", timeout.num_minutes()));
            }
            std::thread::sleep(std::time::Duration::from_millis(300));
        }
        let (o, e) = (ho.join().unwrap_or_default(), he.join().unwrap_or_default());
        // La dernière ligne JSON valide est le résultat.
        o.lines().rev().find_map(|l| serde_json::from_str::<Value>(l.trim()).ok().filter(|v| v.is_object()))
            .or_else(|| serde_json::from_str::<Value>(o.trim()).ok())
            .ok_or_else(|| {
                let msg = if e.trim().is_empty() { o.trim() } else { e.trim() };
                let tail: String = msg.chars().rev().take(600).collect::<Vec<_>>().into_iter().rev().collect();
                if tail.is_empty() { "L'IA n'a rien renvoyé.".to_string() } else { tail }
            })
    })();
    let _ = std::fs::remove_file(&sys_file);
    res
}

/// Démarre une exécution en arrière-plan (ignorée si elle tourne déjà).
pub fn launch(app: AppHandle, a: Automation, trigger: &'static str) {
    {
        let mut r = running().lock().unwrap();
        if !r.insert(a.id.clone()) {
            return;
        }
    }
    let started = now_iso();
    if let Some(st) = app.try_state::<Arc<AppState>>() {
        let mut g = st.store.lock().unwrap();
        if let Some(x) = g.automations.iter_mut().find(|x| x.id == a.id) {
            x.last_run = Some(started.clone());
        }
        let _ = g.save();
    }
    changed(&app, json!({"id": a.id, "state": "start"}));
    std::thread::spawn(move || {
        let t0 = Local::now();
        let outcome = execute(&app, &a);
        let (status, result, cost, turns) = match &outcome {
            Ok(v) => {
                let err = v["is_error"].as_bool().unwrap_or(false) || v["subtype"].as_str().map(|s| s != "success").unwrap_or(false);
                let text = v["result"].as_str().unwrap_or("").trim().to_string();
                let text = if text.is_empty() && err { format!("L'IA s'est arrêtée ({}).", v["subtype"].as_str().unwrap_or("erreur")) } else { text };
                (if err { "error" } else { "ok" }, text, v["total_cost_usd"].as_f64(), v["num_turns"].as_u64())
            }
            Err(e) => ("error", e.clone(), None, None),
        };
        let dir = runs_dir(&a.id);
        let _ = std::fs::create_dir_all(&dir);
        let rec = json!({"started": started, "ended": now_iso(), "duration_s": (Local::now() - t0).num_seconds(), "trigger": trigger,
                         "status": status, "result": result, "cost_usd": cost, "turns": turns});
        let _ = std::fs::write(dir.join(format!("{}.json", t0.format("%Y%m%d-%H%M%S"))), serde_json::to_string_pretty(&rec).unwrap_or_default());
        prune(&dir);
        if let Some(st) = app.try_state::<Arc<AppState>>() {
            let mut g = st.store.lock().unwrap();
            if let Some(x) = g.automations.iter_mut().find(|x| x.id == a.id) {
                x.last_status = status.into();
                x.last_summary = result.chars().take(400).collect();
                x.runs += 1;
            }
            let _ = g.save();
        }
        running().lock().unwrap().remove(&a.id);
        let _ = app.emit("tasks-changed", json!({"project_id": a.project_id}));
        changed(&app, json!({"id": a.id, "state": "end", "status": status, "name": a.name}));
    });
}

fn prune(dir: &PathBuf) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.extension().map(|x| x == "json").unwrap_or(false)).collect();
    files.sort();
    if files.len() > KEEP_RUNS {
        for f in &files[..files.len() - KEEP_RUNS] {
            let _ = std::fs::remove_file(f);
        }
    }
}

fn execute(app: &AppHandle, a: &Automation) -> Result<Value, String> {
    let st = app.try_state::<Arc<AppState>>().ok_or("Application en cours d'arrêt")?;
    let st: &AppState = &st;
    let p: Project = crate::context(st, if a.project_id.is_empty() { "free" } else { &a.project_id })?;
    let prov = provider_for(st, &a.provider_id);
    let app_name = st.store.lock().unwrap().settings.app_name.clone();
    if prov.kind == "cli" {
        return Err(format!("La connexion « {} » ne sait pas travailler sans fenêtre. Choisis une connexion Claude ou une API compatible pour cette automatisation.", prov.name));
    }
    let port = *st.port.lock().unwrap();
    let real_project = p.id != "free" && !p.id.starts_with("machine:");
    let mut args: Vec<String> = vec![];
    let mut allowed: Vec<String> = ["Read", "Glob", "Grep", "WebSearch", "WebFetch", "TodoWrite"].map(String::from).to_vec();
    if let Some(cfg) = mcp_config(port, &p.id) {
        args.push("--mcp-config".into());
        args.push(cfg);
        allowed.push("mcp__balise__show".into());
        if real_project {
            for t in ["tasks", "task_update", "task_add"] {
                allowed.push(format!("mcp__balise__{t}"));
            }
        }
    }
    match a.access.as_str() {
        "full" => {
            args.push("--permission-mode".into());
            args.push("bypassPermissions".into());
        }
        "edit" => {
            allowed.extend(["Edit", "Write", "MultiEdit", "NotebookEdit"].map(String::from));
            args.push("--permission-mode".into());
            args.push("acceptEdits".into());
        }
        _ => {}
    }
    args.push("--allowedTools".into());
    args.push(allowed.join(","));
    if !a.model.trim().is_empty() {
        args.push("--model".into());
        args.push(a.model.trim().into());
    }
    let mut sys = crate::deck_prompt(&p, &app_name);
    sys.push_str(&format!(
        "\n\nAUTOMATISATION — tu exécutes l'automatisation planifiée « {} », lancée par {app_name} sans personne devant l'écran. \
Ne pose aucune question et n'attends aucune confirmation : fais le travail demandé avec les droits dont tu disposes ({}). \
Si quelque chose t'en empêche, explique-le clairement. Termine toujours par un compte rendu court en {}, en Markdown : \
ce qui a été fait, puis ce qui demande l'attention de l'utilisateur (ou « Rien à signaler »).",
        a.name,
        match a.access.as_str() { "full" => "accès complet", "edit" => "lecture et modification des fichiers du projet", _ => "lecture seule" },
        lang_name()
    ));
    run_claude(st, &p.path, &a.prompt, args, &sys, &prov, Duration::minutes(TIMEOUT_MIN))
}

/// Historique des exécutions (le plus récent d'abord).
pub fn runs(id: &str) -> Vec<Value> {
    let Ok(rd) = std::fs::read_dir(runs_dir(id)) else { return vec![] };
    let mut files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.extension().map(|x| x == "json").unwrap_or(false)).collect();
    files.sort();
    files.iter().rev().take(KEEP_RUNS).filter_map(|f| std::fs::read_to_string(f).ok().and_then(|s| serde_json::from_str(&s).ok())).collect()
}

pub fn delete_runs(id: &str) {
    if !id.is_empty() && !id.contains(['/', '\\', '.']) {
        let _ = std::fs::remove_dir_all(runs_dir(id));
    }
}

/// Transforme une demande en langage courant en fiche d'automatisation (nom, consigne, planning, droits).
pub fn draft(st: &AppState, request: &str, project_name: &str) -> Result<Value, String> {
    let prov = provider_for(st, "");
    if prov.kind == "cli" {
        return Err("La rédaction automatique a besoin d'une connexion Claude ou d'une API compatible.".into());
    }
    let today = Local::now().format("%A %d/%m/%Y %H:%M");
    let lang = lang_name();
    let prompt = format!(
        "Demande de l'utilisateur : « {request} »\nProjet concerné : {project_name}\nDate et heure actuelles : {today}\n\n\
Transforme cette demande en automatisation. Réponds UNIQUEMENT par un objet JSON valide, sans texte autour ni bloc de code, avec ces clés :\n\
- \"name\" : titre court et parlant (40 caractères max)\n\
- \"prompt\" : la consigne complète que l'IA exécutera à chaque passage, sans personne pour répondre. Autonome, précise, à la 2e personne, \
en {lang}. Indique ce qu'il faut produire et ce qu'il faut mettre dans le compte rendu final.\n\
- \"schedule\" : {{\"kind\": \"interval\" | \"daily\" | \"manual\", \"every_min\": entier (si interval, 5 minimum), \"time\": \"HH:MM\" (si daily), \
\"days\": liste de jours 1=lundi … 7=dimanche, vide = tous les jours}}. Sans fréquence précisée, choisis la plus raisonnable.\n\
- \"access\" : \"read\" (lecture seule), \"edit\" (créer et modifier des fichiers du projet) ou \"full\" (lancer des commandes) : le minimum nécessaire.\n\
- \"icon\" : un mot parmi bolt, doc, globe, mail, chart, check, folder, spark, code, bell\n\
- \"explain\" : une ou deux phrases simples, en {lang}, qui résument ce qui va se passer et quand. \
N'y écris jamais les valeurs techniques read, edit ou full : dis « lecture seule », « modification des fichiers » ou « accès complet », et justifie l'accès complet s'il est nécessaire."
    );
    let sys = "Tu configures des automatisations pour un logiciel de gestion de projets. Tu ne fais rien d'autre que répondre par le JSON demandé.";
    let dir = data_dir().join("automations");
    let _ = std::fs::create_dir_all(&dir);
    let v = run_claude(st, &dir.to_string_lossy(), &prompt, vec!["--max-turns".into(), "2".into()], sys, &prov, Duration::minutes(3))?;
    let text = v["result"].as_str().unwrap_or("");
    let (i, j) = (text.find('{'), text.rfind('}'));
    match (i, j) {
        (Some(i), Some(j)) if j > i => serde_json::from_str::<Value>(&text[i..=j]).map_err(|_| "Réponse de l'IA illisible, réessaie ou remplis la fiche à la main.".to_string()),
        _ => Err(if v["is_error"].as_bool().unwrap_or(false) { format!("L'IA a renvoyé une erreur : {text}") } else { "Réponse de l'IA illisible, réessaie ou remplis la fiche à la main.".into() }),
    }
}
