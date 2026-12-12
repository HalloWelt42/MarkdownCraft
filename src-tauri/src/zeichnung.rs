//! Mitgelieferte Zeichnungs-Anwendung: liegt als Ressource `zeichnung/` im Paket (Quelle `vendor/zeichnung`, siehe
//! `bundle.resources` in `tauri.conf.json`) und wird über ein eigenes Schema ausgeliefert. So hat sie eine feste
//! Adresse (`zeichnung://localhost/`, unter Windows `http://zeichnung.localhost/`), einen eigenen Ursprung ohne
//! Zugriff auf die Befehle der App und eigene Sicherheitsregeln, die nur ihre eigenen Dateien erlauben.
//! Gegenstück in der Oberfläche: `src/oberflaeche/tauri/zeichnung.ts`.

use std::fs;
use std::path::Path;

use tauri::http::{header, Response, StatusCode};

use crate::pfade;

/// Name des Schemas; die Oberfläche bildet daraus die Adresse (`convertFileSrc('', SCHEMA)`).
pub const SCHEMA: &str = "zeichnung";
/// Ordner der Anwendung in den Ressourcen des Pakets (Ziel des Eintrags in `bundle.resources`).
pub const ORDNER: &str = "zeichnung";
/// Startseite, wenn die Adresse auf einen Ordner zeigt.
const STARTSEITE: &str = "index.html";

/// Sicherheitsregeln der Anwendung selbst: nichts von außen, nur ihre eigenen Dateien, Daten- und Blob-Adressen.
/// Skripte im Dokument und `eval` braucht die Anwendung; sie läuft in eigenem Ursprung ohne Befehle der App.
const CSP: &str = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; \
                   style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; \
                   connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' data: blob:; \
                   object-src 'none'; base-uri 'self'";

/// Herkunft der Anwendung für `frame-src` der App (WebView2 bildet eigene Schemata auf `http://<schema>.localhost` ab).
pub fn herkunft() -> String {
    if cfg!(windows) {
        format!("http://{SCHEMA}.localhost")
    } else {
        format!("{SCHEMA}://localhost")
    }
}

/// Medientyp nach Endung; die Anwendung bringt nur gewöhnliche Webdateien mit.
pub fn medientyp(pfad: &Path) -> &'static str {
    let endung = pfad.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    match endung.as_deref() {
        Some("html" | "htm") => "text/html; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json" | "map") => "application/json",
        Some("xml") => "application/xml",
        Some("txt") => "text/plain; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        Some("ttf") => "font/ttf",
        Some("otf") => "font/otf",
        Some("wasm") => "application/wasm",
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        _ => "application/octet-stream",
    }
}

/// Relativer Pfad aus dem Pfad der Anfrage: dekodiert, ohne führenden Schrägstrich, Ordner zeigen auf die Startseite.
fn relativer_pfad(uri_pfad: &str) -> Option<String> {
    let dekodiert = percent_encoding::percent_decode_str(uri_pfad).decode_utf8().ok()?;
    let rel = dekodiert.trim_start_matches('/');
    Some(if rel.is_empty() || rel.ends_with('/') { format!("{rel}{STARTSEITE}") } else { rel.to_owned() })
}

fn leer(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder().status(status).body(Vec::new()).unwrap_or_default()
}

/// Antwort auf eine Anfrage an das Schema. Pfade werden wie in den Bereichen geprüft: nichts verlässt den Ordner.
/// Ohne mitgelieferte Anwendung (Paket ohne `vendor/zeichnung`) gibt es 404; die Oberfläche meldet dann, dass sich
/// die Anwendung nicht meldet.
pub fn antwort(wurzel: Option<&Path>, uri_pfad: &str) -> Response<Vec<u8>> {
    let Some(wurzel) = wurzel.and_then(|w| w.canonicalize().ok()) else { return leer(StatusCode::NOT_FOUND) };
    let Some(rel) = relativer_pfad(uri_pfad) else { return leer(StatusCode::BAD_REQUEST) };
    let Ok(datei) = pfade::aufloesen(&wurzel, &rel) else { return leer(StatusCode::FORBIDDEN) };
    if !datei.is_file() {
        return leer(StatusCode::NOT_FOUND);
    }
    match fs::read(&datei) {
        Ok(daten) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, medientyp(&datei))
            .header(header::CONTENT_SECURITY_POLICY, CSP)
            .header("X-Content-Type-Options", "nosniff")
            .body(daten)
            .unwrap_or_else(|_| leer(StatusCode::INTERNAL_SERVER_ERROR)),
        Err(_) => leer(StatusCode::NOT_FOUND),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ordner() -> tempfile::TempDir {
        let ordner = tempfile::tempdir().unwrap();
        fs::write(ordner.path().join("index.html"), "<!doctype html>").unwrap();
        fs::create_dir(ordner.path().join("js")).unwrap();
        fs::write(ordner.path().join("js").join("app min.js"), "1").unwrap();
        ordner
    }

    #[test]
    fn liefert_dateien_mit_typ_und_eigenen_sicherheitsregeln() {
        let o = ordner();
        let start = antwort(Some(o.path()), "/");
        assert_eq!(start.status(), StatusCode::OK);
        assert_eq!(start.headers()[header::CONTENT_TYPE], "text/html; charset=utf-8");
        assert!(start.headers()[header::CONTENT_SECURITY_POLICY].to_str().unwrap().starts_with("default-src 'self'"));
        assert_eq!(antwort(Some(o.path()), "").body(), b"<!doctype html>");
        let skript = antwort(Some(o.path()), "/js/app%20min.js");
        assert_eq!(skript.status(), StatusCode::OK);
        assert_eq!(skript.headers()[header::CONTENT_TYPE], "text/javascript; charset=utf-8");
    }

    #[test]
    fn nichts_ausserhalb_und_ohne_anwendung_nur_404() {
        let o = ordner();
        assert_eq!(antwort(Some(o.path()), "/../geheim.txt").status(), StatusCode::FORBIDDEN);
        assert_eq!(antwort(Some(o.path()), "/js/%2e%2e/%2e%2e/x").status(), StatusCode::FORBIDDEN);
        assert_eq!(antwort(Some(o.path()), "/fehlt.js").status(), StatusCode::NOT_FOUND);
        assert_eq!(antwort(Some(o.path()), "/js").status(), StatusCode::NOT_FOUND);
        assert_eq!(antwort(Some(&o.path().join("fehlt")), "/").status(), StatusCode::NOT_FOUND);
        assert_eq!(antwort(None, "/").status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn herkunft_passt_zur_plattform() {
        let h = herkunft();
        assert!(h == "zeichnung://localhost" || h == "http://zeichnung.localhost");
    }
}
