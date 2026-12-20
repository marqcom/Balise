//! Organisation : espaces, tâches (tableau et planning) et boîte « À trier ».
use crate::store::{Space, Task};
use crate::util::*;
use crate::AppState;
use serde_json::{json, Value};
use std::path::Path;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};

pub const STATUSES: [&str; 4] = ["todo", "doing", "review", "done"];

pub fn status_label(s: &str) -> &'static str {
    match s {
        "doing" => "En cours",
        "review" => "À valider",
        "done" => "Terminé",
        _ => "À faire",
    }
}

fn state(app: &AppHandle) -> Arc<AppState> {
    app.state::<Arc<AppState>>().inner().clone()
}

/// Prévient l'interface qu'il faut relire les tâches (modifiées par l'IA ou ailleurs).
pub fn notify(app: &AppHandle, project_id: &str) {
    let _ = app.emit("tasks-changed", json!({"project_id": project_id}));
}

// ---------- espaces ----------
pub fn space_save(app: &AppHandle, mut sp: Space) -> Result<Space, String> {
    let st = state(app);
    let mut g = st.store.lock().unwrap();
    if sp.name.trim().is_empty() {
        return Err("Donne un nom à l'espace.".into());
    }
    sp.name = sp.name.trim().to_string();
    if sp.id.is_empty() {
        sp.id = new_id();
        sp.order = g.spaces.iter().map(|x| x.order).max().unwrap_or(-1) + 1;
        g.spaces.push(sp.clone());
    } else if let Some(x) = g.spaces.iter_mut().find(|x| x.id == sp.id) {
        *x = sp.clone();
    }
    g.save()?;
    Ok(sp)
}

/// Supprime l'espace : ses projets restent, simplement « sans espace ».
pub fn space_delete(app: &AppHandle, id: &str) -> Result<(), String> {
    let st = state(app);
    let mut g = st.store.lock().unwrap();
    g.spaces.retain(|x| x.id != id);
    for p in g.projects.iter_mut().filter(|p| p.space_id == id) {
        p.space_id.clear();
    }
    g.save()
}

pub fn space_order(app: &AppHandle, ids: Vec<String>) -> Result<(), String> {
    let st = state(app);
    let mut g = st.store.lock().unwrap();
    for (i, id) in ids.iter().enumerate() {
        if let Some(x) = g.spaces.iter_mut().find(|x| &x.id == id) {
            x.order = i as i32;
        }
    }
    g.save()
}

// ---------- tâches ----------
pub fn tasks(app: &AppHandle, project_id: Option<&str>) -> Vec<Task> {
    let st = state(app);
    let g = st.store.lock().unwrap();
    g.tasks.iter().filter(|t| project_id.map(|p| t.project_id == p).unwrap_or(true)).cloned().collect()
}

fn valid_date(d: &Option<String>) -> Option<String> {
    d.as_ref().map(|x| x.trim().to_string()).filter(|x| chrono::NaiveDate::parse_from_str(x, "%Y-%m-%d").is_ok())
}

pub fn task_save(app: &AppHandle, mut t: Task) -> Result<Task, String> {
    t.title = t.title.trim().to_string();
    if t.title.is_empty() {
        return Err("La tâche a besoin d'un titre.".into());
    }
    if !STATUSES.contains(&t.status.as_str()) {
        t.status = "todo".into();
    }
    t.start = valid_date(&t.start);
    t.due = valid_date(&t.due);
    if let (Some(a), Some(b)) = (&t.start, &t.due) {
        if a > b {
            std::mem::swap(&mut t.start, &mut t.due);
        }
    }
    let st = state(app);
    let pid = t.project_id.clone();
    {
        let mut g = st.store.lock().unwrap();
        if g.get(&pid).is_none() {
            return Err("Projet introuvable".into());
        }
        t.updated = now_iso();
        let was_done = g.tasks.iter().find(|x| x.id == t.id).map(|x| x.status == "done").unwrap_or(false);
        if t.status == "done" && !was_done {
            t.done_at = Some(now_iso());
        } else if t.status != "done" {
            t.done_at = None;
        }
        if t.id.is_empty() {
            t.id = new_id();
            t.created = now_iso();
            if t.order == 0.0 {
                t.order = g.tasks.iter().filter(|x| x.project_id == pid && x.status == t.status).map(|x| x.order).fold(0.0, f64::max) + 1.0;
            }
            g.tasks.push(t.clone());
        } else if let Some(x) = g.tasks.iter_mut().find(|x| x.id == t.id) {
            *x = t.clone();
        } else {
            return Err("Tâche introuvable".into());
        }
        g.save()?;
    }
    notify(app, &pid);
    Ok(t)
}

pub fn task_delete(app: &AppHandle, id: &str) -> Result<(), String> {
    let st = state(app);
    let pid = {
        let mut g = st.store.lock().unwrap();
        let pid = g.tasks.iter().find(|t| t.id == id).map(|t| t.project_id.clone()).unwrap_or_default();
        g.tasks.retain(|t| t.id != id);
        g.save()?;
        pid
    };
    notify(app, &pid);
    Ok(())
}

/// Déplacement dans le tableau : nouveau statut et nouvel ordre (glisser-déposer).
pub fn task_move(app: &AppHandle, id: &str, status: &str, order: f64) -> Result<(), String> {
    let mut t = {
        let st = state(app);
        let g = st.store.lock().unwrap();
        g.tasks.iter().find(|t| t.id == id).cloned().ok_or("Tâche introuvable")?
    };
    t.status = status.to_string();
    t.order = order;
    task_save(app, t).map(|_| ())
}

// ---------- outils MCP : l'IA lit et met à jour le tableau du projet ----------
pub fn mcp_tools() -> Vec<Value> {
    vec![
        json!({
            "name": "tasks",
            "description": "Liste les tâches du projet en cours (tableau de l'utilisateur dans Balise) : id, statut (todo, doing, review, done), titre, étiquette, dates, étapes. À consulter quand l'utilisateur parle de ses tâches, de l'avancement ou de ce qu'il reste à faire.",
            "inputSchema": {"type": "object", "properties": {}}
        }),
        json!({
            "name": "task_update",
            "description": "Met à jour une tâche du tableau : statut (todo, doing, review, done), étapes cochées, notes. Quand tu commences une tâche confiée, passe-la en doing ; quand tu as fini, passe-la en review (l'utilisateur valide lui-même, ne mets done que s'il le demande). Coche les étapes au fur et à mesure.",
            "inputSchema": {"type": "object", "properties": {
                "id": {"type": "string"},
                "status": {"type": "string", "enum": ["todo", "doing", "review", "done"]},
                "done_steps": {"type": "array", "items": {"type": "integer"}, "description": "Index (à partir de 0) des étapes à cocher"},
                "add_steps": {"type": "array", "items": {"type": "string"}, "description": "Étapes à ajouter à la tâche"},
                "note": {"type": "string", "description": "Texte ajouté aux notes de la tâche (compte rendu court)"}
            }, "required": ["id"]}
        }),
        json!({
            "name": "task_add",
            "description": "Ajoute une tâche au tableau du projet, quand l'utilisateur le demande ou pour découper un travail qu'il t'a confié.",
            "inputSchema": {"type": "object", "properties": {
                "title": {"type": "string"},
                "notes": {"type": "string"},
                "tag": {"type": "string"},
                "due": {"type": "string", "description": "Échéance AAAA-MM-JJ"},
                "steps": {"type": "array", "items": {"type": "string"}}
            }, "required": ["title"]}
        }),
    ]
}

pub fn mcp_call(app: &AppHandle, project_id: &str, name: &str, a: &Value) -> Option<Result<String, String>> {
    if project_id == ORGANIZER_ID {
        return organizer_call(app, name, a);
    }
    let s = |k: &str| a.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let strings = |k: &str| -> Vec<String> { a.get(k).and_then(|x| x.as_array()).map(|v| v.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default() };
    Some(match name {
        "tasks" => {
            let mut l = tasks(app, Some(project_id));
            if l.is_empty() {
                return Some(Ok("Aucune tâche dans ce projet.".into()));
            }
            l.sort_by(|a, b| STATUSES.iter().position(|x| *x == a.status).cmp(&STATUSES.iter().position(|x| *x == b.status)).then(a.order.partial_cmp(&b.order).unwrap_or(std::cmp::Ordering::Equal)));
            Ok(l.iter().map(|t| {
                let mut line = format!("- [{}] {} · {}", t.id, status_label(&t.status), t.title);
                if !t.tag.is_empty() { line.push_str(&format!(" #{}", t.tag)); }
                if let Some(d) = &t.due { line.push_str(&format!(" (échéance {d})")); }
                if t.assignee == "ai" { line.push_str(" — confiée à l'IA"); }
                for (i, c) in t.checklist.iter().enumerate() {
                    line.push_str(&format!("\n    {}. [{}] {}", i, if c.done { "x" } else { " " }, c.text));
                }
                if !t.notes.trim().is_empty() { line.push_str(&format!("\n    Notes : {}", t.notes.trim().replace('\n', " / "))); }
                line
            }).collect::<Vec<_>>().join("\n"))
        }
        "task_update" => {
            let id = s("id");
            let found = tasks(app, Some(project_id)).into_iter().find(|t| t.id == id);
            let Some(mut t) = found else { return Some(Err("Tâche introuvable dans ce projet (utilise l'outil tasks pour les id).".into())) };
            let st = s("status");
            if !st.is_empty() {
                if !STATUSES.contains(&st.as_str()) { return Some(Err("Statut invalide".into())); }
                t.status = st;
            }
            if let Some(ix) = a.get("done_steps").and_then(|x| x.as_array()) {
                for i in ix.iter().filter_map(|x| x.as_u64()) {
                    if let Some(c) = t.checklist.get_mut(i as usize) { c.done = true; }
                }
            }
            for step in strings("add_steps") {
                t.checklist.push(crate::store::CheckItem { text: step, done: false });
            }
            let note = s("note");
            if !note.trim().is_empty() {
                if !t.notes.trim().is_empty() { t.notes.push_str("\n\n"); }
                t.notes.push_str(note.trim());
            }
            task_save(app, t).map(|t| format!("Tâche « {} » mise à jour : {}.", t.title, status_label(&t.status)))
        }
        "task_add" => {
            let t = Task {
                project_id: project_id.to_string(),
                title: s("title"),
                notes: s("notes"),
                tag: s("tag"),
                due: Some(s("due")).filter(|x| !x.is_empty()),
                status: "todo".into(),
                checklist: strings("steps").into_iter().map(|text| crate::store::CheckItem { text, done: false }).collect(),
                ..Default::default()
            };
            task_save(app, t).map(|t| format!("Tâche ajoutée (id {}).", t.id))
        }
        _ => return None,
    })
}

// ---------- boîte « À trier » ----------
/// Dossiers où une IA a déjà travaillé, qui ne sont ni des projets ni ignorés.
pub fn inbox(app: &AppHandle, found: Vec<crate::claude_data::Discovered>) -> Vec<crate::claude_data::Discovered> {
    let st = state(app);
    let g = st.store.lock().unwrap();
    let known: Vec<String> = g.projects.iter().map(|p| norm(Path::new(&p.path))).collect();
    let ignored: Vec<String> = g.ignored_paths.iter().map(|p| norm(Path::new(p))).collect();
    found.into_iter().filter(|d| {
        let n = norm(Path::new(&d.cwd));
        !d.generic && !d.is_temp && d.exists && !known.contains(&n) && !ignored.contains(&n)
    }).collect()
}

pub fn ignore_path(app: &AppHandle, path: &str, ignore: bool) -> Result<(), String> {
    let st = state(app);
    let mut g = st.store.lock().unwrap();
    let n = norm(Path::new(path));
    g.ignored_paths.retain(|p| norm(Path::new(p)) != n);
    if ignore {
        g.ignored_paths.push(path.to_string());
    }
    g.save()
}

// ---------- tri automatique : une session IA range espaces, projets, sous-projets et notes ----------
pub const ORGANIZER_ID: &str = "organizer";

pub fn organizer_prompt(app_name: &str) -> String {
    format!(
        "Aide-moi à ranger mon espace de travail dans {app_name}. Le but : une organisation claire et utile pour moi, quel que soit mon métier (développement, création de contenus, marketing, études, vie perso…).\n\
1. Appelle l'outil org_overview pour voir mes espaces, projets, sous-projets, dossiers « À trier » et notes de projet.\n\
2. Si c'est utile, regarde rapidement (en lecture seule) le contenu des dossiers pour comprendre de quoi il s'agit : README, noms de fichiers. Ne modifie rien sur le disque.\n\
3. Propose-moi un plan court et lisible : espaces à créer ou renommer (peu nombreux : clients, activités, perso…), projets à déplacer, sous-projets à rattacher (un dossier qui fait partie d'un projet plus grand), dossiers « À trier » à transformer en projet ou à ignorer, éléments qui ne sont pas de vrais projets (à retirer de la liste, sans rien supprimer), notes de projet à lier ou à créer. Si un Vault Obsidian est configuré, cherche les notes existantes qui correspondent à chaque projet. Si un choix dépend de moi, pose-moi au plus 2 ou 3 questions.\n\
4. N'applique rien avant mon accord explicite. Ensuite applique le plan avec les outils org_* et termine par un récapitulatif de ce qui a changé.\n\
Réponds-moi en {}.",
        crate::util::lang_name()
    )
}

pub fn organizer_system() -> &'static str {
    "TRI AUTOMATIQUE : tu ranges l'organisation de l'utilisateur dans l'interface avec les outils MCP mcp__balise__org_* (org_overview, org_space_save, org_space_delete, org_project_update, org_project_add, org_project_unlist, org_folder_ignore, org_note_create). Règles strictes : ne supprime, ne déplace et ne renomme jamais de fichiers ou de dossiers sur le disque ; n'applique aucun changement sans l'accord explicite de l'utilisateur ; sous-projets sur un seul niveau ; noms courts et lisibles ; réponds en français (ou dans la langue de l'utilisateur), simplement, sans jargon. "
}

fn changed(app: &AppHandle) {
    let _ = app.emit("organize-changed", json!({}));
}

pub fn organizer_tools() -> Vec<Value> {
    vec![
        json!({"name": "org_overview", "description": "Vue complète de l'organisation : réglages des notes (Vault Obsidian), espaces, projets et sous-projets (id, dossier, note liée, statut), dossiers « À trier » (dossiers où une IA a travaillé et qui ne sont pas rangés).", "inputSchema": {"type": "object", "properties": {}}}),
        json!({"name": "org_space_save", "description": "Crée un espace (sans id) ou renomme/recolore un espace existant (avec id). Un espace regroupe des projets : un client, une activité, la vie perso…", "inputSchema": {"type": "object", "properties": {
            "id": {"type": "string"}, "name": {"type": "string"}, "color": {"type": "string", "description": "Couleur hexadécimale, ex. #2F6BFF"}}, "required": ["name"]}}),
        json!({"name": "org_space_delete", "description": "Supprime un espace. Ses projets ne sont pas supprimés : ils passent « sans espace ».", "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}}),
        json!({"name": "org_project_update", "description": "Modifie un projet : nom affiché, espace (space_id, \"\" = sans espace), projet parent (parent_id, \"\" = projet principal ; un seul niveau de sous-projets), description, statut (en cours, en pause, terminé), note liée (note_path : chemin d'un fichier .md existant, \"\" pour délier). Ne touche pas au disque.", "inputSchema": {"type": "object", "properties": {
            "id": {"type": "string"}, "name": {"type": "string"}, "space_id": {"type": "string"}, "parent_id": {"type": "string"}, "description": {"type": "string"},
            "status": {"type": "string", "enum": ["en cours", "en pause", "terminé"]}, "note_path": {"type": "string"}}, "required": ["id"]}}),
        json!({"name": "org_project_add", "description": "Fait d'un dossier existant un projet (par exemple un dossier « À trier »), éventuellement dans un espace ou comme sous-projet.", "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string"}, "name": {"type": "string"}, "space_id": {"type": "string"}, "parent_id": {"type": "string"}, "description": {"type": "string"}, "note_path": {"type": "string"}}, "required": ["path"]}}),
        json!({"name": "org_project_unlist", "description": "Retire un projet de la liste quand ce n'est pas un vrai projet. Rien n'est supprimé : dossier, conversations et notes restent sur le disque ; le dossier est ignoré dans « À trier ». Ses sous-projets deviennent des projets principaux.", "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}}),
        json!({"name": "org_folder_ignore", "description": "Ignore un dossier de « À trier » (il n'y apparaîtra plus).", "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}}),
        json!({"name": "org_note_create", "description": "Crée les notes d'un projet (objectif, état, décisions, prochaines étapes) et les lie au projet : dans le Vault Obsidian s'il est configuré, sinon dans les données de l'application. Si une note existe déjà pour ce projet, elle est simplement liée.", "inputSchema": {"type": "object", "properties": {"project_id": {"type": "string"}}, "required": ["project_id"]}}),
    ]
}

fn overview(app: &AppHandle) -> String {
    let st = state(app);
    let (vault, sub) = {
        let g = st.store.lock().unwrap();
        (g.settings.vault_path.clone(), g.settings.vault_projects_dir.clone())
    };
    let found = crate::claude_data::discover(&vault, &sub);
    let todo = inbox(app, found);
    let g = st.store.lock().unwrap();
    let mut o = String::new();
    o.push_str(&if vault.is_empty() {
        format!("NOTES : pas de Vault Obsidian configuré ; les notes créées vont dans {}.\n", data_dir().join("notes").display())
    } else {
        format!("NOTES : Vault Obsidian {vault} ; fiches de projets dans {}.\n", Path::new(&vault).join(&sub).display())
    });
    let mut spaces = g.spaces.clone();
    spaces.sort_by_key(|s| s.order);
    let live: Vec<_> = g.projects.iter().filter(|p| p.status != "archivé").collect();
    let line = |p: &crate::store::Project, indent: &str| {
        format!(
            "{indent}- [{}] {} — dossier : {} — note : {} — statut : {}{}{}\n",
            p.id,
            p.name,
            p.path,
            p.note_path.clone().unwrap_or_else(|| "aucune".into()),
            p.status,
            if p.description.is_empty() { String::new() } else { format!(" — {}", p.description) },
            if p.tags.is_empty() { String::new() } else { format!(" — étiquettes : {}", p.tags.join(", ")) }
        )
    };
    let block = |o: &mut String, list: Vec<&&crate::store::Project>| {
        for p in list.iter().filter(|p| p.parent_id.is_empty() || !live.iter().any(|x| x.id == p.parent_id)) {
            o.push_str(&line(p, ""));
            for k in live.iter().filter(|k| k.parent_id == p.id) {
                o.push_str(&line(k, "    (sous-projet) "));
            }
        }
    };
    o.push_str(&format!("\nESPACES ({}) :\n", spaces.len()));
    for s in &spaces {
        o.push_str(&format!("\n## [{}] {} ({})\n", s.id, s.name, s.color));
        block(&mut o, live.iter().filter(|p| p.space_id == s.id).collect());
    }
    let loose: Vec<_> = live.iter().filter(|p| !spaces.iter().any(|s| s.id == p.space_id)).collect();
    if !loose.is_empty() {
        o.push_str("\n## Sans espace\n");
        block(&mut o, loose);
    }
    let arch = g.projects.len() - live.len();
    if arch > 0 {
        o.push_str(&format!("\n({arch} projet(s) archivé(s), non concernés.)\n"));
    }
    o.push_str(&format!("\nÀ TRIER ({}) :\n", todo.len()));
    for d in &todo {
        o.push_str(&format!(
            "- {} — nom : {} — {} conversation(s){}{}\n",
            d.cwd,
            d.name,
            d.sessions,
            d.last_activity.as_ref().map(|x| format!(" — dernière activité {x}")).unwrap_or_default(),
            d.vault_note.as_ref().map(|x| format!(" — note trouvée : {x}")).unwrap_or_default()
        ));
    }
    if todo.is_empty() {
        o.push_str("(rien)\n");
    }
    o
}

/// Vérifie qu'un projet peut devenir sous-projet de `parent` (un seul niveau).
fn check_parent(g: &crate::store::Store, id: &str, parent: &str) -> Result<String, String> {
    let par = g.get(parent).ok_or("Projet parent introuvable")?;
    if par.id == id {
        return Err("Un projet ne peut pas être son propre parent.".into());
    }
    if !par.parent_id.is_empty() {
        return Err(format!("« {} » est déjà un sous-projet : un seul niveau de sous-projets.", par.name));
    }
    if !id.is_empty() && g.projects.iter().any(|p| p.parent_id == id && p.status != "archivé") {
        return Err("Ce projet a lui-même des sous-projets : il ne peut pas devenir un sous-projet.".into());
    }
    Ok(par.space_id.clone())
}

fn organizer_call(app: &AppHandle, name: &str, a: &Value) -> Option<Result<String, String>> {
    let opt = |k: &str| a.get(k).and_then(|x| x.as_str()).map(|x| x.trim().to_string());
    let s = |k: &str| opt(k).unwrap_or_default();
    let st = state(app);
    let r = match name {
        "org_overview" => return Some(Ok(overview(app))),
        "org_space_save" => {
            let id = s("id");
            if id.is_empty() {
                let same = st.store.lock().unwrap().spaces.iter().find(|x| x.name.eq_ignore_ascii_case(&s("name"))).cloned();
                if let Some(x) = same {
                    return Some(Ok(format!("L'espace « {} » existe déjà (id {}).", x.name, x.id)));
                }
            }
            let mut sp = if id.is_empty() {
                Space::default()
            } else {
                let found = st.store.lock().unwrap().spaces.iter().find(|x| x.id == id).cloned();
                match found {
                    Some(x) => x,
                    None => return Some(Err("Espace introuvable".into())),
                }
            };
            sp.name = s("name");
            if let Some(c) = opt("color").filter(|c| c.starts_with('#') && c.len() == 7) {
                sp.color = c;
            } else if sp.color.is_empty() {
                let n = st.store.lock().unwrap().spaces.len();
                sp.color = ["#2F6BFF", "#12B886", "#F59F00", "#E64980", "#7C5CFF", "#15AABF", "#FF6B35", "#868E96"][n % 8].into();
            }
            space_save(app, sp).map(|sp| format!("Espace « {} » enregistré (id {}).", sp.name, sp.id))
        }
        "org_space_delete" => space_delete(app, &s("id")).map(|_| "Espace supprimé ; ses projets sont maintenant sans espace.".into()),
        "org_project_update" => {
            let id = s("id");
            let mut g = st.store.lock().unwrap();
            let Some(mut p) = g.get(&id).cloned() else { return Some(Err("Projet introuvable (voir org_overview pour les id).".into())) };
            if let Some(n) = opt("name").filter(|n| !n.is_empty()) { p.name = n; }
            if let Some(d) = opt("description") { p.description = d; }
            if let Some(x) = opt("status") {
                if !["en cours", "en pause", "terminé"].contains(&x.as_str()) { return Some(Err("Statut invalide".into())); }
                p.status = x;
            }
            if let Some(n) = opt("note_path") {
                if n.is_empty() { p.note_path = None; } else if Path::new(&n).is_file() && n.to_lowercase().ends_with(".md") { p.note_path = Some(n); } else { return Some(Err(format!("Note introuvable : {n}"))); }
            }
            if let Some(sp) = opt("space_id") {
                if !sp.is_empty() && !g.spaces.iter().any(|x| x.id == sp) { return Some(Err("Espace introuvable".into())); }
                p.space_id = sp;
            }
            if let Some(par) = opt("parent_id") {
                if par.is_empty() {
                    p.parent_id.clear();
                } else {
                    match check_parent(&g, &p.id, &par) {
                        Ok(space) => { p.parent_id = par; p.space_id = space; }
                        Err(e) => return Some(Err(e)),
                    }
                }
            }
            let (pid, space) = (p.id.clone(), p.space_id.clone());
            if let Some(x) = g.projects.iter_mut().find(|x| x.id == pid) { *x = p.clone(); }
            for k in g.projects.iter_mut().filter(|k| k.parent_id == pid) { k.space_id = space.clone(); }
            g.save().map(|_| format!("Projet « {} » mis à jour.", p.name))
        }
        "org_project_add" => {
            let path = s("path").trim_end_matches(['\\', '/']).to_string();
            if !Path::new(&path).is_dir() { return Some(Err(format!("Dossier introuvable : {path}"))); }
            let mut g = st.store.lock().unwrap();
            if g.projects.iter().any(|x| norm(Path::new(&x.path)) == norm(Path::new(&path))) { return Some(Err("Ce dossier est déjà un projet.".into())); }
            let mut space_id = s("space_id");
            if !space_id.is_empty() && !g.spaces.iter().any(|x| x.id == space_id) { return Some(Err("Espace introuvable".into())); }
            let parent_id = s("parent_id");
            if !parent_id.is_empty() {
                match check_parent(&g, "", &parent_id) { Ok(sp) => space_id = sp, Err(e) => return Some(Err(e)) }
            }
            let name = opt("name").filter(|n| !n.is_empty()).unwrap_or_else(|| Path::new(&path).file_name().map(|x| x.to_string_lossy().to_string()).unwrap_or_else(|| path.clone()));
            let note = opt("note_path").filter(|n| Path::new(n).is_file() && n.to_lowercase().ends_with(".md"))
                .or_else(|| crate::claude_data::find_vault_note(&g.settings.vault_path, &g.settings.vault_projects_dir, &name));
            let p = crate::store::Project {
                id: new_id(), name, path: path.clone(), space_id, parent_id, description: s("description"), note_path: note,
                status: "en cours".into(), created: now_iso(), color: "#2F6BFF".into(), ..Default::default()
            };
            g.projects.push(p.clone());
            g.save().map(|_| format!("Projet « {} » créé (id {}).", p.name, p.id))
        }
        "org_project_unlist" => {
            let id = s("id");
            let mut g = st.store.lock().unwrap();
            let Some(p) = g.get(&id).cloned() else { return Some(Err("Projet introuvable".into())) };
            g.projects.retain(|x| x.id != id);
            for k in g.projects.iter_mut().filter(|k| k.parent_id == id) { k.parent_id.clear(); }
            g.tasks.retain(|t| t.project_id != id);
            let n = norm(Path::new(&p.path));
            if !g.ignored_paths.iter().any(|x| norm(Path::new(x)) == n) { g.ignored_paths.push(p.path.clone()); }
            g.save().map(|_| format!("« {} » retiré de la liste (rien n'a été supprimé sur le disque).", p.name))
        }
        "org_folder_ignore" => ignore_path(app, &s("path"), true).map(|_| "Dossier ignoré.".into()),
        "org_note_create" => {
            let id = s("project_id");
            let mut g = st.store.lock().unwrap();
            let Some(mut p) = g.get(&id).cloned() else { return Some(Err("Projet introuvable".into())) };
            if p.note_path.as_ref().map(|n| Path::new(n).is_file()).unwrap_or(false) {
                return Some(Ok(format!("Le projet a déjà des notes : {}", p.note_path.unwrap())));
            }
            let set = g.settings.clone();
            p.note_path = crate::claude_data::find_vault_note(&set.vault_path, &set.vault_projects_dir, &p.name);
            if p.note_path.is_none() {
                if let Err(e) = crate::make_note(&mut p, &set) { return Some(Err(e)); }
            }
            let note = p.note_path.clone().unwrap_or_default();
            if let Some(x) = g.projects.iter_mut().find(|x| x.id == id) { *x = p; }
            g.save().map(|_| format!("Notes liées : {note}"))
        }
        _ => return None,
    };
    if r.is_ok() {
        changed(app);
    }
    Some(r)
}
