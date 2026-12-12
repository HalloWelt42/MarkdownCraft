//! Netz der App zum Sync-Dienst: ein Agent mit geprüftem TLS, der keiner Umleitung folgt. Vertraut wird der Zertifizierungsstelle
//! (Stammzertifikat aus einer Datei: eingestellt in den App-Daten, sonst mitgeliefert in der Vorbelegung des Pakets)
//! oder ohne diese Datei den Zertifikaten des Systems. Die Prüfung der Zertifikate ist nie abgeschaltet; eine
//! unlesbare Datei fällt auf das System zurück und wird gemeldet.
//! Kurze Antworten (Abweisung, Koppeln, Status) liest `json_lesen` für alle Teile gleich.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use ureq::tls::{Certificate, PemItem, RootCerts, TlsConfig};

/// Größte kurze Antwort (Abweisung, Koppeln, Status), die als JSON gelesen wird.
const GROESSTE_MELDUNG: u64 = 64 * 1024;

/// Name der Datei der Zertifizierungsstelle, in den App-Daten wie in der Vorbelegung (`vorbelegung/`, nicht im Repository).
pub const ZERTIFIZIERUNGSSTELLE_DATEI: &str = "zertifizierungsstelle.pem";

/// Wem der Agent bei TLS vertraut.
#[derive(Clone)]
pub enum Vertrauen {
    /// Zertifikate des Systems (samt dort eingetragener eigener Stellen).
    System,
    /// Nur den Stammzertifikaten der Zertifizierungsstelle.
    Zertifizierungsstelle(Arc<Vec<Certificate<'static>>>),
}

impl Vertrauen {
    /// Vertrauen für Abrufe fremder Adressen (Bilder aus dem Netz), der Reihe nach: das System, wie ein Browser
    /// fremden Seiten vertraut, und dazu die Zertifizierungsstelle, falls die App eine hat, für eigene Dienste im Heimnetz. Eine
    /// Zertifizierungsstelle ersetzt hier das System nicht, sonst ließe sich kein Bild einer fremden Seite mehr holen. ureq prüft
    /// eine Verbindung nur gegen eine Quelle; darum versucht der Abruf die nächste, wenn die Prüfung scheitert.
    pub fn fuer_fremde_adressen(&self) -> Vec<Vertrauen> {
        match self {
            Vertrauen::System => vec![Vertrauen::System],
            Vertrauen::Zertifizierungsstelle(_) => vec![Vertrauen::System, self.clone()],
        }
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum VertrauensQuelle {
    Einstellung,
    Vorbelegung,
    System,
}

/// Stand für die Einstellungen.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VertrauensStand {
    pub quelle: VertrauensQuelle,
    /// Eine Datei der Zertifizierungsstelle lag vor, ließ sich aber nicht lesen; dann gilt die nächste Quelle.
    pub unlesbar: bool,
}

/// Warum eine Datei nicht als Zertifizierungsstelle taugt.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PemFehler {
    Unlesbar,
    KeineZertifikate,
    /// Die Datei enthält einen privaten Schlüssel; der kommt nie in die App.
    PrivaterSchluessel,
}

/// Orte der Datei der Zertifizierungsstelle.
pub struct Orte {
    pub einstellung: PathBuf,
    pub vorbelegung: Option<PathBuf>,
}

/// Stammzertifikate aus PEM-Daten. Abgewiesen werden Daten ohne Zertifikat und mit privatem Schlüssel.
pub fn zertifikate(daten: &[u8]) -> Result<Vec<Certificate<'static>>, PemFehler> {
    let mut liste = Vec::new();
    for eintrag in ureq::tls::parse_pem(daten) {
        match eintrag {
            Ok(PemItem::Certificate(c)) => liste.push(c),
            Ok(PemItem::PrivateKey(_)) => return Err(PemFehler::PrivaterSchluessel),
            Ok(_) => {}
            Err(_) => return Err(PemFehler::Unlesbar),
        }
    }
    if liste.is_empty() {
        return Err(PemFehler::KeineZertifikate);
    }
    Ok(liste)
}

fn aus_datei(pfad: &Path) -> Option<Result<Vec<Certificate<'static>>, PemFehler>> {
    let daten = fs::read(pfad).ok()?;
    Some(zertifikate(&daten))
}

/// Einstellung vor Vorbelegung vor System.
pub fn laden(orte: &Orte) -> (Vertrauen, VertrauensStand) {
    let mut unlesbar = false;
    let kandidaten = [(Some(orte.einstellung.as_path()), VertrauensQuelle::Einstellung), (orte.vorbelegung.as_deref(), VertrauensQuelle::Vorbelegung)];
    for (pfad, quelle) in kandidaten {
        match pfad.and_then(aus_datei) {
            Some(Ok(liste)) => return (Vertrauen::Zertifizierungsstelle(Arc::new(liste)), VertrauensStand { quelle, unlesbar }),
            Some(Err(_)) => unlesbar = true,
            None => {}
        }
    }
    (Vertrauen::System, VertrauensStand { quelle: VertrauensQuelle::System, unlesbar })
}

/// Übernimmt die Zertifikate einer gewählten Datei als Einstellung (geprüft, ohne private Schlüssel).
pub fn einstellen(orte: &Orte, quelle: &Path) -> Result<(), PemFehler> {
    let daten = fs::read(quelle).map_err(|_| PemFehler::Unlesbar)?;
    zertifikate(&daten)?;
    crate::freigaben::atomar_schreiben(&orte.einstellung, &daten).map_err(|_| PemFehler::Unlesbar)
}

/// Entfernt die eingestellte Kopie; danach gilt die Vorbelegung bzw. das System.
pub fn zuruecksetzen(orte: &Orte) -> std::io::Result<()> {
    match fs::remove_file(&orte.einstellung) {
        Err(f) if f.kind() != std::io::ErrorKind::NotFound => Err(f),
        _ => Ok(()),
    }
}

/// Fristen einer Art von Anfragen.
#[derive(Clone, Copy)]
pub struct Fristen {
    /// Ganze Anfrage samt Rumpf; None ohne Grenze (große Dateien, Ereignisströme).
    pub gesamt: Option<Duration>,
    pub verbinden: Duration,
    /// Längste Pause zwischen zwei Lesevorgängen.
    pub je_lesen: Option<Duration>,
}

/// Agent mit dem Vertrauen und den Fristen; Statuscodes sind Antworten, keine Fehler, Umleitungen werden nie verfolgt.
pub fn agent(vertrauen: &Vertrauen, fristen: Fristen) -> ureq::Agent {
    let wurzeln = match vertrauen {
        Vertrauen::System => RootCerts::PlatformVerifier,
        Vertrauen::Zertifizierungsstelle(liste) => RootCerts::Specific(liste.clone()),
    };
    let tls = TlsConfig::builder().root_certs(wurzeln).build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .http_status_as_error(false)
        .max_redirects(0)
        .timeout_global(fristen.gesamt)
        .timeout_connect(Some(fristen.verbinden))
        .timeout_per_read(fristen.je_lesen)
        .build()
        .into()
}

/// Rumpf einer kurzen Antwort als JSON, höchstens 64 KiB. Was größer, unlesbar oder kein JSON ist, ergibt `Null`.
pub fn json_lesen(antwort: &mut ureq::http::Response<ureq::Body>) -> Value {
    antwort.body_mut().with_config().limit(GROESSTE_MELDUNG).read_to_vec().ok().and_then(|d| serde_json::from_slice(&d).ok()).unwrap_or(Value::Null)
}

#[cfg(test)]
pub mod tests;
