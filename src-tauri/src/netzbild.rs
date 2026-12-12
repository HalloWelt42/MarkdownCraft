//! Bilder aus dem Netz: Ein Bild, das in einer Seite nur als Adresse steht, holt die App, damit die
//! Oberfläche es wie eine abgelegte Datei bei der Seite speichert. Hier wird nur geholt und geprüft, nichts abgelegt.
//!
//! Es gelten dieselben Regeln wie im Sync-Dienst (`dienst/markdowncraft_sync/anbindungen/netzbild.py`): nur http und https,
//! ohne Zugangsdaten in der Adresse, nur GET ohne Kekse, Umleitungen folgt der Abruf selbst und prüft jedes Ziel wie
//! die erste Adresse (nie auf ein anderes Schema), eine Frist für alles zusammen und eine Größengrenze. Der Kopf der
//! Antwort muss ein Bild oder unbestimmte Daten ankündigen, sonst wird der Rumpf nicht gelesen; welches Bild es ist,
//! entscheiden die ersten Bytes (gemeinsame Probe `dienst/tests/gleich_netzbild.json`). SVG wird nie angenommen.
//! Adressen im Heimnetz sind erlaubt, wie bei der Linkvorschau.
//!
//! Vertraut wird bei TLS den Zertifikaten des Systems, wie ein Browser es bei fremden Seiten tut, und dazu der Zertifizierungsstelle
//! der App, damit auch Bilder eigener Dienste im Heimnetz gehen (`Vertrauen::fuer_fremde_adressen` in `netz.rs`). Welche
//! Zertifizierungsstelle gilt, kommt bei jedem Abruf aus dem Zugang, derselben Quelle wie für den übrigen Netzverkehr der App; eine
//! zur Laufzeit gewählte Zertifizierungsstelle gilt darum sofort.

use std::io;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use url::Url;

use crate::konfiguration::{self, Konfiguration};
use crate::netz::{self, Fristen, Vertrauen};
use crate::zugang::Zugang;

/// Grenzen eines Abrufs.
#[derive(Clone, Copy, Debug)]
pub struct Grenzen {
    /// Größte angenommene Datei in Bytes.
    pub hoechstens: u64,
    /// Frist für den ganzen Abruf samt Umleitungen und Rumpf.
    pub zeit: Duration,
    /// So vielen Umleitungen folgt der Abruf höchstens.
    pub umleitungen: u32,
}

/// Dieselben Werte wie die Vorgaben des Sync-Dienstes (`MARKDOWNCRAFT_NETZBILD_*`, `MARKDOWNCRAFT_ABRUF_UMLEITUNGEN`); eingestellt
/// werden sie in der Konfiguration der App (`konfiguration.rs`).
pub const VORGABE: Grenzen = Grenzen { hoechstens: 25 * 1024 * 1024, zeit: Duration::from_secs(30), umleitungen: 3 };

/// Längste Frist; mehr ließe die Frist über die Uhr hinauslaufen.
const LAENGSTE_ZEIT: Duration = Duration::from_secs(24 * 60 * 60);

impl Grenzen {
    /// Die Grenzen nach der Konfiguration der App; was dort nicht steht, nach der Vorgabe.
    pub fn aus(k: &Konfiguration) -> Self {
        Grenzen {
            hoechstens: k.netzbild_hoechstens_mb.map_or(VORGABE.hoechstens, |mb| (mb * 1024.0 * 1024.0) as u64),
            // Gültig ist sie schon (größer als 0); scheitern kann die Umrechnung nur an einer zu großen Zahl.
            zeit: k.netzbild_zeitgrenze_s.map_or(VORGABE.zeit, |s| Duration::try_from_secs_f64(s).unwrap_or(Duration::MAX).min(LAENGSTE_ZEIT)),
            umleitungen: k.abruf_umleitungen.unwrap_or(VORGABE.umleitungen),
        }
    }
}

const KENNUNG: &str = concat!("MarkdownCraft/", env!("CARGO_PKG_VERSION"));
const ANNEHMEN: &str = "image/avif,image/webp,image/png,image/jpeg,image/gif,image/bmp;q=0.9,image/*;q=0.5";
const HOECHSTE_ADRESSLAENGE: usize = 2048;
const UMLEITUNG: [u16; 5] = [301, 302, 303, 307, 308];
/// Unbestimmte Daten: Ob es ein Bild ist, zeigen erst die ersten Bytes.
const UNBESTIMMT: [&str; 3] = ["", "application/octet-stream", "binary/octet-stream"];

/// Angenommene Bilder; jede Art steht für einen Medientyp.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bildtyp {
    Png,
    Jpeg,
    Gif,
    Webp,
    Avif,
    Bmp,
}

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";
const AVIF_MARKEN: [&[u8]; 2] = [b"avif", b"avis"];
/// Größen des Kopfs nach dem Dateikopf einer BMP-Datei (BITMAPCOREHEADER bis BITMAPV5HEADER)
const BMP_KOPFGROESSEN: [u32; 7] = [12, 40, 52, 56, 64, 108, 124];
/// So weit sucht die Prüfung nach `<svg`.
const SVG_SUCHE: usize = 1024;

impl Bildtyp {
    pub fn medientyp(self) -> &'static str {
        match self {
            Bildtyp::Png => "image/png",
            Bildtyp::Jpeg => "image/jpeg",
            Bildtyp::Gif => "image/gif",
            Bildtyp::Webp => "image/webp",
            Bildtyp::Avif => "image/avif",
            Bildtyp::Bmp => "image/bmp",
        }
    }

    /// Bildtyp nach den ersten Bytes; None für alles andere, auch für SVG.
    pub fn erkennen(daten: &[u8]) -> Option<Self> {
        if daten.starts_with(PNG) {
            Some(Bildtyp::Png)
        } else if daten.starts_with(b"\xff\xd8\xff") {
            Some(Bildtyp::Jpeg)
        } else if daten.starts_with(b"GIF87a") || daten.starts_with(b"GIF89a") {
            Some(Bildtyp::Gif)
        } else if daten.len() >= 12 && &daten[0..4] == b"RIFF" && &daten[8..12] == b"WEBP" {
            Some(Bildtyp::Webp)
        } else if avif(daten) {
            Some(Bildtyp::Avif)
        } else if bmp(daten) {
            Some(Bildtyp::Bmp)
        } else {
            None
        }
    }
}

/// ISO-Behälter mit `ftyp`, dessen Hauptmarke oder eine der verträglichen Marken AVIF ist.
fn avif(daten: &[u8]) -> bool {
    if daten.len() < 12 || &daten[4..8] != b"ftyp" {
        return false;
    }
    let groesse = u32::from_be_bytes([daten[0], daten[1], daten[2], daten[3]]) as usize;
    let ende = groesse.min(daten.len());
    let vertraeglich = (16..ende.saturating_sub(3)).step_by(4).map(|i| &daten[i..i + 4]);
    std::iter::once(&daten[8..12]).chain(vertraeglich).any(|marke| AVIF_MARKEN.contains(&marke))
}

fn bmp(daten: &[u8]) -> bool {
    daten.len() >= 18 && daten.starts_with(b"BM") && BMP_KOPFGROESSEN.contains(&u32::from_le_bytes([daten[14], daten[15], daten[16], daten[17]]))
}

/// Beginnt wie ein XML-Dokument und enthält vorn ein `<svg`. Leerraum davor wie in Python (`bytes.lstrip`), samt
/// vertikalem Tabulator, den `trim_ascii_start` nicht kennt.
pub fn ist_svg(daten: &[u8]) -> bool {
    let vorn = &daten[..daten.len().min(SVG_SUCHE)];
    let vorn = vorn.strip_prefix(b"\xef\xbb\xbf").unwrap_or(vorn);
    let beginn = vorn.iter().position(|b| !b.is_ascii_whitespace() && *b != 0x0b).unwrap_or(vorn.len());
    let vorn = vorn[beginn..].to_ascii_lowercase();
    vorn.starts_with(b"<") && vorn.windows(4).any(|w| w == b"<svg")
}

/// Warum eine Adresse nicht abgerufen wird.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AdressGrund {
    LeerOderZuLang,
    Steuerzeichen,
    Schema,
    Rechner,
    Zugangsdaten,
    Port,
    Ungueltig,
}

/// Fehler mit fester Art; die Meldung formuliert die Oberfläche (`src/texte`), gleich wie der Sync-Dienst.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum NetzbildFehler {
    Adresse { grund: AdressGrund },
    NichtErreichbar,
    /// Die sichere Verbindung ließ sich nicht prüfen (Zertifikat, TLS).
    Tls,
    Zeitgrenze { sekunden: f64 },
    Status { status: u16 },
    Umleitungen { anzahl: u32 },
    ZuGross { hoechstens: u64 },
    /// Die Antwort brach ab, während sie gelesen wurde.
    Abgebrochen,
    Svg,
    KeinBild,
    /// Der Abruf selbst brach ab, ohne dass das Netz es sagte (etwa ein Fehler im Hintergrund).
    Unbekannt,
}

/// Ein geholtes Bild: Typ nach dem Inhalt, Daten, wie sie kamen.
#[derive(Debug, PartialEq, Eq)]
pub struct Netzbild {
    pub typ: Bildtyp,
    pub daten: Vec<u8>,
}

impl Netzbild {
    /// Antwort an die Oberfläche: ein Byte Länge des Medientyps, der Medientyp, dann die Daten.
    /// Gegenstück: `src/oberflaeche/tauri/netzbild.ts`.
    pub fn rahmen(self) -> Vec<u8> {
        let medientyp = self.typ.medientyp().as_bytes();
        let mut aus = Vec::with_capacity(1 + medientyp.len() + self.daten.len());
        aus.push(medientyp.len() as u8);
        aus.extend_from_slice(medientyp);
        aus.extend(self.daten);
        aus
    }
}

fn abgelehnt(grund: AdressGrund) -> NetzbildFehler {
    NetzbildFehler::Adresse { grund }
}

/// Die Adresse ohne Anker, wenn sie abgerufen werden darf: http oder https, mit Rechner, ohne Zugangsdaten.
pub fn adresse_pruefen(adresse: &str) -> Result<Url, NetzbildFehler> {
    let adresse = adresse.trim();
    if adresse.is_empty() || adresse.len() > HOECHSTE_ADRESSLAENGE {
        return Err(abgelehnt(AdressGrund::LeerOderZuLang));
    }
    if adresse.bytes().any(|b| b <= b' ' || b == 0x7f) {
        return Err(abgelehnt(AdressGrund::Steuerzeichen));
    }
    let mut url = Url::parse(adresse).map_err(|f| {
        abgelehnt(match f {
            url::ParseError::RelativeUrlWithoutBase => AdressGrund::Schema,
            url::ParseError::EmptyHost => AdressGrund::Rechner,
            url::ParseError::InvalidPort => AdressGrund::Port,
            _ => AdressGrund::Ungueltig,
        })
    })?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(abgelehnt(AdressGrund::Schema));
    }
    if url.host_str().is_none_or(str::is_empty) {
        return Err(abgelehnt(AdressGrund::Rechner));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(abgelehnt(AdressGrund::Zugangsdaten));
    }
    // Der Teil nach `#` geht nie an den Rechner.
    url.set_fragment(None);
    Ok(url)
}

/// Medientyp aus dem Kopf der Antwort, ohne Zusätze, klein geschrieben.
fn inhaltstyp(antwort: &ureq::http::Response<ureq::Body>) -> String {
    let kopf = antwort.headers().get("content-type").and_then(|w| w.to_str().ok()).unwrap_or_default();
    kopf.split(';').next().unwrap_or_default().trim().to_ascii_lowercase()
}

/// Der Kopf muss ein Bild oder unbestimmte Daten ankündigen; eine Seite wird gar nicht erst gelesen.
fn typ_pruefen(typ: &str) -> Result<(), NetzbildFehler> {
    if typ == "image/svg+xml" {
        return Err(NetzbildFehler::Svg);
    }
    if !typ.starts_with("image/") && !UNBESTIMMT.contains(&typ) {
        return Err(NetzbildFehler::KeinBild);
    }
    Ok(())
}

/// Fehler des Netzes nach Art; `beim_lesen` unterscheidet einen Abbruch im Rumpf von einer fehlenden Verbindung.
fn fehler_aus(fehler: ureq::Error, grenzen: &Grenzen, beim_lesen: bool) -> NetzbildFehler {
    match fehler {
        ureq::Error::Timeout(_) => zeitgrenze(grenzen),
        ureq::Error::Io(f) if f.kind() == io::ErrorKind::TimedOut => zeitgrenze(grenzen),
        ureq::Error::BodyExceedsLimit(_) => NetzbildFehler::ZuGross { hoechstens: grenzen.hoechstens },
        ureq::Error::Rustls(_) | ureq::Error::Tls(_) => NetzbildFehler::Tls,
        // Rustls meldet eine abgelehnte Prüfung beim Aufbau als unlesbare Daten.
        ureq::Error::Io(f) if !beim_lesen && f.kind() == io::ErrorKind::InvalidData => NetzbildFehler::Tls,
        _ if beim_lesen => NetzbildFehler::Abgebrochen,
        _ => NetzbildFehler::NichtErreichbar,
    }
}

fn zeitgrenze(grenzen: &Grenzen) -> NetzbildFehler {
    NetzbildFehler::Zeitgrenze { sekunden: grenzen.zeit.as_secs_f64() }
}

/// Vertrauen und Grenzen, die jetzt in der App gelten (Zertifizierungsstelle aus dem Zugang, `netz::laden`; Grenzen aus der
/// Konfiguration). Beides wird bei jedem Abruf gelesen und gilt darum ohne Neustart.
pub fn jetzt(zugang: &Zugang, konfiguration: &konfiguration::Orte) -> (Vertrauen, Grenzen) {
    (zugang.vertrauen(), Grenzen::aus(&konfiguration::laden(konfiguration)))
}

/// So viele Bilder holt die App höchstens zugleich, wie der Sync-Dienst (`GLEICHZEITIG` in `anbindungen/netzbild.py`).
const GLEICHZEITIG: usize = 2;
/// Laufende Abrufe; wer keinen Platz bekommt, wartet, bis einer frei wird.
static LAUFEND: (Mutex<usize>, Condvar) = (Mutex::new(0), Condvar::new());

/// Ein Platz unter den gleichzeitigen Abrufen, frei, sobald er fällt.
struct Platz;

impl Platz {
    fn nehmen() -> Self {
        let (zahl, frei) = &LAUFEND;
        let mut laufend = zahl.lock().unwrap_or_else(|v| v.into_inner());
        while *laufend >= GLEICHZEITIG {
            laufend = frei.wait(laufend).unwrap_or_else(|v| v.into_inner());
        }
        *laufend += 1;
        Platz
    }
}

impl Drop for Platz {
    fn drop(&mut self) {
        let (zahl, frei) = &LAUFEND;
        *zahl.lock().unwrap_or_else(|v| v.into_inner()) -= 1;
        frei.notify_one();
    }
}

/// Holt für den Befehl der Oberfläche im Hintergrund (wie der PDF-Satz), damit ein langsamer Server keinen Arbeitsfaden
/// der App bis zur Frist belegt, und höchstens `GLEICHZEITIG` Bilder zugleich. Die Frist beginnt erst mit dem Platz.
pub async fn holen_im_hintergrund(adresse: String, vertrauen: Vertrauen, grenzen: Grenzen) -> Result<Netzbild, NetzbildFehler> {
    let abruf = tauri::async_runtime::spawn_blocking(move || {
        let _platz = Platz::nehmen();
        holen(&adresse, &vertrauen, &grenzen)
    });
    abruf.await.unwrap_or(Err(NetzbildFehler::Unbekannt))
}

/// Eine Anfrage an `ziel`, mit dem ersten Vertrauen, dessen Prüfung die Verbindung besteht; scheitert nur die Prüfung,
/// kommt das nächste dran. Jeder Versuch hält die gemeinsame Frist ein.
fn anfragen(agenten: &[ureq::Agent], ziel: &Url, frist: Instant, grenzen: &Grenzen) -> Result<ureq::http::Response<ureq::Body>, NetzbildFehler> {
    let mut letzter = NetzbildFehler::Tls;
    for agent in agenten {
        let rest = frist.saturating_duration_since(Instant::now());
        if rest.is_zero() {
            return Err(zeitgrenze(grenzen));
        }
        let versuch = agent.get(ziel.as_str()).header("User-Agent", KENNUNG).header("Accept", ANNEHMEN).config().timeout_global(Some(rest)).build().call();
        match versuch.map_err(|f| fehler_aus(f, grenzen, false)) {
            Err(NetzbildFehler::Tls) => letzter = NetzbildFehler::Tls,
            ergebnis => return ergebnis,
        }
    }
    Err(letzter)
}

/// Holt das Bild einer Adresse nach den Regeln oben. `vertrauen` ist das der App; für die fremde Adresse gilt dazu das
/// System (`Vertrauen::fuer_fremde_adressen`).
pub fn holen(adresse: &str, vertrauen: &Vertrauen, grenzen: &Grenzen) -> Result<Netzbild, NetzbildFehler> {
    let mut ziel = adresse_pruefen(adresse)?;
    let frist = Instant::now() + grenzen.zeit;
    let fristen = Fristen { gesamt: Some(grenzen.zeit), verbinden: grenzen.zeit, je_lesen: None };
    let agenten: Vec<ureq::Agent> = vertrauen.fuer_fremde_adressen().iter().map(|v| netz::agent(v, fristen)).collect();
    for _ in 0..=grenzen.umleitungen {
        let mut antwort = anfragen(&agenten, &ziel, frist, grenzen)?;
        let status = antwort.status().as_u16();
        let ort = antwort.headers().get("location").and_then(|w| w.to_str().ok());
        if let (true, Some(ort)) = (UMLEITUNG.contains(&status), ort) {
            let naechstes = ziel.join(ort).map_err(|_| abgelehnt(AdressGrund::Ungueltig))?;
            ziel = adresse_pruefen(naechstes.as_str())?;
            continue;
        }
        if status >= 400 {
            return Err(NetzbildFehler::Status { status });
        }
        typ_pruefen(&inhaltstyp(&antwort))?;
        if antwort.body().content_length().is_some_and(|laenge| laenge > grenzen.hoechstens) {
            return Err(NetzbildFehler::ZuGross { hoechstens: grenzen.hoechstens });
        }
        let daten = antwort.body_mut().with_config().limit(grenzen.hoechstens).read_to_vec().map_err(|f| fehler_aus(f, grenzen, true))?;
        return match Bildtyp::erkennen(&daten) {
            Some(typ) => Ok(Netzbild { typ, daten }),
            None if ist_svg(&daten) => Err(NetzbildFehler::Svg),
            None => Err(NetzbildFehler::KeinBild),
        };
    }
    Err(NetzbildFehler::Umleitungen { anzahl: grenzen.umleitungen })
}

#[cfg(test)]
mod tests;
