//! Sauvegarde complète en .zip (projets, notes Obsidian, organisation, conversations) et restauration,
//! y compris sur un autre ordinateur ou un autre système (Windows ↔ macOS ↔ Linux).
use crate::claude_data::sessions_dir_for;
use crate::mcp::previews_dir;
use crate::store::{Project, Store};
use crate::util::*;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;

const HEAVY: [&str; 9] = ["node_modules", "target", ".venv", "venv", "__pycache__", ".next", ".turbo", ".cache", ".gradle"];
const VAULT_SKIP: [&str; 3] = [".git", ".trash", "node_modules"];

#[derive(serde::Deserialize, Clone, Copy)]
pub struct Options {
    /// Fichiers des projets.
    pub files: bool,
    /// Sans les dossiers lourds régénérables (node_modules, target…).
    pub light: bool,
    /// Tout le coffre Obsidian.
    pub vault: bool,
    /// Historique des conversations IA.
    pub sessions: bool,
}

struct Zw {
    zw: zip::ZipWriter<File>,
    opts: SimpleFileOptions,
    files: u64,
    bytes: u64,
}

impl Zw {
    /// Ajoute un dossier. `skip_dirs` : dossiers à ne pas parcourir (chemins normalisés), `skip_names` : noms ignorés.
    fn dir(&mut self, src: &Path, prefix: &str, skip_names: &[&str], skip_dirs: &HashSet<String>) -> Result<(), String> {
        if !src.is_dir() {
            return Ok(());
        }
        let walker = walkdir::WalkDir::new(src).follow_links(false).into_iter().filter_entry(|e| {
            e.depth() == 0
                || !(e.file_type().is_dir() && (skip_names.contains(&e.file_name().to_string_lossy().as_ref()) || skip_dirs.contains(&norm(e.path()))))
        });
        for e in walker.flatten() {
            let Ok(rel) = e.path().strip_prefix(src) else { continue };
            if rel.as_os_str().is_empty() {
                continue;
            }
            let name = format!("{prefix}/{}", rel.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/"));
            if e.file_type().is_dir() {
                self.zw.add_directory(name, self.opts).map_err(e2s)?;
            } else if e.file_type().is_file() {
                if skip_dirs.contains(&norm(e.path())) {
                    continue;
                }
                let Ok(mut f) = File::open(e.path()) else { continue };
                self.zw.start_file(name, self.opts).map_err(e2s)?;
                self.bytes += std::io::copy(&mut f, &mut self.zw).map_err(e2s)?;
                self.files += 1;
            }
        }
        Ok(())
    }
    fn bytes_entry(&mut self, name: &str, data: &[u8]) -> Result<(), String> {
        self.zw.start_file(name, self.opts).map_err(e2s)?;
        self.zw.write_all(data).map_err(e2s)?;
        self.files += 1;
        self.bytes += data.len() as u64;
        Ok(())
    }
}

/// Chemin relatif d'une note à l'intérieur du coffre (séparateurs « / »), si elle y est.
fn vault_rel(vault: &str, note: &str) -> Option<String> {
    if vault.is_empty() {
        return None;
    }
    let n = Path::new(note);
    if !is_under(n, Path::new(vault)) {
        return None;
    }
    // Chemin relatif construit élément par élément (un « \\ » est un caractère valide dans un nom sous Unix).
    let base_len = Path::new(vault).components().count();
    Some(n.components().skip(base_len).map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/"))
}

/// Dernier élément d'un chemin, quel que soit le système qui l'a écrit.
pub fn base_name(p: &str) -> String {
    p.trim_end_matches(['\\', '/']).rsplit(['\\', '/']).next().unwrap_or("projet").to_string()
}

fn json_escaped(p: &str) -> String {
    let s = serde_json::to_string(p).unwrap_or_default();
    s[1..s.len() - 1].to_string()
}

pub fn export_all(store: &Store, dest: &str, o: Options, progress: impl Fn(usize, usize, &str)) -> Result<Value, String> {
    let s = &store.settings;
    let dest_norm = norm(Path::new(dest));
    let mut w = Zw {
        zw: zip::ZipWriter::new(File::create(dest).map_err(e2s)?),
        opts: SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true),
        files: 0,
        bytes: 0,
    };
    // Un sous-projet rangé dans le dossier de son parent n'est copié qu'une fois.
    let all_paths: HashSet<String> = store.projects.iter().map(|p| norm(Path::new(&p.path))).collect();
    let vault_ok = o.vault && !s.vault_path.is_empty() && Path::new(&s.vault_path).is_dir();
    let total = store.projects.len() + vault_ok as usize;
    let mut items = vec![];
    for (i, p) in store.projects.iter().enumerate() {
        progress(i, total, &p.name);
        let pre = format!("p{i}");
        let mut has_files = false;
        if o.files && p.status != "archivé" && Path::new(&p.path).is_dir() {
            let mut skip: HashSet<String> = all_paths.iter().filter(|x| **x != norm(Path::new(&p.path))).cloned().collect();
            skip.insert(dest_norm.clone());
            skip.insert(norm(&data_dir()));
            if !s.vault_path.is_empty() {
                skip.insert(norm(Path::new(&s.vault_path)));
            }
            w.dir(Path::new(&p.path), &format!("{pre}/files"), if o.light { &HEAVY } else { &[] }, &skip)?;
            has_files = true;
        }
        let mut has_sessions = false;
        if o.sessions {
            if let Some(sd) = sessions_dir_for(&p.path) {
                w.dir(&sd, &format!("{pre}/sessions"), &[], &HashSet::new())?;
                has_sessions = true;
            }
        }
        w.dir(&previews_dir(&p.id), &format!("{pre}/previews"), &[], &HashSet::new())?;
        // Fiche : relative au coffre si le coffre est sauvegardé, sinon copiée à part.
        let mut note = json!(null);
        if let Some(n) = &p.note_path {
            match vault_rel(&s.vault_path, n).filter(|_| vault_ok) {
                Some(rel) => note = json!({"vault_rel": rel}),
                None => {
                    if let Ok(b) = std::fs::read(n) {
                        w.bytes_entry(&format!("{pre}/note.md"), &b)?;
                        note = json!({"file": "note.md"});
                    }
                }
            }
        }
        // Projet archivé : son archive .zip voyage avec.
        let mut archive = json!(null);
        if let Some(z) = p.archive_zip.as_ref().filter(|z| Path::new(z).is_file() && norm(Path::new(z)) != dest_norm) {
            let mut f = File::open(z).map_err(e2s)?;
            let mut b = vec![];
            f.read_to_end(&mut b).map_err(e2s)?;
            let name = format!("{pre}/archive/{}", base_name(z));
            w.bytes_entry(&name, &b)?;
            archive = json!(base_name(z));
        }
        items.push(json!({"id": p.id, "name": p.name, "path": p.path, "prefix": pre, "files": has_files, "sessions": has_sessions, "note": note, "archive": archive}));
    }
    if vault_ok {
        progress(store.projects.len(), total, "Notes Obsidian");
        let mut skip = HashSet::new();
        skip.insert(dest_norm.clone());
        w.dir(Path::new(&s.vault_path), "vault", &VAULT_SKIP, &skip)?;
    }
    let data = serde_json::to_vec_pretty(store).map_err(e2s)?;
    w.bytes_entry("balise/data.json", &data)?;
    let manifest = json!({
        "format": "balise-backup", "version": 1, "exported": now_iso(), "app_version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS, "home": home(), "data_dir": data_dir(),
        "vault_path": if vault_ok { s.vault_path.clone() } else { String::new() }, "vault_name": base_name(&s.vault_path),
        "options": {"files": o.files, "light": o.light, "vault": vault_ok, "sessions": o.sessions},
        "projects": items,
    });
    w.bytes_entry("manifest.json", serde_json::to_string_pretty(&manifest).map_err(e2s)?.as_bytes())?;
    let (files, bytes) = (w.files, w.bytes);
    w.zw.finish().map_err(e2s)?;
    progress(total, total, "");
    Ok(json!({"path": dest, "projects": store.projects.len(), "files": files, "bytes": bytes, "vault": vault_ok}))
}

/// Lit le résumé d'une sauvegarde sans rien restaurer.
pub fn inspect(zip_path: &str) -> Result<Value, String> {
    let mut za = zip::ZipArchive::new(File::open(zip_path).map_err(e2s)?).map_err(|_| "Ce fichier n'est pas une archive .zip valide.".to_string())?;
    let mut s = String::new();
    za.by_name("manifest.json").map_err(|_| "Ce fichier n'est pas une sauvegarde Balise.".to_string())?.read_to_string(&mut s).map_err(e2s)?;
    let m: Value = serde_json::from_str(&s).map_err(e2s)?;
    if m["format"] != "balise-backup" {
        return Err(if m["format"] == "balise-export" {
            "C'est l'export d'un ou plusieurs projets : utilise « Importer des projets » dans le menu + des projets.".into()
        } else {
            "Ce fichier n'est pas une sauvegarde Balise.".into()
        });
    }
    Ok(m)
}

/// Restaure une sauvegarde. Ne remplace jamais un fichier existant ni un projet déjà présent.
pub fn restore(store: &mut Store, zip_path: &str, dest_parent: &str, original_places: bool) -> Result<Value, String> {
    let m = inspect(zip_path)?;
    let mut za = zip::ZipArchive::new(File::open(zip_path).map_err(e2s)?).map_err(e2s)?;
    check_zip_limits(&mut za)?;
    let old: Store = {
        let mut s = String::new();
        za.by_name("balise/data.json").map_err(|_| "Sauvegarde incomplète (données manquantes).".to_string())?.read_to_string(&mut s).map_err(e2s)?;
        serde_json::from_str(&s).map_err(e2s)?
    };
    let dest_parent = PathBuf::from(dest_parent);
    // Coffre Obsidian : celui déjà configuré, sinon un nouveau dans le dossier choisi.
    let had_vault = m["options"]["vault"].as_bool().unwrap_or(false);
    let mut vault = store.settings.vault_path.clone();
    if had_vault && (vault.is_empty() || !Path::new(&vault).is_dir()) {
        let name = m["vault_name"].as_str().filter(|x| !x.is_empty()).unwrap_or("Obsidian").to_string();
        vault = crate::fsops::unique_path(dest_parent.join(name)).to_string_lossy().into();
        store.settings.vault_path = vault.clone();
        if !old.settings.vault_projects_dir.is_empty() {
            store.settings.vault_projects_dir = old.settings.vault_projects_dir.clone();
        }
    }
    struct Plan { target: PathBuf, files: bool, sess: PathBuf, prev: PathBuf, old_e: String, new_e: String, note: Option<Vec<u8>> }
    let mut plans: HashMap<String, Plan> = HashMap::new();
    let (mut restored, mut present, mut relinked) = (vec![], 0, 0);
    let mut new_projects: Vec<Project> = vec![];
    let old_vault = m["vault_path"].as_str().unwrap_or("").to_string();
    for it in m["projects"].as_array().cloned().unwrap_or_default() {
        let id = it["id"].as_str().unwrap_or("").to_string();
        // Identifiant utilisé dans des noms de dossiers et des commandes : format strict obligatoire.
        if !safe_id(&id) {
            continue;
        }
        let Some(mut p) = old.projects.iter().find(|x| x.id == id).cloned() else { continue };
        if store.projects.iter().any(|x| x.id == id) {
            present += 1;
            continue;
        }
        let orig = p.path.clone();
        let mut extract_files = it["files"].as_bool().unwrap_or(false);
        let target = if original_places && Path::new(&orig).is_absolute() {
            let d = PathBuf::from(&orig);
            if d.is_dir() && std::fs::read_dir(&d).map(|mut r| r.next().is_some()).unwrap_or(false) {
                // Le dossier existe encore ici : on le rattache tel quel.
                extract_files = false;
                relinked += 1;
                d
            } else {
                d
            }
        } else {
            crate::fsops::unique_path(dest_parent.join(base_name(&orig)))
        };
        let new_path = target.to_string_lossy().to_string();
        p.path = new_path.clone();
        // Fiche Obsidian.
        let note = &it["note"];
        if let Some(rel) = note["vault_rel"].as_str().filter(|r| safe_rel(r) && r.to_lowercase().ends_with(".md")) {
            p.note_path = Some(Path::new(&vault).join(rel.replace('/', std::path::MAIN_SEPARATOR_STR)).to_string_lossy().into());
        } else if note["file"].is_null() {
            if p.note_path.as_ref().map(|n| !Path::new(n).is_file()).unwrap_or(false) {
                p.note_path = None;
            }
        }
        if let Some(a) = it["archive"].as_str() {
            let dir = PathBuf::from(&store.settings.archive_dir);
            p.archive_zip = Some(crate::fsops::unique_path(dir.join(a)).to_string_lossy().into());
        }
        plans.insert(it["prefix"].as_str().unwrap_or("").to_string(), Plan {
            target: target.clone(),
            files: extract_files,
            sess: claude_projects_dir().join(encode_path(&new_path)),
            prev: previews_dir(&p.id),
            old_e: json_escaped(&orig),
            new_e: json_escaped(&new_path),
            note: None,
        });
        restored.push(p.name.clone());
        new_projects.push(p);
    }
    let old_data = json_escaped(m["data_dir"].as_str().unwrap_or(""));
    let new_data = json_escaped(&data_dir().to_string_lossy());
    let (mut vault_new, mut vault_kept, mut files_new) = (0u64, 0u64, 0u64);
    for i in 0..za.len() {
        let mut f = za.by_index(i).map_err(e2s)?;
        let Some(name) = f.enclosed_name() else { continue };
        let name = name.to_string_lossy().replace('\\', "/");
        let (target, rewrite): (PathBuf, Option<(String, String)>) = if let Some(r) = name.strip_prefix("vault/") {
            if !had_vault || vault.is_empty() {
                continue;
            }
            (Path::new(&vault).join(r), None)
        } else if let Some((pre, rest)) = name.split_once('/') {
            let Some(pl) = plans.get_mut(pre) else { continue };
            if let Some(r) = rest.strip_prefix("files/") {
                if !pl.files {
                    continue;
                }
                (pl.target.join(r), None)
            } else if let Some(r) = rest.strip_prefix("sessions/") {
                (pl.sess.join(r), Some((pl.old_e.clone(), pl.new_e.clone())))
            } else if let Some(r) = rest.strip_prefix("previews/") {
                (pl.prev.join(r), Some((old_data.clone(), new_data.clone())))
            } else if let Some(r) = rest.strip_prefix("archive/") {
                (PathBuf::from(&store.settings.archive_dir).join(r), None)
            } else if rest == "note.md" {
                let mut b = vec![];
                f.read_to_end(&mut b).map_err(e2s)?;
                pl.note = Some(b);
                continue;
            } else {
                continue;
            }
        } else {
            continue;
        };
        let is_vault = name.starts_with("vault/");
        if f.is_dir() {
            std::fs::create_dir_all(&target).map_err(e2s)?;
            continue;
        }
        if target.exists() {
            if is_vault { vault_kept += 1; }
            continue;
        }
        if let Some(par) = target.parent() {
            std::fs::create_dir_all(par).map_err(e2s)?;
        }
        let text_like = target.extension().map(|e| e == "jsonl" || e == "json").unwrap_or(false);
        match rewrite.filter(|(o, n)| text_like && !o.is_empty() && o != n) {
            Some((o, n)) => {
                let mut s = String::new();
                if f.read_to_string(&mut s).is_ok() {
                    std::fs::write(&target, s.replace(&o, &n)).map_err(e2s)?;
                }
            }
            None => {
                let mut w = File::create(&target).map_err(e2s)?;
                std::io::copy(&mut f, &mut w).map_err(e2s)?;
            }
        }
        if is_vault { vault_new += 1 } else { files_new += 1 }
    }
    // Dossiers des projets (même vides) et fiches copiées à part.
    for (p, pl) in new_projects.iter_mut().zip(plans_in_order(&m, &plans)) {
        let _ = std::fs::create_dir_all(&pl.target);
        if let Some(txt) = &pl.note {
            let f = if !store.settings.vault_path.is_empty() {
                let d = Path::new(&store.settings.vault_path).join(&store.settings.vault_projects_dir).join(slugify(&p.name));
                let _ = std::fs::create_dir_all(&d);
                crate::fsops::unique_path(d.join("README.md"))
            } else {
                crate::fsops::unique_path(pl.target.join("FICHE-PROJET.md"))
            };
            if std::fs::write(&f, txt).is_ok() {
                p.note_path = Some(f.to_string_lossy().into());
            }
        }
    }
    let _ = old_vault;
    // Organisation : espaces, tâches, agents, automatisations (en pause : à réactiver sur ce poste).
    let ids: HashSet<String> = store.projects.iter().map(|p| p.id.clone()).chain(new_projects.iter().map(|p| p.id.clone())).collect();
    let mut n_auto = 0;
    for sp in &old.spaces {
        if safe_id(&sp.id) && !store.spaces.iter().any(|x| x.id == sp.id) {
            store.spaces.push(sp.clone());
        }
    }
    for t in &old.tasks {
        if safe_id(&t.id) && ids.contains(&t.project_id) && !store.tasks.iter().any(|x| x.id == t.id) {
            store.tasks.push(t.clone());
        }
    }
    for a in &old.agents {
        if safe_id(&a.id) && !store.agents.iter().any(|x| x.id == a.id) {
            // Un agent venu d'une archive repart en mode prudent (demande avant d'agir).
            let mut a = a.clone();
            a.permission_mode = "default".into();
            store.agents.push(a);
        }
    }
    for a in &old.automations {
        if safe_id(&a.id) && !store.automations.iter().any(|x| x.id == a.id) {
            let mut a = a.clone();
            a.enabled = false;
            // Accès ramené à la lecture seule : à relever volontairement après vérification.
            a.access = "read".into();
            store.automations.push(a);
            n_auto += 1;
        }
    }
    store.projects.extend(new_projects);
    store.save()?;
    Ok(json!({"restored": restored, "present": present, "relinked": relinked, "files": files_new,
              "vault_new": vault_new, "vault_kept": vault_kept, "vault_path": if had_vault { vault } else { String::new() }, "automations": n_auto}))
}

/// Les plans dans l'ordre des projets restaurés (même ordre que le manifeste, projets déjà présents exclus).
fn plans_in_order<'a, T>(m: &Value, plans: &'a HashMap<String, T>) -> Vec<&'a T> {
    m["projects"].as_array().map(|a| a.iter().filter_map(|it| plans.get(it["prefix"].as_str().unwrap_or(""))).collect()).unwrap_or_default()
}
