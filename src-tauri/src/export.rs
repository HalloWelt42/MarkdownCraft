//! Fertige Exporte in Stücken sichern: Die Oberfläche lässt den Ort im Speicherdialog wählen
//! (`export_beginnen`), schickt die Datei in Stücken (`export_anhaengen`) und schließt ab (`export_abschliessen`) oder
//! verwirft (`export_verwerfen`). So liegt ein großes ZIP nie als Ganzes in einer Nachricht oder im Speicher der App.
//! Geschrieben wird in eine Zwischendatei neben dem Ziel; erst beim Abschließen rückt sie an seine Stelle. Unter dem
//! gewählten Namen steht also nie ein halber Export, und eine Datei, die dort schon lag, bleibt bis dahin unberührt.

use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tempfile::NamedTempFile;

use crate::fehler::{Ergebnis, Fehler, FehlerArt};

struct Lauf {
    ziel: PathBuf,
    zwischen: NamedTempFile,
}

/// Exporte, die gerade geschrieben werden, je Kennung. Was verworfen wird oder liegen bleibt, löscht seine
/// Zwischendatei beim Wegräumen selbst.
#[derive(Default)]
pub struct Exporte(Mutex<HashMap<String, Lauf>>);

fn unbekannt() -> Fehler {
    Fehler::neu(FehlerArt::NichtGefunden)
}

impl Exporte {
    fn laeufe(&self) -> MutexGuard<'_, HashMap<String, Lauf>> {
        self.0.lock().unwrap_or_else(|vergiftet| vergiftet.into_inner())
    }

    /// Beginnt einen Export nach `ziel` (absoluter Pfad aus dem Speicherdialog); liefert die Kennung der weiteren Schritte.
    pub fn beginnen(&self, ziel: PathBuf) -> Ergebnis<String> {
        let ordner = ziel.parent().filter(|o| !o.as_os_str().is_empty()).ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?;
        let zwischen = crate::bereiche::zwischendatei(ordner)?;
        let kennung = uuid::Uuid::new_v4().to_string();
        self.laeufe().insert(kennung.clone(), Lauf { ziel, zwischen });
        Ok(kennung)
    }

    /// Hängt das nächste Stück an.
    pub fn anhaengen(&self, kennung: &str, daten: &[u8]) -> Ergebnis<()> {
        let mut laeufe = self.laeufe();
        let lauf = laeufe.get_mut(kennung).ok_or_else(unbekannt)?;
        lauf.zwischen.write_all(daten)?;
        Ok(())
    }

    /// Schreibt fest und rückt die Datei an ihren Platz; liefert ihren Pfad.
    pub fn abschliessen(&self, kennung: &str) -> Ergebnis<PathBuf> {
        let lauf = self.laeufe().remove(kennung).ok_or_else(unbekannt)?;
        lauf.zwischen.as_file().sync_all()?;
        lauf.zwischen.persist(&lauf.ziel).map_err(|f| Fehler::from(f.error))?;
        Ok(lauf.ziel)
    }

    /// Verwirft einen Export samt Zwischendatei; eine unbekannte Kennung ist schon verworfen.
    pub fn verwerfen(&self, kennung: &str) {
        self.laeufe().remove(kennung);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn dateien(ordner: &std::path::Path) -> Vec<String> {
        let mut namen: Vec<String> = fs::read_dir(ordner).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        namen.sort();
        namen
    }

    #[test]
    fn stuecke_ergeben_die_datei_erst_beim_abschliessen() {
        let ordner = tempfile::tempdir().unwrap();
        let ziel = ordner.path().join("Bericht.zip");
        let exporte = Exporte::default();
        let kennung = exporte.beginnen(ziel.clone()).unwrap();
        exporte.anhaengen(&kennung, b"PK\x03\x04").unwrap();
        exporte.anhaengen(&kennung, &[7u8; 3_000_000]).unwrap();
        exporte.anhaengen(&kennung, b"").unwrap();
        assert!(!ziel.exists(), "vor dem Abschließen steht nichts unter dem Namen");
        let pfad = exporte.abschliessen(&kennung).unwrap();
        assert_eq!(pfad, ziel);
        let inhalt = fs::read(&ziel).unwrap();
        assert_eq!(inhalt.len(), 4 + 3_000_000);
        assert_eq!(&inhalt[..4], b"PK\x03\x04");
        assert_eq!(dateien(ordner.path()), vec!["Bericht.zip"], "keine Zwischendatei bleibt liegen");
        assert_eq!(exporte.anhaengen(&kennung, b"x").unwrap_err().art, FehlerArt::NichtGefunden);
    }

    #[cfg(unix)]
    #[test]
    fn rechte_wie_jede_neue_datei() {
        use std::os::unix::fs::PermissionsExt;
        let ordner = tempfile::tempdir().unwrap();
        let exporte = Exporte::default();
        let kennung = exporte.beginnen(ordner.path().join("Bild.png")).unwrap();
        let pfad = exporte.abschliessen(&kennung).unwrap();
        // 0666 abzüglich umask, nie die 0600 einer Zwischendatei.
        assert_ne!(fs::metadata(pfad).unwrap().permissions().mode() & 0o077, 0);
    }

    #[test]
    fn eine_vorhandene_datei_bleibt_bis_zum_abschliessen_und_beim_verwerfen() {
        let ordner = tempfile::tempdir().unwrap();
        let ziel = ordner.path().join("Bericht.pdf");
        fs::write(&ziel, b"alt").unwrap();
        let exporte = Exporte::default();
        let verworfen = exporte.beginnen(ziel.clone()).unwrap();
        exporte.anhaengen(&verworfen, b"halb").unwrap();
        exporte.verwerfen(&verworfen);
        exporte.verwerfen(&verworfen);
        assert_eq!(fs::read(&ziel).unwrap(), b"alt");
        assert_eq!(dateien(ordner.path()), vec!["Bericht.pdf"]);

        let neu = exporte.beginnen(ziel.clone()).unwrap();
        exporte.anhaengen(&neu, b"neu").unwrap();
        assert_eq!(fs::read(&ziel).unwrap(), b"alt");
        exporte.abschliessen(&neu).unwrap();
        assert_eq!(fs::read(&ziel).unwrap(), b"neu");
    }

    #[test]
    fn ohne_ordner_oder_mit_unbekannter_kennung_nichts() {
        let exporte = Exporte::default();
        assert_eq!(exporte.beginnen(PathBuf::from("Bericht.zip")).unwrap_err().art, FehlerArt::UngueltigerName);
        assert_eq!(exporte.abschliessen("gibt-es-nicht").unwrap_err().art, FehlerArt::NichtGefunden);
        let weg = tempfile::tempdir().unwrap().path().join("fehlt").join("Bericht.zip");
        assert_eq!(exporte.beginnen(weg).unwrap_err().art, FehlerArt::NichtGefunden);
    }
}
