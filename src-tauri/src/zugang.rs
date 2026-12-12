//! Zugang der App zum Sync-Dienst hinter dem Proxy (docs/recherche/12-app-anmeldung.md). Die App ist dort ein
//! gekoppeltes Gerät wie jedes Telefon: Mit einem Code aus der Cloud (Geräte, "Gerät koppeln") entsteht beim
//! Proxy vor dem Sync-Dienst ein Geräteschlüssel, den der Proxy an seine App bindet (`proxy.rs`). Er liegt
//! im Schlüsselbund und ist nur hier bekannt. Jede Anfrage an den Dienst stellt diese Seite (Schema `klartext-sync`,
//! Ereignisströme über einen Kanal), setzt den Schlüssel als Kopf `X-Cloud-Sitzung` und reicht nur Pfade unter
//! `/api/v1` an die eingestellte Herkunft weiter. Kekse, Umleitungen und fremde Köpfe bleiben draußen. Eine neue Adresse
//! des Sync-Dienstes gilt sofort; ein Schlüssel gehört immer zu genau einer Herkunft des Sync-Dienstes. Code und
//! Schlüssel gehen nur über https hinaus (oder an diesen Rechner selbst), nie im Klartext durchs Netz. Nennt eine
//! Anfrage den Dienst, für den sie gedacht ist (`X-Klartext-Ziel`, Ereignisströme mit `ziel`), geht sie nur dorthin
//!: Was ein Gerät für einen Dienst vorgemerkt hat, landet nie bei einem anderen.
//!
//! Regeln einer Abweisung (401): Mit dem Kennzeichen `WWW-Authenticate: Cloud-Sitzung` ist der Schlüssel
//! ungültig; er wird gelöscht und die Oberfläche bittet ruhig darum, neu zu verbinden. Ohne Kennzeichen ist es ein
//! Fehler des Dienstes und trennt nie. Ist gar kein Schlüssel da, heißt jede 401: Verbindung nötig.
//!
//! Einträge aus dem Koppeln beim Proxy und aus früheren Anmeldungen mit Passwort nennen den Pfad, über den der Proxy
//! das Gerät wieder trennt. Geräte, die die App vor direkt bei der Cloud gekoppelt hat, nennen
//! stattdessen deren Herkunft; dort trennt die App sie (`cloud.rs`).

use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, RwLock};
use std::time::Duration;

use percent_encoding::percent_decode_str;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use ureq::http::{HeaderMap, Request};

use crate::cloud;
use crate::netz::{self, Fristen, Vertrauen, VertrauensStand};
use crate::schluesselbund::Tresor;
use crate::proxy;

/// Pfad der Schnittstelle beim Dienst; nur darunter wird weitergereicht.
pub const SCHNITTSTELLE: &str = "/api/v1";
/// Kopf mit dem Geräteschlüssel.
pub const KOPF_SITZUNG: &str = "X-Cloud-Sitzung";
/// Verfahren in `WWW-Authenticate`, an dem eine Abweisung wegen fehlender oder ungültiger Anmeldung erkennbar ist.
pub const KENNZEICHEN: &str = "Cloud-Sitzung";
/// Kopf der Antwort an die Webansicht, wenn statt der Antwort des Dienstes eine Verbindung nötig ist.
pub const KOPF_ANMELDUNG: &str = "X-Klartext-Anmeldung";
/// Kopf einer Anfrage der Webansicht mit der Herkunft des Dienstes, für den sie gedacht ist. Gilt inzwischen
/// eine andere Adresse, geht sie nicht hinaus: Ungesendetes eines Dienstes landet nie bei einem anderen.
pub const KOPF_ZIEL: &str = "X-Klartext-Ziel";
/// Größte Antwort, die als Ganzes durchgereicht wird (Bilder, Videos, Anhänge).
const GROESSTE_ANTWORT: u64 = 1 << 30;

/// Köpfe der Webansicht, die weitergehen; alles andere (Kekse, Herkunft, eigene Anmeldung) bleibt hier.
const HINAUS: &[&str] = &["content-type", "if-none-match", "if-match", "range", "x-klartext-geraet", "x-klartext-basis"];
/// Köpfe der Antwort, die zur Webansicht zurückgehen.
pub const HEREIN: &[&str] =
    &["content-type", "etag", "x-klartext-fassung", "cache-control", "last-modified", "content-disposition", "content-range", "accept-ranges", "retry-after"];

const ANFRAGEN: Fristen = Fristen { gesamt: None, verbinden: Duration::from_secs(10), je_lesen: Some(Duration::from_secs(60)) };
/// Der Dienst schickt alle 15 s einen Herzschlag; bleibt der Strom länger still, ist die Verbindung tot.
const STROEME: Fristen = Fristen { gesamt: None, verbinden: Duration::from_secs(10), je_lesen: Some(Duration::from_secs(50)) };
/// Koppeln, Trennen, Nachfragen beim Proxy.
const KURZ: Fristen = Fristen { gesamt: Some(Duration::from_secs(20)), verbinden: Duration::from_secs(10), je_lesen: None };

/// Wohin der Weg führt: Herkunft des Sync-Dienstes (aus der Konfiguration, `konfiguration.rs`). Koppeln und Trennen
/// gehen an den Proxy unter derselben Herkunft.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Ziele {
    pub sync: Option<String>,
}

/// Was im Schlüsselbund liegt. Kein `Debug`, damit der Schlüssel nie in einem Protokoll landet.
#[derive(Serialize, Deserialize, Clone)]
struct Anmeldung {
    schluessel: String,
    konto: String,
    geraet: Geraet,
    /// Pfad zum Trennen beim Proxy, wie er ihn beim Koppeln (oder früher bei der Anmeldung mit Passwort) nannte.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    abmelden: Option<String>,
    /// Nur bei Geräten, die die App früher direkt bei der Cloud gekoppelt hat: deren Herkunft, dort
    /// trennt das Abmelden sie.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cloud: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Geraet {
    pub id: String,
    pub name: String,
}

/// Stand für die Oberfläche; der Schlüssel ist nie dabei.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ZugangStand {
    /// Ein Sync-Dienst ist eingestellt und der Schlüsselbund arbeitet.
    pub verfuegbar: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub konto: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geraet: Option<Geraet>,
    /// Der Dienst hat eine Verbindung verlangt, die noch aussteht.
    pub noetig: bool,
    /// Der Proxy hat den Schlüssel dieser App abgewiesen (getrennt oder Konto gesperrt); der Eintrag ist gelöscht.
    pub ungueltig: bool,
    /// Name dieses Rechners für den Vorschlag des Gerätenamens.
    pub rechner: String,
    pub vertrauen: VertrauensStand,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ZugangFehlerArt {
    /// Der Code ist falsch, abgelaufen oder schon benutzt.
    CodeUngueltig,
    /// Code oder Gerätename nimmt der Proxy so nicht an.
    EingabeAbgelehnt,
    /// Das Konto ist für diesen Dienst nicht zugelassen; der Proxy hat das Gerät gleich wieder getrennt.
    NichtZugelassen,
    /// Zu viele Versuche; `warten_s` sagt, wie lange.
    ZuViele,
    /// Dienst, Proxy oder die Cloud dahinter gerade nicht erreichbar.
    NichtErreichbar,
    /// Unter der Adresse des Sync-Dienstes nimmt kein Proxy einen Code an (seine Abweisung nennt keinen Weg dafür).
    NichtAngeboten,
    /// Der Sync-Dienst antwortet ohne Anmeldung; es gibt nichts zu verbinden.
    OhneAnmeldung,
    /// Keine Adresse der Cloud eingestellt (für ihre Seite Geräte).
    KeineCloud,
    /// Die Adresse des Sync-Dienstes ist nicht verschlüsselt (http zu einem anderen Rechner); Code und Schlüssel gehen
    /// nie im Klartext hinaus.
    Unverschluesselt,
    /// Kein Sync-Dienst eingestellt.
    KeinDienst,
    /// Kein Schlüsselbund auf diesem System oder er verweigert den Eintrag.
    KeinTresor,
    /// Der Schlüsselbund hat den Eintrag eines frisch gekoppelten Geräts verweigert, und auch das Trennen beim Proxy
    /// ging nicht durch: Das Gerät ist in der Cloud noch gekoppelt, ohne dass die App seinen Schlüssel hat.
    KeinTresorNochGekoppelt,
    /// Gewählte Datei enthält kein Zertifikat.
    KeinZertifikat,
    /// Gewählte Datei enthält einen privaten Schlüssel.
    PrivaterSchluessel,
    Unbekannt,
}

#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ZugangFehler {
    pub art: ZugangFehlerArt,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warten_s: Option<u64>,
}

impl ZugangFehler {
    pub fn neu(art: ZugangFehlerArt) -> Self {
        Self { art, warten_s: None }
    }
}

/// Ergebnis des Trennens: Der Eintrag ist immer weg; `getrennt` sagt, ob der Proxy (bzw. bei einem Gerät
/// die Cloud) es bestätigt hat.
#[derive(Serialize, Debug)]
pub struct Abmeldung {
    pub stand: ZugangStand,
    pub getrennt: bool,
}

/// Anfrage der Webansicht in neutraler Form (Schema `klartext-sync`).
pub struct Anfrage {
    pub methode: String,
    /// Pfad samt Abfrage, wie die Webansicht ihn schickte (kodiert).
    pub ziel: String,
    pub koepfe: Vec<(String, String)>,
    pub rumpf: Vec<u8>,
}

impl Anfrage {
    fn kopf(&self, name: &str) -> Option<&str> {
        self.koepfe.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, w)| w.as_str())
    }
}

/// Darf eine Anfrage, die den Dienst `erwartet` nennt (ohne Angabe: jeden), an diese Herkunft gehen? Ohne eingestellten
/// Dienst geht nichts hinaus.
fn ziel_passt(erwartet: Option<&str>, herkunft: Option<&str>) -> bool {
    herkunft.is_some() && erwartet.is_none_or(|e| Some(e) == herkunft)
}

#[derive(Debug)]
pub struct Antwort {
    pub status: u16,
    pub koepfe: Vec<(String, String)>,
    pub rumpf: Vec<u8>,
}

impl Antwort {
    pub fn leer(status: u16) -> Self {
        Self { status, koepfe: Vec::new(), rumpf: Vec::new() }
    }

    fn json(status: u16, wert: &Value) -> Self {
        Self { status, koepfe: vec![("content-type".into(), "application/json".into())], rumpf: wert.to_string().into_bytes() }
    }

    /// Statt der Antwort des Dienstes: Verbindung nötig. 502 heißt für die Oberfläche "nicht erreichbar"; Schreiben
    /// bleibt im Ausgang des Geräts und geht nach dem Verbinden mit seiner Basis hinaus.
    fn anmeldung_noetig() -> Self {
        let mut a = Self::json(502, &json!({ "art": "abgebrochen", "meldung": "anmeldung_noetig" }));
        a.koepfe.push((KOPF_ANMELDUNG.to_ascii_lowercase(), "noetig".into()));
        a
    }

    fn keine_verbindung(status: u16) -> Self {
        Self::json(status, &json!({ "art": "abgebrochen", "meldung": "keine_verbindung" }))
    }

    /// Die Anfrage nennt einen anderen Dienst als den eingestellten. 421 heißt für die Oberfläche "gerade nicht
    /// erreichbar": Ihr Ausgang wartet, bis diese Adresse wieder gilt.
    fn anderes_ziel() -> Self {
        Self::json(421, &json!({ "art": "abgebrochen", "meldung": "anderes_ziel" }))
    }

    pub fn kopf(&self, name: &str) -> Option<&str> {
        self.koepfe.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, w)| w.as_str())
    }
}

/// Stück eines Ereignisstroms für die Webansicht (`tauri::ipc::Channel`).
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum SseStueck {
    Offen,
    Daten { text: String },
    /// Strom zu Ende (Abbruch, Fehler, Abweisung, neue Adresse); die Oberfläche verbindet selbst neu.
    Ende,
}

/// Nur Pfade unter `/api/v1`, ohne Punktteile (auch kodiert), Rückstriche, Steuerzeichen und Anker.
pub fn ziel_gueltig(ziel: &str) -> bool {
    let pfad = ziel.split_once('?').map_or(ziel, |(p, _)| p);
    if pfad != SCHNITTSTELLE && !pfad.starts_with(&format!("{SCHNITTSTELLE}/")) {
        return false;
    }
    if ziel.chars().any(|z| z.is_control() || z == '\\' || z == '#') {
        return false;
    }
    pfad.split('/').skip(1).all(|teil| {
        let roh = percent_decode_str(teil).decode_utf8_lossy();
        !teil.is_empty() && !roh.contains('\\') && roh.split('/').all(|t| t != "." && t != "..")
    })
}

/// Ob Code oder Geräteschlüssel an diese Herkunft gehen dürfen: nur über https oder an diesen Rechner selbst.
fn verschluesselt_oder_lokal(herkunft: &str) -> bool {
    let Ok(url) = tauri::Url::parse(herkunft) else { return false };
    let rechner = url.host_str().unwrap_or_default().trim_start_matches('[').trim_end_matches(']');
    let lokal = rechner.eq_ignore_ascii_case("localhost") || rechner.parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback());
    url.scheme() == "https" || (url.scheme() == "http" && lokal)
}

/// Ein Zustand des Sync-Dienstes (`dienst/markdowncraft_sync/api.py`, `Zustand`).
pub fn ist_zustand(wert: &Value) -> bool {
    wert.get("bereit").is_some_and(Value::is_boolean) && wert.get("speicher").is_some_and(Value::is_array)
}

/// Ob eine Abweisung das Kennzeichen des Proxys trägt.
pub fn hat_kennzeichen(koepfe: &HeaderMap) -> bool {
    koepfe.get_all("www-authenticate").iter().any(|w| {
        w.to_str()
            .is_ok_and(|w| w.split(',').any(|t| t.split_whitespace().next().is_some_and(|v| v.eq_ignore_ascii_case(KENNZEICHEN))))
    })
}

/// Sendet eine Anfrage; GET und HEAD ohne Rumpf.
fn senden(agent: &ureq::Agent, anfrage: ureq::http::request::Builder, rumpf: &[u8]) -> Result<ureq::http::Response<ureq::Body>, ureq::Error> {
    let methode = anfrage.method_ref().cloned().unwrap_or_default();
    if rumpf.is_empty() && matches!(methode.as_str(), "GET" | "HEAD") {
        agent.run(anfrage.body(()).map_err(ureq::Error::from)?)
    } else {
        agent.run(anfrage.body(rumpf.to_vec()).map_err(ureq::Error::from)?)
    }
}

struct Netz {
    stand: VertrauensStand,
    vertrauen: Vertrauen,
    anfragen: ureq::Agent,
    stroeme: ureq::Agent,
    kurz: ureq::Agent,
}

impl Netz {
    fn neu(vertrauen: Vertrauen, stand: VertrauensStand) -> Self {
        Self {
            anfragen: netz::agent(&vertrauen, ANFRAGEN),
            stroeme: netz::agent(&vertrauen, STROEME),
            kurz: netz::agent(&vertrauen, KURZ),
            vertrauen,
            stand,
        }
    }
}

#[derive(Default)]
struct Innen {
    /// Eintrag des Schlüsselbunds und die Herkunft, zu der er gehört; None: noch nicht gelesen.
    anmeldung: Option<(String, Option<Anmeldung>)>,
    noetig: bool,
    /// Ein Schlüssel wurde abgewiesen und gelöscht (bis zur nächsten Kopplung, zum Trennen oder einem anderen Dienst).
    ungueltig: bool,
}

type Melder = Box<dyn Fn(&ZugangStand) + Send + Sync>;

pub struct Zugang {
    ziele: RwLock<Ziele>,
    tresor: Arc<dyn Tresor>,
    rechner: String,
    netz: RwLock<Netz>,
    innen: Mutex<Innen>,
    stroeme: Mutex<HashMap<u64, Arc<AtomicBool>>>,
    naechster_strom: AtomicU64,
    melder: OnceLock<Melder>,
}

impl Zugang {
    pub fn neu(ziele: Ziele, tresor: Arc<dyn Tresor>, rechner: String, vertrauen: (Vertrauen, VertrauensStand)) -> Self {
        Self {
            ziele: RwLock::new(ziele),
            tresor,
            rechner,
            netz: RwLock::new(Netz::neu(vertrauen.0, vertrauen.1)),
            innen: Mutex::new(Innen::default()),
            stroeme: Mutex::new(HashMap::new()),
            naechster_strom: AtomicU64::new(1),
            melder: OnceLock::new(),
        }
    }

    /// Rückruf bei jeder Änderung des Stands (Ereignis an die Oberfläche).
    pub fn beim_wechsel(&self, melder: impl Fn(&ZugangStand) + Send + Sync + 'static) {
        let _ = self.melder.set(Box::new(melder));
    }

    fn innen(&self) -> MutexGuard<'_, Innen> {
        self.innen.lock().unwrap_or_else(|v| v.into_inner())
    }

    fn netz(&self) -> std::sync::RwLockReadGuard<'_, Netz> {
        self.netz.read().unwrap_or_else(|v| v.into_inner())
    }

    /// Herkunft des Sync-Dienstes, an die gerade weitergereicht wird.
    pub fn herkunft(&self) -> Option<String> {
        self.ziele.read().unwrap_or_else(|v| v.into_inner()).sync.clone()
    }

    fn melden(&self) {
        if let Some(melder) = self.melder.get() {
            melder(&self.stand());
        }
    }

    fn konto(herkunft: &str) -> String {
        format!("sync:{herkunft}")
    }

    /// Neue Ziele, sofort gültig. Mit einem anderen Sync-Dienst enden die offenen Ereignisströme (die Oberfläche
    /// verbindet neu und landet beim neuen Dienst), und es gilt dessen Eintrag im Schlüsselbund.
    pub fn ziele_setzen(&self, neu: Ziele) {
        let alt = std::mem::replace(&mut *self.ziele.write().unwrap_or_else(|v| v.into_inner()), neu.clone());
        if alt.sync != neu.sync {
            let mut innen = self.innen();
            innen.noetig = false;
            innen.ungueltig = false;
            drop(innen);
            for abbruch in self.stroeme.lock().unwrap_or_else(|v| v.into_inner()).drain().map(|(_, a)| a) {
                abbruch.store(true, Ordering::Relaxed);
            }
        }
        if alt != neu {
            self.melden();
        }
    }

    /// Eintrag aus dem Schlüsselbund für diese Herkunft, beim ersten Bedarf gelesen und danach gemerkt. Jeder Weg des
    /// Schlüssels hinaus geht hierüber: Zu einer Herkunft ohne https (außer diesem Rechner) gibt es keinen, damit er nie
    /// im Klartext durchs Netz geht.
    fn anmeldung_fuer(&self, herkunft: &str) -> Option<Anmeldung> {
        if !verschluesselt_oder_lokal(herkunft) {
            return None;
        }
        let mut innen = self.innen();
        if let Some((h, a)) = &innen.anmeldung {
            if h == herkunft {
                return a.clone();
            }
        }
        let gelesen = self.tresor.lesen(&Self::konto(herkunft)).ok().flatten().and_then(|d| serde_json::from_slice::<Anmeldung>(&d).ok());
        innen.anmeldung = Some((herkunft.to_owned(), gelesen.clone()));
        gelesen
    }

    fn anmeldung(&self) -> Option<(String, Anmeldung)> {
        let herkunft = self.herkunft()?;
        let anmeldung = self.anmeldung_fuer(&herkunft)?;
        Some((herkunft, anmeldung))
    }

    pub fn stand(&self) -> ZugangStand {
        let anmeldung = self.anmeldung().map(|(_, a)| a);
        let (noetig, ungueltig) = {
            let innen = self.innen();
            (innen.noetig, innen.ungueltig)
        };
        ZugangStand {
            verfuegbar: self.herkunft().is_some() && self.tresor.verfuegbar(),
            konto: anmeldung.as_ref().map(|a| a.konto.clone()),
            geraet: anmeldung.map(|a| a.geraet),
            noetig,
            ungueltig,
            rechner: self.rechner.clone(),
            vertrauen: self.netz().stand,
        }
    }

    /// Neues Vertrauen (Zertifizierungsstelle gewählt oder zurückgesetzt); gilt sofort für alle neuen Anfragen.
    pub fn vertrauen_setzen(&self, vertrauen: (Vertrauen, VertrauensStand)) {
        *self.netz.write().unwrap_or_else(|v| v.into_inner()) = Netz::neu(vertrauen.0, vertrauen.1);
        self.melden();
    }

    pub fn vertrauen(&self) -> Vertrauen {
        self.netz().vertrauen.clone()
    }

    /// Schlüssel für eine Prüfung derselben Herkunft (Karte "Cloud"); sonst keiner.
    pub fn schluessel_fuer(&self, herkunft: &str) -> Option<String> {
        if self.herkunft().as_deref() != Some(herkunft) {
            return None;
        }
        self.anmeldung_fuer(herkunft).map(|a| a.schluessel)
    }

    fn noetig_setzen(&self, noetig: bool) {
        let geaendert = {
            let mut innen = self.innen();
            std::mem::replace(&mut innen.noetig, noetig) != noetig
        };
        if geaendert {
            self.melden();
        }
    }

    /// Wertet eine Abweisung einer Anfrage an `herkunft` aus. Liefert, ob statt der Antwort eine Verbindung nötig ist.
    fn abgewiesen(&self, herkunft: &str, koepfe: &HeaderMap, benutzt: Option<&str>) -> bool {
        if benutzt.is_some() && !hat_kennzeichen(koepfe) {
            return false;
        }
        // Die Anfrage ging noch an den vorigen Dienst: nichts löschen und um nichts bitten.
        if self.herkunft().as_deref() != Some(herkunft) {
            return true;
        }
        if let Some(schluessel) = benutzt {
            // Nur den Schlüssel löschen, der abgewiesen wurde. Gibt es inzwischen eine neuere Verbindung, galt die
            // Abweisung einer alten Anfrage: kein Löschen und keine Bitte.
            let mut innen = self.innen();
            match innen.anmeldung.as_ref().filter(|(h, _)| h == herkunft).and_then(|(_, a)| a.as_ref()) {
                Some(a) if a.schluessel == schluessel => {
                    let _ = self.tresor.loeschen(&Self::konto(herkunft));
                    innen.anmeldung = Some((herkunft.to_owned(), None));
                    innen.ungueltig = true;
                }
                Some(_) => return true,
                None => {}
            }
        }
        self.noetig_setzen(true);
        true
    }

    fn anfrage(herkunft: &str, methode: &str, ziel: &str, accept: &str, schluessel: Option<&str>) -> ureq::http::request::Builder {
        let mut anfrage = Request::builder().method(methode).uri(format!("{herkunft}{ziel}")).header("accept", accept);
        if let Some(s) = schluessel {
            anfrage = anfrage.header(KOPF_SITZUNG, s);
        }
        anfrage
    }

    /// Reicht eine Anfrage der Webansicht an den Dienst weiter. Die Herkunft wird einmal gelesen: Nennt die Anfrage
    /// ihr Ziel (`KOPF_ZIEL`), geht sie genau dorthin oder gar nicht, auch wenn die Adresse gerade wechselt.
    pub fn weiterleiten(&self, a: &Anfrage) -> Antwort {
        let herkunft = self.herkunft();
        let erwartet = a.kopf(KOPF_ZIEL);
        if !ziel_passt(erwartet, herkunft.as_deref()) {
            return if erwartet.is_some() { Antwort::anderes_ziel() } else { Antwort::leer(404) };
        }
        let Some(herkunft) = herkunft else { return Antwort::leer(404) };
        if !ziel_gueltig(&a.ziel) {
            return Antwort::leer(403);
        }
        let schluessel = self.anmeldung_fuer(&herkunft).map(|an| an.schluessel);
        let mut anfrage = Self::anfrage(&herkunft, &a.methode, &a.ziel, "application/json, */*;q=0.5", schluessel.as_deref());
        for (name, wert) in &a.koepfe {
            if HINAUS.iter().any(|h| name.eq_ignore_ascii_case(h)) {
                anfrage = anfrage.header(name.as_str(), wert.as_str());
            }
        }
        let agent = self.netz().anfragen.clone();
        let mut antwort = match senden(&agent, anfrage, &a.rumpf) {
            Ok(antwort) => antwort,
            Err(ureq::Error::Timeout(_)) => return Antwort::keine_verbindung(504),
            Err(_) => return Antwort::keine_verbindung(502),
        };
        let status = antwort.status().as_u16();
        if status == 401 {
            let koepfe = antwort.headers().clone();
            let inhalt = netz::json_lesen(&mut antwort);
            if self.abgewiesen(&herkunft, &koepfe, schluessel.as_deref()) {
                return Antwort::anmeldung_noetig();
            }
            return Antwort::json(401, &inhalt);
        }
        if (300..400).contains(&status) && status != 304 {
            // Umleitungen (etwa auf eine Anmeldeseite) werden nie verfolgt; 304 (unverändert) ist eine Antwort.
            return Antwort::keine_verbindung(502);
        }
        if (200..300).contains(&status) && self.innen().noetig && self.herkunft().as_deref() == Some(herkunft.as_str()) {
            self.noetig_setzen(false);
        }
        let koepfe = antwort
            .headers()
            .iter()
            .filter(|(n, _)| HEREIN.contains(&n.as_str()))
            .filter_map(|(n, w)| Some((n.as_str().to_owned(), w.to_str().ok()?.to_owned())))
            .collect();
        match antwort.body_mut().with_config().limit(GROESSTE_ANTWORT).read_to_vec() {
            Ok(rumpf) => Antwort { status, koepfe, rumpf },
            Err(ureq::Error::Timeout(_)) => Antwort::keine_verbindung(504),
            Err(_) => Antwort::keine_verbindung(502),
        }
    }

    /// Verbindet dieses Gerät mit einem Code aus der Cloud über den Proxy vor dem Sync-Dienst (`proxy.rs`). Der
    /// Geräteschlüssel kommt in den Schlüsselbund, die Oberfläche erfährt nur Konto und Gerät. Ein Konto, das der Proxy
    /// nicht zulässt, trennt er selbst gleich wieder; lässt sich der Schlüssel hier nicht ablegen, trennt ihn die App.
    /// Geht auch das nicht durch, sagt der Fehler, dass das Gerät in der Cloud noch gekoppelt ist.
    pub fn koppeln(&self, code: &str, geraetename: &str) -> Result<ZugangStand, ZugangFehler> {
        let herkunft = self.herkunft().ok_or(ZugangFehler::neu(ZugangFehlerArt::KeinDienst))?;
        // Code und danach der Schlüssel gehen an den Sync-Dienst: nur verschlüsselt.
        if !verschluesselt_oder_lokal(&herkunft) {
            return Err(ZugangFehler::neu(ZugangFehlerArt::Unverschluesselt));
        }
        if !self.tresor.verfuegbar() {
            return Err(ZugangFehler::neu(ZugangFehlerArt::KeinTresor));
        }
        let agent = self.netz().kurz.clone();
        let neu = proxy::koppeln(&agent, &herkunft, code, geraetename)?;
        let anmeldung = Anmeldung { schluessel: neu.schluessel, konto: neu.konto, geraet: neu.geraet, abmelden: neu.abmelden, cloud: None };
        let abgelegt = serde_json::to_vec(&anmeldung).ok().is_some_and(|daten| self.tresor.schreiben(&Self::konto(&herkunft), &daten).is_ok());
        if !abgelegt {
            let getrennt = anmeldung.abmelden.as_deref().is_some_and(|pfad| proxy::trennen(&agent, &herkunft, pfad, &anmeldung.schluessel));
            return Err(ZugangFehler::neu(if getrennt { ZugangFehlerArt::KeinTresor } else { ZugangFehlerArt::KeinTresorNochGekoppelt }));
        }
        {
            let mut innen = self.innen();
            innen.anmeldung = Some((herkunft, Some(anmeldung)));
            innen.noetig = false;
            innen.ungueltig = false;
        }
        self.melden();
        Ok(self.stand())
    }

    /// Trennt das Gerät über den Pfad, den der Proxy dafür nannte (bei einem Gerät bei der Cloud, an
    /// der es gekoppelt ist). Der Eintrag im Schlüsselbund geht in jedem Fall. Weist der Proxy den Schlüssel ab, ist das
    /// Gerät schon getrennt.
    pub fn abmelden(&self) -> Abmeldung {
        let mut getrennt = false;
        if let Some((herkunft, anmeldung)) = self.anmeldung() {
            let agent = self.netz().kurz.clone();
            getrennt = match (&anmeldung.abmelden, &anmeldung.cloud) {
                (Some(pfad), _) => proxy::trennen(&agent, &herkunft, pfad, &anmeldung.schluessel),
                (None, Some(kw)) if verschluesselt_oder_lokal(kw) => cloud::abmelden(&agent, kw, &anmeldung.schluessel),
                _ => false,
            };
            let _ = self.tresor.loeschen(&Self::konto(&herkunft));
            self.innen().anmeldung = Some((herkunft, None));
        }
        {
            let mut innen = self.innen();
            innen.noetig = false;
            innen.ungueltig = false;
        }
        self.melden();
        Abmeldung { stand: self.stand(), getrennt }
    }

    /// Öffnet einen Ereignisstrom; `senden` bekommt die Stücke und liefert false, wenn niemand mehr zuhört.
    /// Der Strom endet mit `Ende` (auch nach `strom_schliessen` oder einem neuen Sync-Dienst, spätestens beim nächsten
    /// Herzschlag). Nennt `erwartet` einen anderen Dienst als den eingestellten, endet er gleich.
    pub fn strom_oeffnen(
        self: &Arc<Self>,
        ziel: String,
        erwartet: Option<String>,
        mut senden: impl FnMut(SseStueck) -> bool + Send + 'static,
    ) -> Result<u64, ZugangFehler> {
        if self.herkunft().is_none() {
            return Err(ZugangFehler::neu(ZugangFehlerArt::KeinDienst));
        }
        if !ziel_gueltig(&ziel) {
            return Err(ZugangFehler::neu(ZugangFehlerArt::Unbekannt));
        }
        let id = self.naechster_strom.fetch_add(1, Ordering::Relaxed);
        let abbruch = Arc::new(AtomicBool::new(false));
        self.stroeme.lock().unwrap_or_else(|v| v.into_inner()).insert(id, Arc::clone(&abbruch));
        let zugang = Arc::clone(self);
        let faden = std::thread::Builder::new().name("markdowncraft-ereignisse".into()).spawn(move || {
            zugang.strom_lesen(&ziel, erwartet.as_deref(), &abbruch, &mut senden);
            zugang.stroeme.lock().unwrap_or_else(|v| v.into_inner()).remove(&id);
            senden(SseStueck::Ende);
        });
        if faden.is_err() {
            self.stroeme.lock().unwrap_or_else(|v| v.into_inner()).remove(&id);
            return Err(ZugangFehler::neu(ZugangFehlerArt::Unbekannt));
        }
        Ok(id)
    }

    pub fn strom_schliessen(&self, id: u64) {
        if let Some(abbruch) = self.stroeme.lock().unwrap_or_else(|v| v.into_inner()).remove(&id) {
            abbruch.store(true, Ordering::Relaxed);
        }
    }

    fn strom_lesen(&self, ziel: &str, erwartet: Option<&str>, abbruch: &AtomicBool, senden: &mut impl FnMut(SseStueck) -> bool) {
        let herkunft = self.herkunft();
        if !ziel_passt(erwartet, herkunft.as_deref()) {
            return;
        }
        let Some(herkunft) = herkunft else { return };
        let schluessel = self.anmeldung_fuer(&herkunft).map(|a| a.schluessel);
        let agent = self.netz().stroeme.clone();
        let anfrage = Self::anfrage(&herkunft, "GET", ziel, "text/event-stream", schluessel.as_deref()).header("cache-control", "no-store");
        let Ok(antwort) = senden_anfrage(&agent, anfrage) else { return };
        let status = antwort.status().as_u16();
        if status == 401 {
            let koepfe = antwort.headers().clone();
            self.abgewiesen(&herkunft, &koepfe, schluessel.as_deref());
            return;
        }
        if !(200..300).contains(&status) || abbruch.load(Ordering::Relaxed) || !senden(SseStueck::Offen) {
            return;
        }
        if self.innen().noetig {
            self.noetig_setzen(false);
        }
        let mut leser = antwort.into_body().into_reader();
        let mut rest: Vec<u8> = Vec::new();
        let mut puffer = [0u8; 8192];
        while !abbruch.load(Ordering::Relaxed) {
            let n = match leser.read(&mut puffer) {
                Ok(0) | Err(_) => return,
                Ok(n) => n,
            };
            rest.extend_from_slice(&puffer[..n]);
            // Nur ganze Zeichen weitergeben; ein angefangenes kommt mit dem nächsten Stück.
            let ganz = match std::str::from_utf8(&rest) {
                Ok(t) => t.len(),
                Err(f) if f.error_len().is_none() => f.valid_up_to(),
                Err(_) => rest.len(),
            };
            if ganz == 0 {
                continue;
            }
            let text = String::from_utf8_lossy(&rest[..ganz]).into_owned();
            rest.drain(..ganz);
            if abbruch.load(Ordering::Relaxed) || !senden(SseStueck::Daten { text }) {
                return;
            }
        }
    }
}

fn senden_anfrage(agent: &ureq::Agent, anfrage: ureq::http::request::Builder) -> Result<ureq::http::Response<ureq::Body>, ureq::Error> {
    senden(agent, anfrage, &[])
}

/// Name dieses Rechners, wie das System ihn zeigt; leer, wenn er sich nicht ermitteln lässt.
pub fn rechnername() -> String {
    #[cfg(target_os = "macos")]
    if let Ok(aus) = std::process::Command::new("/usr/sbin/scutil").args(["--get", "ComputerName"]).output() {
        let name = String::from_utf8_lossy(&aus.stdout).trim().to_owned();
        if aus.status.success() && !name.is_empty() {
            return name;
        }
    }
    ["COMPUTERNAME", "HOSTNAME"].iter().find_map(|v| std::env::var(v).ok().filter(|n| !n.trim().is_empty())).unwrap_or_default()
}

#[cfg(test)]
mod tests;
