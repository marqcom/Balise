use crate::util::*;
use base64::Engine;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

struct Session {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<String, Session>>,
}

#[derive(Serialize, Clone)]
struct DataEvt {
    id: String,
    data: String,
}

#[derive(Serialize, Clone)]
struct ExitEvt {
    id: String,
    code: Option<u32>,
}

impl PtyManager {
    pub fn spawn(
        &self,
        app: AppHandle,
        program: &str,
        args: Vec<String>,
        cwd: &str,
        cols: u16,
        rows: u16,
        env: Vec<(String, String)>,
    ) -> Result<String, String> {
        let (prog, mut pre) = resolve_program(program);
        pre.extend(args);
        let pre = cmd_safe_args(&prog, pre);
        let pair = native_pty_system()
            .openpty(PtySize { rows: rows.max(5), cols: cols.max(20), pixel_width: 0, pixel_height: 0 })
            .map_err(e2s)?;
        let mut cmd = CommandBuilder::new(&prog);
        cmd.args(&pre);
        if std::path::Path::new(cwd).is_dir() {
            cmd.cwd(cwd);
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("BALISE", "1");
        for (k, v) in env {
            cmd.env(k, v);
        }
        let mut child = pair.slave.spawn_command(cmd).map_err(|e| format!("Impossible de lancer « {prog} » : {e}"))?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(e2s)?;
        let writer = pair.master.take_writer().map_err(e2s)?;
        let killer = child.clone_killer();
        let id = uuid::Uuid::new_v4().to_string();

        self.sessions.lock().unwrap().insert(id.clone(), Session { writer, master: pair.master, killer });

        let (app2, id2) = (app.clone(), id.clone());
        std::thread::spawn(move || {
            let mut buf = vec![0u8; 32 * 1024];
            let eng = base64::engine::general_purpose::STANDARD;
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let _ = app2.emit("pty-data", DataEvt { id: id2.clone(), data: eng.encode(&buf[..n]) });
                    }
                }
            }
        });
        let (app3, id3) = (app, id.clone());
        std::thread::spawn(move || {
            let code = child.wait().ok().map(|s| s.exit_code());
            use tauri::Manager;
            if let Some(st) = app3.try_state::<std::sync::Arc<crate::AppState>>() {
                st.ptys.sessions.lock().unwrap().remove(&id3);
            }
            let _ = app3.emit("pty-exit", ExitEvt { id: id3, code });
        });
        Ok(id)
    }

    pub fn write(&self, id: &str, data: &str) -> Result<(), String> {
        let mut m = self.sessions.lock().unwrap();
        let s = m.get_mut(id).ok_or("session terminée")?;
        s.writer.write_all(data.as_bytes()).map_err(e2s)?;
        s.writer.flush().map_err(e2s)
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let m = self.sessions.lock().unwrap();
        if let Some(s) = m.get(id) {
            s.master
                .resize(PtySize { rows: rows.max(5), cols: cols.max(20), pixel_width: 0, pixel_height: 0 })
                .map_err(e2s)?;
        }
        Ok(())
    }

    pub fn kill(&self, id: &str) {
        if let Some(mut s) = self.sessions.lock().unwrap().remove(id) {
            let _ = s.killer.kill();
        }
    }

    pub fn kill_all(&self) {
        for (_, mut s) in self.sessions.lock().unwrap().drain() {
            let _ = s.killer.kill();
        }
    }
}
