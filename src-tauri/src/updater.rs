//! Mises à jour automatiques (proposées, ou imposées si la note de version contient [critique]) : Balise lit `latest.json` de la dernière version publiée sur GitHub,
//! vérifie la signature de la mise à jour (clé publique dans tauri.conf.json), l'installe puis redémarre.
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

/// Installation remplaçable automatiquement ? Sous Linux, seule l'AppImage l'est (.deb / .rpm : réinstallation manuelle).
fn can_install() -> bool {
    !cfg!(all(unix, not(target_os = "macos"))) || std::env::var_os("APPIMAGE").is_some()
}

/// Pas de vérification en mode développement ni dans une instance de test isolée.
fn disabled() -> bool {
    cfg!(debug_assertions)
        || std::env::var_os("BALISE_NO_UPDATE").is_some()
        || (std::env::var_os("BALISE_DATA").is_some() && std::env::var_os("BALISE_UPDATE_TEST").is_none())
}

pub async fn check(app: &AppHandle) -> Result<Value, String> {
    if disabled() {
        return Ok(Value::Null);
    }
    let up = app.updater().map_err(|e| e.to_string())?;
    match up.check().await {
        Ok(Some(u)) => Ok(json!({
            "version": u.version,
            "current": u.current_version,
            "notes": u.body.clone().unwrap_or_default(),
            "can_install": can_install(),
            "download": "https://github.com/marqcom/Balise/releases/latest",
        })),
        Ok(None) => Ok(Value::Null),
        Err(e) => Err(e.to_string()),
    }
}

pub async fn install(app: AppHandle) -> Result<(), String> {
    if !can_install() {
        return Err(tr!("Cette installation se met à jour en téléchargeant le nouveau paquet.", "This installation is updated by downloading the new package.").into());
    }
    let up = app.updater().map_err(|e| e.to_string())?;
    let Some(u) = up.check().await.map_err(|e| e.to_string())? else { return Ok(()) };
    let mut done: u64 = 0;
    let a = app.clone();
    u.download_and_install(
        move |chunk, total| {
            done += chunk as u64;
            let _ = a.emit("update-progress", json!({"done": done, "total": total}));
        },
        || {},
    )
    .await
    .map_err(|e| e.to_string())?;
    // Les sessions en cours sont arrêtées proprement avant le redémarrage.
    if let Some(st) = tauri::Manager::try_state::<std::sync::Arc<crate::AppState>>(&app) {
        st.ptys.kill_all();
        st.chats.kill_all();
    }
    app.restart();
}
