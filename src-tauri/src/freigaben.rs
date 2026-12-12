//! Freigaben: die Orte, die MarkdownCraft öffnen darf. Ein Ort kommt nur aus einer Handlung der Nutzerin oder des Nutzers
//! dazu (Auswahl im Dialog, Ablegen aufs Fenster oder Dock-Symbol, Öffnen mit, Startargument) und bleibt über Neustarts
//! gemerkt. Die Liste ist zugleich "Zuletzt geöffnet" und hält die Speicherbereiche in den App-Daten.
//!
//! Gespeichert als JSON in den App-Daten (`freigaben.json`), geschrieben atomar.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Freigabe {
    pub id: String,
    pub name: String,
    /// Kanonischer Systempfad der Wurzel (bei einer Einzeldatei ihr Ordner).
    pub wurzel: PathBuf,
    /// Name der Datei im Einzeldatei-Modus.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub einzeldatei: Option<String>,
    /// Speicherbereich in den App-Daten (bleibt erhalten, auch wenn er aus "Zuletzt geöffnet" verschwindet).
    #[serde(default)]
    pub speicher: bool,
    /// Zuletzt offene Seite.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seite: Option<String>,
    /// Zuletzt geöffnet (Millisekunden seit 1970); None: nicht in "Zuletzt geöffnet".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub zuletzt: Option<u64>,
}

pub struct Freigaben {
    datei: PathBuf,
    liste: Mutex<Vec<Freigabe>>,
}

impl Freigaben {
    /// Liest die Liste; fehlt die Datei, beginnt sie leer. Eine unlesbare Datei bleibt als Kopie neben der Liste
    /// (`freigaben.json.unlesbar-<zeit>`), damit das nächste Speichern sie nicht stillschweigend ersetzt.
    pub fn laden(datei: PathBuf) -> Self {
        let liste = match fs::read(&datei) {
            Ok(daten) => serde_json::from_slice(&daten).unwrap_or_else(|_| {
                let mut kopie = datei.clone().into_os_string();
                kopie.push(format!(".unlesbar-{}", crate::jetzt()));
                let _ = fs::copy(&datei, kopie);
                Vec::new()
            }),
            Err(_) => Vec::new(),
        };
        Self { datei, liste: Mutex::new(liste) }
    }

    pub fn lesen(&self, id: &str) -> Option<Freigabe> {
        self.sperre().iter().find(|f| f.id == id).cloned()
    }

    /// Bekannter Ort bekommt dieselbe Kennung (keine Doppel), neuer Ort eine neue; beides gilt als zuletzt geöffnet.
    pub fn eintragen(&self, wurzel: PathBuf, einzeldatei: Option<String>, name: String, jetzt: u64) -> io::Result<Freigabe> {
        self.aendern(|liste| {
            if let Some(f) = liste.iter_mut().find(|f| f.wurzel == wurzel && f.einzeldatei == einzeldatei) {
                f.zuletzt = Some(jetzt);
                f.name = name;
                return f.clone();
            }
            let neu = Freigabe {
                id: uuid::Uuid::new_v4().to_string(),
                name,
                wurzel,
                einzeldatei,
                speicher: false,
                seite: None,
                zuletzt: Some(jetzt),
            };
            liste.push(neu.clone());
            neu
        })
    }

    /// Legt einen Speicherbereich als Ordner unter `basis` an.
    pub fn speicherbereich_anlegen(&self, basis: &Path, name: String, jetzt: u64) -> io::Result<Freigabe> {
        let id = uuid::Uuid::new_v4().to_string();
        let ordner = basis.join(&id);
        fs::create_dir_all(&ordner)?;
        let wurzel = ordner.canonicalize()?;
        self.aendern(|liste| {
            let neu = Freigabe { id, name, wurzel, einzeldatei: None, speicher: true, seite: None, zuletzt: Some(jetzt) };
            liste.push(neu.clone());
            neu
        })
    }

    /// Legt ein Dokument im Speicher der App an: leere Datei `basis/<id>/<name>`; bleibt wie ein
    /// Speicherbereich erhalten, auch wenn es aus "Zuletzt geöffnet" verschwindet.
    pub fn dokument_anlegen(&self, basis: &Path, id: &str, name: String, jetzt: u64) -> io::Result<Freigabe> {
        let ordner = basis.join(id);
        fs::create_dir_all(&ordner)?;
        let wurzel = ordner.canonicalize()?;
        fs::OpenOptions::new().create_new(true).write(true).open(wurzel.join(&name))?;
        self.aendern(|liste| {
            let neu = Freigabe {
                id: id.to_owned(),
                name: name.clone(),
                wurzel,
                einzeldatei: Some(name),
                speicher: true,
                seite: None,
                zuletzt: Some(jetzt),
            };
            liste.push(neu.clone());
            neu
        })
    }

    /// Als zuletzt geöffnet markieren (Wiederöffnen).
    pub fn beruehren(&self, id: &str, jetzt: u64) -> io::Result<()> {
        self.aendern(|liste| {
            if let Some(f) = liste.iter_mut().find(|f| f.id == id) {
                f.zuletzt = Some(jetzt);
            }
        })
    }

    /// Zuletzt geöffnete Orte, neueste zuerst.
    pub fn zuletzt(&self) -> Vec<Freigabe> {
        let mut liste: Vec<Freigabe> = self.sperre().iter().filter(|f| f.zuletzt.is_some()).cloned().collect();
        liste.sort_by(|a, b| b.zuletzt.cmp(&a.zuletzt));
        liste
    }

    /// Speicherbereiche, deren Ordner da ist; einer im Papierkorb des Systems fehlt, bis er zurückgelegt ist.
    pub fn speicherbereiche(&self) -> Vec<Freigabe> {
        self.sperre().iter().filter(|f| f.speicher && f.wurzel.is_dir()).cloned().collect()
    }

    /// Nach dem Papierkorb: nicht mehr in "Zuletzt geöffnet". Der Eintrag bleibt; legt jemand den Ordner im Papierkorb
    /// des Systems zurück, steht der Bereich wieder in der Liste.
    pub fn speicherbereich_entfernt(&self, id: &str) -> io::Result<()> {
        self.aendern(|liste| {
            if let Some(f) = liste.iter_mut().find(|f| f.id == id && f.speicher) {
                f.zuletzt = None;
            }
        })
    }

    /// Entfernt nur den Eintrag aus "Zuletzt geöffnet"; Dateien bleiben, ein Speicherbereich bleibt erreichbar.
    /// Ein Dokument im Speicher der App, dessen Datei nicht mehr da ist (Papierkorb), geht ganz.
    pub fn vergessen(&self, id: &str) -> io::Result<()> {
        self.aendern(|liste| {
            let weg = |f: &Freigabe| f.einzeldatei.as_ref().is_some_and(|d| !f.wurzel.join(d).exists());
            if let Some(f) = liste.iter_mut().find(|f| f.id == id && f.speicher && !weg(f)) {
                f.zuletzt = None;
            } else {
                liste.retain(|f| f.id != id);
            }
        })
    }

    pub fn seite_merken(&self, id: &str, seite: Option<String>, jetzt: u64) -> io::Result<()> {
        self.aendern(|liste| {
            if let Some(f) = liste.iter_mut().find(|f| f.id == id) {
                f.seite = seite;
                f.zuletzt = Some(jetzt);
            }
        })
    }

    fn sperre(&self) -> std::sync::MutexGuard<'_, Vec<Freigabe>> {
        self.liste.lock().unwrap_or_else(|v| v.into_inner())
    }

    fn aendern<T>(&self, aenderung: impl FnOnce(&mut Vec<Freigabe>) -> T) -> io::Result<T> {
        let mut liste = self.sperre();
        let ergebnis = aenderung(&mut liste);
        let daten = serde_json::to_vec_pretty(&*liste).map_err(io::Error::other)?;
        atomar_schreiben(&self.datei, &daten)?;
        Ok(ergebnis)
    }
}

/// Schreibt über eine Zwischendatei im selben Ordner: `sync_all`, dann Umbenennen (atomar). Bei Fehlern bleibt das Original.
pub fn atomar_schreiben(ziel: &Path, daten: &[u8]) -> io::Result<()> {
    let ordner = ziel.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(ordner)?;
    let mut zwischen = tempfile::Builder::new().prefix(crate::pfade::ZWISCHEN_VORSILBEN[0]).tempfile_in(ordner)?;
    zwischen.write_all(daten)?;
    zwischen.as_file().sync_all()?;
    zwischen.persist(ziel).map_err(|f| f.error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eintragen_merkt_ueber_neustart_und_vermeidet_doppel() {
        let ordner = tempfile::tempdir().unwrap();
        let datei = ordner.path().join("freigaben.json");
        let f = Freigaben::laden(datei.clone());
        let a = f.eintragen(PathBuf::from("/x/Notizen"), None, "Notizen".into(), 10).unwrap();
        let b = f.eintragen(PathBuf::from("/x/Notizen"), None, "Notizen".into(), 20).unwrap();
        assert_eq!(a.id, b.id);
        let c = f.eintragen(PathBuf::from("/x/Notizen"), Some("a.md".into()), "a.md".into(), 30).unwrap();
        assert_ne!(a.id, c.id);
        f.seite_merken(&a.id, Some("Idee.md".into()), 40).unwrap();

        let wieder = Freigaben::laden(datei);
        let liste = wieder.zuletzt();
        assert_eq!(liste.iter().map(|f| f.id.as_str()).collect::<Vec<_>>(), vec![a.id.as_str(), c.id.as_str()]);
        assert_eq!(liste[0].seite.as_deref(), Some("Idee.md"));
        wieder.vergessen(&c.id).unwrap();
        assert!(wieder.lesen(&c.id).is_none());
    }

    #[test]
    fn speicherbereich_bleibt_beim_vergessen_erhalten() {
        let ordner = tempfile::tempdir().unwrap();
        let f = Freigaben::laden(ordner.path().join("freigaben.json"));
        let s = f.speicherbereich_anlegen(&ordner.path().join("bereiche"), "Notizen".into(), 5).unwrap();
        assert!(s.wurzel.is_dir());
        f.vergessen(&s.id).unwrap();
        assert!(f.zuletzt().is_empty());
        assert_eq!(f.speicherbereiche().len(), 1);
        assert!(f.lesen(&s.id).is_some());
    }

    #[test]
    fn entfernter_speicherbereich_bleibt_eingetragen_und_fehlt_ohne_ordner() {
        let ordner = tempfile::tempdir().unwrap();
        let f = Freigaben::laden(ordner.path().join("freigaben.json"));
        let s = f.speicherbereich_anlegen(&ordner.path().join("bereiche"), "Notizen".into(), 5).unwrap();
        fs::remove_dir(&s.wurzel).unwrap(); // wie nach dem Papierkorb des Systems
        f.speicherbereich_entfernt(&s.id).unwrap();
        assert!(f.zuletzt().is_empty());
        assert!(f.speicherbereiche().is_empty());
        assert!(f.lesen(&s.id).is_some());
        fs::create_dir_all(&s.wurzel).unwrap(); // zurückgelegt
        assert_eq!(f.speicherbereiche().len(), 1);
    }

    #[test]
    fn dokument_im_speicher_bleibt_bis_die_datei_weg_ist() {
        let ordner = tempfile::tempdir().unwrap();
        let f = Freigaben::laden(ordner.path().join("freigaben.json"));
        let id = "6f1c2a52-6a39-4d7e-9a4f-2f6f0a0c1b11";
        let d = f.dokument_anlegen(&ordner.path().join("dokumente"), id, "Neu.md".into(), 5).unwrap();
        assert_eq!(d.id, id);
        assert_eq!(d.einzeldatei.as_deref(), Some("Neu.md"));
        assert!(d.wurzel.join("Neu.md").is_file());
        assert!(f.dokument_anlegen(&ordner.path().join("dokumente"), id, "Neu.md".into(), 6).is_err());
        f.vergessen(id).unwrap();
        assert!(f.lesen(id).is_some());
        fs::remove_file(d.wurzel.join("Neu.md")).unwrap();
        f.vergessen(id).unwrap();
        assert!(f.lesen(id).is_none());
    }

    #[test]
    fn kaputte_datei_beginnt_leer() {
        let ordner = tempfile::tempdir().unwrap();
        let datei = ordner.path().join("freigaben.json");
        fs::write(&datei, "kein json").unwrap();
        assert!(Freigaben::laden(datei).zuletzt().is_empty());
        let kopien: Vec<_> = fs::read_dir(ordner.path())
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.starts_with("freigaben.json.unlesbar-"))
            .collect();
        assert_eq!(kopien.len(), 1);
        assert_eq!(fs::read_to_string(ordner.path().join(&kopien[0])).unwrap(), "kein json");
    }
}
