//! Übergabe von außen: Dateien und Ordner, die per Doppelklick, "Öffnen mit", Ablegen aufs Dock-Symbol, Startargument
//! oder weiteren Aufruf (Einzelinstanz) kommen, und Ablegen aufs Fenster. Systempfade bleiben hier; die Oberfläche
//! bekommt nur Kennungen von Freigaben bzw. die Nummer eines abgelegten Eintrags.
//!
//! Ablegen aufs Fenster: Der Ablege-Empfänger von Tauri ist aus (`dragDropEnabled: false`), denn unter macOS
//! nimmt er der Webansicht jedes Ziehen ab (wry ruft WKWebView dann nie auf), auch das Ziehen im Editor und im
//! Seitenbaum. Die Webansicht bekommt so die gewöhnlichen Zieh-Ereignisse mit Namen und Inhalten der Dateien, aber
//! ohne Pfade. Die Pfade liest diese Seite aus der Ziehablage des Systems (macOS: `NSPasteboardNameDrag`), die den
//! letzten Zug bis zum nächsten behält: nur Dateiadressen, nie Texte, Bilder oder Links, und davon nur die Einträge mit
//! den Namen, die das Ablegen der Webansicht nennt. Geöffnet wird nichts, bevor die Oberfläche es verlangt.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use unicode_normalization::UnicodeNormalization;

use crate::fehler::{Ergebnis, Fehler, FehlerArt};
use crate::freigaben::Freigabe;
use crate::{jetzt, Zustand, HAUPTFENSTER};

/// Neue Übergaben liegen bereit (`uebergabe_abholen`).
pub const EREIGNIS_UEBERGABE: &str = "kt://uebergabe";

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Art {
    Ordner,
    Dokument,
    Datei,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Abgelegt {
    pub nr: usize,
    pub name: String,
    pub art: Art,
}

/// Endungen aus mehreren Teilen, die MarkdownCraft als Dokument öffnet: die Handschrift-Notiz (`docs/FORMAT.md`). Sie
/// stehen nicht in der Dateizuordnung, denn macOS ordnet eine Datei nur nach dem Teil hinter dem letzten Punkt zu
/// (gemessen am 04.12.2026: Ein Typ des Systems mit der Endung `.sample.txt` greift für `probe.sample.txt` nicht, die
/// Datei bleibt `public.plain-text`). Eine Zuordnung zu `svg` gälte für jedes Bild im SVG-Format. Darum öffnen sie über
/// den Dialog, das Ablegen aufs Fenster und "Öffnen mit > Andere"; die Dialoge filtern nach dem letzten Teil.
pub const MEHRTEILIGE_ENDUNGEN: &[&str] = &["handschrift.svg"];

/// Endungen, die MarkdownCraft als Dokument öffnet, klein und ohne Punkt: die der Dateizuordnung in `tauri.conf.json`
/// (`build.rs` liest sie aus, weil Tauri sie nicht in die Konfiguration zur Laufzeit übernimmt), dahinter die
/// mehrteiligen.
pub fn dokument_endungen() -> Vec<String> {
    let zugeordnet = env!("KT_DOKUMENT_ENDUNGEN").split(',').filter(|e| !e.is_empty());
    zugeordnet.chain(MEHRTEILIGE_ENDUNGEN.iter().copied()).map(str::to_owned).collect()
}

/// Name ohne die Endung `endung` (ohne Punkt, Groß- und Kleinschreibung gleich); None, wenn er sie nicht trägt oder
/// davor nichts bleibt (".md" ist kein Dokument, wie `istSeitenDatei` in `src/kern/pfade.ts`).
fn stamm_vor<'a>(name: &'a str, endung: &str) -> Option<&'a str> {
    let laenge = endung.len() + 1;
    let start = name.len().checked_sub(laenge).filter(|&s| s > 0 && name.is_char_boundary(s))?;
    let (stamm, rest) = name.split_at(start);
    (rest.starts_with('.') && rest[1..].eq_ignore_ascii_case(endung)).then_some(stamm)
}

/// Die Endung eines Dokuments, die der Name trägt (die längste passende, also `handschrift.svg` vor `svg`).
pub fn dokument_endung<'a>(name: &str, endungen: &'a [String]) -> Option<&'a str> {
    endungen.iter().filter(|e| stamm_vor(name, e).is_some()).max_by_key(|e| e.len()).map(String::as_str)
}

fn letzter_teil(endung: &str) -> &str {
    endung.rsplit('.').next().unwrap_or(endung)
}

/// Endungen für die Dialoge des Systems: Sie filtern nur nach dem letzten Teil (`handschrift.svg` als `svg`). Was
/// dadurch zusätzlich wählbar ist, lehnt `freigabe_aus_pfad` ab.
pub fn dialog_endungen<'a>(endungen: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut aus: Vec<String> = Vec::new();
    for teil in endungen.into_iter().map(letzter_teil) {
        if !aus.iter().any(|a| a == teil) {
            aus.push(teil.to_owned());
        }
    }
    aus
}

/// Endungen für "Speichern unter" mit diesem Vorschlag: zu einer mehrteiligen nur ihr letzter Teil (sonst hängte der
/// Dialog eine fremde Endung an), sonst alle einteiligen.
pub fn speicher_endungen(vorschlag: &str, endungen: &[String]) -> Vec<String> {
    match dokument_endung(vorschlag, endungen) {
        Some(e) if e.contains('.') => dialog_endungen([e]),
        _ => endungen.iter().filter(|e| !e.contains('.')).cloned().collect(),
    }
}

/// Ziel von "Speichern unter". Zu einem Vorschlag mit mehrteiliger Endung gehört genau diese Endung; der Dialog kennt
/// nur ihren letzten Teil und macht beim Umbenennen aus "Notiz.handschrift.svg" leicht "Einkauf.svg", das wird wieder
/// "Einkauf.handschrift.svg". Sonst muss es eine einteilige Endung sein (Markdown und Text dürfen wechseln).
/// None, wenn so kein passendes Dokument entsteht.
pub fn speicher_ziel(gewaehlt: &Path, vorschlag: &str, endungen: &[String]) -> Option<PathBuf> {
    let name = gewaehlt.file_name()?.to_str()?;
    let gewaehlte_endung = dokument_endung(name, endungen);
    match dokument_endung(vorschlag, endungen).filter(|e| e.contains('.')) {
        Some(gewollt) if gewaehlte_endung == Some(gewollt) => Some(gewaehlt.to_path_buf()),
        Some(gewollt) => {
            let stamm = stamm_vor(name, letzter_teil(gewollt))?;
            Some(gewaehlt.with_file_name(format!("{stamm}.{gewollt}")))
        }
        None => gewaehlte_endung.filter(|e| !e.contains('.')).map(|_| gewaehlt.to_path_buf()),
    }
}

/// Legt das Ziel von "Speichern unter" an, leer, falls es fehlt. Den gewählten Pfad hat der Dialog zum Ersetzen
/// bestätigt (sein Inhalt bleibt, bis die Oberfläche schreibt), einen ergänzten Namen nicht: Liegt dort schon eine
/// Datei, bleibt sie unberührt und es kommt `ExistiertSchon`.
pub fn speicher_ziel_anlegen(gewaehlt: &Path, ziel: &Path) -> Ergebnis<()> {
    let mut optionen = std::fs::OpenOptions::new();
    if ziel == gewaehlt {
        optionen.create(true).append(true);
    } else {
        optionen.create_new(true).write(true);
    }
    let name = ziel.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    optionen.open(ziel).map(|_| ()).map_err(|f| Fehler::from(f).mit_pfad(&name))
}

pub fn art_von(pfad: &Path, endungen: &[String]) -> Art {
    if pfad.is_dir() {
        return Art::Ordner;
    }
    let name = pfad.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    match dokument_endung(name, endungen) {
        Some(_) => Art::Dokument,
        None => Art::Datei,
    }
}

/// Ordner werden ein Bereich, Dokumente ein Einzeldokument (Wurzel ist ihr Ordner, damit Bilder daneben laden).
pub fn freigabe_aus_pfad<R: Runtime>(app: &AppHandle<R>, pfad: &Path) -> Ergebnis<Freigabe> {
    let echt = pfad.canonicalize().map_err(Fehler::from)?;
    let zustand = app.state::<Zustand>();
    let name = |p: &Path| p.file_name().and_then(|n| n.to_str()).map(str::to_owned);
    let eintrag = match art_von(&echt, &dokument_endungen()) {
        Art::Ordner => {
            let titel = name(&echt).unwrap_or_else(|| echt.display().to_string());
            zustand.freigaben.eintragen(echt, None, titel, jetzt())
        }
        Art::Dokument => {
            let datei = name(&echt).ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?;
            let ordner = echt.parent().ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?.to_path_buf();
            zustand.freigaben.eintragen(ordner, Some(datei.clone()), datei, jetzt())
        }
        Art::Datei => return Err(Fehler::neu(FehlerArt::UngueltigerName)),
    };
    eintrag.map_err(Fehler::from)
}

/// Nimmt Pfade von außen an, merkt sie zum Abholen und holt das Fenster nach vorn.
pub fn annehmen<R: Runtime>(app: &AppHandle<R>, pfade: impl IntoIterator<Item = PathBuf>) {
    let ids: Vec<String> = pfade.into_iter().filter_map(|p| freigabe_aus_pfad(app, &p).ok()).map(|f| f.id).collect();
    if ids.is_empty() {
        return;
    }
    app.state::<Zustand>().uebergaben().extend(ids);
    if let Some(fenster) = app.get_webview_window(HAUPTFENSTER) {
        let _ = fenster.unminimize();
        let _ = fenster.set_focus();
    }
    let _ = app.emit(EREIGNIS_UEBERGABE, ());
}

/// Startargumente (Windows, Linux) und weitere Aufrufe: nur vorhandene Pfade, relativ zum Arbeitsordner des Aufrufs.
pub fn aus_argumenten<R: Runtime>(app: &AppHandle<R>, argumente: &[String], arbeitsordner: &Path) {
    let pfade = argumente.iter().map(|a| arbeitsordner.join(a)).filter(|p| p.exists());
    annehmen(app, pfade.collect::<Vec<_>>());
}

/// Pfade, die gerade gezogen werden bzw. zuletzt abgelegt wurden (Ziehablage des Systems); auf anderen Systemen keine.
pub fn ziehablage() -> Vec<PathBuf> {
    #[cfg(target_os = "macos")]
    return mac::ziehablage();
    #[cfg(not(target_os = "macos"))]
    Vec::new()
}

fn name_von(pfad: &Path) -> String {
    pfad.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_owned()
}

/// Namen gleich, wie sie das System und die Webansicht schreiben (zusammengesetzte oder zerlegte Umlaute).
fn gleicher_name(a: &str, b: &str) -> bool {
    a.nfc().eq(b.nfc())
}

/// Die Pfade, deren Namen das Ablegen der Webansicht nennt, jeder Name einmal. Was die Ziehablage sonst noch hält (ein
/// älterer Zug, ein Zug aus einer anderen App), bleibt draußen.
pub fn passend(pfade: Vec<PathBuf>, namen: &[String]) -> Vec<PathBuf> {
    let mut offen: Vec<&str> = namen.iter().map(String::as_str).collect();
    pfade
        .into_iter()
        .filter(|p| {
            let name = name_von(p);
            match offen.iter().position(|n| gleicher_name(n, &name)) {
                Some(i) => {
                    offen.remove(i);
                    true
                }
                None => false,
            }
        })
        .collect()
}

/// Einträge mit Nummer, Name und Art für die Oberfläche.
pub fn beschreiben(pfade: &[PathBuf]) -> Vec<Abgelegt> {
    let endungen = dokument_endungen();
    pfade.iter().enumerate().map(|(nr, p)| Abgelegt { nr, name: name_von(p), art: art_von(p, &endungen) }).collect()
}

/// Übernimmt das Ablegen aufs Fenster: die passenden Pfade der Ziehablage, gemerkt für `abgelegt_oeffnen`.
pub fn ablegen<R: Runtime>(app: &AppHandle<R>, namen: &[String]) -> Vec<Abgelegt> {
    let pfade = passend(ziehablage(), namen);
    let eintraege = beschreiben(&pfade);
    *app.state::<Zustand>().abgelegt() = pfade;
    eintraege
}

/// Was beim Loslassen öffnen würde: die Art des ersten Ordners oder Dokuments im laufenden Zug, sonst keine.
pub fn ziehen_ansehen() -> Option<Art> {
    erste_oeffenbare(&ziehablage())
}

/// Art des ersten Ordners oder Dokuments unter den Pfaden.
fn erste_oeffenbare(pfade: &[PathBuf]) -> Option<Art> {
    let endungen = dokument_endungen();
    pfade.iter().map(|p| art_von(p, &endungen)).find(|a| *a != Art::Datei)
}

#[cfg(target_os = "macos")]
mod mac {
    use std::path::PathBuf;

    use objc2::rc::autoreleasepool;
    use objc2::runtime::AnyObject;
    use objc2::ClassType;
    use objc2_app_kit::{NSPasteboard, NSPasteboardNameDrag, NSPasteboardURLReadingFileURLsOnlyKey};
    use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSURL};

    /// Dateien und Ordner der Ziehablage des Systems.
    pub fn ziehablage() -> Vec<PathBuf> {
        // Ein eigener Pool: Die Befehle laufen auf Fäden ohne einen, Zwischenobjekte von AppKit blieben sonst liegen.
        autoreleasepool(|_| {
            // SAFETY: eine Konstante von AppKit; die Ziehablage wird nur gelesen.
            pfade_aus(&NSPasteboard::pasteboardWithName(unsafe { NSPasteboardNameDrag }))
        })
    }

    /// Pfade der Dateiadressen einer Ablage (`public.file-url`, Verweise auf Dateien aufgelöst). Gelesen werden nur
    /// Dateiadressen, nie Texte, Bilder oder Links; was sich nicht mehr als Pfad auflösen lässt (gelöscht), fehlt.
    pub fn pfade_aus(ablage: &NSPasteboard) -> Vec<PathBuf> {
        let klassen = NSArray::from_slice(&[NSURL::class()]);
        let ja = NSNumber::new_bool(true);
        // SAFETY: eine Konstante von AppKit als Schlüssel, ein NSNumber als Wert, wie AppKit es für die Option verlangt.
        let nur_dateien = NSDictionary::<_, AnyObject>::from_slices(&[unsafe { NSPasteboardURLReadingFileURLsOnlyKey }], &[ja.as_ref()]);
        // SAFETY: Die Liste nennt nur NSURL (erfüllt NSPasteboardReading), die Optionen sind die von NSURL.
        let Some(eintraege) = (unsafe { ablage.readObjectsForClasses_options(&klassen, Some(&nur_dateien)) }) else { return Vec::new() };
        eintraege
            .iter()
            .filter_map(|e| {
                let url = e.downcast_ref::<NSURL>()?;
                if !url.isFileURL() {
                    return None;
                }
                Some(PathBuf::from(url.filePathURL()?.path()?.to_string()))
            })
            .collect()
    }

    #[cfg(test)]
    pub mod pruefen {
        use objc2::rc::Retained;
        use objc2::runtime::ProtocolObject;
        use objc2_app_kit::{NSPasteboard, NSPasteboardWriting};
        use objc2_foundation::{NSArray, NSString, NSURL};

        /// Eine eigene Ablage mit einmaligem Namen: Tests legen nie etwas in die Ziehablage des Systems.
        pub struct Ablage(pub Retained<NSPasteboard>);

        impl Ablage {
            pub fn neu() -> Self {
                Self(NSPasteboard::pasteboardWithUniqueName())
            }

            /// Legt Einträge ab, wie es ein Programm beim Ziehen tut (Dateien, Links, Text).
            pub fn ablegen(&self, eintraege: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>>) {
                self.0.clearContents();
                assert!(self.0.writeObjects(&NSArray::from_retained_slice(&eintraege)));
            }
        }

        impl Drop for Ablage {
            fn drop(&mut self) {
                // SAFETY: gibt die eigene Ablage beim System frei, danach wird sie nicht mehr benutzt.
                let _: () = unsafe { objc2::msg_send![&*self.0, releaseGlobally] };
            }
        }

        pub fn datei(pfad: &std::path::Path) -> Retained<ProtocolObject<dyn NSPasteboardWriting>> {
            ProtocolObject::from_retained(NSURL::fileURLWithPath(&NSString::from_str(&pfad.to_string_lossy())))
        }

        pub fn verweis(pfad: &std::path::Path) -> Retained<ProtocolObject<dyn NSPasteboardWriting>> {
            let url = NSURL::fileURLWithPath(&NSString::from_str(&pfad.to_string_lossy()));
            ProtocolObject::from_retained(url.fileReferenceURL().expect("Verweis auf eine vorhandene Datei"))
        }

        pub fn link(adresse: &str) -> Retained<ProtocolObject<dyn NSPasteboardWriting>> {
            ProtocolObject::from_retained(NSURL::URLWithString(&NSString::from_str(adresse)).unwrap())
        }

        pub fn text(inhalt: &str) -> Retained<ProtocolObject<dyn NSPasteboardWriting>> {
            ProtocolObject::from_retained(NSString::from_str(inhalt))
        }
    }
}

/// Pfad des zuletzt abgelegten Eintrags mit dieser Nummer.
pub fn abgelegter_pfad<R: Runtime>(app: &AppHandle<R>, nr: usize) -> Ergebnis<PathBuf> {
    app.state::<Zustand>().abgelegt().get(nr).cloned().ok_or_else(|| Fehler::neu(FehlerArt::NichtGefunden))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_pfade_mit_den_abgelegten_namen_jeder_einmal() {
        let pfade = vec![PathBuf::from("/a/Brief.md"), PathBuf::from("/b/Brief.md"), PathBuf::from("/a/Grüße.txt"), PathBuf::from("/a/fremd.png")];
        // Zerlegtes ü, wie es das System manchmal schreibt, gegen das zusammengesetzte der Webansicht.
        let namen = vec!["Gru\u{308}ße.txt".to_owned(), "Brief.md".to_owned()];
        assert_eq!(passend(pfade, &namen), vec![PathBuf::from("/a/Brief.md"), PathBuf::from("/a/Grüße.txt")]);
        assert!(passend(vec![PathBuf::from("/x/alt.md")], &["neu.md".to_owned()]).is_empty());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn liest_aus_der_ablage_nur_dateien_und_ordner() {
        use mac::pruefen::{datei, link, text, verweis, Ablage};
        let ordner = tempfile::tempdir().unwrap();
        let probe = ordner.path().join("Probe");
        std::fs::create_dir(&probe).unwrap();
        let brief = ordner.path().join("Brief.md");
        let bild = ordner.path().join("bild.png");
        let weg = ordner.path().join("weg.md");
        for (pfad, inhalt) in [(&brief, "# Brief"), (&bild, "PNG"), (&weg, "gleich gelöscht")] {
            std::fs::write(pfad, inhalt).unwrap();
        }
        // Eine eigene Ablage statt der Ziehablage des Systems: Der Test stört kein Ziehen am Rechner.
        let ablage = Ablage::neu();
        let auf_weg = verweis(&weg);
        std::fs::remove_file(&weg).unwrap();
        // Wie ein Zug aus dem Finder mit Bild, Dokument und Ordner, dazu ein Link und ein Text aus einem anderen Programm
        // und ein Verweis auf eine inzwischen gelöschte Datei.
        ablage.ablegen(vec![datei(&bild), link("https://beispiel.example/Seite.md"), text("vertraulich"), datei(&brief), auf_weg, verweis(&probe)]);
        let echt = |p: &Path| p.canonicalize().unwrap();
        let gelesen = mac::pfade_aus(&ablage.0);
        assert_eq!(gelesen.iter().map(|p| echt(p)).collect::<Vec<_>>(), vec![echt(&bild), echt(&brief), echt(&probe)], "nur vorhandene Dateien und Ordner, kein Link und kein Text");
        assert_eq!(erste_oeffenbare(&gelesen), Some(Art::Dokument));
        let eintraege = beschreiben(&passend(gelesen, &["Probe".to_owned(), "bild.png".to_owned()]));
        assert_eq!(eintraege.iter().map(|e| (e.name.as_str(), e.art)).collect::<Vec<_>>(), vec![("bild.png", Art::Datei), ("Probe", Art::Ordner)]);
        // Leere Ablage und ein Zug nur mit Text: keine Pfade, kein Absturz.
        ablage.ablegen(vec![text("nur Text")]);
        assert!(mac::pfade_aus(&ablage.0).is_empty());
        assert_eq!(erste_oeffenbare(&[]), None);
    }

    #[test]
    fn eine_geloeschte_datei_oder_ein_getrenntes_laufwerk_oeffnet_nicht_und_stuerzt_nicht() {
        let ordner = tempfile::tempdir().unwrap();
        let endungen = dokument_endungen();
        // Ein Pfad aus der Ablage, dessen Datei inzwischen fehlt (gelöscht, Netzlaufwerk getrennt): Die Art kommt aus
        // dem Namen, Öffnen scheitert danach mit "nicht gefunden" statt mit einem Absturz.
        let weg = ordner.path().join("Weg.md");
        assert_eq!(art_von(&weg, &endungen), Art::Dokument);
        assert_eq!(weg.canonicalize().map_err(Fehler::from).unwrap_err().art, FehlerArt::NichtGefunden);
        let netz = PathBuf::from("/Volumes/getrennt-markdowncraft-probe/Ordner");
        assert_eq!(art_von(&netz, &endungen), Art::Datei);
        assert_eq!(erste_oeffenbare(&[netz]), None);
    }

    #[test]
    fn art_nach_endung_und_ordner() {
        let ordner = tempfile::tempdir().unwrap();
        let endungen = dokument_endungen();
        assert_eq!(endungen, vec!["md", "markdown", "txt", "handschrift.svg"]);
        std::fs::write(ordner.path().join("Brief.TXT"), "x").unwrap();
        std::fs::write(ordner.path().join("bild.png"), "x").unwrap();
        assert_eq!(art_von(ordner.path(), &endungen), Art::Ordner);
        assert_eq!(art_von(&ordner.path().join("Brief.TXT"), &endungen), Art::Dokument);
        assert_eq!(art_von(&ordner.path().join("bild.png"), &endungen), Art::Datei);
        assert_eq!(art_von(&ordner.path().join("ohne"), &endungen), Art::Datei);
        assert_eq!(art_von(&ordner.path().join(".md"), &endungen), Art::Datei);
    }

    #[test]
    fn handschrift_ist_ein_dokument_ein_bild_im_svg_format_nicht() {
        let endungen = dokument_endungen();
        let art = |name: &str| art_von(Path::new(name), &endungen);
        assert_eq!(art("Einkauf.handschrift.svg"), Art::Dokument);
        assert_eq!(art("Ideen.HANDSCHRIFT.Svg"), Art::Dokument);
        assert_eq!(art("a.b.handschrift.svg"), Art::Dokument);
        assert_eq!(art("Logo.svg"), Art::Datei);
        assert_eq!(art(".handschrift.svg"), Art::Datei);
        assert_eq!(art("handschrift.svg"), Art::Datei);
        assert_eq!(dokument_endung("Einkauf.handschrift.svg", &endungen), Some("handschrift.svg"));
        assert_eq!(dokument_endung("Plan.Markdown", &endungen), Some("markdown"));
        assert_eq!(dokument_endung("Grüße.md", &endungen), Some("md"));
        assert_eq!(dokument_endung("Grüße", &endungen), None);
    }

    #[test]
    fn dialoge_filtern_nach_dem_letzten_teil() {
        let endungen = dokument_endungen();
        assert_eq!(dialog_endungen(endungen.iter().map(String::as_str)), vec!["md", "markdown", "txt", "svg"]);
        assert_eq!(speicher_endungen("Notiz.handschrift.svg", &endungen), vec!["svg"]);
        assert_eq!(speicher_endungen("Brief.md", &endungen), vec!["md", "markdown", "txt"]);
        assert_eq!(speicher_endungen("Brief.txt", &endungen), vec!["md", "markdown", "txt"]);
    }

    #[test]
    fn speichern_unter_behaelt_die_art_und_ergaenzt_die_endung_der_handschrift() {
        let endungen = dokument_endungen();
        let ziel = |gewaehlt: &str, vorschlag: &str| speicher_ziel(Path::new(gewaehlt), vorschlag, &endungen);
        let notiz = "Notiz.handschrift.svg";
        assert_eq!(ziel("/o/Einkauf.handschrift.svg", notiz), Some(PathBuf::from("/o/Einkauf.handschrift.svg")));
        assert_eq!(ziel("/o/Einkauf.svg", notiz), Some(PathBuf::from("/o/Einkauf.handschrift.svg")));
        assert_eq!(ziel("/o/Einkauf.SVG", notiz), Some(PathBuf::from("/o/Einkauf.handschrift.svg")));
        assert_eq!(ziel("/o/Einkauf.md", notiz), None);
        assert_eq!(ziel("/o/.svg", notiz), None);
        assert_eq!(ziel("/o/Brief.txt", "Brief.md"), Some(PathBuf::from("/o/Brief.txt")));
        assert_eq!(ziel("/o/Brief.handschrift.svg", "Brief.md"), None);
        assert_eq!(ziel("/o/Brief.svg", "Brief.md"), None);
    }

    #[test]
    fn ein_ergaenzter_name_ersetzt_keine_vorhandene_datei() {
        let ordner = tempfile::tempdir().unwrap();
        let gewaehlt = ordner.path().join("Einkauf.svg");
        let ergaenzt = ordner.path().join("Einkauf.handschrift.svg");
        std::fs::write(&ergaenzt, "alte Notiz").unwrap();
        let fehler = speicher_ziel_anlegen(&gewaehlt, &ergaenzt).unwrap_err();
        assert_eq!((fehler.art, fehler.pfad.as_deref()), (FehlerArt::ExistiertSchon, Some("Einkauf.handschrift.svg")));
        assert_eq!(std::fs::read_to_string(&ergaenzt).unwrap(), "alte Notiz");
        assert!(!gewaehlt.exists());

        let neu = ordner.path().join("Neu.handschrift.svg");
        speicher_ziel_anlegen(&ordner.path().join("Neu.svg"), &neu).unwrap();
        assert_eq!(std::fs::read(&neu).unwrap(), b"");

        // Den gewählten Pfad hat der Dialog zum Ersetzen bestätigt: Er bleibt, bis die Oberfläche schreibt.
        speicher_ziel_anlegen(&ergaenzt, &ergaenzt).unwrap();
        assert_eq!(std::fs::read_to_string(&ergaenzt).unwrap(), "alte Notiz");
    }
}
