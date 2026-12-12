//! Fehler der Ablage mit fester Art, wie sie `src/ablage/schnittstelle.ts` kennt. Die Oberfläche formuliert die
//! Meldung selbst aus der Art; der rohe Text bleibt nur als `ursache` für Protokolle.

use std::io;

use serde::Serialize;

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FehlerArt {
    NichtGefunden,
    KeineBerechtigung,
    Konflikt,
    ExistiertSchon,
    AblageVoll,
    /// Die Datei ist über der Größengrenze des Dateisystems; der Speicher selbst ist nicht voll.
    ZuGross,
    UngueltigerName,
    Abgebrochen,
    Unbekannt,
}

#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct Fehler {
    pub art: FehlerArt,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pfad: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ursache: Option<String>,
}

pub type Ergebnis<T> = Result<T, Fehler>;

impl Fehler {
    pub fn neu(art: FehlerArt) -> Self {
        Self { art, pfad: None, ursache: None }
    }

    pub fn mit_pfad(mut self, pfad: &str) -> Self {
        if self.pfad.is_none() {
            self.pfad = Some(pfad.to_owned());
        }
        self
    }

    pub fn mit_ursache(mut self, ursache: impl std::fmt::Display) -> Self {
        self.ursache = Some(ursache.to_string());
        self
    }
}

impl From<io::Error> for Fehler {
    fn from(fehler: io::Error) -> Self {
        let art = match fehler.kind() {
            io::ErrorKind::NotFound | io::ErrorKind::NotADirectory | io::ErrorKind::IsADirectory => FehlerArt::NichtGefunden,
            io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => FehlerArt::KeineBerechtigung,
            io::ErrorKind::AlreadyExists | io::ErrorKind::DirectoryNotEmpty => FehlerArt::ExistiertSchon,
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => FehlerArt::AblageVoll,
            io::ErrorKind::FileTooLarge => FehlerArt::ZuGross,
            io::ErrorKind::InvalidFilename | io::ErrorKind::InvalidInput => FehlerArt::UngueltigerName,
            _ => FehlerArt::Unbekannt,
        };
        Fehler::neu(art).mit_ursache(fehler)
    }
}

impl From<tauri::Error> for Fehler {
    fn from(fehler: tauri::Error) -> Self {
        Fehler::neu(FehlerArt::Unbekannt).mit_ursache(fehler)
    }
}

/// Fehler mit Pfad aus einer Ein-/Ausgabe-Ausnahme.
pub fn bei(pfad: &str) -> impl FnOnce(io::Error) -> Fehler + '_ {
    move |fehler| Fehler::from(fehler).mit_pfad(pfad)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn art(kind: io::ErrorKind) -> FehlerArt {
        Fehler::from(io::Error::from(kind)).art
    }

    #[test]
    fn zu_gross_ist_nicht_voll() {
        // Eine Datei über der Grenze des Dateisystems ist zu groß; "voll" hieße, Platz freigeben hilft.
        assert_eq!(art(io::ErrorKind::FileTooLarge), FehlerArt::ZuGross);
        assert_eq!(art(io::ErrorKind::StorageFull), FehlerArt::AblageVoll);
        assert_eq!(art(io::ErrorKind::QuotaExceeded), FehlerArt::AblageVoll);
        // Die Oberfläche liest die Art wie die des Sync-Dienstes
        assert_eq!(serde_json::to_value(FehlerArt::ZuGross).unwrap(), "zu_gross");
    }
}
