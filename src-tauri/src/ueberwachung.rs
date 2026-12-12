//! Überwachen eines offenen Bereichs: Ereignisse des Systems, gebündelt (Verzögerung aus der Oberfläche), übersetzt in
//! Änderungen mit relativem Pfad. Eigene Schreibvorgänge, verborgene Ordner und Zwischendateien werden nicht gemeldet.
//! Die Art ergibt sich aus dem Zustand auf der Platte, nicht aus der Ereignisart allein (macOS meldet ungenau).

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Weak};
use std::time::Duration;

use notify_debouncer_full::notify::event::{EventKind, RemoveKind};
use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, RecommendedCache};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::bereiche::OffenerBereich;
use crate::fehler::{Ergebnis, Fehler, FehlerArt};
use crate::pfade;

pub type Waechter = Debouncer<RecommendedWatcher, RecommendedCache>;

/// Ereignis an die Oberfläche (`src/ablage/tauri.ts`).
pub const EREIGNIS_AENDERUNGEN: &str = "kt://aenderungen";

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Aenderung {
    pub art: &'static str,
    pub pfad: String,
}

#[derive(Serialize, Clone)]
struct Meldung {
    /// Sitzung des offenen Bereichs (`ablage_oeffnen`).
    sitzung: String,
    aenderungen: Vec<Aenderung>,
}

/// Startet die Überwachung (ersetzt eine laufende). Der Rückruf hält den Bereich nur schwach.
pub fn starten(app: AppHandle, sitzung: String, bereich: &Arc<OffenerBereich>, verzoegerung: Duration) -> Ergebnis<()> {
    let schwach: Weak<OffenerBereich> = Arc::downgrade(bereich);
    let mut waechter = new_debouncer(verzoegerung, None, move |ergebnis: DebounceEventResult| {
        let Some(bereich) = schwach.upgrade() else { return };
        let aenderungen = match ergebnis {
            Ok(ereignisse) => {
                let roh: Vec<(EventKind, Vec<PathBuf>, bool)> =
                    ereignisse.iter().map(|e| (e.kind, e.paths.clone(), e.need_rescan())).collect();
                aenderungen_aus(&bereich, &roh)
            }
            // Fehler des Beobachters: alles neu einlesen lassen.
            Err(_) => vec![Aenderung { art: "unklar", pfad: String::new() }],
        };
        if !aenderungen.is_empty() {
            let _ = app.emit(EREIGNIS_AENDERUNGEN, Meldung { sitzung: sitzung.clone(), aenderungen });
        }
    })
    .map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    let modus = if bereich.einzeldatei.is_some() { RecursiveMode::NonRecursive } else { RecursiveMode::Recursive };
    waechter.watch(&bereich.wurzel, modus).map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    *bereich.waechter.lock().unwrap_or_else(|v| v.into_inner()) = Some(waechter);
    Ok(())
}

pub fn beenden(bereich: &OffenerBereich) {
    bereich.waechter.lock().unwrap_or_else(|v| v.into_inner()).take();
}

/// Übersetzt gebündelte Ereignisse; je Pfad eine Änderung, das letzte Ereignis entscheidet.
pub fn aenderungen_aus(bereich: &OffenerBereich, ereignisse: &[(EventKind, Vec<PathBuf>, bool)]) -> Vec<Aenderung> {
    let mut gesehen: BTreeMap<String, &'static str> = BTreeMap::new();
    for (art, pfade_roh, neu_einlesen) in ereignisse {
        if *neu_einlesen {
            return vec![Aenderung { art: "unklar", pfad: String::new() }];
        }
        if matches!(art, EventKind::Access(_)) {
            continue;
        }
        for pfad in pfade_roh {
            let Some(rel) = pfade::relativ(&bereich.wurzel, pfad) else { continue };
            if rel.is_empty() || pfade::ist_verborgen(&rel) {
                continue;
            }
            if bereich.einzeldatei.as_ref().is_some_and(|d| *d != rel) {
                continue;
            }
            if bereich.ist_eigen(pfad) {
                gesehen.remove(&rel);
                continue;
            }
            gesehen.insert(rel, art_von(pfad, art));
        }
    }
    gesehen.into_iter().map(|(pfad, art)| Aenderung { art, pfad }).collect()
}

/// Ordner und verschwundene Einträge unbekannter Art sind "unklar": Die Oberfläche prüft dann alles darunter.
fn art_von(pfad: &std::path::Path, art: &EventKind) -> &'static str {
    match fs::metadata(pfad) {
        Ok(meta) if meta.is_dir() => "unklar",
        Ok(_) if matches!(art, EventKind::Create(_)) => "neu",
        Ok(_) => "geaendert",
        Err(_) if matches!(art, EventKind::Remove(RemoveKind::File)) => "entfernt",
        Err(_) => "unklar",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify_debouncer_full::notify::event::{CreateKind, DataChange, ModifyKind};

    #[test]
    fn eigene_und_verborgene_aenderungen_bleiben_still() {
        let ordner = tempfile::tempdir().unwrap();
        let wurzel = ordner.path().canonicalize().unwrap();
        let b = OffenerBereich::neu(wurzel.clone(), None);
        b.schreiben("eigen.md", b"x", None, false).unwrap();
        fs::write(wurzel.join("fremd.md"), "y").unwrap();
        fs::create_dir(wurzel.join("Ordner")).unwrap();
        let roh = vec![
            (EventKind::Modify(ModifyKind::Data(DataChange::Content)), vec![wurzel.join("eigen.md"), wurzel.join("fremd.md")], false),
            (EventKind::Create(CreateKind::File), vec![wurzel.join(".klartext").join("x.json"), wurzel.join(".kt-schreiben-1")], false),
            (EventKind::Create(CreateKind::Folder), vec![wurzel.join("Ordner")], false),
            (EventKind::Remove(RemoveKind::File), vec![wurzel.join("weg.md")], false),
            (EventKind::Modify(ModifyKind::Any), vec![PathBuf::from("/ganz/woanders.md")], false),
        ];
        let a = aenderungen_aus(&b, &roh);
        // Sortiert nach Pfad (Großbuchstaben zuerst).
        assert_eq!(
            a,
            vec![
                Aenderung { art: "unklar", pfad: "Ordner".into() },
                Aenderung { art: "geaendert", pfad: "fremd.md".into() },
                Aenderung { art: "entfernt", pfad: "weg.md".into() },
            ]
        );
    }
}
