//! Einbettungen (iframe) eingerichteter Anbindungen. Die Sicherheitsregeln (CSP) der Webansicht stehen beim Start fest:
//! Tauri setzt sie aus der Konfiguration als Kopfzeile jeder Seite, und eine Regel im Dokument kann nur weiter
//! einschränken. Darum meldet die Oberfläche die Herkünfte der eingerichteten Anbindungen des Sync-Dienstes
//! (`einbettungen_melden`), die App merkt sie in den App-Daten und nimmt sie beim nächsten Start in `frame-src` auf.
//! Eine neue Anbindung lässt sich also nach einem Neustart einbetten; die Einstellungen bieten ihn an.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::konfiguration::herkunft;

pub const DATEI: &str = "einbettungen.json";

#[derive(Serialize, Deserialize, Default)]
struct Datei {
    #[serde(default)]
    herkuenfte: Vec<String>,
}

/// Nur gültige Herkünfte (`schema://rechner[:port]`, http oder https), sortiert und ohne Doppel.
pub fn bereinigen<S: AsRef<str>>(liste: &[S]) -> Vec<String> {
    liste.iter().filter_map(|a| herkunft(a.as_ref())).collect::<BTreeSet<_>>().into_iter().collect()
}

/// Gemerkte Herkünfte; fehlt die Datei oder ist sie unlesbar, gibt es keine.
pub fn laden(pfad: &Path) -> Vec<String> {
    let Some(datei) = fs::read(pfad).ok().and_then(|d| serde_json::from_slice::<Datei>(&d).ok()) else { return Vec::new() };
    bereinigen(&datei.herkuenfte)
}

pub fn speichern(pfad: &Path, herkuenfte: &[String]) -> std::io::Result<()> {
    let daten = serde_json::to_vec_pretty(&Datei { herkuenfte: herkuenfte.to_vec() }).map_err(std::io::Error::other)?;
    crate::freigaben::atomar_schreiben(pfad, &daten)
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Stand {
    /// Eine gemeldete Herkunft gilt erst nach einem Neustart.
    pub neustart_noetig: bool,
}

/// Neustart nötig, wenn eine gemeldete Herkunft beim Start noch nicht in die CSP kam. Weggefallene bleiben bis
/// zum Neustart erlaubt, das braucht keinen.
pub fn stand(gemeldet: &[String], aktiv: &[String]) -> Stand {
    Stand { neustart_noetig: gemeldet.iter().any(|h| !aktiv.contains(h)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merkt_nur_gueltige_herkuenfte() {
        let ordner = tempfile::tempdir().unwrap();
        let pfad = ordner.path().join(DATEI);
        assert!(laden(&pfad).is_empty());
        let liste = bereinigen(&["https://filme.test/pfad?x=1", "https://filme.test", "javascript:alert(1)", "/", "http://radio.test:8080/"]);
        assert_eq!(liste, vec!["http://radio.test:8080".to_owned(), "https://filme.test".to_owned()]);
        speichern(&pfad, &liste).unwrap();
        assert_eq!(laden(&pfad), liste);
        fs::write(&pfad, "kein json").unwrap();
        assert!(laden(&pfad).is_empty());
    }

    #[test]
    fn neustart_nur_fuer_neue_herkuenfte() {
        let aktiv = vec!["https://a.test".to_owned(), "https://b.test".to_owned()];
        assert!(!stand(&["https://a.test".to_owned()], &aktiv).neustart_noetig);
        assert!(stand(&["https://c.test".to_owned()], &aktiv).neustart_noetig);
        assert!(!stand(&[], &aktiv).neustart_noetig);
    }
}
