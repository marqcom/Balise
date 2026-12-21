//! Sessions IA en vue « chat » : Claude Code officiel lancé en mode sans terminal
//! (`-p --input-format stream-json --output-format stream-json`).
//! Chaque ligne JSON émise par Claude Code est relayée telle quelle à l'interface (événement `chat-ev`),
//! qui affiche bulles, outils et demandes de permission. Les messages de l'utilisateur et les réponses
//! aux demandes de permission repartent sur l'entrée standard, une ligne JSON chacun.
//! Balise ne voit ni ne manipule aucun identifiant : c'est le `claude` de l'utilisateur, connecté par lui.

use crate::util::{cmd_safe_args, e2s, quiet_cmd, resolve_program};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

/// Options ajoutées à toute session chat. `--allow-dangerously-skip-permissions` ne retire aucune
/// demande par lui-même : il permet seulement à l'utilisateur de choisir « Tout autoriser » en cours de session
/// (sans lui, Claude Code refuse ce mode).
pub const CHAT_ARGS: [&str; 10] = [
    "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--permission-prompt-tool", "stdio", "--allow-dangerously-skip-permissions",
];

struct Proc {
    stdin: Arc<Mutex<ChildStdin>>,
    child: Arc<Mutex<Child>>,
}

/// État d'un fichier avant que l'IA ne le touche, pour « Annuler les changements de cette réponse ».
enum Before {
    Absent,
    Content(Vec<u8>),
    TooBig,
}

/// Copies prises avant chaque modification de fichier par l'IA, groupées par message de l'utilisateur.
#[derive(Default)]
struct Snaps {
    turn: u32,
    by_turn: BTreeMap<u32, Vec<(PathBuf, Before)>>,
}

/// Outils d'édition dont on sauvegarde la cible avant exécution.
const EDIT_TOOLS: [&str; 4] = ["Write", "Edit", "MultiEdit", "NotebookEdit"];
const SNAP_MAX: u64 = 5 * 1024 * 1024;
const SNAP_TURNS: usize = 30;

impl Snaps {
    /// Appelé quand Claude Code annonce un appel d'outil, avant qu'il ne l'exécute.
    fn capture(&mut self, ev: &Value, cwd: &Path) {
        if ev.get("type").and_then(|x| x.as_str()) != Some("assistant") {
            return;
        }
        let Some(blocks) = ev.pointer("/message/content").and_then(|x| x.as_array()) else { return };
        for b in blocks {
            if b.get("type").and_then(|x| x.as_str()) != Some("tool_use") {
                continue;
            }
            if !EDIT_TOOLS.contains(&b.get("name").and_then(|x| x.as_str()).unwrap_or("")) {
                continue;
            }
            let input = b.get("input").cloned().unwrap_or(Value::Null);
            let Some(p) = input.get("file_path").or_else(|| input.get("notebook_path")).and_then(|x| x.as_str()) else { continue };
            let path = if Path::new(p).is_absolute() { PathBuf::from(p) } else { cwd.join(p) };
            let list = self.by_turn.entry(self.turn).or_default();
            if list.iter().any(|(q, _)| q == &path) {
                continue; // déjà sauvegardé pour ce message : on garde l'état d'origine
            }
            let before = match std::fs::metadata(&path) {
                Err(_) => Before::Absent,
                Ok(m) if !m.is_file() => continue,
                Ok(m) if m.len() > SNAP_MAX => Before::TooBig,
                Ok(_) => match std::fs::read(&path) {
                    Ok(b) => Before::Content(b),
                    Err(_) => Before::TooBig,
                },
            };
            list.push((path, before));
        }
        while self.by_turn.len() > SNAP_TURNS {
            let first = *self.by_turn.keys().next().unwrap();
            self.by_turn.remove(&first);
        }
    }
}

#[derive(Default)]
pub struct Chats {
    procs: Mutex<HashMap<String, Proc>>,
    snaps: Mutex<HashMap<String, Arc<Mutex<Snaps>>>>,
}

impl Chats {
    pub fn spawn(&self, app: AppHandle, program: &str, args: Vec<String>, cwd: &str, env: Vec<(String, String)>) -> Result<String, String> {
        let (prog, mut pre) = resolve_program(program);
        pre.extend(args);
        let pre = cmd_safe_args(&prog, pre);
        let mut cmd = quiet_cmd(&prog);
        cmd.args(&pre).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).env("BALISE", "1");
        if std::path::Path::new(cwd).is_dir() {
            cmd.current_dir(cwd);
        }
        for (k, v) in env {
            cmd.env(k, v);
        }
        let mut child = cmd.spawn().map_err(|e| format!("Impossible de lancer « {program} » : {e}"))?;
        let stdin = child.stdin.take().ok_or("stdin")?;
        let stdout = child.stdout.take().ok_or("stdout")?;
        let mut stderr = child.stderr.take().ok_or("stderr")?;
        let id = uuid::Uuid::new_v4().to_string();
        let child = Arc::new(Mutex::new(child));
        self.procs.lock().unwrap().insert(id.clone(), Proc { stdin: Arc::new(Mutex::new(stdin)), child: child.clone() });
        let snaps = Arc::new(Mutex::new(Snaps::default()));
        self.snaps.lock().unwrap().insert(id.clone(), snaps.clone());
        let base = PathBuf::from(cwd);

        // Erreurs (connexion absente, option inconnue…) : gardées pour l'affichage en fin de session.
        let err_buf = Arc::new(Mutex::new(String::new()));
        let eb = err_buf.clone();
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = stderr.read_to_string(&mut s);
            let tail: String = s.chars().rev().take(1500).collect::<Vec<_>>().into_iter().rev().collect();
            *eb.lock().unwrap() = tail;
        });

        let (app2, id2) = (app.clone(), id.clone());
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                let Ok(line) = line else { break };
                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                let ev = serde_json::from_str::<Value>(line).unwrap_or_else(|_| json!({"type": "raw", "text": line}));
                snaps.lock().unwrap().capture(&ev, &base);
                let _ = app2.emit("chat-ev", json!({"id": id2, "ev": ev}));
            }
            // Fin du flux : on attend la fin du processus pour connaître son code.
            let code = loop {
                match child.lock().unwrap().try_wait() {
                    Ok(Some(s)) => break s.code(),
                    Ok(None) => {}
                    Err(_) => break None,
                }
                std::thread::sleep(std::time::Duration::from_millis(100));
            };
            std::thread::sleep(std::time::Duration::from_millis(150));
            let err = err_buf.lock().unwrap().clone();
            let _ = app2.emit("chat-exit", json!({"id": id2, "code": code, "stderr": err}));
            if let Some(st) = tauri::Manager::try_state::<Arc<crate::AppState>>(&app2) {
                st.chats.procs.lock().unwrap().remove(&id2);
            }
        });
        Ok(id)
    }

    /// Écrit une ligne JSON sur l'entrée de Claude Code.
    pub fn send(&self, id: &str, msg: &Value) -> Result<(), String> {
        let stdin = self.procs.lock().unwrap().get(id).map(|p| p.stdin.clone()).ok_or("Session terminée")?;
        let mut w = stdin.lock().unwrap();
        let mut line = msg.to_string();
        line.push('\n');
        w.write_all(line.as_bytes()).map_err(e2s)?;
        w.flush().map_err(e2s)
    }

    /// Envoie un message de l'utilisateur ; renvoie son numéro (sert à « Annuler les changements »).
    pub fn user(&self, id: &str, msg: &Value) -> Result<u32, String> {
        let turn = {
            let map = self.snaps.lock().unwrap();
            let s = map.get(id).ok_or("Session terminée")?;
            let mut s = s.lock().unwrap();
            s.turn += 1;
            s.turn
        };
        self.send(id, msg)?;
        Ok(turn)
    }

    /// Remet les fichiers modifiés pendant la réponse `turn` dans leur état d'avant.
    /// Fonctionne aussi après la fin de la session, tant que l'onglet est ouvert.
    pub fn undo(&self, id: &str, turn: u32) -> Result<Value, String> {
        let s = self.snaps.lock().unwrap().get(id).cloned().ok_or("Rien à annuler")?;
        let list = s.lock().unwrap().by_turn.remove(&turn).ok_or("Rien à annuler pour cette réponse")?;
        let (mut restored, mut skipped) = (vec![], vec![]);
        for (path, before) in list {
            let shown = path.to_string_lossy().to_string();
            let ok = match before {
                Before::Absent => !path.exists() || std::fs::remove_file(&path).is_ok(),
                Before::Content(b) => std::fs::write(&path, b).is_ok(),
                Before::TooBig => false,
            };
            if ok { restored.push(shown) } else { skipped.push(shown) }
        }
        Ok(json!({"restored": restored, "skipped": skipped}))
    }

    pub fn kill(&self, id: &str) {
        self.snaps.lock().unwrap().remove(id);
        if let Some(p) = self.procs.lock().unwrap().remove(id) {
            let _ = p.child.lock().unwrap().kill();
        }
    }

    pub fn kill_all(&self) {
        self.snaps.lock().unwrap().clear();
        for (_, p) in self.procs.lock().unwrap().drain() {
            let _ = p.child.lock().unwrap().kill();
        }
    }
}

/// Message utilisateur au format attendu par Claude Code (texte, et images collées éventuelles).
pub fn user_message(text: &str, images: &[(String, String)]) -> Value {
    let content: Value = if images.is_empty() {
        json!(text)
    } else {
        let mut parts: Vec<Value> = images
            .iter()
            .map(|(media, data)| json!({"type": "image", "source": {"type": "base64", "media_type": media, "data": data}}))
            .collect();
        if !text.trim().is_empty() {
            parts.push(json!({"type": "text", "text": text}));
        }
        Value::Array(parts)
    };
    json!({"type": "user", "message": {"role": "user", "content": content}, "parent_tool_use_id": null, "session_id": ""})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_puis_annule() {
        let dir = std::env::temp_dir().join(format!("balise-snap-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let old = dir.join("prix.js");
        std::fs::write(&old, "avant").unwrap();
        let chats = Chats::default();
        let snaps = Arc::new(Mutex::new(Snaps::default()));
        chats.snaps.lock().unwrap().insert("s".into(), snaps.clone());
        snaps.lock().unwrap().turn = 1;
        let ev = |name: &str, path: &str| json!({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": name, "input": {"file_path": path}}]}});
        snaps.lock().unwrap().capture(&ev("Edit", "prix.js"), &dir);
        snaps.lock().unwrap().capture(&ev("Write", dir.join("nouveau.txt").to_str().unwrap()), &dir);
        snaps.lock().unwrap().capture(&ev("Read", "autre.txt"), &dir);
        // L'IA modifie, puis modifie encore : seul l'état d'origine compte.
        std::fs::write(&old, "après 1").unwrap();
        snaps.lock().unwrap().capture(&ev("Edit", "prix.js"), &dir);
        std::fs::write(&old, "après 2").unwrap();
        std::fs::write(dir.join("nouveau.txt"), "créé").unwrap();
        let r = chats.undo("s", 1).unwrap();
        assert_eq!(r["restored"].as_array().unwrap().len(), 2);
        assert_eq!(std::fs::read_to_string(&old).unwrap(), "avant");
        assert!(!dir.join("nouveau.txt").exists());
        assert!(chats.undo("s", 1).is_err());
        std::fs::remove_dir_all(&dir).ok();
    }
}
