use crate::util::*;
use serde::Serialize;

#[derive(Serialize, Default)]
pub struct GitInfo {
    pub is_repo: bool,
    pub branch: String,
    pub remote: String,
    pub ahead_behind: String,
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
