//! Umzug der App-Daten nach dem Namenswechsel. Die App für den Mac hieß vorher mit der Kennung
//! `de.klartext.wissensraum`; seit MarkdownCraft gilt `io.github.hallowelt42.markdowncraft`. Die Kennung bestimmt die
//! Ordner der App-Daten (Einstellungen, Freigaben, Speicherbereiche, Dokumente) und der Webansicht (Speicher im
//! Browser, Einstellungen der Oberfläche, Ungesendetes). Beim ersten Start mit der neuen Kennung kopiert die App beide
//! Ordner, bevor irgendetwas sie liest oder anlegt. Die alten Ordner bleiben unberührt liegen; gelöscht wird nichts.
//! Den Eintrag im Schlüsselbund nimmt der Umzug nicht mit: Das Gerät koppelt einmal neu mit dem Sync-Dienst.
//!
//! Regeln: Gibt es den neuen Ordner schon, geschieht nichts (auch nicht bei späteren Starts). Kopiert wird erst in einen
//! Nachbarordner, der danach in einem Schritt umbenannt wird; bricht die Kopie ab, entsteht kein halber neuer Ordner,
//! und der nächste Start versucht es noch einmal. Die Konfiguration in den App-Daten trägt danach ihren neuen Namen.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Kennung der App vor MarkdownCraft.
pub const ALTE_KENNUNG: &str = "de.klartext.wissensraum";
/// Name der Konfiguration in den App-Daten vor MarkdownCraft (heute `konfiguration::DATEI`).
pub const ALTE_KONFIGURATION: &str = "klartext-konfiguration.json";

/// Ein Ordner, der mit der Kennung wandert, und ob darin die Konfiguration liegt.
#[derive(Debug, Clone, PartialEq)]
pub struct Umzug {
    pub alt: PathBuf,
    pub neu: PathBuf,
    pub mit_konfiguration: bool,
}

/// Was ein Umzug getan hat.
#[derive(Debug, PartialEq)]
pub enum Ausgang {
    Kopiert,
    SchonDa,
    NichtsAlt,
}

/// Die Ordner der App unter macOS: App-Daten (`~/Library/Application Support/<kennung>`) und Webansicht
/// (`~/Library/WebKit/<kennung>`).
pub fn ordner(kennung: &str) -> Vec<Umzug> {
    let mut aus = Vec::new();
    if let Some(daten) = dirs::data_dir() {
        aus.push(Umzug { alt: daten.join(ALTE_KENNUNG), neu: daten.join(kennung), mit_konfiguration: true });
    }
    if let Some(heim) = dirs::home_dir() {
        let webkit = heim.join("Library/WebKit");
        aus.push(Umzug { alt: webkit.join(ALTE_KENNUNG), neu: webkit.join(kennung), mit_konfiguration: false });
    }
    aus
}

/// Zieht alle Ordner um; ein Fehler bei einem Ordner hält die anderen nicht auf. Liefert je Ordner den Ausgang.
pub fn beim_start(umzuege: &[Umzug], neue_konfiguration: &str) -> Vec<io::Result<Ausgang>> {
    umzuege.iter().map(|u| umziehen(u, neue_konfiguration)).collect()
}

fn umziehen(u: &Umzug, neue_konfiguration: &str) -> io::Result<Ausgang> {
    if u.neu.exists() {
        return Ok(Ausgang::SchonDa);
    }
    if !u.alt.is_dir() {
        return Ok(Ausgang::NichtsAlt);
    }
    let eltern = u.neu.parent().ok_or_else(|| io::Error::other("Ordner ohne Elternordner"))?;
    fs::create_dir_all(eltern)?;
    let zwischen = eltern.join(format!(".{}.umzug-{}", name(&u.neu), uuid::Uuid::new_v4()));
    let ergebnis = kopieren(&u.alt, &zwischen).and_then(|_| {
        if u.mit_konfiguration {
            let (alt, neu) = (zwischen.join(ALTE_KONFIGURATION), zwischen.join(neue_konfiguration));
            if alt.is_file() && !neu.exists() {
                fs::rename(alt, neu)?;
            }
        }
        fs::rename(&zwischen, &u.neu)
    });
    if let Err(fehler) = ergebnis {
        let _ = fs::remove_dir_all(&zwischen);
        return Err(fehler);
    }
    Ok(Ausgang::Kopiert)
}

fn name(pfad: &Path) -> String {
    pfad.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Kopiert einen Ordner samt Inhalt; Verknüpfungen bleiben Verknüpfungen, Zeiten der Dateien bleiben erhalten.
fn kopieren(von: &Path, nach: &Path) -> io::Result<()> {
    fs::create_dir(nach)?;
    for eintrag in fs::read_dir(von)? {
        let eintrag = eintrag?;
        let (quelle, ziel) = (eintrag.path(), nach.join(eintrag.file_name()));
        let art = eintrag.file_type()?;
        if art.is_symlink() {
            #[cfg(unix)]
            std::os::unix::fs::symlink(fs::read_link(&quelle)?, &ziel)?;
        } else if art.is_dir() {
            kopieren(&quelle, &ziel)?;
        } else {
            fs::copy(&quelle, &ziel)?;
            if let Ok(zeit) = fs::metadata(&quelle).and_then(|m| m.modified()) {
                let _ = fs::File::options().write(true).open(&ziel).and_then(|f| f.set_modified(zeit));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NEU: &str = "markdowncraft-konfiguration.json";

    fn umzug(wurzel: &Path) -> Umzug {
        Umzug { alt: wurzel.join(ALTE_KENNUNG), neu: wurzel.join("io.github.hallowelt42.markdowncraft"), mit_konfiguration: true }
    }

    fn alte_daten(u: &Umzug) {
        fs::create_dir_all(u.alt.join("bereiche/Notizen")).unwrap();
        fs::write(u.alt.join(ALTE_KONFIGURATION), r#"{ "syncDienst": "https://sync.example" }"#).unwrap();
        fs::write(u.alt.join("freigaben.json"), "[]").unwrap();
        fs::write(u.alt.join("bereiche/Notizen/Plan.md"), "# Plan\n").unwrap();
    }

    #[test]
    fn kopiert_beim_ersten_start_und_benennt_die_konfiguration_um() {
        let wurzel = tempfile::tempdir().unwrap();
        let u = umzug(wurzel.path());
        alte_daten(&u);
        assert_eq!(beim_start(&[u.clone()], NEU).pop().unwrap().unwrap(), Ausgang::Kopiert);
        assert_eq!(fs::read_to_string(u.neu.join(NEU)).unwrap(), r#"{ "syncDienst": "https://sync.example" }"#);
        assert!(!u.neu.join(ALTE_KONFIGURATION).exists());
        assert_eq!(fs::read_to_string(u.neu.join("bereiche/Notizen/Plan.md")).unwrap(), "# Plan\n");
        assert_eq!(fs::read_to_string(u.neu.join("freigaben.json")).unwrap(), "[]");
        // Die alten Daten bleiben, wie sie waren.
        assert!(u.alt.join(ALTE_KONFIGURATION).is_file() && u.alt.join("bereiche/Notizen/Plan.md").is_file());
        // Kein Zwischenordner bleibt liegen.
        let rest: Vec<_> = fs::read_dir(wurzel.path()).unwrap().map(|e| name(&e.unwrap().path())).filter(|n| n.contains(".umzug-")).collect();
        assert!(rest.is_empty(), "{rest:?}");
    }

    #[test]
    fn spaetere_starts_aendern_nichts() {
        let wurzel = tempfile::tempdir().unwrap();
        let u = umzug(wurzel.path());
        alte_daten(&u);
        beim_start(&[u.clone()], NEU);
        fs::write(u.neu.join(NEU), r#"{ "syncDienst": "" }"#).unwrap();
        fs::write(u.alt.join("freigaben.json"), r#"["/neu/im/alten"]"#).unwrap();
        assert_eq!(beim_start(&[u.clone()], NEU).pop().unwrap().unwrap(), Ausgang::SchonDa);
        assert_eq!(fs::read_to_string(u.neu.join(NEU)).unwrap(), r#"{ "syncDienst": "" }"#);
        assert_eq!(fs::read_to_string(u.neu.join("freigaben.json")).unwrap(), "[]");
    }

    #[test]
    fn ohne_alte_daten_entsteht_nichts() {
        let wurzel = tempfile::tempdir().unwrap();
        let u = umzug(wurzel.path());
        assert_eq!(beim_start(&[u.clone()], NEU).pop().unwrap().unwrap(), Ausgang::NichtsAlt);
        assert!(!u.neu.exists());
    }

    #[test]
    fn webansicht_ohne_konfiguration_und_mit_verknuepfung() {
        let wurzel = tempfile::tempdir().unwrap();
        let u = Umzug { mit_konfiguration: false, ..umzug(wurzel.path()) };
        fs::create_dir_all(u.alt.join("WebsiteData/LocalStorage")).unwrap();
        fs::write(u.alt.join("WebsiteData/LocalStorage/tauri_localhost_0.localstorage"), b"\x00\x01").unwrap();
        fs::write(u.alt.join(ALTE_KONFIGURATION), "{}").unwrap();
        std::os::unix::fs::symlink("WebsiteData", u.alt.join("verweis")).unwrap();
        assert_eq!(beim_start(&[u.clone()], NEU).pop().unwrap().unwrap(), Ausgang::Kopiert);
        assert_eq!(fs::read(u.neu.join("WebsiteData/LocalStorage/tauri_localhost_0.localstorage")).unwrap(), b"\x00\x01");
        // Nur die App-Daten tragen die Konfiguration; in anderen Ordnern bleibt jeder Name, wie er ist.
        assert!(u.neu.join(ALTE_KONFIGURATION).is_file() && !u.neu.join(NEU).exists());
        assert_eq!(fs::read_link(u.neu.join("verweis")).unwrap(), PathBuf::from("WebsiteData"));
    }

    #[test]
    fn scheitert_die_kopie_bleibt_kein_halber_ordner() {
        let wurzel = tempfile::tempdir().unwrap();
        let u = umzug(wurzel.path());
        alte_daten(&u);
        // Eine Datei, die sich nicht lesen lässt, lässt die Kopie scheitern.
        let gesperrt = u.alt.join("bereiche/gesperrt.md");
        fs::write(&gesperrt, "x").unwrap();
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&gesperrt, fs::Permissions::from_mode(0o000)).unwrap();
        if fs::read(&gesperrt).is_ok() {
            return; // läuft als Verwalter, der alles lesen darf: dieser Fall lässt sich hier nicht herstellen
        }
        assert!(beim_start(&[u.clone()], NEU).pop().unwrap().is_err());
        assert!(!u.neu.exists());
        let rest: Vec<_> = fs::read_dir(wurzel.path()).unwrap().map(|e| name(&e.unwrap().path())).filter(|n| n.contains(".umzug-")).collect();
        assert!(rest.is_empty(), "{rest:?}");
        fs::set_permissions(&gesperrt, fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(beim_start(&[u.clone()], NEU).pop().unwrap().unwrap(), Ausgang::Kopiert);
    }
}
