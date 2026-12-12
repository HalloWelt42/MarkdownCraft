//! PDF-Satz in der App (Umsetzung `typst-tauri`): setzt ein Satzpaket mit dem Satzkern als Rust-Crate, mit
//! derselben Vorlage, demselben Druckdokument und denselben Schriften wie der Satz im Browser und im Sync-Dienst. Die
//! Oberfläche schickt das Paket roh (`src/pdf/paketformat.ts`), hier entsteht das PDF mit Struktur und, anders als im
//! Browser, beiden Normen in einem Lauf (PDF/UA-1 und PDF/A-2a). Nichts kommt vom Dateisystem oder aus dem Netz:
//! Der Satz sieht nur die Dateien und Schriften des Pakets.
//!
//! Ersatzwege (Formel als Quelltext, ohne Norm) entscheidet die Oberfläche (`src/pdf/satz.ts`); hier gibt es nur
//! PDF oder die Fehler des Satzes mit der Datei, in der sie entstanden.

use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use typst::diag::{FileError, FileResult, SourceDiagnostic};
use typst::foundations::{Bytes, Datetime, Smart};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_pdf::{PdfOptions, PdfStandard, PdfStandards, Timestamp};

/// Kennung am Anfang jedes Pakets (Gegenstück `PAKET_KENNUNG` in `src/pdf/paketformat.ts`).
pub const PAKET_KENNUNG: &[u8; 4] = b"KTSP";
/// Fassung des Paketformats.
pub const PAKET_FASSUNG: u32 = 1;
/// Hauptdatei des Satzes (`HAUPTDATEI` in `src/pdf/satzpaket.ts`).
pub const HAUPTDATEI: &str = "/main.typ";

/// Kopf des Pakets: Normen, Dateien und Schriften mit ihren Längen; die Bytes folgen in dieser Reihenfolge.
#[derive(Deserialize, Debug)]
struct Kopf {
    fassung: u32,
    normen: Vec<String>,
    dateien: Vec<DateiKopf>,
    schriften: Vec<usize>,
}

#[derive(Deserialize, Debug)]
struct DateiKopf {
    pfad: String,
    laenge: usize,
}

/// Ein gelesenes Satzpaket.
#[derive(Debug)]
pub struct Paket {
    pub normen: Vec<String>,
    pub dateien: Vec<(String, Vec<u8>)>,
    pub schriften: Vec<Vec<u8>>,
}

/// Eine Meldung des Satzes; `pfad` ist die Datei, in der sie entstand (leer, wenn unbekannt).
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Satzmeldung {
    pub pfad: String,
    pub meldung: String,
}

/// Ergebnis eines Laufs: PDF oder die Fehler des Satzes.
#[derive(Debug)]
pub enum Satzlauf {
    Pdf(Vec<u8>),
    Fehler(Vec<Satzmeldung>),
}

impl Satzlauf {
    /// Antwort an die Oberfläche: ein Byte Art (1 PDF, 0 Fehler als JSON), dann die Daten. Gegenstück
    /// `satzlaufLesen` in `src/pdf/paketformat.ts`.
    pub fn als_antwort(self) -> Vec<u8> {
        match self {
            Satzlauf::Pdf(pdf) => {
                let mut aus = Vec::with_capacity(pdf.len() + 1);
                aus.push(1);
                aus.extend_from_slice(&pdf);
                aus
            }
            Satzlauf::Fehler(fehler) => {
                let mut aus = vec![0];
                aus.extend_from_slice(&serde_json::to_vec(&fehler).unwrap_or_default());
                aus
            }
        }
    }
}

fn paket_fehler(meldung: &str) -> Satzmeldung {
    Satzmeldung { pfad: String::new(), meldung: format!("Satzpaket: {meldung}") }
}

/// Liest ein Paket: Kennung, Länge des Kopfes (u32, little-endian), Kopf als JSON, dann die Bytes.
pub fn paket_lesen(daten: &[u8]) -> Result<Paket, Satzmeldung> {
    let rest = daten.strip_prefix(PAKET_KENNUNG.as_slice()).ok_or_else(|| paket_fehler("Kennung fehlt"))?;
    let laenge = rest.get(..4).ok_or_else(|| paket_fehler("Kopf fehlt"))?;
    let laenge = u32::from_le_bytes([laenge[0], laenge[1], laenge[2], laenge[3]]) as usize;
    let kopf = rest.get(4..4 + laenge).ok_or_else(|| paket_fehler("Kopf unvollständig"))?;
    let kopf: Kopf = serde_json::from_slice(kopf).map_err(|f| paket_fehler(&f.to_string()))?;
    if kopf.fassung != PAKET_FASSUNG {
        return Err(paket_fehler(&format!("Fassung {} unbekannt", kopf.fassung)));
    }
    let mut zeiger = 4 + laenge;
    let mut nehmen = |n: usize| -> Result<Vec<u8>, Satzmeldung> {
        let stueck = rest.get(zeiger..zeiger + n).ok_or_else(|| paket_fehler("Daten unvollständig"))?.to_vec();
        zeiger += n;
        Ok(stueck)
    };
    let mut dateien = Vec::with_capacity(kopf.dateien.len());
    for datei in kopf.dateien {
        dateien.push((datei.pfad, nehmen(datei.laenge)?));
    }
    let mut schriften = Vec::with_capacity(kopf.schriften.len());
    for laenge in kopf.schriften {
        schriften.push(nehmen(laenge)?);
    }
    Ok(Paket { normen: kopf.normen, dateien, schriften })
}

fn datei_id(pfad: &str) -> Option<FileId> {
    VirtualPath::new(pfad).ok().map(|v| RootedPath::new(VirtualRoot::Project, v).intern())
}

/// Die Welt eines Satzes: nur das Paket, keine Dateien von der Platte, keine Pakete aus dem Netz.
struct SatzWelt {
    bibliothek: LazyHash<Library>,
    buch: LazyHash<FontBook>,
    schriften: Vec<Font>,
    haupt: FileId,
    dateien: HashMap<FileId, Bytes>,
}

impl SatzWelt {
    fn neu(paket: Paket) -> Result<Self, Satzmeldung> {
        let schriften: Vec<Font> = paket.schriften.into_iter().flat_map(|d| Font::iter(Bytes::new(d))).collect();
        let haupt = datei_id(HAUPTDATEI).ok_or_else(|| paket_fehler("Hauptdatei"))?;
        let mut dateien = HashMap::new();
        for (pfad, daten) in paket.dateien {
            let id = datei_id(&pfad).ok_or_else(|| paket_fehler(&format!("Pfad {pfad}")))?;
            dateien.insert(id, Bytes::new(daten));
        }
        if !dateien.contains_key(&haupt) {
            return Err(paket_fehler("Hauptdatei fehlt"));
        }
        Ok(Self {
            bibliothek: LazyHash::new(Library::default()),
            buch: LazyHash::new(FontBook::from_fonts(&schriften)),
            schriften,
            haupt,
            dateien,
        })
    }
}

impl World for SatzWelt {
    fn library(&self) -> &LazyHash<Library> {
        &self.bibliothek
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &self.buch
    }

    fn main(&self) -> FileId {
        self.haupt
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        let daten = self.file(id)?;
        let text = std::str::from_utf8(daten.as_slice()).map_err(|_| FileError::InvalidUtf8)?;
        Ok(Source::new(id, text.to_owned()))
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        self.dateien
            .get(&id)
            .cloned()
            .ok_or_else(|| FileError::NotFound(id.get().vpath().get_with_slash().into()))
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.schriften.get(index).cloned()
    }

    fn today(&self, _offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
        let (j, m, t, _, _, _) = jetzt_utc();
        Datetime::from_ymd(j, m, t)
    }
}

/// Jahr, Monat, Tag, Stunde, Minute, Sekunde in UTC aus der Systemzeit (Kalender nach Howard Hinnant).
fn jetzt_utc() -> (i32, u8, u8, u8, u8, u8) {
    let sekunden = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) as i64;
    let (tage, rest) = (sekunden.div_euclid(86_400), sekunden.rem_euclid(86_400));
    let z = tage + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let tag = (doy - (153 * mp + 2) / 5 + 1) as u8;
    let monat = if mp < 10 { mp + 3 } else { mp - 9 } as u8;
    let jahr = (yoe + era * 400 + i64::from(monat <= 2)) as i32;
    (jahr, monat, tag, (rest / 3600) as u8, (rest % 3600 / 60) as u8, (rest % 60) as u8)
}

fn norm(name: &str) -> Option<PdfStandard> {
    match name {
        "ua-1" => Some(PdfStandard::Ua_1),
        "a-2a" => Some(PdfStandard::A_2a),
        _ => None,
    }
}

fn meldungen(welt: &SatzWelt, fehler: impl IntoIterator<Item = SourceDiagnostic>) -> Vec<Satzmeldung> {
    let _ = welt;
    fehler
        .into_iter()
        .map(|d| Satzmeldung {
            pfad: d.span.id().map(|id| id.get().vpath().get_with_slash().to_owned()).unwrap_or_default(),
            meldung: d.message.to_string(),
        })
        .collect()
}

/// Setzt ein Paket zu einem PDF mit Struktur und den Normen des Pakets.
pub fn setzen(paket: Paket) -> Satzlauf {
    let normen: Vec<PdfStandard> = paket.normen.iter().filter_map(|n| norm(n)).collect();
    let standards = match PdfStandards::new(&normen) {
        Ok(s) => s,
        Err(f) => return Satzlauf::Fehler(vec![Satzmeldung { pfad: String::new(), meldung: f.message().to_string() }]),
    };
    let welt = match SatzWelt::neu(paket) {
        Ok(w) => w,
        Err(f) => return Satzlauf::Fehler(vec![f]),
    };
    let dokument: PagedDocument = match typst::compile(&welt).output {
        Ok(d) => d,
        Err(fehler) => return Satzlauf::Fehler(meldungen(&welt, fehler)),
    };
    let (j, m, t, h, mi, s) = jetzt_utc();
    let optionen = PdfOptions {
        ident: Smart::Auto,
        creator: Smart::Custom(Some("MarkdownCraft".to_owned())),
        timestamp: Datetime::from_ymd_hms(j, m, t, h, mi, s).map(Timestamp::new_utc),
        page_ranges: None,
        standards,
        tagged: true,
        pretty: false,
    };
    match typst_pdf::pdf(&dokument, &optionen) {
        Ok(pdf) => Satzlauf::Pdf(pdf),
        Err(fehler) => Satzlauf::Fehler(meldungen(&welt, fehler)),
    }
}

/// Liest das Paket und setzt es; Antwort wie `Satzlauf::als_antwort`.
pub fn setzen_roh(daten: &[u8]) -> Vec<u8> {
    match paket_lesen(daten) {
        Ok(paket) => setzen(paket).als_antwort(),
        Err(f) => Satzlauf::Fehler(vec![f]).als_antwort(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Baut ein Paket wie `paketBauen` in `src/pdf/paketformat.ts`.
    fn paket(normen: &[&str], dateien: &[(&str, &[u8])], schriften: &[&[u8]]) -> Vec<u8> {
        let kopf = serde_json::json!({
            "fassung": PAKET_FASSUNG,
            "normen": normen,
            "dateien": dateien.iter().map(|(p, d)| serde_json::json!({"pfad": p, "laenge": d.len()})).collect::<Vec<_>>(),
            "schriften": schriften.iter().map(|d| d.len()).collect::<Vec<_>>(),
        });
        let kopf = serde_json::to_vec(&kopf).unwrap();
        let mut aus = PAKET_KENNUNG.to_vec();
        aus.extend_from_slice(&(kopf.len() as u32).to_le_bytes());
        aus.extend_from_slice(&kopf);
        for (_, d) in dateien {
            aus.extend_from_slice(d);
        }
        for d in schriften {
            aus.extend_from_slice(d);
        }
        aus
    }

    fn schrift() -> Vec<u8> {
        let pfad = concat!(env!("CARGO_MANIFEST_DIR"), "/../node_modules/@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf");
        std::fs::read(pfad).expect("Barlow aus node_modules (npm ci)")
    }

    fn lauf(antwort: &[u8]) -> Result<Vec<u8>, Vec<Satzmeldung>> {
        match antwort.split_first() {
            Some((1, pdf)) => Ok(pdf.to_vec()),
            Some((0, json)) => Err(serde_json::from_slice(json).unwrap()),
            _ => panic!("unbekannte Antwort"),
        }
    }

    #[test]
    fn liest_ein_paket_und_lehnt_kaputte_ab() {
        let roh = paket(&["ua-1"], &[("/main.typ", b"Hallo"), ("/a.json", b"{}")], &[b"xyz"]);
        let p = paket_lesen(&roh).unwrap();
        assert_eq!(p.normen, vec!["ua-1"]);
        assert_eq!(p.dateien[1], ("/a.json".to_owned(), b"{}".to_vec()));
        assert_eq!(p.schriften, vec![b"xyz".to_vec()]);
        assert!(paket_lesen(b"XXXX").is_err());
        assert!(paket_lesen(&roh[..roh.len() - 1]).is_err(), "abgeschnittene Daten");
    }

    #[test]
    fn setzt_mit_beiden_normen_in_einem_lauf() {
        let text = "#set document(title: [Prüfung])\n#set text(lang: \"de\", font: \"Barlow\")\n= Überschrift\nÄrger mit Öl.";
        let antwort = setzen_roh(&paket(&["ua-1", "a-2a"], &[("/main.typ", text.as_bytes())], &[&schrift()]));
        let pdf = lauf(&antwort).expect("PDF");
        let inhalt = String::from_utf8_lossy(&pdf);
        assert!(pdf.starts_with(b"%PDF-"));
        assert!(inhalt.contains("pdfuaid:part"), "PDF/UA-1 in den Metadaten");
        assert!(inhalt.contains("pdfaid:part>2<") || inhalt.contains("pdfaid:part=\"2\""), "PDF/A-2 in den Metadaten");
        assert!(inhalt.contains("/StructTreeRoot"), "mit Struktur");
    }

    #[test]
    fn meldet_fehler_mit_der_datei() {
        let haupt = b"#include \"/formeln/1.typ\"";
        let antwort = setzen_roh(&paket(&[], &[("/main.typ", haupt), ("/formeln/1.typ", b"$x^ $ #let")], &[&schrift()]));
        let fehler = lauf(&antwort).expect_err("Fehler");
        assert_eq!(fehler[0].pfad, "/formeln/1.typ");
        assert!(!fehler[0].meldung.is_empty());
    }

    #[test]
    fn ua_ohne_alternativtext_scheitert_an_der_norm() {
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>"#;
        let haupt = b"#set document(title: [T])\n#set text(lang: \"de\", font: \"Barlow\")\n#image(\"/b.svg\")";
        let antwort = setzen_roh(&paket(&["ua-1"], &[("/main.typ", haupt), ("/b.svg", svg)], &[&schrift()]));
        let fehler = lauf(&antwort).expect_err("Normfehler");
        assert!(fehler.iter().any(|f| f.meldung.contains("PDF/UA-1")), "{fehler:?}");
        // Gegenprobe: ohne Norm entsteht das PDF.
        let antwort = setzen_roh(&paket(&[], &[("/main.typ", haupt), ("/b.svg", svg)], &[&schrift()]));
        assert!(lauf(&antwort).is_ok());
    }

    #[test]
    fn sieht_nur_das_paket_keine_platte_keine_pakete() {
        for quelle in [
            "#read(\"/etc/hosts\")",
            "#image(\"/etc/hosts\")",
            "#read(\"../Cargo.toml\")",
            "#import \"@preview/example:0.1.0\": *",
            "#import \"@local/beispiel:0.1.0\": *",
        ] {
            let antwort = setzen_roh(&paket(&[], &[("/main.typ", quelle.as_bytes())], &[]));
            let fehler = lauf(&antwort).expect_err(quelle);
            assert!(!fehler.is_empty(), "{quelle}");
        }
        // Pfade aus dem Paket hinaus werden gar nicht erst angenommen.
        let antwort = setzen_roh(&paket(&[], &[("/main.typ", b"x"), ("/../x", b"y")], &[]));
        assert!(lauf(&antwort).is_err());
    }

    #[test]
    fn kalender_stimmt() {
        let (j, m, t, ..) = jetzt_utc();
        assert!(j >= 2026 && (1..=12).contains(&m) && (1..=31).contains(&t));
    }
}
