use crate::util::*;
use base64::Engine;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub ext: String,
}

pub fn list_dir(path: &str, hidden: bool) -> Result<Vec<Entry>, String> {
    let mut v = vec![];
    for e in std::fs::read_dir(path).map_err(e2s)?.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if !hidden && (name.starts_with('.') || name == "node_modules" || name == "__pycache__") {
            continue;
        }
        let md = match e.metadata() { Ok(m) => m, Err(_) => continue };
        let p = e.path();
        v.push(Entry {
            ext: p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default(),
            name,
            path: p.to_string_lossy().into(),
            is_dir: md.is_dir(),
            size: md.len(),
        });
    }
    v.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(v)
}

pub fn mime_of(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}

pub fn read_data_url(path: &str) -> Result<String, String> {
    let p = Path::new(path);
    let md = std::fs::metadata(p).map_err(e2s)?;
    if md.len() > 60 * 1024 * 1024 {
        return Err("Fichier trop volumineux pour l'aperçu (> 60 Mo)".into());
    }
    let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
    let bytes = std::fs::read(p).map_err(e2s)?;
    Ok(format!("data:{};base64,{}", mime_of(&ext), base64::engine::general_purpose::STANDARD.encode(bytes)))
}

pub fn read_text(path: &str, max: usize) -> Result<String, String> {
    let bytes = std::fs::read(path).map_err(e2s)?;
    let cut = &bytes[..bytes.len().min(max)];
    Ok(String::from_utf8_lossy(cut).to_string())
}

pub fn write_text(path: &str, content: &str) -> Result<(), String> {
    if let Some(par) = Path::new(path).parent() {
        std::fs::create_dir_all(par).map_err(e2s)?;
    }
    std::fs::write(path, content).map_err(e2s)
}

pub fn save_capture(b64: &str, ext: &str) -> Result<String, String> {
    let d = data_dir().join("captures");
    std::fs::create_dir_all(&d).map_err(e2s)?;
    let f = d.join(format!("capture-{}.{}", chrono::Local::now().format("%Y%m%d-%H%M%S-%3f"), if ext.is_empty() { "png" } else { ext }));
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(e2s)?;
    std::fs::write(&f, bytes).map_err(e2s)?;
    Ok(f.to_string_lossy().into())
}

fn unique(dst: PathBuf) -> PathBuf {
    if !dst.exists() {
        return dst;
    }
    let stem = dst.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let ext = dst.extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
    for i in 2..1000 {
        let c = dst.with_file_name(format!("{stem} ({i}){ext}"));
        if !c.exists() {
            return c;
        }
    }
    dst
}

pub fn unique_path(p: PathBuf) -> PathBuf {
    unique(p)
}

fn copy_rec(src: &Path, dst: &Path) -> Result<(), String> {
    if src.is_dir() {
        std::fs::create_dir_all(dst).map_err(e2s)?;
        for e in std::fs::read_dir(src).map_err(e2s)?.flatten() {
            copy_rec(&e.path(), &dst.join(e.file_name()))?;
        }
        Ok(())
    } else {
        std::fs::copy(src, dst).map(|_| ()).map_err(e2s)
    }
}

pub fn copy_into(paths: Vec<String>, dest: &str) -> Result<Vec<String>, String> {
    let mut out = vec![];
    for p in paths {
        let src = PathBuf::from(&p);
        let Some(name) = src.file_name() else { continue };
        let dst = unique(Path::new(dest).join(name));
        copy_rec(&src, &dst)?;
        out.push(dst.to_string_lossy().into());
    }
    Ok(out)
}

pub fn open_path(target: &str, reveal: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // L'Explorateur analyse sa ligne de commande à sa façon : « "/select,C:\a b" » (guillemets autour de
        // tout l'argument, ce que fait Command::arg) ouvre Documents dès que le chemin contient un espace.
        // Il faut /select,"chemin", et des barres obliques inverses.
        let is_url = target.contains("://") && !target.to_ascii_lowercase().starts_with("file://");
        let mut c = std::process::Command::new("explorer.exe");
        if is_url { c.arg(target); return c.spawn().map(|_| ()).map_err(e2s); }
        let mut p = target.trim_start_matches("file:///").replace('/', "\\");
        // Barres obliques inverses doublées : l’Explorateur ne les comprend pas (préfixe réseau conservé).
        if p.len() > 2 && p.is_char_boundary(2) { let (head, rest) = p.split_at(2); let mut r = rest.to_string(); while r.contains("\\\\") { r = r.replace("\\\\", "\\"); } p = format!("{head}{r}"); }
        if p.contains('"') { return Err("chemin invalide".into()); }
        let mut reveal = reveal;
        // Élément introuvable : ouvrir le dossier existant le plus proche plutôt que Documents.
        if !Path::new(&p).exists() {
            if let Some(par) = Path::new(&p).ancestors().skip(1).find(|a| a.is_dir()) { p = par.to_string_lossy().into(); reveal = false; }
        }
        if reveal { c.raw_arg(format!("/select,\"{p}\"")); } else { c.raw_arg(format!("\"{p}\"")); }
        return c.spawn().map(|_| ()).map_err(e2s);
    }
    #[cfg(target_os = "macos")]
    {
        let mut c = std::process::Command::new("open");
        if reveal { c.arg("-R"); }
        return c.arg("--").arg(target).spawn().map(|_| ()).map_err(e2s);
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if reveal {
            // Gestionnaire de fichiers freedesktop (Nautilus, Dolphin, Nemo…) ; sinon ouverture du dossier parent.
            let uri = format!("file://{}", target);
            let ok = std::process::Command::new("dbus-send")
                .args(["--session", "--dest=org.freedesktop.FileManager1", "--type=method_call", "/org/freedesktop/FileManager1",
                       "org.freedesktop.FileManager1.ShowItems", &format!("array:string:{uri}"), "string:"])
                .status().map(|s| s.success()).unwrap_or(false);
            if ok { return Ok(()); }
            let parent = Path::new(target).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|| target.to_string());
            return std::process::Command::new("xdg-open").arg(parent).spawn().map(|_| ()).map_err(e2s);
        }
        return std::process::Command::new("xdg-open").arg(target).spawn().map(|_| ()).map_err(e2s);
    }
}

// ---------------------------------------------------------------- Ouvrir avec…
#[derive(Serialize)]
pub struct App {
    pub name: String,
    pub exe: String,
}

#[cfg(windows)]
fn env_path(var: &str) -> PathBuf {
    PathBuf::from(std::env::var_os(var).unwrap_or_default())
}

/// Cherche `exe` dans un sous-dossier de `parent` dont le nom commence par `prefix` (ex. « Adobe Photoshop 2025 »).
fn scan(parent: &Path, prefix: &str, exe: &str) -> Option<PathBuf> {
    let mut found: Vec<PathBuf> = std::fs::read_dir(parent)
        .ok()?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().to_lowercase().starts_with(&prefix.to_lowercase()))
        .map(|e| e.path().join(exe))
        .filter(|p| p.exists())
        .collect();
    found.sort();
    found.pop()
}

/// Applications connues, par famille de fichiers : (nom affiché, familles, chemins candidats du système courant).
fn known_apps() -> Vec<(&'static str, &'static [&'static str], Vec<PathBuf>)> {
    #[allow(unused_mut)]
    let mut v: Vec<(&'static str, &'static [&'static str], Vec<PathBuf>)> = vec![];
    const WEB: &[&str] = &["web"];
    const WEB_PDF: &[&str] = &["web", "pdf"];
    const EDIT: &[&str] = &["web", "text", "md", "svg"];
    const IMG: &[&str] = &["img"];
    const VID: &[&str] = &["video"];
    const AV: &[&str] = &["video", "audio"];
    const AUD: &[&str] = &["audio"];
    const PDF: &[&str] = &["pdf"];
    const MD: &[&str] = &["md"];
    const TXT: &[&str] = &["text", "md"];
    #[cfg(windows)]
    {
        let pf = env_path("ProgramFiles");
        let pf86 = env_path("ProgramFiles(x86)");
        let local = env_path("LOCALAPPDATA");
        let win = env_path("SystemRoot");
        let adobe = pf.join("Adobe");
        let o = |p: Option<PathBuf>| p.into_iter().collect::<Vec<_>>();
        v.push(("Google Chrome", WEB_PDF, vec![pf.join(r"Google\Chrome\Application\chrome.exe"), pf86.join(r"Google\Chrome\Application\chrome.exe"), local.join(r"Google\Chrome\Application\chrome.exe")]));
        v.push(("Microsoft Edge", WEB_PDF, vec![pf86.join(r"Microsoft\Edge\Application\msedge.exe"), pf.join(r"Microsoft\Edge\Application\msedge.exe")]));
        v.push(("Firefox", WEB, vec![pf.join(r"Mozilla Firefox\firefox.exe"), pf86.join(r"Mozilla Firefox\firefox.exe")]));
        v.push(("Brave", WEB, vec![pf.join(r"BraveSoftware\Brave-Browser\Application\brave.exe"), local.join(r"BraveSoftware\Brave-Browser\Application\brave.exe")]));
        v.push(("Obsidian", MD, vec![local.join(r"Programs\Obsidian\Obsidian.exe"), local.join(r"Obsidian\Obsidian.exe")]));
        v.push(("VS Code", EDIT, vec![local.join(r"Programs\Microsoft VS Code\Code.exe"), pf.join(r"Microsoft VS Code\Code.exe")]));
        v.push(("Cursor", EDIT, vec![local.join(r"Programs\cursor\Cursor.exe")]));
        v.push(("Notepad++", EDIT, vec![pf.join(r"Notepad++\notepad++.exe"), pf86.join(r"Notepad++\notepad++.exe")]));
        v.push(("Notepad", TXT, vec![win.join(r"System32\notepad.exe"), win.join("notepad.exe")]));
        v.push(("Photoshop", IMG, o(scan(&adobe, "Adobe Photoshop", "Photoshop.exe"))));
        v.push(("Adobe Illustrator", &["svg"], o(scan(&adobe, "Adobe Illustrator", r"Support Files\Contents\Windows\Illustrator.exe"))));
        v.push(("GIMP", IMG, o(scan(&pf, "GIMP", r"bin\gimp-3.0.exe").or_else(|| scan(&pf, "GIMP", r"bin\gimp-2.10.exe")))));
        v.push(("Krita", IMG, vec![pf.join(r"Krita (x64)\bin\krita.exe")]));
        v.push(("Paint", IMG, vec![local.join(r"Microsoft\WindowsApps\mspaint.exe"), win.join(r"System32\mspaint.exe")]));
        v.push(("VLC", AV, vec![pf.join(r"VideoLAN\VLC\vlc.exe"), pf86.join(r"VideoLAN\VLC\vlc.exe")]));
        v.push(("Premiere Pro", VID, o(scan(&adobe, "Adobe Premiere Pro", "Adobe Premiere Pro.exe"))));
        v.push(("DaVinci Resolve", VID, vec![pf.join(r"Blackmagic Design\DaVinci Resolve\Resolve.exe")]));
        v.push(("Audacity", AUD, vec![pf.join(r"Audacity\Audacity.exe")]));
        v.push(("Adobe Acrobat", PDF, vec![adobe.join(r"Acrobat DC\Acrobat\Acrobat.exe"), pf86.join(r"Adobe\Acrobat Reader DC\Reader\AcroRd32.exe"), adobe.join(r"Acrobat Reader DC\Reader\AcroRd32.exe")]));
    }
    #[cfg(target_os = "macos")]
    {
        let h = crate::util::home().join("Applications");
        let app = |n: &str| vec![PathBuf::from("/Applications").join(format!("{n}.app")), h.join(format!("{n}.app")), PathBuf::from("/System/Applications").join(format!("{n}.app"))];
        let o = |p: Option<PathBuf>| p.into_iter().collect::<Vec<_>>();
        v.push(("Safari", WEB_PDF, app("Safari")));
        v.push(("Google Chrome", WEB_PDF, app("Google Chrome")));
        v.push(("Firefox", WEB, app("Firefox")));
        v.push(("Brave", WEB, app("Brave Browser")));
        v.push(("Obsidian", MD, app("Obsidian")));
        v.push(("VS Code", EDIT, app("Visual Studio Code")));
        v.push(("Cursor", EDIT, app("Cursor")));
        v.push(("TextEdit", TXT, app("TextEdit")));
        v.push(("Preview", &["img", "pdf"], app("Preview")));
        v.push(("Photoshop", IMG, o(scan(Path::new("/Applications"), "Adobe Photoshop", "")).into_iter().filter_map(|d| std::fs::read_dir(&d).ok()?.flatten().map(|e| e.path()).find(|p| p.extension().map(|x| x == "app").unwrap_or(false))).collect()));
        v.push(("GIMP", IMG, app("GIMP")));
        v.push(("Krita", IMG, app("krita")));
        v.push(("VLC", AV, app("VLC")));
        v.push(("DaVinci Resolve", VID, vec![PathBuf::from("/Applications/DaVinci Resolve/DaVinci Resolve.app")]));
        v.push(("Audacity", AUD, app("Audacity")));
        v.push(("Adobe Acrobat", PDF, app("Adobe Acrobat Reader")));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let bin = |names: &[&str]| -> Vec<PathBuf> {
            names.iter().map(|n| crate::util::resolve_program(n).0).filter(|p| Path::new(p).is_absolute()).map(PathBuf::from).collect()
        };
        v.push(("Google Chrome", WEB_PDF, bin(&["google-chrome", "google-chrome-stable"])));
        v.push(("Chromium", WEB_PDF, bin(&["chromium", "chromium-browser"])));
        v.push(("Firefox", WEB, bin(&["firefox"])));
        v.push(("Brave", WEB, bin(&["brave-browser", "brave"])));
        v.push(("Obsidian", MD, bin(&["obsidian"])));
        v.push(("VS Code", EDIT, bin(&["code"])));
        v.push(("Cursor", EDIT, bin(&["cursor"])));
        v.push(("Text Editor", TXT, bin(&["gnome-text-editor", "gedit", "kate", "mousepad", "xed"])));
        v.push(("GIMP", IMG, bin(&["gimp"])));
        v.push(("Krita", IMG, bin(&["krita"])));
        v.push(("VLC", AV, bin(&["vlc"])));
        v.push(("DaVinci Resolve", VID, bin(&["resolve"])));
        v.push(("Audacity", AUD, bin(&["audacity"])));
        v.push(("Document Viewer", PDF, bin(&["evince", "okular", "papers"])));
    }
    v
}

fn family(ext: &str) -> &'static str {
    match ext {
        "html" | "htm" => "web",
        "svg" => "svg",
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "avif" | "tif" | "tiff" | "psd" => "img",
        "mp4" | "webm" | "mov" | "m4v" | "mkv" | "avi" | "ogv" => "video",
        "mp3" | "wav" | "ogg" | "oga" | "m4a" | "flac" | "aac" => "audio",
        "pdf" => "pdf",
        "md" | "markdown" => "md",
        _ => "text",
    }
}

pub fn open_with_apps(ext: &str) -> Vec<App> {
    let fam = family(ext);
    let svg_extra = fam == "svg";
    known_apps().into_iter()
        .filter(|(_, fams, _)| fams.contains(&fam) || (svg_extra && fams.contains(&"web")))
        .filter_map(|(n, _, cands)| cands.into_iter().find(|p| p.exists()).map(|p| App { name: n.into(), exe: p.to_string_lossy().into() }))
        .collect()
}

/// Ouvre un fichier avec une application de la liste proposée (aucun autre programme n'est accepté).
pub fn open_with(exe: &str, path: &str) -> Result<(), String> {
    let ext = Path::new(path).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !open_with_apps(&ext).iter().any(|a| a.exe == exe) {
        return Err(tr!("Application non autorisée.", "Application not allowed.").into());
    }
    #[cfg(target_os = "macos")]
    {
        return std::process::Command::new("open").args(["-a", exe, "--", path]).spawn().map(|_| ()).map_err(e2s);
    }
    #[allow(unreachable_code)]
    std::process::Command::new(exe).arg(path).spawn().map(|_| ()).map_err(e2s)
}

/// Fenêtre « Ouvrir avec » du système (Windows) ; ailleurs, le fichier est montré dans le gestionnaire de fichiers.
pub fn open_with_dialog(path: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        return std::process::Command::new("rundll32.exe").arg("shell32.dll,OpenAs_RunDLL").arg(path).spawn().map(|_| ()).map_err(e2s);
    }
    #[allow(unreachable_code)]
    open_path(path, true)
}

#[derive(Serialize)]
pub struct Meta {
    pub size: u64,
    pub modified: u64,
    pub exists: bool,
}

pub fn file_meta(path: &str) -> Meta {
    match std::fs::metadata(path) {
        Ok(m) => Meta {
            size: m.len(),
            modified: m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0),
            exists: true,
        },
        Err(_) => Meta { size: 0, modified: 0, exists: false },
    }
}

/// Date de modification la plus récente dans le dossier d'une page (rechargement auto de l'aperçu web).
pub fn latest_mtime(path: &str) -> u64 {
    let p = Path::new(path);
    let root = if p.is_dir() { p } else { p.parent().unwrap_or(p) };
    let skip = ["node_modules", ".git", "target", ".next", "dist-ssr", ".cache"];
    walkdir::WalkDir::new(root)
        .max_depth(4)
        .into_iter()
        .filter_entry(|e| !skip.contains(&e.file_name().to_string_lossy().as_ref()))
        .flatten()
        .take(4000)
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok()?.modified().ok())
        .filter_map(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .max()
        .unwrap_or(0)
}
