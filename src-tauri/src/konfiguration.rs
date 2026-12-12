//! Konfiguration der App in der Form von `/markdowncraft-konfiguration.json` der Web-App (`{ "syncDienst": "https://..." }`),
//! dazu `cloud`, die Adresse der Cloud, deren Seite Geräte die App für den Code zum Koppeln öffnet. Gekoppelt
//! wird beim Proxy vor dem Sync-Dienst (`proxy.rs`); Felder früherer Fassungen wie `kopplungFuer` überliest die App.
//! Dazu kommen die Grenzen der Bilder aus dem Netz als Zahlen, mit denselben Namen und Vorgaben wie die
//! Einstellungen des Sync-Dienstes (`netzbildHoechstensMb`, `netzbildZeitgrenzeS`, `abrufUmleitungen`; fehlt eine, gilt
//! `netzbild::VORGABE`). Eine ungültige Zahl überliest die App, statt die ganze Datei zu verwerfen.
//!
//! Die Vorbelegung kommt aus den Ressourcen des Pakets; die Einstellung in den App-Daten hält Feld für Feld nur, was der
//! Mensch davon abweichend eingetragen hat (ein leerer Text heißt: bewusst ohne). So erreichen neue Werte einer
//! Vorbelegung auch Rechner, auf denen etwas anderes geändert wurde. Im Code steht keine Adresse; ohne beide Dateien
//! arbeitet die App nur lokal. Eine Änderung gilt sofort: Der Weg zum Dienst (`zugang.rs`) bekommt die neuen Ziele, die
//! Webansicht erreicht den Dienst ohnehin nur über das eigene Schema.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use tauri::Url;

use crate::fehler::{Ergebnis, Fehler, FehlerArt};
use crate::cloud;
use crate::netz::{self, Fristen, Vertrauen};
use crate::vorbelegung::Zahlart;
use crate::zugang::{self, Ziele, KOPF_SITZUNG, SCHNITTSTELLE};

pub const DATEI: &str = "markdowncraft-konfiguration.json";
/// Ordner der Vorbelegung in den Ressourcen des Pakets (`bundle.resources`, Quelle `src-tauri/vorbelegung/`, nicht im
/// Repository). Unsere Version legt dort vor dem Bau ihre `markdowncraft-konfiguration.json` ab; ohne sie bleibt er leer.
pub const VORBELEGUNG_ORDNER: &str = "vorbelegung";

/// Inhalt einer der beiden Dateien. Fehlt ein Feld, gilt das der Vorbelegung; ein leerer Text heißt bewusst ohne.
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Konfiguration {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sync_dienst: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cloud: Option<String>,
    /// Größtes Bild aus dem Netz in MB, wie `MARKDOWNCRAFT_NETZBILD_HOECHSTENS_MB`.
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "positiv")]
    pub netzbild_hoechstens_mb: Option<f64>,
    /// Frist für ein Bild samt Umleitungen in Sekunden, wie `MARKDOWNCRAFT_NETZBILD_ZEITGRENZE_S`.
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "positiv")]
    pub netzbild_zeitgrenze_s: Option<f64>,
    /// So vielen Umleitungen folgt ein Abruf höchstens, wie `MARKDOWNCRAFT_ABRUF_UMLEITUNGEN`.
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "umleitungen")]
    pub abruf_umleitungen: Option<u32>,
}

/// Eine Zahl nach ihrer Art (`vorbelegung::Zahlart`); was dort nicht gilt, steht für die App nicht da.
fn zahl<'de, D: Deserializer<'de>>(d: D, art: Zahlart) -> Result<Option<f64>, D::Error> {
    Ok(art.wert(&Value::deserialize(d)?))
}

fn positiv<'de, D: Deserializer<'de>>(d: D) -> Result<Option<f64>, D::Error> {
    zahl(d, Zahlart::Positiv)
}

fn umleitungen<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u32>, D::Error> {
    Ok(zahl(d, Zahlart::Umleitungen)?.map(|z| z as u32))
}

/// Ein Feld, das die Oberfläche ändern kann.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Feld {
    SyncDienst,
    Cloud,
}

impl Konfiguration {
    fn feld(&mut self, feld: Feld) -> &mut Option<String> {
        match feld {
            Feld::SyncDienst => &mut self.sync_dienst,
            Feld::Cloud => &mut self.cloud,
        }
    }

    /// Was gilt: die Einstellung vor der Vorbelegung, Feld für Feld; leere Texte heißen ohne.
    fn ueber(self, vorbelegung: Konfiguration) -> Konfiguration {
        let wahl = |e: Option<String>, v: Option<String>| e.or(v).map(|w| w.trim().to_owned()).filter(|w| !w.is_empty());
        Konfiguration {
            sync_dienst: wahl(self.sync_dienst, vorbelegung.sync_dienst),
            cloud: wahl(self.cloud, vorbelegung.cloud),
            netzbild_hoechstens_mb: self.netzbild_hoechstens_mb.or(vorbelegung.netzbild_hoechstens_mb),
            netzbild_zeitgrenze_s: self.netzbild_zeitgrenze_s.or(vorbelegung.netzbild_zeitgrenze_s),
            abruf_umleitungen: self.abruf_umleitungen.or(vorbelegung.abruf_umleitungen),
        }
    }

    /// Ziele des Wegs zum Dienst: nur eine gültige Herkunft.
    pub fn ziele(&self) -> Ziele {
        Ziele { sync: self.sync_dienst.as_deref().and_then(herkunft) }
    }

    /// Herkunft der Cloud, deren Seite Geräte die App öffnet; nur eine gültige.
    pub fn cloud_herkunft(&self) -> Option<String> {
        self.cloud.as_deref().and_then(herkunft)
    }
}

/// Adressen für die Oberfläche.
#[derive(Serialize, Default, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Adressen {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sync_dienst: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cloud: Option<String>,
}

impl From<&Konfiguration> for Adressen {
    fn from(k: &Konfiguration) -> Self {
        let sauber = |w: &Option<String>| w.as_deref().map(str::trim).filter(|w| !w.is_empty()).map(str::to_owned);
        Self { sync_dienst: sauber(&k.sync_dienst), cloud: sauber(&k.cloud) }
    }
}

/// Stand für die Oberfläche: was gilt und was die Vorbelegung dieser Version mitbringt.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Stand {
    #[serde(flatten)]
    pub adressen: Adressen,
    pub standard: Adressen,
}

pub struct Orte {
    pub einstellung: PathBuf,
    pub vorbelegung: Option<PathBuf>,
}

fn lesen(pfad: &Path) -> Option<Konfiguration> {
    serde_json::from_slice(&fs::read(pfad).ok()?).ok()
}

fn vorbelegung(orte: &Orte) -> Konfiguration {
    orte.vorbelegung.as_deref().and_then(lesen).unwrap_or_default()
}

/// Was gilt.
pub fn laden(orte: &Orte) -> Konfiguration {
    lesen(&orte.einstellung).unwrap_or_default().ueber(vorbelegung(orte))
}

pub fn stand(orte: &Orte) -> Stand {
    Stand { adressen: Adressen::from(&laden(orte)), standard: Adressen::from(&vorbelegung(orte)) }
}

/// Setzt ein Feld (leer: ohne). Gespeichert wird die Herkunft der Adresse; gleicht sie der Vorbelegung, folgt das Feld
/// wieder ihr. Eine Adresse ohne http oder https ist `UngueltigerName`.
pub fn setzen(orte: &Orte, feld: Feld, wert: Option<&str>) -> Ergebnis<()> {
    let wert = wert.map(str::trim).filter(|w| !w.is_empty());
    let neu = match wert {
        Some(w) => Some(herkunft(w).ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?),
        None => None,
    };
    let mut standard = vorbelegung(orte);
    let standard = standard.feld(feld).as_deref().map(str::trim).filter(|w| !w.is_empty()).and_then(herkunft);
    let mut einstellung = lesen(&orte.einstellung).unwrap_or_default();
    *einstellung.feld(feld) = match neu {
        n if n == standard => None,
        Some(n) => Some(n),
        None => Some(String::new()),
    };
    let daten = serde_json::to_vec_pretty(&einstellung).map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    crate::freigaben::atomar_schreiben(&orte.einstellung, &daten).map_err(Fehler::from)
}

/// Prüft eine Adresse (nur absolut, http oder https) und liefert ihre Herkunft `schema://rechner[:port]`.
pub fn herkunft(adresse: &str) -> Option<String> {
    let url = Url::parse(adresse.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return None;
    }
    Some(url.origin().ascii_serialization())
}

/// Wer unter einer Adresse antwortet.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PruefArt {
    /// Der Sync-Dienst, mit dieser Verbindung erreichbar.
    SyncDienst,
    /// Der Sync-Dienst hinter dem Proxy; er lässt erst ein verbundenes Gerät durch.
    Verbinden,
    /// Die Cloud, nicht der Sync-Dienst.
    Cloud,
    /// Etwas anderes.
    Fremd,
    NichtErreichbar,
}

#[derive(Serialize)]
pub struct Pruefung {
    pub art: PruefArt,
}

fn zustand_lesen(antwort: &mut ureq::http::Response<ureq::Body>) -> Option<Value> {
    serde_json::from_slice(&antwort.body_mut().with_config().limit(1 << 20).read_to_vec().ok()?).ok()
}

/// Fragt den Zustand des Dienstes ab (`/api/v1/zustand` unter der Herkunft der Adresse, wie der Weg der App), mit dem
/// Vertrauen der App (Zertifizierungsstelle oder System, `netz.rs`) und, falls es für diese Herkunft eine Verbindung gibt, mit dem
/// Geräteschlüssel. Antwortet dort kein Sync-Dienst, sieht sie nach, ob es die Cloud ist. Folgt keiner Umleitung.
pub fn pruefen(adresse: &str, frist: Duration, vertrauen: &Vertrauen, schluessel: Option<&str>) -> Ergebnis<Pruefung> {
    let herkunft = herkunft(adresse).ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?;
    let agent = netz::agent(vertrauen, Fristen { gesamt: Some(frist), verbinden: frist, je_lesen: None });
    let mut anfrage = agent.get(format!("{herkunft}{SCHNITTSTELLE}/zustand")).header("accept", "application/json");
    if let Some(s) = schluessel {
        anfrage = anfrage.header(KOPF_SITZUNG, s);
    }
    let Ok(mut antwort) = anfrage.call() else { return Ok(Pruefung { art: PruefArt::NichtErreichbar }) };
    let status = antwort.status().as_u16();
    let art = if status == 401 && zugang::hat_kennzeichen(antwort.headers()) {
        PruefArt::Verbinden
    } else if (200..300).contains(&status) && zustand_lesen(&mut antwort).is_some_and(|w| zugang::ist_zustand(&w)) {
        PruefArt::SyncDienst
    } else if cloud::ist_cloud(&agent, &herkunft) {
        PruefArt::Cloud
    } else {
        PruefArt::Fremd
    };
    Ok(Pruefung { art })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn herkunft_nur_aus_absoluten_adressen() {
        assert_eq!(herkunft("https://markdowncraft.example/api/v1").as_deref(), Some("https://markdowncraft.example"));
        assert_eq!(herkunft("http://rechner:8597").as_deref(), Some("http://rechner:8597"));
        assert_eq!(herkunft("/"), None);
        assert_eq!(herkunft("ftp://x"), None);
        assert_eq!(herkunft("javascript:alert(1)"), None);
    }

    fn orte(ordner: &Path, vorbelegung: &str) -> Orte {
        let datei = ordner.join("vorbelegung.json");
        fs::write(&datei, vorbelegung).unwrap();
        Orte { einstellung: ordner.join("daten").join(DATEI), vorbelegung: Some(datei) }
    }

    #[test]
    fn einstellung_geht_feld_fuer_feld_vor_der_vorbelegung() {
        let ordner = tempfile::tempdir().unwrap();
        let o = orte(ordner.path(), r#"{ "syncDienst": "https://vor.test", "cloud": "https://wolke.test" }"#);
        let alles = Konfiguration { sync_dienst: Some("https://vor.test".into()), cloud: Some("https://wolke.test".into()), ..Default::default() };
        assert_eq!(laden(&o), alles);
        // Eine ältere Einstellung kennt nur den Sync-Dienst: die Cloud kommt aus der Vorbelegung.
        fs::create_dir_all(ordner.path().join("daten")).unwrap();
        fs::write(&o.einstellung, r#"{ "syncDienst": "https://markdowncraft.test/" }"#).unwrap();
        assert_eq!(laden(&o).sync_dienst.as_deref(), Some("https://markdowncraft.test/"));
        assert_eq!(laden(&o).cloud.as_deref(), Some("https://wolke.test"));
        setzen(&o, Feld::SyncDienst, Some("  ")).unwrap();
        assert_eq!(laden(&o).sync_dienst, None, "bewusst ohne Sync-Dienst, auch gegen die Vorbelegung");
        setzen(&o, Feld::SyncDienst, Some("https://vor.test/pfad")).unwrap();
        assert_eq!(lesen(&o.einstellung).unwrap(), Konfiguration::default(), "gleich der Vorbelegung: das Feld folgt ihr wieder");
        setzen(&o, Feld::Cloud, Some("https://andere.test:8443/x")).unwrap();
        assert_eq!(laden(&o).cloud.as_deref(), Some("https://andere.test:8443"));
        assert!(setzen(&o, Feld::Cloud, Some("andere.test")).is_err());
        let s = stand(&o);
        assert_eq!(s.adressen.cloud.as_deref(), Some("https://andere.test:8443"));
        assert_eq!(s.standard.cloud.as_deref(), Some("https://wolke.test"));
        let text = serde_json::to_value(&s).unwrap();
        assert_eq!(text["syncDienst"], "https://vor.test");
        assert_eq!(laden(&o).cloud_herkunft().as_deref(), Some("https://andere.test:8443"));
    }

    /// Vorbelegung und Einstellung einer früheren Fassung nennen noch `kopplungFuer`. Die App startet damit wie
    /// ohne das Feld und schreibt es beim nächsten Setzen nicht mehr mit.
    #[test]
    fn ein_frueheres_feld_kopplung_fuer_wird_ueberlesen() {
        let ordner = tempfile::tempdir().unwrap();
        let o = orte(ordner.path(), r#"{ "syncDienst": "https://vor.test", "cloud": "https://wolke.test", "kopplungFuer": "Proxy Pi" }"#);
        fs::create_dir_all(ordner.path().join("daten")).unwrap();
        fs::write(&o.einstellung, r#"{ "cloud": "https://andere.test", "kopplungFuer": "Proxy" }"#).unwrap();
        let k = laden(&o);
        assert_eq!(k, Konfiguration { sync_dienst: Some("https://vor.test".into()), cloud: Some("https://andere.test".into()), ..Default::default() });
        assert_eq!(k.ziele(), Ziele { sync: Some("https://vor.test".into()) });
        setzen(&o, Feld::SyncDienst, Some("https://neu.test")).unwrap();
        let geschrieben: Value = serde_json::from_slice(&fs::read(&o.einstellung).unwrap()).unwrap();
        assert_eq!(geschrieben, serde_json::json!({ "syncDienst": "https://neu.test", "cloud": "https://andere.test" }));
        let text = serde_json::to_value(stand(&o)).unwrap();
        assert!(text.get("kopplungFuer").is_none() && text["standard"].get("kopplungFuer").is_none());
    }

    /// Die Grenzen der Bilder aus dem Netz stehen Feld für Feld in derselben Datei; die Einstellung geht der
    /// Vorbelegung vor, eine ungültige Zahl zählt nicht, und beim Setzen einer Adresse bleiben sie stehen.
    #[test]
    fn grenzen_der_bilder_aus_dem_netz() {
        let ordner = tempfile::tempdir().unwrap();
        let o = orte(ordner.path(), r#"{ "syncDienst": "https://vor.test", "netzbildHoechstensMb": 10, "netzbildZeitgrenzeS": 20, "abrufUmleitungen": 2 }"#);
        let k = laden(&o);
        assert_eq!((k.netzbild_hoechstens_mb, k.netzbild_zeitgrenze_s, k.abruf_umleitungen), (Some(10.0), Some(20.0), Some(2)));
        fs::create_dir_all(ordner.path().join("daten")).unwrap();
        fs::write(&o.einstellung, r#"{ "netzbildHoechstensMb": 0.5, "netzbildZeitgrenzeS": "lang", "abrufUmleitungen": 0 }"#).unwrap();
        let k = laden(&o);
        assert_eq!(k.sync_dienst.as_deref(), Some("https://vor.test"), "eine ungültige Zahl verwirft nicht die ganze Datei");
        assert_eq!((k.netzbild_hoechstens_mb, k.netzbild_zeitgrenze_s, k.abruf_umleitungen), (Some(0.5), Some(20.0), Some(0)));
        setzen(&o, Feld::Cloud, Some("https://wolke.test")).unwrap();
        let geschrieben: Value = serde_json::from_slice(&fs::read(&o.einstellung).unwrap()).unwrap();
        assert_eq!(geschrieben, serde_json::json!({ "cloud": "https://wolke.test", "netzbildHoechstensMb": 0.5, "abrufUmleitungen": 0 }));
        for (name, _) in crate::vorbelegung::ZAHLEN {
            fs::write(&o.einstellung, format!(r#"{{ "{name}": 3 }}"#)).unwrap();
            assert_ne!(lesen(&o.einstellung), Some(Konfiguration::default()), "{name} ist ein Feld der Konfiguration");
        }
        let ohne = Orte { einstellung: ordner.path().join("fehlt.json"), vorbelegung: None };
        assert_eq!(laden(&ohne), Konfiguration::default());
    }

    #[test]
    fn ohne_dateien_nur_lokal() {
        let ordner = tempfile::tempdir().unwrap();
        let ohne = Orte { einstellung: ordner.path().join("fehlt.json"), vorbelegung: None };
        assert_eq!(laden(&ohne), Konfiguration::default());
        setzen(&ohne, Feld::SyncDienst, None).unwrap();
        assert_eq!(lesen(&ohne.einstellung), Some(Konfiguration::default()), "ohne Vorbelegung ist leer schon der Standard");
        assert_eq!(laden(&ohne).ziele(), Ziele::default());
        assert_eq!(laden(&ohne).cloud_herkunft(), None);
    }
}
