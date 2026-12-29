//! Export / import / archivage / suppression de projets.
use crate::claude_data::sessions_dir_for;
use crate::mcp::previews_dir;
use crate::store::{Project, Settings};
use crate::util::*;
use serde_json::{json, Value};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;

const HEAVY: [&str; 9] = ["node_modules", "target", ".venv", "venv", "__pycache__", ".next", ".turbo", ".cache", ".gradle"];

fn add_dir(zw: &mut zip::ZipWriter<File>, src: &Path, prefix: &str, light: bool) -> Result<(), String> {
    if !src.is_dir() {
        return Ok(());
    }
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true);
    let walker = walkdir::WalkDir::new(src).follow_links(false).into_iter().filter_entry(|e| {
        !(light && e.depth() > 0 && e.file_type().is_dir() && HEAVY.contains(&e.file_name().to_string_lossy().as_ref()))
    });
    for e in walker.flatten() {
        let rel = match e.path().strip_prefix(src) { Ok(r) => r, Err(_) => continue };
        if rel.as_os_str().is_empty() {
            continue;
        }
        let name = format!("{prefix}/{}", rel.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/"));
        if e.file_type().is_dir() {
            zw.add_directory(name, opts).map_err(e2s)?;
        } else if e.file_type().is_file() {
            let Ok(mut f) = File::open(e.path()) else { continue };
            zw.start_file(name, opts).map_err(e2s)?;
            std::io::copy(&mut f, zw).map_err(e2s)?;
        }
    }
    Ok(())
}

pub fn export(projects: &[Project], dest: &str, light: bool) -> Result<String, String> {
    let f = File::create(dest).map_err(e2s)?;
    let mut zw = zip::ZipWriter::new(f);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut items = vec![];
    for (i, p) in projects.iter().enumerate() {
        let pre = format!("p{i}");
        add_dir(&mut zw, Path::new(&p.path), &format!("{pre}/files"), light)?;
        let sessions = sessions_dir_for(&p.path);
        if let Some(sd) = &sessions {
            add_dir(&mut zw, sd, &format!("{pre}/sessions"), false)?;
        }
        let mut has_note = false;
        if let Some(n) = &p.note_path {
            if let Ok(txt) = std::fs::read(n) {
                zw.start_file(format!("{pre}/note.md"), opts).map_err(e2s)?;
                zw.write_all(&txt).map_err(e2s)?;
                has_note = true;
            }
        }
        add_dir(&mut zw, &previews_dir(&p.id), &format!("{pre}/previews"), false)?;
        items.push(json!({"prefix": pre, "project": p, "has_note": has_note, "has_sessions": sessions.is_some()}));
    }
    let manifest = json!({"format": "balise-export", "version": 1, "exported": now_iso(), "light": light, "projects": items});
    zw.start_file("manifest.json", opts).map_err(e2s)?;
    zw.write_all(serde_json::to_string_pretty(&manifest).map_err(e2s)?.as_bytes()).map_err(e2s)?;
    zw.finish().map_err(e2s)?;
    Ok(dest.to_string())
}

fn json_escaped(p: &str) -> String {
    let s = serde_json::to_string(p).unwrap_or_default();
    s[1..s.len() - 1].to_string()
}

/// Importe un export. `restore` = (id, chemin exact) pour restaurer un projet archivé.
pub fn import(zip_path: &str, dest_parent: &str, settings: &Settings, restore: Option<(String, String)>, used_notes: &[String]) -> Result<Vec<Project>, String> {
    let mut za = zip::ZipArchive::new(File::open(zip_path).map_err(e2s)?).map_err(e2s)?;
    check_zip_limits(&mut za)?;
    let manifest: Value = {
        let mut f = za.by_name("manifest.json").map_err(|_| "Ce fichier n'est pas un export Balise.".to_string())?;
        let mut s = String::new();
        f.read_to_string(&mut s).map_err(e2s)?;
        serde_json::from_str(&s).map_err(e2s)?
    };
    let items = manifest["projects"].as_array().cloned().unwrap_or_default();
    let mut out = vec![];
    for it in items {
        let pre = it["prefix"].as_str().unwrap_or("p0").to_string();
        let mut p: Project = serde_json::from_value(it["project"].clone()).map_err(e2s)?;
        let old_path = p.path.clone();
        let old_id = p.id.clone();
        let dest = match &restore {
            Some((_, exact)) => {
                let d = PathBuf::from(exact);
                if d.exists() && std::fs::read_dir(&d).map(|mut r| r.next().is_some()).unwrap_or(false) {
                    crate::fsops::unique_path(d)
                } else {
                    d
                }
            }
            None => {
                // Export fait sur un autre système : « C:\… » n'est pas découpé par macOS ni Linux.
                crate::fsops::unique_path(Path::new(dest_parent).join(crate::backup::base_name(&old_path)))
            }
        };
        let new_path = dest.to_string_lossy().to_string();
        p.id = match &restore { Some((id, _)) => id.clone(), None => uuid::Uuid::new_v4().to_string() };
        p.path = new_path.clone();
        let sess_dir = claude_projects_dir().join(encode_path(&new_path));
        let prev_dir = previews_dir(&p.id);
        let (old_e, new_e) = (json_escaped(&old_path), json_escaped(&new_path));
        let mut note_txt: Option<Vec<u8>> = None;

        for i in 0..za.len() {
            let mut f = za.by_index(i).map_err(e2s)?;
            let Some(name) = f.enclosed_name() else { continue };
            let name = name.to_string_lossy().replace('\\', "/");
            let Some(rest) = name.strip_prefix(&format!("{pre}/")) else { continue };
            let (target, is_session) = if let Some(r) = rest.strip_prefix("files/") {
                (dest.join(r), false)
            } else if let Some(r) = rest.strip_prefix("sessions/") {
                (sess_dir.join(r), true)
            } else if let Some(r) = rest.strip_prefix("previews/") {
                (prev_dir.join(r), false)
            } else if rest == "note.md" {
                let mut b = vec![];
                f.read_to_end(&mut b).map_err(e2s)?;
                note_txt = Some(b);
                continue;
            } else {
                continue;
            };
            if f.is_dir() {
                std::fs::create_dir_all(&target).map_err(e2s)?;
                continue;
            }
            if let Some(par) = target.parent() {
                std::fs::create_dir_all(par).map_err(e2s)?;
            }
            if is_session && target.extension().map(|e| e == "jsonl").unwrap_or(false) && old_e != new_e {
                let mut s = String::new();
                if f.read_to_string(&mut s).is_ok() {
                    std::fs::write(&target, s.replace(&old_e, &new_e)).map_err(e2s)?;
                    continue;
                }
            }
            let mut w = File::create(&target).map_err(e2s)?;
            std::io::copy(&mut f, &mut w).map_err(e2s)?;
        }
        std::fs::create_dir_all(&dest).map_err(e2s)?;
        // Aperçus : corriger project_id et chemins des images copiées.
        if old_id != p.id {
            let old_prev = previews_dir(&old_id).to_string_lossy().to_string();
            if let Ok(rd) = std::fs::read_dir(&prev_dir) {
                for e in rd.flatten() {
                    if e.path().extension().map(|x| x == "json").unwrap_or(false) {
                        if let Ok(s) = std::fs::read_to_string(e.path()) {
                            let s = s.replace(&json_escaped(&old_prev), &json_escaped(&prev_dir.to_string_lossy())).replace(&format!("\"project_id\":\"{old_id}\""), &format!("\"project_id\":\"{}\"", p.id));
                            let _ = std::fs::write(e.path(), s);
                        }
                    }
                }
            }
            let _ = std::fs::remove_dir(previews_dir(&old_id));
        }
        // Fiche Obsidian.
        if let Some(txt) = note_txt {
            // Une fiche déjà liée à un autre projet n'est jamais partagée : on en crée une copie.
            let shared = |n: &String| restore.is_none() && used_notes.iter().any(|u| norm(Path::new(u)) == norm(Path::new(n)));
            let existing = p.note_path.clone().filter(|n| Path::new(n).exists() && !shared(n));
            if existing.is_none() && !settings.vault_path.is_empty() {
                let d = Path::new(&settings.vault_path).join(&settings.vault_projects_dir).join(slugify(&p.name));
                let f = crate::fsops::unique_path(d.join("README.md"));
                let _ = std::fs::create_dir_all(&d);
                if std::fs::write(&f, txt).is_ok() {
                    p.note_path = Some(f.to_string_lossy().into());
                }
            } else if existing.is_none() {
                let f = dest.join("FICHE-PROJET.md");
                if std::fs::write(&f, txt).is_ok() {
                    p.note_path = Some(f.to_string_lossy().into());
                }
            }
        }
        if p.status == "archivé" {
            p.status = "en cours".into();
        }
        p.archive_zip = None;
        out.push(p);
    }
    Ok(out)
}

pub fn trash_path(path: &Path, vault: &str) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    guard_delete(path, vault)?;
    trash::delete(path).map_err(|e| format!("Corbeille : {e}"))
}

/// Ce qui sera supprimé pour un niveau donné (affiché avant confirmation).
pub fn delete_plan(p: &Project, level: &str, keep_note: bool) -> Vec<String> {
    let mut v = vec![];
    if level == "claude" || level == "all" {
        if let Some(s) = sessions_dir_for(&p.path) {
            v.push(format!("Sessions Claude : {}", s.display()));
        }
        if let Some(n) = &p.note_path {
            if keep_note {
                v.push(format!("(Fiche Obsidian conservée : partagée avec un autre projet)"));
            } else {
                v.push(format!("Fiche Obsidian : {n}"));
            }
        }
        v.push(format!("Aperçus : {}", previews_dir(&p.id).display()));
    }
    if level == "all" {
        v.push(format!("Dossier du projet : {}", p.path));
    }
    v
}

pub fn delete(p: &Project, level: &str, settings: &Settings, keep_note: bool) -> Result<(), String> {
    let vault = settings.vault_path.as_str();
    if level == "all" {
        trash_path(Path::new(&p.path), vault)?;
    }
    if level == "claude" || level == "all" {
        if let Some(s) = sessions_dir_for(&p.path) {
            trash_path(&s, vault)?;
        }
        if let Some(n) = p.note_path.as_ref().filter(|_| !keep_note) {
            let np = Path::new(n);
            // Seule une vraie fiche Markdown part à la corbeille, jamais un fichier sensible désigné par erreur.
            let is_md = np.extension().map(|e| e.to_string_lossy().eq_ignore_ascii_case("md")).unwrap_or(false);
            if np.exists() && is_md && guard_delete(np, vault).is_ok() {
                trash::delete(np).map_err(|e| format!("Corbeille : {e}"))?;
                if let Some(par) = np.parent() {
                    let empty = std::fs::read_dir(par).map(|mut r| r.next().is_none()).unwrap_or(false);
                    let in_vault = !vault.is_empty() && is_under(par, Path::new(vault));
                    if empty && in_vault {
                        let _ = std::fs::remove_dir(par);
                    }
                }
            }
        }
        let _ = std::fs::remove_dir_all(previews_dir(&p.id));
    }
    Ok(())
}

pub fn archive(p: &Project, settings: &Settings) -> Result<String, String> {
    guard_delete(Path::new(&p.path), &settings.vault_path)?;
    std::fs::create_dir_all(&settings.archive_dir).map_err(e2s)?;
    let dest = crate::fsops::unique_path(Path::new(&settings.archive_dir).join(format!("{}-{}.zip", slugify(&p.name), chrono::Local::now().format("%Y-%m-%d"))));
    let dest_s = dest.to_string_lossy().to_string();
    export(std::slice::from_ref(p), &dest_s, true)?;
    // Vérification de l'archive avant de supprimer quoi que ce soit.
    zip::ZipArchive::new(File::open(&dest).map_err(e2s)?).map_err(|e| format!("Archive invalide, rien n'a été supprimé : {e}"))?;
    trash_path(Path::new(&p.path), &settings.vault_path)?;
    if let Some(s) = sessions_dir_for(&p.path) {
        let _ = trash_path(&s, &settings.vault_path);
    }
    Ok(dest_s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nom_du_dossier_venu_d_un_autre_systeme() {
        for p in ["C:\\Users\\moi\\Mon projet", "C:\\Users\\moi\\Mon projet\\", "/Users/moi/Mon projet", "/home/moi/Mon projet/"] {
            assert_eq!(crate::backup::base_name(p), "Mon projet", "{p}");
        }
    }

    // Parcours du dossier (walkdir) : sous-dossiers inclus, dossiers lourds écartés en export léger.
    #[test]
    fn export_parcourt_les_sous_dossiers() {
        let root = std::env::temp_dir().join(format!("balise-test-zip-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for d in ["src/a/b", "node_modules/pkg", "vide"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
        }
        std::fs::write(root.join("README.md"), "racine").unwrap();
        std::fs::write(root.join("src/a/b/profond.txt"), "profond").unwrap();
        std::fs::write(root.join("node_modules/pkg/index.js"), "lourd").unwrap();
        let names = |light: bool| {
            let zip = root.with_extension(if light { "light.zip" } else { "full.zip" });
            let f = File::create(&zip).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            add_dir(&mut zw, &root, "p0/files", light).unwrap();
            zw.finish().unwrap();
            let mut ar = zip::ZipArchive::new(File::open(&zip).unwrap()).unwrap();
            let mut v: Vec<String> = (0..ar.len()).map(|i| ar.by_index(i).unwrap().name().unwrap().to_string()).collect();
            let mut txt = String::new();
            ar.by_name("p0/files/src/a/b/profond.txt").unwrap().read_to_string(&mut txt).unwrap();
            assert_eq!(txt, "profond");
            let _ = std::fs::remove_file(&zip);
            v.sort();
            v
        };
        let full = names(false);
        assert!(full.contains(&"p0/files/README.md".to_string()));
        assert!(full.contains(&"p0/files/node_modules/pkg/index.js".to_string()));
        assert!(full.iter().any(|n| n.trim_end_matches('/') == "p0/files/vide"));
        let light = names(true);
        assert!(light.contains(&"p0/files/src/a/b/profond.txt".to_string()));
        assert!(!light.iter().any(|n| n.contains("node_modules")));
        let _ = std::fs::remove_dir_all(&root);
    }
}
