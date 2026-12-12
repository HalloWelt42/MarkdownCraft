//! Schema `klartext-sync`: der Weg der Webansicht zum Sync-Dienst. `fetch`, Bilder, Ton und eingebettete Dateien rufen
//! `klartext-sync://localhost/api/v1/...` (unter Windows `http://klartext-sync.localhost/...`); `zugang.rs` reicht an die
//! eingestellte Herkunft weiter und setzt den Geräteschlüssel. Gegenstück in der Oberfläche: `appWeg` in
//! `src/ablage/anbindung.ts`.
//!
//! Schutz vor fremden Seiten in derselben Webansicht (eingebettete Dienste): Antworten tragen die Freigabe für fremde
//! Herkunft (CORS) nur für die eigene Oberfläche, eine fremde `Origin` wird abgewiesen, und alles außer Lesen braucht
//! die Wegmarke dieses Starts im Kopf `X-Klartext-Weg`; sie kennt nur die Oberfläche über ihren Befehl.
//! Bittet die Webansicht um einen Ausschnitt (`Range`, Ton und Video), liefert ihn diese Seite, wenn der Dienst die
//! ganze Datei schickt.

use tauri::http::{header, Request, Response, StatusCode};

use crate::zugang::{Anfrage, Antwort, Zugang};
#[cfg(test)]
use crate::zugang::KOPF_ANMELDUNG;

/// Name des Schemas; die Oberfläche bildet daraus die Adresse (`convertFileSrc('', SCHEMA)`).
pub const SCHEMA: &str = "klartext-sync";
/// Kopf mit der Wegmarke für schreibende Anfragen.
pub const KOPF_MARKE: &str = "X-Klartext-Weg";
const METHODEN: &str = "GET, HEAD, PUT, POST";
const ERLAUBTE_KOEPFE: &str = "Content-Type, If-None-Match, If-Match, Range, X-Klartext-Geraet, X-Klartext-Basis, X-Klartext-Weg, X-Klartext-Ziel";
const SICHTBARE_KOEPFE: &str = "ETag, X-Klartext-Fassung, X-Klartext-Anmeldung, Content-Range, Accept-Ranges, Retry-After";

/// Herkunft des Schemas für die Sicherheitsregeln der Webansicht (WebView2 bildet eigene Schemata auf `http://<schema>.localhost` ab).
pub fn herkunft() -> String {
    if cfg!(windows) {
        format!("http://{SCHEMA}.localhost")
    } else {
        format!("{SCHEMA}://localhost")
    }
}

/// Herkünfte der eigenen Oberfläche: das Schema der App und im Entwicklungsbetrieb die Adresse des Entwicklungsservers.
pub fn eigene_urspruenge(entwicklung: Option<&tauri::Url>) -> Vec<String> {
    let mut liste = vec!["tauri://localhost".to_owned(), "http://tauri.localhost".to_owned(), "https://tauri.localhost".to_owned()];
    if let Some(adresse) = entwicklung {
        liste.push(adresse.origin().ascii_serialization());
    }
    liste
}

/// Eigene Herkünfte und Wegmarke dieses Starts.
pub struct Weg {
    pub urspruenge: Vec<String>,
    pub marke: String,
}

fn antwort_bauen(status: u16, koepfe: &[(String, String)], rumpf: Vec<u8>, herkunft: Option<&str>) -> Response<Vec<u8>> {
    let mut bau = Response::builder().status(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY));
    for (name, wert) in koepfe {
        bau = bau.header(name.as_str(), wert.as_str());
    }
    if let Some(h) = herkunft {
        bau = bau.header(header::ACCESS_CONTROL_ALLOW_ORIGIN, h).header(header::ACCESS_CONTROL_EXPOSE_HEADERS, SICHTBARE_KOEPFE);
    }
    bau.header(header::VARY, "Origin").header("X-Content-Type-Options", "nosniff").body(rumpf).unwrap_or_default()
}

/// Ausschnitt `bytes=a-b`, `bytes=a-` oder `bytes=-n` einer ganzen Datei; None bei anderer oder unpassender Angabe.
pub fn ausschnitt(range: &str, laenge: usize) -> Option<(usize, usize)> {
    let (von, bis) = range.trim().strip_prefix("bytes=")?.split_once('-')?;
    if laenge == 0 || von.contains(',') || bis.contains(',') {
        return None;
    }
    let (von, bis) = match (von.trim(), bis.trim()) {
        ("", n) => {
            let n: usize = n.parse().ok()?;
            (laenge.checked_sub(n.min(laenge))?, laenge - 1)
        }
        (a, "") => (a.parse().ok()?, laenge - 1),
        (a, b) => (a.parse().ok()?, b.parse::<usize>().ok()?.min(laenge - 1)),
    };
    (von <= bis && von < laenge).then_some((von, bis))
}

/// Antwort auf eine Anfrage an das Schema.
pub fn antwort(weg: &Weg, zugang: &Zugang, anfrage: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let (teile, rumpf) = anfrage.into_parts();
    let koepfe = &teile.headers;
    let herkunft = koepfe.get(header::ORIGIN).and_then(|w| w.to_str().ok());
    if herkunft.is_some_and(|h| !weg.urspruenge.iter().any(|u| u == h)) {
        return antwort_bauen(403, &[], Vec::new(), None);
    }
    let methode = teile.method.as_str();
    if methode == "OPTIONS" {
        let freigabe = [
            (header::ACCESS_CONTROL_ALLOW_METHODS.to_string(), METHODEN.to_owned()),
            (header::ACCESS_CONTROL_ALLOW_HEADERS.to_string(), ERLAUBTE_KOEPFE.to_owned()),
            (header::ACCESS_CONTROL_MAX_AGE.to_string(), "600".to_owned()),
        ];
        return antwort_bauen(204, &freigabe, Vec::new(), herkunft);
    }
    if !matches!(methode, "GET" | "HEAD" | "PUT" | "POST") {
        return antwort_bauen(405, &[], Vec::new(), herkunft);
    }
    let lesend = matches!(methode, "GET" | "HEAD");
    if !lesend && koepfe.get(KOPF_MARKE).and_then(|w| w.to_str().ok()) != Some(weg.marke.as_str()) {
        return antwort_bauen(403, &[], Vec::new(), herkunft);
    }
    let ziel = teile.uri.path_and_query().map_or_else(|| teile.uri.path().to_owned(), |p| p.as_str().to_owned());
    let bereich = koepfe.get(header::RANGE).and_then(|w| w.to_str().ok()).map(str::to_owned);
    let weiter = Anfrage {
        methode: methode.to_owned(),
        ziel,
        koepfe: koepfe.iter().filter_map(|(n, w)| Some((n.as_str().to_owned(), w.to_str().ok()?.to_owned()))).collect(),
        rumpf,
    };
    let Antwort { status, mut koepfe, mut rumpf } = zugang.weiterleiten(&weiter);
    // Ausschnitt selbst bilden, wenn der Dienst die ganze Datei schickt (Ton und Video springen damit).
    if let (200, Some(bereich), true) = (status, bereich.as_deref(), methode == "GET") {
        if let Some((von, bis)) = ausschnitt(bereich, rumpf.len()) {
            let laenge = rumpf.len();
            rumpf = rumpf[von..=bis].to_vec();
            koepfe.retain(|(n, _)| !n.eq_ignore_ascii_case("content-range") && !n.eq_ignore_ascii_case("accept-ranges"));
            koepfe.push((header::CONTENT_RANGE.to_string(), format!("bytes {von}-{bis}/{laenge}")));
            koepfe.push((header::ACCEPT_RANGES.to_string(), "bytes".to_owned()));
            return antwort_bauen(206, &koepfe, rumpf, herkunft);
        }
    }
    antwort_bauen(status, &koepfe, rumpf, herkunft)
}

/// Ob die Antwort statt des Dienstes eine nötige Anmeldung meldet.
#[cfg(test)]
pub fn meldet_anmeldung(antwort: &Response<Vec<u8>>) -> bool {
    antwort.headers().get(KOPF_ANMELDUNG).is_some_and(|w| w == "noetig")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ausschnitte_wie_im_standard() {
        assert_eq!(ausschnitt("bytes=0-9", 100), Some((0, 9)));
        assert_eq!(ausschnitt("bytes=90-", 100), Some((90, 99)));
        assert_eq!(ausschnitt("bytes=-10", 100), Some((90, 99)));
        assert_eq!(ausschnitt("bytes=-500", 100), Some((0, 99)));
        assert_eq!(ausschnitt("bytes=50-500", 100), Some((50, 99)));
        assert_eq!(ausschnitt("bytes=100-", 100), None);
        assert_eq!(ausschnitt("bytes=5-1", 100), None);
        assert_eq!(ausschnitt("bytes=0-1,4-5", 100), None);
        assert_eq!(ausschnitt("zeilen=0-1", 100), None);
        assert_eq!(ausschnitt("bytes=0-1", 0), None);
    }

    #[test]
    fn herkunft_passt_zur_plattform() {
        let h = herkunft();
        assert!(h == "klartext-sync://localhost" || h == "http://klartext-sync.localhost");
        let entwicklung = tauri::Url::parse("http://127.0.0.1:1473/pfad").unwrap();
        assert!(eigene_urspruenge(Some(&entwicklung)).contains(&"http://127.0.0.1:1473".to_owned()));
        assert!(!eigene_urspruenge(None).iter().any(|u| u.starts_with("http://127")));
    }
}
