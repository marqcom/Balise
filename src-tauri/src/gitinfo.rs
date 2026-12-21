use crate::util::*;
use serde::Serialize;

#[derive(Serialize, Default)]
pub struct GitInfo {
    pub is_repo: bool,
    pub branch: String,
    pub remote: String,
    pub ahead_behind: String,
    pub ahead: u32,
    pub behind: u32,
    pub upstream: bool,
    pub changes: Vec<(String, String)>,
    pub log: Vec<String>,
}

fn git(path: &str, args: &[&str]) -> Option<String> {
    // Dépôt potentiellement non fiable : aucun programme déclaré dans .git/config ne doit s'exécuter
    // (fsmonitor, diff externe, textconv).
    let o = quiet_cmd("git").args(["-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "-c", "diff.external=", "-c", "core.pager=cat"])
        .arg("-C").arg(path).args(args).env("GIT_TERMINAL_PROMPT", "0").output().ok()?;
    if !o.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&o.stdout).to_string())
}

pub fn info(path: &str) -> GitInfo {
    let mut g = GitInfo::default();
    if git(path, &["rev-parse", "--is-inside-work-tree"]).map(|s| s.trim() == "true") != Some(true) {
        return g;
    }
    g.is_repo = true;
    g.branch = git(path, &["branch", "--show-current"]).unwrap_or_default().trim().to_string();
    g.remote = git(path, &["remote", "get-url", "origin"]).unwrap_or_default().trim().to_string();
    if let Some(s) = git(path, &["rev-list", "--left-right", "--count", "@{u}...HEAD"]) {
        let p: Vec<&str> = s.split_whitespace().collect();
        if p.len() == 2 {
            g.ahead_behind = format!("↑{} ↓{}", p[1], p[0]);
            g.behind = p[0].parse().unwrap_or(0);
            g.ahead = p[1].parse().unwrap_or(0);
            g.upstream = true;
        }
    }
    if let Some(s) = git(path, &["-c", "core.quotepath=false", "status", "--porcelain"]) {
        for l in s.lines().take(300) {
            if l.len() > 3 {
                g.changes.push((l[..2].trim().to_string(), l[3..].to_string()));
            }
        }
    }
    if let Some(s) = git(path, &["log", "-12", "--pretty=format:%h · %ar · %s"]) {
        g.log = s.lines().map(|x| x.to_string()).collect();
    }
    g
}

pub fn diff(path: &str, file: &str) -> String {
    let d = git(path, &["-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "HEAD", "--", file]).unwrap_or_default();
    if d.trim().is_empty() {
        // Fichier non suivi : on montre son contenu.
        let full = std::path::Path::new(path).join(file);
        return std::fs::read_to_string(full).map(|c| c.lines().map(|l| format!("+{l}")).collect::<Vec<_>>().join("\n")).unwrap_or_default();
    }
    d
}

/// Commande git qui renvoie la sortie d'erreur en cas d'échec (pour l'afficher à l'utilisateur).
/// Les hooks du dépôt restent actifs : l'action est déclenchée par l'utilisateur dans son propre projet.
fn git_run(path: &str, args: &[&str]) -> Result<String, String> {
    let o = quiet_cmd("git").args(["-c", "core.fsmonitor=false", "-c", "core.pager=cat"])
        .arg("-C").arg(path).args(args).env("GIT_TERMINAL_PROMPT", "0").output().map_err(|e| e.to_string())?;
    let out = format!("{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr)).trim().to_string();
    if o.status.success() { Ok(out) } else { Err(if out.is_empty() { format!("git {}", args.join(" ")) } else { out }) }
}

/// Synchronisation en un clic : `commit` (tout enregistrer avec un message), `push` (envoyer), `pull` (récupérer).
/// Plusieurs actions peuvent s'enchaîner : ["commit", "push"].
pub fn sync(path: &str, actions: &[String], message: &str) -> Result<String, String> {
    let mut log = Vec::new();
    for a in actions {
        match a.as_str() {
            "commit" => {
                let msg = message.trim();
                if msg.is_empty() { return Err("message vide".into()); }
                git_run(path, &["add", "-A"])?;
                log.push(git_run(path, &["commit", "-m", msg])?);
            }
            "push" => {
                let up = git(path, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]).is_some();
                if up { log.push(git_run(path, &["push"])?); } else {
                    let br = git(path, &["branch", "--show-current"]).unwrap_or_default().trim().to_string();
                    if br.is_empty() { return Err("aucune branche active".into()); }
                    log.push(git_run(path, &["push", "-u", "origin", &br])?);
                }
            }
            "pull" => log.push(git_run(path, &["pull", "--ff-only"])?),
            _ => return Err(format!("action inconnue : {a}")),
        }
    }
    Ok(log.join("\n"))
}

/// Met à jour les références distantes en arrière-plan (pour savoir s'il y a des nouveautés à récupérer).
/// Jamais de fenêtre de connexion : si le dépôt demande une authentification, on abandonne en silence.
pub fn fetch(path: &str) -> bool {
    if git(path, &["remote", "get-url", "origin"]).is_none() { return false; }
    quiet_cmd("git").args(["-c", "core.fsmonitor=false", "-c", "credential.interactive=false"])
        .arg("-C").arg(path).args(["fetch", "--quiet", "--no-tags", "origin"])
        .env("GIT_TERMINAL_PROMPT", "0").env("GCM_INTERACTIVE", "never").env("GIT_ASKPASS", "").env("SSH_ASKPASS", "")
        .env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes -o ConnectTimeout=8")
        .output().map(|o| o.status.success()).unwrap_or(false)
}
