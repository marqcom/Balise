//! Serveur MCP local (HTTP « streamable », réponses JSON) exposant l'outil `show`
//! qui affiche schémas, pages, images… dans le panneau Aperçu de Balise.
use crate::util::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};

static TOKEN: OnceLock<String> = OnceLock::new();
static PORT: OnceLock<u16> = OnceLock::new();
static ROOTS: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// Jeton aléatoire propre à ce lancement : protège le serveur local des autres pages web.
pub fn token() -> &'static str {
    TOKEN.get_or_init(|| uuid::Uuid::new_v4().simple().to_string())
}
/// Jeton distinct pour les fichiers servis à l'aperçu : une page affichée ne peut pas en déduire celui des outils.
static FS_TOKEN: OnceLock<String> = OnceLock::new();
pub fn fs_token() -> &'static str {
    FS_TOKEN.get_or_init(|| uuid::Uuid::new_v4().simple().to_string())
}

fn pct_encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}
fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// URL locale servant un fichier avec son dossier (CSS, JS, images relatifs fonctionnent).
pub fn serve_url(path: &str) -> Result<String, String> {
    let port = *PORT.get().ok_or("Serveur local indisponible")?;
    let f = PathBuf::from(path);
    if !f.is_file() {
        return Err(format!("Fichier introuvable : {path}"));
    }
    let root = f.parent().ok_or("Chemin invalide")?.to_path_buf();
    let mut roots = ROOTS.lock().unwrap();
    let idx = match roots.iter().position(|r| norm(r) == norm(&root)) {
        Some(i) => i,
        None => {
            roots.push(root);
            roots.len() - 1
        }
    };
    let name = f.file_name().unwrap().to_string_lossy();
    Ok(format!("http://127.0.0.1:{port}/fs/{}/{idx}/{}", fs_token(), pct_encode(&name)))
}

pub fn mime(ext: &str) -> &'static str {
    match ext {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" | "map" => "application/json",
        "txt" | "md" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "wasm" => "application/wasm",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "ogv" => "video/ogg",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" | "oga" => "audio/ogg",
        "m4a" => "audio/mp4",
        "flac" => "audio/flac",
        "aac" => "audio/aac",
        e => crate::fsops::mime_of(e),
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Preview {
    pub id: String,
    pub project_id: String,
    pub kind: String,
    pub title: String,
    pub content: String,
    pub path: String,
    pub url: String,
    pub created: String,
}

pub fn previews_dir(project_id: &str) -> PathBuf {
    let d = data_dir().join("previews").join(id_dir(project_id));
    let _ = std::fs::create_dir_all(&d);
    d
}

pub fn list_previews(project_id: &str) -> Vec<Preview> {
    let mut v: Vec<Preview> = vec![];
    if let Ok(rd) = std::fs::read_dir(previews_dir(project_id)) {
        for e in rd.flatten() {
            if e.path().extension().map(|x| x == "json").unwrap_or(false) {
                if let Some(mut p) = std::fs::read_to_string(e.path()).ok().and_then(|s| serde_json::from_str::<Preview>(&s).ok()) {
                    p.content = String::new();
                    v.push(p);
                }
            }
        }
    }
    v.sort_by(|a, b| b.created.cmp(&a.created));
    v
}

pub fn get_preview(project_id: &str, id: &str) -> Result<Preview, String> {
    if !safe_id(id) {
        return Err("id".into());
    }
    let f = previews_dir(project_id).join(format!("{id}.json"));
    serde_json::from_str(&std::fs::read_to_string(f).map_err(e2s)?).map_err(e2s)
}

pub fn delete_preview(project_id: &str, id: &str) -> Result<(), String> {
    if !safe_id(id) {
        return Err("id".into());
    }
    let d = previews_dir(project_id);
    if let Ok(p) = get_preview(project_id, id) {
        if !p.path.is_empty() && Path::new(&p.path).starts_with(&d) {
            let _ = std::fs::remove_file(&p.path);
        }
    }
    std::fs::remove_file(d.join(format!("{id}.json"))).map_err(e2s)
}

pub fn save_preview(app: &AppHandle, mut p: Preview) -> Result<Preview, String> {
    let dir = previews_dir(&p.project_id);
    p.id = format!("{}-{}", chrono::Local::now().format("%Y%m%d-%H%M%S"), &uuid::Uuid::new_v4().to_string()[..6]);
    p.created = now_iso();
    // Fichier → on déduit le type et on copie les images pour garder l'historique.
    if p.kind == "file" || p.kind == "image" {
        let src = PathBuf::from(&p.path);
        if !src.is_file() {
            return Err(format!("Fichier introuvable : {}", p.path));
        }
        let ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        match ext.as_str() {
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "avif" => {
                let dst = dir.join(format!("{}.{ext}", p.id));
                std::fs::copy(&src, &dst).map_err(e2s)?;
                p.kind = "image".into();
                p.path = dst.to_string_lossy().into();
            }
            "svg" => {
                p.kind = "svg".into();
                p.content = std::fs::read_to_string(&src).map_err(e2s)?;
            }
            "html" | "htm" => {
                // On garde le chemin : la page est servie avec son dossier (CSS/JS relatifs).
                p.kind = "html".into();
                p.content = String::new();
            }
            "mp4" | "webm" | "mov" | "m4v" | "ogv" => p.kind = "video".into(),
            "mp3" | "wav" | "ogg" | "oga" | "m4a" | "flac" | "aac" => p.kind = "audio".into(),
            "pdf" => p.kind = "pdf".into(),
            "md" | "markdown" => {
                p.kind = "markdown".into();
                p.content = std::fs::read_to_string(&src).map_err(e2s)?;
            }
            "mmd" | "mermaid" => {
                p.kind = "mermaid".into();
                p.content = std::fs::read_to_string(&src).map_err(e2s)?;
            }
            _ => {
                let txt = std::fs::read_to_string(&src).map_err(|_| "Type de fichier non affichable".to_string())?;
                p.kind = "markdown".into();
                p.content = format!("```{ext}\n{}\n```", txt.chars().take(400_000).collect::<String>());
            }
        }
    }
    std::fs::write(dir.join(format!("{}.json", p.id)), serde_json::to_string(&p).map_err(e2s)?).map_err(e2s)?;
    let _ = app.emit("deck-preview", &p);
    Ok(p)
}

fn tools(project_id: &str) -> Value {
    let mut v = base_tools();
    if project_id == crate::organize::ORGANIZER_ID {
        if let Some(arr) = v.as_array_mut() {
            arr.extend(crate::organize::organizer_tools());
        }
    } else if project_id != "free" && !project_id.starts_with("machine:") {
        if let Some(arr) = v.as_array_mut() {
            arr.extend(crate::organize::mcp_tools());
        }
    }
    v
}

fn base_tools() -> Value {
    json!([
      {
        "name": "show",
        "description": "Affiche un contenu visuel dans le panneau « Aperçu » de Balise, à côté de la session de l'utilisateur. À utiliser spontanément dès qu'un visuel aide à comprendre : schéma d'architecture ou d'infrastructure, flux, maquette, comparatif, image, page web. kind=html : page HTML complète et autonome (CSS inline, SVG inline ; idéal pour de beaux schémas soignés avec icônes, couleurs, légendes ; fond sombre conseillé). kind=mermaid : code Mermaid seul (sans ```), pour des flux/séquences simples. kind=svg : document SVG. kind=markdown : texte riche. kind=image ou kind=file : chemin absolu d'un fichier local dans `path` (image, page html d'un site avec son CSS/JS, svg, md, vidéo, audio, pdf). Pour montrer un site du projet, préfère kind=file avec le chemin de index.html : l'utilisateur pourra basculer en vue ordinateur, tablette ou smartphone. kind=url : page web (http://localhost… ou site) dans `url`. Chaque affichage est conservé dans l'historique du projet.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "kind": {"type": "string", "enum": ["html", "mermaid", "svg", "markdown", "image", "file", "url"]},
            "title": {"type": "string", "description": "Titre court affiché au-dessus de l'aperçu"},
            "content": {"type": "string", "description": "Contenu pour html, mermaid, svg, markdown"},
            "path": {"type": "string", "description": "Chemin absolu pour image ou file (page html, image, vidéo, audio, pdf…)"},
            "url": {"type": "string", "description": "Adresse pour kind=url"}
          },
          "required": ["kind", "title"]
        }
      },
      {
        "name": "list_previews",
        "description": "Liste les aperçus déjà affichés pour ce projet (titre, type, date).",
        "inputSchema": {"type": "object", "properties": {}}
      }
    ])
}

fn text_result(t: &str, err: bool) -> Value {
    json!({"content": [{"type": "text", "text": t}], "isError": err})
}

fn handle_rpc(app: &AppHandle, project_id: &str, msg: &Value) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let method = msg.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let params = msg.get("params").cloned().unwrap_or(json!({}));
    let result = match method {
        "initialize" => json!({
            "protocolVersion": params.get("protocolVersion").cloned().unwrap_or(json!("2025-06-18")),
            "capabilities": {"tools": {"listChanged": false}},
            "serverInfo": {"name": "balise", "version": "3.0.0"},
            "instructions": "Balise : utilise l'outil show pour afficher schémas, maquettes, images et pages web dans le panneau Aperçu de l'utilisateur."
        }),
        "ping" => json!({}),
        "tools/list" => json!({"tools": tools(project_id)}),
        "tools/call" => {
            let name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let a = params.get("arguments").cloned().unwrap_or(json!({}));
            let s = |k: &str| a.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
            match name {
                "show" => {
                    let p = Preview {
                        project_id: project_id.to_string(),
                        kind: s("kind"),
                        title: if s("title").is_empty() { "Aperçu".into() } else { s("title") },
                        content: s("content"),
                        path: s("path"),
                        url: s("url"),
                        ..Default::default()
                    };
                    let valid = match p.kind.as_str() {
                        "html" | "mermaid" | "svg" | "markdown" => !p.content.trim().is_empty(),
                        "image" | "file" => !p.path.is_empty(),
                        "url" => p.url.starts_with("http://") || p.url.starts_with("https://"),
                        _ => false,
                    };
                    if !valid {
                        text_result("Paramètres invalides : vérifie kind et content/path/url.", true)
                    } else {
                        match save_preview(app, p) {
                            Ok(p) => text_result(&format!("Affiché dans le panneau Aperçu de Balise (« {} », id {}).", p.title, p.id), false),
                            Err(e) => text_result(&e, true),
                        }
                    }
                }
                "list_previews" => {
                    let l: Vec<String> = list_previews(project_id).iter().map(|p| format!("- {} [{}] {}", p.title, p.kind, p.created)).collect();
                    text_result(if l.is_empty() { "Aucun aperçu." .to_string() } else { l.join("\n") }.as_str(), false)
                }
                other => match crate::organize::mcp_call(app, project_id, other, &a) {
                    Some(Ok(t)) => text_result(&t, false),
                    Some(Err(e)) => text_result(&e, true),
                    None => return Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32602, "message": "outil inconnu"}})),
                },
            }
        }
        _ => return Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": "méthode inconnue"}})),
    };
    Some(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

fn serve_file(req: tiny_http::Request, rest: &str) {
    use tiny_http::{Header, Response, StatusCode};
    use std::io::{Read, Seek, SeekFrom};
    let path_part = rest.split(['?', '#']).next().unwrap_or("");
    let (idx, rel) = path_part.split_once('/').unwrap_or((path_part, ""));
    let root = idx.parse::<usize>().ok().and_then(|i| ROOTS.lock().unwrap().get(i).cloned());
    let Some(root) = root else {
        let _ = req.respond(Response::from_string("not found").with_status_code(404));
        return;
    };
    let rel = pct_decode(rel);
    let mut target = root.clone();
    for seg in rel.split(['/', '\\']) {
        if seg.is_empty() || seg == "." || seg == ".." || seg.contains(':') {
            continue;
        }
        target.push(seg);
    }
    if target.is_dir() {
        target.push("index.html");
    }
    let ok = match (target.canonicalize(), root.canonicalize()) {
        (Ok(t), Ok(r)) => t.starts_with(r) && t.is_file(),
        _ => false,
    };
    if !ok {
        let _ = req.respond(Response::from_string("not found").with_status_code(404));
        return;
    }
    let ext = target.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let Ok(mut f) = std::fs::File::open(&target) else {
        let _ = req.respond(Response::from_string("forbidden").with_status_code(403));
        return;
    };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let h = |k: &str, v: &str| Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap();
    let range = req.headers().iter().find(|x| x.field.equiv("Range")).map(|x| x.value.as_str().to_string());
    let headers = vec![h("Content-Type", mime(&ext)), h("Cache-Control", "no-store"), h("Accept-Ranges", "bytes"),
        // Page affichée isolée (origine opaque) : elle ne peut ni lire d'autres fichiers ni appeler les outils.
        h("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads"),
        h("X-Content-Type-Options", "nosniff")];
    if let Some(r) = range.and_then(|r| r.strip_prefix("bytes=").map(|x| x.to_string())) {
        let (a, b) = r.split_once('-').unwrap_or(("0", ""));
        let start: u64 = a.parse().unwrap_or(0);
        let end: u64 = b.parse().unwrap_or(len.saturating_sub(1)).min(len.saturating_sub(1));
        if start <= end && start < len {
            let n = end - start + 1;
            let _ = f.seek(SeekFrom::Start(start));
            let mut hs = headers;
            hs.push(h("Content-Range", &format!("bytes {start}-{end}/{len}")));
            let resp = Response::new(StatusCode(206), hs, f.take(n), Some(n as usize), None);
            let _ = req.respond(resp);
            return;
        }
    }
    let resp = Response::new(StatusCode(200), headers, f, Some(len as usize), None);
    let _ = req.respond(resp);
}

fn handle(app: AppHandle, mut req: tiny_http::Request) {
    use tiny_http::{Header, Response};
    let url = req.url().to_string();
    // Protection contre le « DNS rebinding » : seules les requêtes adressées à 127.0.0.1 / localhost sont servies.
    let host_ok = req.headers().iter().find(|h| h.field.equiv("Host")).map(|h| {
        let v = h.value.as_str();
        let host = v.rsplit_once(':').map(|(a, _)| a).unwrap_or(v);
        host == "127.0.0.1" || host == "localhost"
    }).unwrap_or(false);
    if !host_ok {
        let _ = req.respond(Response::from_string("forbidden").with_status_code(403));
        return;
    }
    let fs_prefix = format!("/fs/{}/", fs_token());
    if let Some(rest) = url.strip_prefix(&fs_prefix) {
        let rest = rest.to_string();
        if req.method() == &tiny_http::Method::Get || req.method() == &tiny_http::Method::Head {
            serve_file(req, &rest);
        } else {
            let _ = req.respond(Response::from_string("").with_status_code(405));
        }
        return;
    }
    let mcp_prefix = format!("/mcp/{}/", token());
    let project_id = url.strip_prefix(&mcp_prefix).unwrap_or("").split(['?', '/']).next().unwrap_or("").to_string();
    let ct = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
    // Contexte connu uniquement : un projet existant, le tri automatique, une conversation libre ou une machine.
    let known = project_id == crate::organize::ORGANIZER_ID || project_id == "free"
        || project_id.strip_prefix("machine:").map(|h| !h.is_empty() && h.len() < 128 && !h.contains(['/', '\\', '.'])).unwrap_or(false)
        || (safe_id(&project_id) && app.try_state::<std::sync::Arc<crate::AppState>>().map(|st| st.store.lock().unwrap().projects.iter().any(|p| p.id == project_id)).unwrap_or(false));
    if project_id.is_empty() || !known {
        let _ = req.respond(Response::from_string("not found").with_status_code(404));
        return;
    }
    if req.method() != &tiny_http::Method::Post {
        let _ = req.respond(Response::from_string("").with_status_code(405));
        return;
    }
    let mut body = String::new();
    {
        use std::io::Read;
        let r: &mut dyn Read = req.as_reader();
        let _ = r.take(8 << 20).read_to_string(&mut body);
    }
    let Ok(v) = serde_json::from_str::<Value>(&body) else {
        let _ = req.respond(Response::from_string("{}").with_status_code(400).with_header(ct));
        return;
    };
    let reply = match &v {
        Value::Array(items) => {
            let r: Vec<Value> = items.iter().filter_map(|m| handle_rpc(&app, &project_id, m)).collect();
            if r.is_empty() { None } else { Some(Value::Array(r)) }
        }
        m => handle_rpc(&app, &project_id, m),
    };
    let _ = match reply {
        Some(r) => req.respond(Response::from_string(r.to_string()).with_header(ct)),
        None => req.respond(Response::from_string("").with_status_code(202)),
    };
}

pub fn start(app: AppHandle, preferred: u16) -> u16 {
    token();
    for port in preferred..preferred.saturating_add(30) {
        if let Ok(server) = tiny_http::Server::http(("127.0.0.1", port)) {
            let _ = PORT.set(port);
            std::thread::spawn(move || {
                for req in server.incoming_requests() {
                    let a = app.clone();
                    std::thread::spawn(move || handle(a, req));
                }
            });
            return port;
        }
    }
    0
}

/// Passerelle stdio → HTTP local, lancée par Claude Code (`--mcp-bridge <url>`).
/// Certains antivirus (bouclier web) réécrivent les réponses HTTP locales des requêtes MCP
/// et les rendent illisibles : on relaie donc chaque message JSON-RPC nous-mêmes, en HTTP/1.0
/// avec des en-têtes minimaux.
pub fn bridge_main(url: &str) {
    use std::io::{BufRead, Write};
    // L'adresse (avec son jeton) passe de préférence par l'environnement : invisible dans la liste des processus.
    let from_env = std::env::var("BALISE_MCP_URL").unwrap_or_default();
    let url = if url.is_empty() { from_env.as_str() } else { url };
    let rest = url.strip_prefix("http://").unwrap_or(url);
    let (hostport, path) = match rest.split_once('/') {
        Some((h, p)) => (h.to_string(), format!("/{p}")),
        None => (rest.to_string(), "/".to_string()),
    };
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let reply = match bridge_post(&hostport, &path, line) {
            Ok(body) => body.trim().to_string(),
            Err(e) => match serde_json::from_str::<Value>(line).ok().and_then(|v| v.get("id").cloned()) {
                Some(id) => json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32000, "message": format!("Balise injoignable : {e}")}}).to_string(),
                None => String::new(),
            },
        };
        if !reply.is_empty() {
            let _ = writeln!(out, "{reply}");
            let _ = out.flush();
        }
    }
}

fn bridge_post(hostport: &str, path: &str, body: &str) -> Result<String, String> {
    use std::io::{Read, Write};
    let mut s = std::net::TcpStream::connect(hostport).map_err(|e| e.to_string())?;
    let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(60)));
    let req = format!(
        "POST {path} HTTP/1.0\r\nHost: {hostport}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    s.write_all(req.as_bytes()).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    s.read_to_end(&mut buf).map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&buf).to_string();
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((text.as_str(), ""));
    let ok = head.split_whitespace().nth(1).map(|c| c.starts_with('2')).unwrap_or(false);
    if !ok {
        return Err(head.lines().next().unwrap_or("réponse invalide").to_string());
    }
    Ok(body.to_string())
}
