//! Offene Bereiche und ihre Dateioperationen. Jede Operation bekommt einen relativen Pfad und löst ihn über
//! `pfade::aufloesen` innerhalb der Wurzel auf. Schreiben ist atomar (Zwischendatei, `sync_all`, Umbenennen) und prüft
//! die erwartete Fassung im selben Schritt; eigene Änderungen werden vermerkt, damit die Überwachung sie nicht meldet.

use std::collections::HashMap;
use std::fs::{self, File, Metadata};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::fehler::{bei, Ergebnis, Fehler, FehlerArt};
use crate::pfade::{self, VERBORGENE_NAMEN, ZWISCHEN_VORSILBEN};

/// So lange gilt ein eigener Vermerk für die Überwachung (wie `eigeneFristMs` im Browser, mit Luft für die Bündelung).
pub const EIGENE_FRIST: Duration = Duration::from_secs(3);

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fassung {
    /// Änderungszeit in Millisekunden seit 1970.
    pub geaendert: u64,
    pub groesse: u64,
}

impl Fassung {
    pub fn von(meta: &Metadata) -> Self {
        let geaendert = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis() as u64);
        Self { geaendert, groesse: meta.len() }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Eintrag {
    pub pfad: String,
    pub name: String,
    pub art: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fassung: Option<Fassung>,
}

/// Was nach einer eigenen Änderung auf der Platte stehen muss, damit ein Ereignis als Echo gilt.
#[derive(Clone, Copy, Debug)]
enum Erwartung {
    Datei(Fassung),
    Vorhanden,
    Fehlt,
}

#[derive(Clone, Copy, Debug)]
struct Vermerk {
    erwartung: Erwartung,
    /// Gilt auch für alles darunter (verschobene, kopierte oder entfernte Ordner).
    mit_inhalt: bool,
    bis: Instant,
}

pub struct OffenerBereich {
    pub wurzel: PathBuf,
    pub einzeldatei: Option<String>,
    sperre: Mutex<()>,
    eigene: Mutex<HashMap<PathBuf, Vermerk>>,
    pub waechter: Mutex<Option<crate::ueberwachung::Waechter>>,
}

fn sperren<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|v| v.into_inner())
}

fn verbinden(ordner: &str, name: &str) -> String {
    if ordner.is_empty() {
        name.to_owned()
    } else {
        format!("{ordner}/{name}")
    }
}

fn ist_ausgeblendet(name: &str) -> bool {
    VERBORGENE_NAMEN.contains(&name) || ZWISCHEN_VORSILBEN.iter().any(|v| name.starts_with(v))
}

fn fehlt(fehler: &io::Error) -> bool {
    fehler.kind() == io::ErrorKind::NotFound
}

impl OffenerBereich {
    /// `wurzel` muss kanonisch sein.
    pub fn neu(wurzel: PathBuf, einzeldatei: Option<String>) -> Self {
        Self { wurzel, einzeldatei, sperre: Mutex::new(()), eigene: Mutex::new(HashMap::new()), waechter: Mutex::new(None) }
    }

    fn pfad(&self, rel: &str) -> Ergebnis<PathBuf> {
        pfade::aufloesen(&self.wurzel, rel)
    }

    fn pfad_ohne_wurzel(&self, rel: &str) -> Ergebnis<PathBuf> {
        pfade::aufloesen_ohne_wurzel(&self.wurzel, rel)
    }

    /// Im Einzeldatei-Modus bleibt die Datei selbst an ihrem Ort (die Wurzel kennt nur sie).
    fn einzeldatei_schuetzen(&self, rel: &str) -> Ergebnis<()> {
        match &self.einzeldatei {
            Some(datei) if pfade::liegt_in(datei, rel) => Err(Fehler::neu(FehlerArt::KeineBerechtigung).mit_pfad(rel)),
            _ => Ok(()),
        }
    }

    // ---- Lesen ----

    pub fn auflisten(&self, ordner: &str, rekursiv: bool) -> Ergebnis<Vec<Eintrag>> {
        if let (Some(datei), "") = (&self.einzeldatei, ordner) {
            return Ok(vec![self.info(datei)?]);
        }
        let start = self.pfad(ordner)?;
        let mut ziel = Vec::new();
        self.sammeln(&start, ordner, rekursiv, &mut ziel)?;
        Ok(ziel)
    }

    fn sammeln(&self, ordner_abs: &Path, ordner: &str, rekursiv: bool, ziel: &mut Vec<Eintrag>) -> Ergebnis<()> {
        for eintrag in fs::read_dir(ordner_abs).map_err(bei(ordner))? {
            let Ok(eintrag) = eintrag else { continue };
            let Ok(name) = eintrag.file_name().into_string() else { continue };
            if ist_ausgeblendet(&name) {
                continue;
            }
            let pfad = eintrag.path();
            let Ok(typ) = eintrag.file_type() else { continue };
            let verknuepft = typ.is_symlink();
            if verknuepft && pfade::pruefe_innerhalb(&self.wurzel, &pfad).is_err() {
                continue;
            }
            let Ok(meta) = (if verknuepft { fs::metadata(&pfad) } else { eintrag.metadata() }) else { continue };
            let rel = verbinden(ordner, &name);
            if meta.is_dir() {
                ziel.push(Eintrag { pfad: rel.clone(), name, art: "ordner", fassung: None });
                // Verknüpften Ordnern nicht folgen: keine Schleifen, kein Doppel.
                if rekursiv && !verknuepft {
                    self.sammeln(&pfad, &rel, true, ziel)?;
                }
            } else {
                ziel.push(Eintrag { pfad: rel, name, art: "datei", fassung: Some(Fassung::von(&meta)) });
            }
        }
        Ok(())
    }

    pub fn info(&self, rel: &str) -> Ergebnis<Eintrag> {
        let pfad = self.pfad(rel)?;
        let meta = fs::metadata(&pfad).map_err(bei(rel))?;
        let name = pfade::eltern_und_name(rel).1.to_owned();
        Ok(if meta.is_dir() {
            Eintrag { pfad: rel.to_owned(), name, art: "ordner", fassung: None }
        } else {
            Eintrag { pfad: rel.to_owned(), name, art: "datei", fassung: Some(Fassung::von(&meta)) }
        })
    }

    pub fn lesen(&self, rel: &str) -> Ergebnis<(Vec<u8>, Fassung)> {
        let pfad = self.pfad_ohne_wurzel(rel)?;
        let mut datei = File::open(&pfad).map_err(bei(rel))?;
        let meta = datei.metadata().map_err(bei(rel))?;
        if meta.is_dir() {
            return Err(Fehler::neu(FehlerArt::NichtGefunden).mit_pfad(rel));
        }
        let mut daten = Vec::with_capacity(meta.len() as usize);
        datei.read_to_end(&mut daten).map_err(bei(rel))?;
        Ok((daten, Fassung::von(&meta)))
    }

    /// Höchstens `laenge` Bytes ab `von` und die Fassung der ganzen Datei ( Kopf einer Handschrift-Notiz, große Dateien).
    pub fn lesen_stueck(&self, rel: &str, von: u64, laenge: u64) -> Ergebnis<(Vec<u8>, Fassung)> {
        let pfad = self.pfad_ohne_wurzel(rel)?;
        let mut datei = File::open(&pfad).map_err(bei(rel))?;
        let meta = datei.metadata().map_err(bei(rel))?;
        if meta.is_dir() {
            return Err(Fehler::neu(FehlerArt::NichtGefunden).mit_pfad(rel));
        }
        datei.seek(SeekFrom::Start(von)).map_err(bei(rel))?;
        let mut daten = Vec::with_capacity(laenge.min(meta.len().saturating_sub(von)) as usize);
        datei.take(laenge).read_to_end(&mut daten).map_err(bei(rel))?;
        Ok((daten, Fassung::von(&meta)))
    }

    /// Systempfad zum Anzeigen (Asset-Protokoll); nur Dateien innerhalb der Wurzel.
    pub fn anzeige_pfad(&self, rel: &str) -> Ergebnis<(PathBuf, Fassung)> {
        let pfad = self.pfad_ohne_wurzel(rel)?;
        let meta = fs::metadata(&pfad).map_err(bei(rel))?;
        Ok((pfad, Fassung::von(&meta)))
    }

    // ---- Schreiben ----

    /// Prüft die Fassung und schreibt im selben Schritt; kein Wettlauf zwischen Oberfläche und Platte.
    pub fn schreiben(&self, rel: &str, daten: &[u8], erwartet: Option<Fassung>, neu: bool) -> Ergebnis<Fassung> {
        let _sperre = sperren(&self.sperre);
        let ziel = self.pfad_ohne_wurzel(rel)?;
        let vorher = match fs::metadata(&ziel) {
            Ok(meta) => Some(meta),
            Err(f) if fehlt(&f) => None,
            Err(f) => return Err(Fehler::from(f).mit_pfad(rel)),
        };
        if vorher.as_ref().is_some_and(|m| m.is_dir()) || (neu && vorher.is_some()) {
            return Err(Fehler::neu(FehlerArt::ExistiertSchon).mit_pfad(rel));
        }
        if let Some(erwartet) = erwartet {
            if vorher.as_ref().map(Fassung::von) != Some(erwartet) {
                return Err(Fehler::neu(FehlerArt::Konflikt).mit_pfad(rel));
            }
        }
        let eltern = ziel.parent().ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(rel))?;
        self.ordner_sichern(eltern).map_err(bei(rel))?;
        atomar_ersetzen(&ziel, daten, vorher.as_ref()).map_err(bei(rel))?;
        let fassung = Fassung::von(&fs::metadata(&ziel).map_err(bei(rel))?);
        self.vermerken(ziel, Erwartung::Datei(fassung), false);
        Ok(fassung)
    }

    pub fn ordner_anlegen(&self, rel: &str) -> Ergebnis<()> {
        let _sperre = sperren(&self.sperre);
        let pfad = self.pfad_ohne_wurzel(rel)?;
        self.ordner_sichern(&pfad).map_err(bei(rel))
    }

    /// Verschiebt oder benennt um; Ordner samt Inhalt. Ziel ist der vollständige neue Pfad.
    pub fn verschieben(&self, rel: &str, ziel_rel: &str) -> Ergebnis<String> {
        let _sperre = sperren(&self.sperre);
        let quelle = self.pfad_ohne_wurzel(rel)?;
        let ziel = self.pfad_ohne_wurzel(ziel_rel)?;
        if rel == ziel_rel {
            return Ok(ziel_rel.to_owned());
        }
        if pfade::liegt_in(ziel_rel, rel) {
            return Err(Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(ziel_rel));
        }
        self.einzeldatei_schuetzen(rel)?;
        fs::symlink_metadata(&quelle).map_err(bei(rel))?;
        let (q_eltern, q_name) = pfade::eltern_und_name(rel);
        let (z_eltern, z_name) = pfade::eltern_und_name(ziel_rel);
        let ziel_ordner = ziel.parent().ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(ziel_rel))?;
        if q_eltern == z_eltern && q_name.to_lowercase() == z_name.to_lowercase() {
            // Nur die Schreibweise: Unterscheidet das System Groß und Klein, kann es den Zielnamen schon geben.
            if name_genau_vorhanden(ziel_ordner, z_name).map_err(bei(ziel_rel))? {
                return Err(Fehler::neu(FehlerArt::ExistiertSchon).mit_pfad(ziel_rel));
            }
            let zwischen = ziel_ordner.join(format!("{}{}", ZWISCHEN_VORSILBEN[1], uuid::Uuid::new_v4()));
            fs::rename(&quelle, &zwischen).map_err(bei(rel))?;
            fs::rename(&zwischen, &ziel).map_err(bei(ziel_rel))?;
        } else {
            if fs::symlink_metadata(&ziel).is_ok() {
                return Err(Fehler::neu(FehlerArt::ExistiertSchon).mit_pfad(ziel_rel));
            }
            self.ordner_sichern(ziel_ordner).map_err(bei(ziel_rel))?;
            fs::rename(&quelle, &ziel).map_err(bei(rel))?;
        }
        self.vermerken(quelle, Erwartung::Fehlt, true);
        self.vermerken(ziel, Erwartung::Vorhanden, true);
        Ok(ziel_rel.to_owned())
    }

    pub fn kopieren(&self, rel: &str, ziel_rel: &str) -> Ergebnis<String> {
        let _sperre = sperren(&self.sperre);
        let quelle = self.pfad_ohne_wurzel(rel)?;
        let ziel = self.pfad_ohne_wurzel(ziel_rel)?;
        if pfade::liegt_in(ziel_rel, rel) {
            return Err(Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(ziel_rel));
        }
        fs::metadata(&quelle).map_err(bei(rel))?;
        if fs::symlink_metadata(&ziel).is_ok() {
            return Err(Fehler::neu(FehlerArt::ExistiertSchon).mit_pfad(ziel_rel));
        }
        let ziel_ordner = ziel.parent().ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(ziel_rel))?;
        self.ordner_sichern(ziel_ordner).map_err(bei(ziel_rel))?;
        kopiere_baum(&quelle, &ziel).map_err(bei(ziel_rel))?;
        self.vermerken(ziel, Erwartung::Vorhanden, true);
        Ok(ziel_rel.to_owned())
    }

    /// In den Papierkorb des Systems (im Finder bzw. Explorer wiederherstellbar); nie endgültig löschen.
    pub fn in_papierkorb(&self, rel: &str) -> Ergebnis<()> {
        let _sperre = sperren(&self.sperre);
        let pfad = self.pfad_ohne_wurzel(rel)?;
        if self.einzeldatei.is_some() {
            return Err(Fehler::neu(FehlerArt::KeineBerechtigung).mit_pfad(rel));
        }
        fs::symlink_metadata(&pfad).map_err(bei(rel))?;
        trash::delete(&pfad).map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_pfad(rel).mit_ursache(f))?;
        self.vermerken(pfad, Erwartung::Fehlt, true);
        Ok(())
    }

    // ---- Eigene Änderungen ----

    /// Legt fehlende Ordner bis `ordner` an und vermerkt jeden neuen.
    fn ordner_sichern(&self, ordner: &Path) -> io::Result<()> {
        let mut neu = Vec::new();
        let mut stueck = ordner;
        while !stueck.exists() && stueck.starts_with(&self.wurzel) && stueck != self.wurzel {
            neu.push(stueck.to_path_buf());
            match stueck.parent() {
                Some(eltern) => stueck = eltern,
                None => break,
            }
        }
        fs::create_dir_all(ordner)?;
        for pfad in neu {
            self.vermerken(pfad, Erwartung::Vorhanden, false);
        }
        Ok(())
    }

    fn vermerken(&self, pfad: PathBuf, erwartung: Erwartung, mit_inhalt: bool) {
        let jetzt = Instant::now();
        let mut eigene = sperren(&self.eigene);
        eigene.retain(|_, v| v.bis > jetzt);
        eigene.insert(pfad, Vermerk { erwartung, mit_inhalt, bis: jetzt + EIGENE_FRIST });
    }

    /// Ist das Ereignis an `pfad` das Echo einer eigenen Änderung? Nur, wenn die Platte noch so aussieht wie danach.
    pub fn ist_eigen(&self, pfad: &Path) -> bool {
        let jetzt = Instant::now();
        let eigene = sperren(&self.eigene);
        // Genauer Vermerk vor dem eines umgebenden Ordners.
        let treffer = eigene
            .get(pfad)
            .filter(|v| v.bis > jetzt)
            .or_else(|| eigene.iter().find(|(p, v)| v.bis > jetzt && v.mit_inhalt && pfad.starts_with(p)).map(|(_, v)| v));
        let Some(vermerk) = treffer else { return false };
        let meta = fs::metadata(pfad);
        match vermerk.erwartung {
            Erwartung::Datei(fassung) => meta.is_ok_and(|m| m.is_file() && Fassung::von(&m) == fassung),
            Erwartung::Vorhanden => meta.is_ok(),
            Erwartung::Fehlt => meta.is_err(),
        }
    }
}

/// Zwischendatei in `ordner` für eine Datei, die später an ihren Platz rückt; Rechte wie bei jeder neuen Datei.
pub(crate) fn zwischendatei(ordner: &Path) -> io::Result<tempfile::NamedTempFile> {
    let mut bauer = tempfile::Builder::new();
    bauer.prefix(ZWISCHEN_VORSILBEN[0]);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // Neue Dateien wie jedes andere Programm: 0666 abzüglich umask (die Vorgabe der Zwischendatei wäre 0600).
        bauer.permissions(fs::Permissions::from_mode(0o666));
    }
    bauer.tempfile_in(ordner)
}

/// Zwischendatei im selben Ordner, Rechte der alten Datei übernehmen, `sync_all`, dann atomar umbenennen.
fn atomar_ersetzen(ziel: &Path, daten: &[u8], vorher: Option<&Metadata>) -> io::Result<()> {
    let ordner = ziel.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut zwischen = zwischendatei(ordner)?;
    zwischen.write_all(daten)?;
    if let Some(meta) = vorher {
        fs::set_permissions(zwischen.path(), meta.permissions())?;
    }
    zwischen.as_file().sync_all()?;
    zwischen.persist(ziel).map_err(|f| f.error)?;
    Ok(())
}

fn name_genau_vorhanden(ordner: &Path, name: &str) -> io::Result<bool> {
    for eintrag in fs::read_dir(ordner)? {
        if eintrag?.file_name() == name {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Kopiert Datei oder Ordner; verknüpfte Einträge im Inneren bleiben aus (sie könnten nach draußen zeigen).
fn kopiere_baum(von: &Path, nach: &Path) -> io::Result<()> {
    if fs::metadata(von)?.is_dir() {
        fs::create_dir(nach)?;
        for eintrag in fs::read_dir(von)? {
            let eintrag = eintrag?;
            if eintrag.file_type()?.is_symlink() {
                continue;
            }
            kopiere_baum(&eintrag.path(), &nach.join(eintrag.file_name()))?;
        }
        Ok(())
    } else {
        fs::copy(von, nach).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bereich() -> (tempfile::TempDir, OffenerBereich) {
        let ordner = tempfile::tempdir().unwrap();
        let wurzel = ordner.path().canonicalize().unwrap();
        (ordner, OffenerBereich::neu(wurzel, None))
    }

    #[test]
    fn schreiben_prueft_fassung_und_ist_eigen() {
        let (_halt, b) = bereich();
        let f1 = b.schreiben("a/Seite.md", b"eins", None, true).unwrap();
        assert_eq!(b.schreiben("a/Seite.md", b"x", None, true).unwrap_err().art, FehlerArt::ExistiertSchon);
        assert!(b.ist_eigen(&b.wurzel.join("a").join("Seite.md")));
        assert!(b.ist_eigen(&b.wurzel.join("a")));
        let (daten, f) = b.lesen("a/Seite.md").unwrap();
        assert_eq!((daten.as_slice(), f), (&b"eins"[..], f1));
        let falsch = Fassung { geaendert: f1.geaendert, groesse: 99 };
        assert_eq!(b.schreiben("a/Seite.md", b"zwei", Some(falsch), false).unwrap_err().art, FehlerArt::Konflikt);
        assert_eq!(b.lesen("a/Seite.md").unwrap().0, b"eins");
        b.schreiben("a/Seite.md", b"zwei", Some(f1), false).unwrap();
        assert_eq!(b.lesen("a/Seite.md").unwrap().0, b"zwei");
        // Fremde Änderung danach ist kein Echo mehr.
        fs::write(b.wurzel.join("a").join("Seite.md"), "draußen geändert").unwrap();
        assert!(!b.ist_eigen(&b.wurzel.join("a").join("Seite.md")));
    }

    #[test]
    fn lesen_stueck_liest_nur_das_stueck() {
        let (_halt, b) = bereich();
        let f = b.schreiben("Notiz.handschrift.svg", b"kopf und viel mehr", None, true).unwrap();
        assert_eq!(b.lesen_stueck("Notiz.handschrift.svg", 0, 4).unwrap(), (b"kopf".to_vec(), f));
        assert_eq!(b.lesen_stueck("Notiz.handschrift.svg", 0, 999).unwrap().0, b"kopf und viel mehr");
        assert_eq!(b.lesen_stueck("Notiz.handschrift.svg", 5, 3).unwrap().0, b"und");
        assert_eq!(b.lesen_stueck("Notiz.handschrift.svg", 99, 3).unwrap().0, b"");
        assert_eq!(b.lesen_stueck("fehlt.svg", 0, 4).unwrap_err().art, FehlerArt::NichtGefunden);
    }

    #[cfg(unix)]
    #[test]
    fn schreiben_behaelt_die_rechte() {
        use std::os::unix::fs::PermissionsExt;
        let (_halt, b) = bereich();
        let pfad = b.wurzel.join("x.md");
        fs::write(&pfad, "x").unwrap();
        fs::set_permissions(&pfad, fs::Permissions::from_mode(0o640)).unwrap();
        b.schreiben("x.md", b"y", None, false).unwrap();
        assert_eq!(fs::metadata(&pfad).unwrap().permissions().mode() & 0o777, 0o640);
    }

    #[test]
    fn auflisten_verbirgt_markdowncraft_daten_und_zwischendateien() {
        let (_halt, b) = bereich();
        b.schreiben("Seite.md", b"x", None, false).unwrap();
        b.schreiben("Seite/Unter.md", b"x", None, false).unwrap();
        b.schreiben(".klartext/reihenfolge.json", b"{}", None, false).unwrap();
        fs::write(b.wurzel.join(".kt-schreiben-rest"), "x").unwrap();
        let mut pfade: Vec<_> = b.auflisten("", true).unwrap().into_iter().map(|e| (e.pfad, e.art)).collect();
        pfade.sort();
        assert_eq!(pfade, vec![("Seite".into(), "ordner"), ("Seite.md".into(), "datei"), ("Seite/Unter.md".into(), "datei")]);
        assert_eq!(b.auflisten("Seite", false).unwrap().len(), 1);
    }

    #[test]
    fn verschieben_und_kopieren() {
        let (_halt, b) = bereich();
        b.schreiben("a.md", b"x", None, false).unwrap();
        b.schreiben("b.md", b"y", None, false).unwrap();
        assert_eq!(b.verschieben("a.md", "b.md").unwrap_err().art, FehlerArt::ExistiertSchon);
        assert_eq!(b.verschieben("a.md", "Neu/A.md").unwrap(), "Neu/A.md");
        assert_eq!(b.verschieben("Neu/A.md", "Neu/a.md").unwrap(), "Neu/a.md");
        assert!(name_genau_vorhanden(&b.wurzel.join("Neu"), "a.md").unwrap());
        assert_eq!(b.verschieben("Neu", "Neu/Tiefer").unwrap_err().art, FehlerArt::UngueltigerName);
        assert_eq!(b.kopieren("Neu", "Kopie").unwrap(), "Kopie");
        assert_eq!(b.lesen("Kopie/a.md").unwrap().0, b"x");
        assert!(b.ist_eigen(&b.wurzel.join("Kopie").join("a.md")));
        assert_eq!(b.kopieren("b.md", "Kopie/a.md").unwrap_err().art, FehlerArt::ExistiertSchon);
    }

    #[test]
    fn einzeldatei_kennt_nur_ihre_datei() {
        let ordner = tempfile::tempdir().unwrap();
        let wurzel = ordner.path().canonicalize().unwrap();
        fs::write(wurzel.join("Brief.txt"), "Hallo").unwrap();
        fs::write(wurzel.join("Anderes.md"), "x").unwrap();
        let b = OffenerBereich::neu(wurzel, Some("Brief.txt".into()));
        let liste = b.auflisten("", true).unwrap();
        assert_eq!(liste.iter().map(|e| e.pfad.as_str()).collect::<Vec<_>>(), vec!["Brief.txt"]);
        assert_eq!(b.verschieben("Brief.txt", "Neu.txt").unwrap_err().art, FehlerArt::KeineBerechtigung);
        assert_eq!(b.in_papierkorb("Brief.txt").unwrap_err().art, FehlerArt::KeineBerechtigung);
        // Anhänge neben der Datei sind erlaubt.
        b.schreiben("assets/bild.png", &[1, 2, 3], None, true).unwrap();
    }

    #[test]
    fn pfade_ausserhalb_werden_abgelehnt() {
        let (_halt, b) = bereich();
        assert_eq!(b.schreiben("../draussen.md", b"x", None, false).unwrap_err().art, FehlerArt::UngueltigerName);
        assert_eq!(b.lesen("").unwrap_err().art, FehlerArt::UngueltigerName);
        assert_eq!(b.verschieben("", "x").unwrap_err().art, FehlerArt::UngueltigerName);
    }
}
