//! Zugang gegen einen lokalen Prüfdienst (eine Verbindung je Anfrage, `Connection: close`) und einen Tresor im
//! Speicher. Der echte Schlüsselbund und echte Dienste bleiben unberührt.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};

use super::*;
use crate::netz::VertrauensQuelle;
use crate::schluesselbund::attrappe::SpeicherTresor;
use crate::sync_weg::{self, Weg};

/// Eine Anfrage, wie der Prüfdienst sie sah.
#[derive(Clone, Debug)]
struct Gesehen {
    methode: String,
    ziel: String,
    koepfe: Vec<(String, String)>,
    rumpf: Vec<u8>,
}

impl Gesehen {
    fn kopf(&self, name: &str) -> Option<&str> {
        self.koepfe.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, w)| w.as_str())
    }
}

/// Antwort des Prüfdienstes: Status, Köpfe, Rumpf; Rumpf `None` hält die Verbindung als Ereignisstrom offen.
type Regel = dyn Fn(&Gesehen) -> (u16, Vec<(&'static str, String)>, Vec<u8>) + Send + Sync;

struct Pruefdienst {
    herkunft: String,
    gesehen: Arc<Mutex<Vec<Gesehen>>>,
}

fn lesen(strom: &mut BufReader<std::net::TcpStream>) -> Option<Gesehen> {
    let mut zeile = String::new();
    strom.read_line(&mut zeile).ok()?;
    let mut teile = zeile.split_whitespace();
    let (methode, ziel) = (teile.next()?.to_owned(), teile.next()?.to_owned());
    let mut koepfe = Vec::new();
    loop {
        let mut z = String::new();
        strom.read_line(&mut z).ok()?;
        let z = z.trim_end();
        if z.is_empty() {
            break;
        }
        let (n, w) = z.split_once(':')?;
        koepfe.push((n.trim().to_owned(), w.trim().to_owned()));
    }
    let laenge = koepfe.iter().find(|(n, _)| n.eq_ignore_ascii_case("content-length")).and_then(|(_, w)| w.parse().ok()).unwrap_or(0);
    let mut rumpf = vec![0; laenge];
    strom.read_exact(&mut rumpf).ok()?;
    Some(Gesehen { methode, ziel, koepfe, rumpf })
}

fn starten(regel: Box<Regel>) -> Pruefdienst {
    let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
    let herkunft = format!("http://{}", horcher.local_addr().unwrap());
    let gesehen = Arc::new(Mutex::new(Vec::new()));
    let liste = Arc::clone(&gesehen);
    let regel: Arc<Regel> = Arc::from(regel);
    std::thread::spawn(move || {
        for verbindung in horcher.incoming() {
            let Ok(verbindung) = verbindung else { continue };
            let (liste, regel) = (Arc::clone(&liste), Arc::clone(&regel));
            std::thread::spawn(move || {
                let mut schreiber = verbindung.try_clone().unwrap();
                let mut leser = BufReader::new(verbindung);
                let Some(anfrage) = lesen(&mut leser) else { return };
                liste.lock().unwrap().push(anfrage.clone());
                let (status, koepfe, rumpf) = regel(&anfrage);
                let mut kopf = format!("HTTP/1.1 {status} X\r\nConnection: close\r\nContent-Length: {}\r\n", rumpf.len());
                for (n, w) in koepfe {
                    kopf.push_str(&format!("{n}: {w}\r\n"));
                }
                kopf.push_str("\r\n");
                let _ = schreiber.write_all(kopf.as_bytes());
                let _ = schreiber.write_all(&rumpf);
            });
        }
    });
    Pruefdienst { herkunft, gesehen }
}

const SYSTEM: VertrauensStand = VertrauensStand { quelle: VertrauensQuelle::System, unlesbar: false };

fn ziele(sync: &str) -> Ziele {
    Ziele { sync: Some(sync.to_owned()) }
}

fn zugang_mit(ziele: Ziele) -> (Arc<Zugang>, Arc<SpeicherTresor>) {
    let tresor = Arc::new(SpeicherTresor::default());
    let z = Zugang::neu(ziele, tresor.clone(), "Prüfrechner".into(), (Vertrauen::System, SYSTEM));
    (Arc::new(z), tresor)
}

fn zugang(herkunft: &str) -> (Arc<Zugang>, Arc<SpeicherTresor>) {
    zugang_mit(ziele(herkunft))
}

fn anmeldung_ablegen(tresor: &SpeicherTresor, herkunft: &str, schluessel: &str) {
    let wert = json!({ "schluessel": schluessel, "konto": "anna", "geraet": { "id": "7", "name": "MarkdownCraft auf Prüfrechner" }, "abmelden": "/_proxy/abmelden" });
    tresor.eintraege.lock().unwrap().insert(format!("sync:{herkunft}"), wert.to_string().into_bytes());
}

fn anfrage(methode: &str, ziel: &str, koepfe: &[(&str, &str)]) -> Anfrage {
    Anfrage {
        methode: methode.into(),
        ziel: ziel.into(),
        koepfe: koepfe.iter().map(|(n, w)| ((*n).to_owned(), (*w).to_owned())).collect(),
        rumpf: Vec::new(),
    }
}

/// Abweisung des Proxys an ein Programm, wie er sie im Betrieb schickt (gemessen an https://markdowncraft.example.org).
fn abweisung() -> (u16, Vec<(&'static str, String)>, Vec<u8>) {
    (
        401,
        vec![("WWW-Authenticate", "Cloud-Sitzung".into()), ("Content-Type", "application/json".into())],
        r#"{"detail":"Anmeldung nötig","anmelden":"/_proxy/geraet","koppeln":"/_proxy/koppeln"}"#.as_bytes().to_vec(),
    )
}

#[test]
fn ziele_nur_unter_der_schnittstelle() {
    assert!(ziel_gueltig("/api/v1"));
    assert!(ziel_gueltig("/api/v1/bereiche/kw%3A1/datei?pfad=a%2F..%2Fb.md"));
    assert!(!ziel_gueltig("/api/v10/x"));
    assert!(!ziel_gueltig("/_proxy/abmelden"));
    assert!(!ziel_gueltig("/api/v1/../../_proxy/x"));
    assert!(!ziel_gueltig("/api/v1/%2e%2e/x"));
    assert!(!ziel_gueltig("/api/v1/a%2F..%2F..%2Fx"));
    assert!(!ziel_gueltig("/api/v1//x"));
    assert!(!ziel_gueltig("/api/v1/x\\y"));
    assert!(!ziel_gueltig("/api/v1/x#a"));
}

#[test]
fn reicht_mit_schluessel_weiter_und_laesst_fremdes_draussen() {
    let dienst = starten(Box::new(|g| {
        let koepfe = vec![("ETag", "\"f1\"".into()), ("Set-Cookie", "x=1".into()), ("Content-Type", "text/markdown".into())];
        (200, koepfe, format!("{} {}", g.methode, g.ziel).into_bytes())
    }));
    let (z, tresor) = zugang(&dienst.herkunft);
    anmeldung_ablegen(&tresor, &dienst.herkunft, "kw_geraet_abc");
    let koepfe = [("Cookie", "proxy_sitzung=fremd"), ("Authorization", "Bearer x"), ("X-Klartext-Geraet", "g1"), ("If-None-Match", "\"f0\""), ("Origin", "tauri://localhost")];
    let antwort = z.weiterleiten(&anfrage("GET", "/api/v1/bereiche/b1/datei?pfad=Seite.md", &koepfe));
    assert_eq!(antwort.status, 200);
    assert_eq!(antwort.rumpf, b"GET /api/v1/bereiche/b1/datei?pfad=Seite.md");
    assert_eq!(antwort.kopf("etag"), Some("\"f1\""));
    assert_eq!(antwort.kopf("set-cookie"), None);
    let g = dienst.gesehen.lock().unwrap()[0].clone();
    assert_eq!(g.kopf(KOPF_SITZUNG), Some("kw_geraet_abc"));
    assert_eq!(g.kopf("x-klartext-geraet"), Some("g1"));
    assert_eq!(g.kopf("if-none-match"), Some("\"f0\""));
    for fremd in ["cookie", "authorization", "origin"] {
        assert_eq!(g.kopf(fremd), None, "{fremd} darf nicht hinaus");
    }
    assert!(g.kopf("accept").is_some_and(|a| a.starts_with("application/json")));
    assert_eq!(z.weiterleiten(&anfrage("GET", "/_proxy/abmelden", &[])).status, 403);
    assert_eq!(dienst.gesehen.lock().unwrap().len(), 1, "nichts außerhalb von /api/v1 geht hinaus");
}

#[test]
fn abweisung_mit_kennzeichen_loescht_den_schluessel_und_meldet_ruhig() {
    let dienst = starten(Box::new(|_| abweisung()));
    let (z, tresor) = zugang(&dienst.herkunft);
    anmeldung_ablegen(&tresor, &dienst.herkunft, "kw_geraet_alt");
    let meldungen = Arc::new(Mutex::new(Vec::new()));
    let m = Arc::clone(&meldungen);
    z.beim_wechsel(move |s| m.lock().unwrap().push(s.clone()));
    assert_eq!(z.stand().konto.as_deref(), Some("anna"));
    let antwort = z.weiterleiten(&anfrage("PUT", "/api/v1/bereiche/b1/text?pfad=a.md", &[]));
    assert_eq!(antwort.status, 502, "für die Oberfläche wie keine Verbindung: der Ausgang behält die Änderung");
    assert_eq!(antwort.kopf(KOPF_ANMELDUNG), Some("noetig"));
    assert!(tresor.eintraege.lock().unwrap().is_empty());
    let stand = z.stand();
    assert!(stand.noetig && stand.ungueltig && stand.konto.is_none());
    assert_eq!(meldungen.lock().unwrap().len(), 1);
    // Weitere Abweisungen melden nicht erneut.
    z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[]));
    assert_eq!(meldungen.lock().unwrap().len(), 1);
}

#[test]
fn abweisung_ohne_kennzeichen_meldet_nie_ab_und_umleitungen_gelten_nicht() {
    let dienst = starten(Box::new(|g| {
        if g.ziel.ends_with("/umleitung") {
            return (302, vec![("Location", "/_proxy/anmelden".into())], Vec::new());
        }
        (401, vec![("Content-Type", "application/json".into())], br#"{"art":"keine_berechtigung"}"#.to_vec())
    }));
    let (z, tresor) = zugang(&dienst.herkunft);
    anmeldung_ablegen(&tresor, &dienst.herkunft, "kw_geraet_abc");
    let antwort = z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[]));
    assert_eq!(antwort.status, 401);
    assert!(!z.stand().noetig);
    assert_eq!(tresor.eintraege.lock().unwrap().len(), 1);
    assert_eq!(z.weiterleiten(&anfrage("GET", "/api/v1/umleitung", &[])).status, 502);
    assert_eq!(dienst.gesehen.lock().unwrap().len(), 2, "der Umleitung wird nicht gefolgt");
}

#[test]
fn ohne_schluessel_heisst_jede_abweisung_anmeldung_noetig() {
    let dienst = starten(Box::new(|_| (401, Vec::new(), b"{}".to_vec())));
    let (z, _) = zugang(&dienst.herkunft);
    let antwort = z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[]));
    assert_eq!((antwort.status, antwort.kopf(KOPF_ANMELDUNG)), (502, Some("noetig")));
    assert!(z.stand().noetig);
    assert!(!z.stand().ungueltig, "ohne Schlüssel gab es nie eine Verbindung, die nicht mehr gilt");
    assert_eq!(dienst.gesehen.lock().unwrap()[0].kopf(KOPF_SITZUNG), None);
}

/// Trennen über den Pfad `abmelden` des Proxys mit dem Schlüssel im Kopf: 204 trennt, eine Abweisung mit Kennzeichen
/// heißt schon getrennt, 503 (Cloud weg) und jede andere Antwort heißen nicht getrennt. Der Eintrag geht immer.
#[test]
fn abmelden_trennt_das_geraet_und_loescht_immer_den_eintrag() {
    let dienst = starten(Box::new(|g| match g.kopf(KOPF_SITZUNG) {
        Some("kw_geraet_abc") => (204, Vec::new(), Vec::new()),
        Some("kw_geraet_getrennt") => abweisung(),
        Some("kw_geraet_wolke_weg") => (503, vec![("Content-Type", "application/json".into())], br#"{"detail":"weg"}"#.to_vec()),
        _ => (500, Vec::new(), Vec::new()),
    }));
    let (z, tresor) = zugang(&dienst.herkunft);
    anmeldung_ablegen(&tresor, &dienst.herkunft, "kw_geraet_abc");
    let ab = z.abmelden();
    assert!(ab.getrennt);
    assert!(ab.stand.konto.is_none() && !ab.stand.noetig);
    assert!(tresor.eintraege.lock().unwrap().is_empty());
    let g = dienst.gesehen.lock().unwrap()[0].clone();
    assert_eq!((g.methode.as_str(), g.ziel.as_str()), ("POST", "/_proxy/abmelden"));
    for (schluessel, getrennt) in [("kw_geraet_getrennt", true), ("kw_geraet_wolke_weg", false), ("kw_geraet_anders", false)] {
        anmeldung_ablegen(&tresor, &dienst.herkunft, schluessel);
        let z = Zugang::neu(ziele(&dienst.herkunft), tresor.clone(), String::new(), (Vertrauen::System, ab.stand.vertrauen));
        assert_eq!(z.abmelden().getrennt, getrennt, "{schluessel}");
        assert!(tresor.eintraege.lock().unwrap().is_empty(), "{schluessel}: der Eintrag ist in jedem Fall weg");
    }
    assert_eq!(dienst.gesehen.lock().unwrap().len(), 4);
}

#[test]
fn ereignisstrom_kommt_stueckweise_mit_schluessel() {
    let dienst = starten(Box::new(|g| {
        assert_eq!(g.kopf("accept"), Some("text/event-stream"));
        (200, vec![("Content-Type", "text/event-stream".into())], "event: herzschlag\ndata: {}\n\ndata: {\"art\":\"neu\",\"pfad\":\"Ä.md\"}\n\n".as_bytes().to_vec())
    }));
    let (z, tresor) = zugang(&dienst.herkunft);
    anmeldung_ablegen(&tresor, &dienst.herkunft, "kw_geraet_abc");
    let (tx, rx) = mpsc::channel();
    z.strom_oeffnen("/api/v1/bereiche/b1/ereignisse?seit=3".into(), Some(dienst.herkunft.clone()), move |s| tx.send(s).is_ok()).unwrap();
    let stuecke: Vec<SseStueck> = rx.iter().collect();
    assert_eq!(stuecke.first(), Some(&SseStueck::Offen));
    assert_eq!(stuecke.last(), Some(&SseStueck::Ende));
    let text: String = stuecke.iter().filter_map(|s| if let SseStueck::Daten { text } = s { Some(text.as_str()) } else { None }).collect();
    assert!(text.contains("Ä.md"));
    assert_eq!(dienst.gesehen.lock().unwrap()[0].kopf(KOPF_SITZUNG), Some("kw_geraet_abc"));
    assert!(z.strom_oeffnen("/_proxy/x".into(), None, |_| true).is_err());
}

#[test]
fn schema_prueft_herkunft_marke_und_liefert_ausschnitte() {
    let dienst = starten(Box::new(|_| (200, vec![("Content-Type", "audio/mpeg".into())], b"0123456789".to_vec())));
    let (z, _) = zugang(&dienst.herkunft);
    let weg = Weg { urspruenge: sync_weg::eigene_urspruenge(None), marke: "marke".into() };
    let bau = |methode: &str, koepfe: &[(&str, &str)]| {
        let mut a = tauri::http::Request::builder().method(methode).uri("klartext-sync://localhost/api/v1/bereiche/b1/datei?pfad=t.mp3");
        for (n, w) in koepfe {
            a = a.header(*n, *w);
        }
        a.body(Vec::new()).unwrap()
    };
    let teil = sync_weg::antwort(&weg, &z, bau("GET", &[("Range", "bytes=2-4"), ("Origin", "tauri://localhost")]));
    assert_eq!(teil.status(), 206);
    assert_eq!(teil.body(), b"234");
    assert_eq!(teil.headers()["content-range"], "bytes 2-4/10");
    assert_eq!(teil.headers()["access-control-allow-origin"], "tauri://localhost");
    assert!(teil.headers()["access-control-expose-headers"].to_str().unwrap().contains("X-Klartext-Fassung"));
    assert_eq!(sync_weg::antwort(&weg, &z, bau("GET", &[("Origin", "https://fremd.test")])).status(), 403);
    assert_eq!(sync_weg::antwort(&weg, &z, bau("POST", &[("Origin", "tauri://localhost")])).status(), 403, "schreiben nur mit Wegmarke");
    assert_eq!(sync_weg::antwort(&weg, &z, bau("POST", &[("Origin", "tauri://localhost"), ("X-Klartext-Weg", "marke")])).status(), 200);
    let vorab = sync_weg::antwort(&weg, &z, bau("OPTIONS", &[("Origin", "tauri://localhost")]));
    assert_eq!(vorab.status(), 204);
    assert!(vorab.headers()["access-control-allow-headers"].to_str().unwrap().contains("X-Klartext-Weg"));
    assert_eq!(sync_weg::antwort(&weg, &z, bau("DELETE", &[("X-Klartext-Weg", "marke")])).status(), 405);
    let bild = sync_weg::antwort(&weg, &z, bau("GET", &[]));
    assert_eq!(bild.status(), 200, "Bilder und Ton laden ohne Origin");
    assert!(bild.headers().get("access-control-allow-origin").is_none());
    assert!(!sync_weg::meldet_anmeldung(&bild));
    assert_eq!(dienst.gesehen.lock().unwrap().len(), 3, "abgewiesene Anfragen gehen nicht hinaus");
}

#[test]
fn unveraendert_ist_eine_antwort_und_keine_umleitung() {
    let dienst = starten(Box::new(|g| {
        if g.kopf("if-none-match") == Some("\"f1\"") {
            return (304, vec![("ETag", "\"f1\"".into())], Vec::new());
        }
        (200, vec![("ETag", "\"f1\"".into())], b"Text".to_vec())
    }));
    let (z, _) = zugang(&dienst.herkunft);
    let antwort = z.weiterleiten(&anfrage("GET", "/api/v1/bereiche/b1/datei?pfad=a.md", &[("If-None-Match", "\"f1\"")]));
    assert_eq!((antwort.status, antwort.kopf("etag")), (304, Some("\"f1\"")));
}

#[test]
fn abweisung_einer_alten_anfrage_laesst_die_neue_anmeldung_stehen() {
    let (z, tresor) = zugang("https://dienst.example");
    anmeldung_ablegen(&tresor, "https://dienst.example", "kw_geraet_neu");
    assert!(z.stand().konto.is_some());
    let mut koepfe = HeaderMap::new();
    koepfe.insert("www-authenticate", KENNZEICHEN.parse().unwrap());
    assert!(z.abgewiesen("https://dienst.example", &koepfe, Some("kw_geraet_alt")));
    let stand = z.stand();
    assert!(!stand.noetig && stand.konto.is_some(), "keine Bitte um Anmeldung, der neue Schlüssel bleibt");
    assert_eq!(tresor.eintraege.lock().unwrap().len(), 1);
}

#[test]
fn code_nur_verschluesselt_oder_an_diesen_rechner() {
    assert!(verschluesselt_oder_lokal("https://wolke.example"));
    assert!(verschluesselt_oder_lokal("http://127.0.0.1:8597"));
    assert!(verschluesselt_oder_lokal("http://localhost:8597"));
    assert!(verschluesselt_oder_lokal("http://[::1]:8597"));
    assert!(!verschluesselt_oder_lokal("http://wolke.example"));
    assert!(!verschluesselt_oder_lokal("http://192.0.2.7"));
    let (z, _) = zugang("http://k.example");
    assert_eq!(z.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::Unverschluesselt);
}

// ---------- Koppeln mit Code beim Proxy gegen eine Attrappe ----------

/// Attrappe des Proxys vor dem Sync-Dienst: lässt nur `durch` durch.
fn proxy_attrappe(durch: &'static str) -> Pruefdienst {
    starten(Box::new(move |g| {
        if g.kopf(KOPF_SITZUNG) == Some(durch) {
            json_antwort(200, json!({ "bereit": true, "version": "0", "speicher": [] }))
        } else {
            abweisung()
        }
    }))
}

fn json_antwort(status: u16, wert: Value) -> (u16, Vec<(&'static str, String)>, Vec<u8>) {
    (status, vec![("Content-Type", "application/json".into())], wert.to_string().into_bytes())
}

/// Attrappe des Proxys vor dem Sync-Dienst wie der Posten des Appkerns: Ohne gültigen Schlüssel weist er mit Kennzeichen
/// ab und nennt in der Abweisung die Pfade unter `/<kennung>`; der eine gültige Code ergibt `kw_geraet_gekoppelt`, nur
/// dieser Schlüssel kommt durch und trennt. Sondercodes zeigen seine Fehler.
fn proxy_mit_kopplung(kennung: &'static str, code: &'static str) -> Pruefdienst {
    starten(Box::new(move |g| {
        let pfad = |rest: &str| format!("/{kennung}/{rest}");
        let schluessel = g.kopf(KOPF_SITZUNG);
        if g.methode == "POST" && g.ziel == pfad("koppeln") {
            let rumpf: Value = serde_json::from_slice(&g.rumpf).unwrap_or(Value::Null);
            return match rumpf["code"].as_str().unwrap_or_default() {
                "BREMSE00" => (429, vec![("Retry-After", "120".into())], br#"{"detail":"Zu viele falsche Versuche"}"#.to_vec()),
                "ABGELEHN" => json_antwort(422, json!({ "detail": "Die Cloud nimmt Code oder Gerätename so nicht an" })),
                "FREMDKTO" => json_antwort(403, json!({ "detail": "Das Konto bert ist hier nicht zugelassen" })),
                "WOLKEWEG" => json_antwort(503, json!({ "detail": "Die Cloud ist nicht erreichbar; anmelden geht gerade nicht." })),
                c if c == code => {
                    let geraet = json!({ "id": "0f6c1b2a-1111-4c1d-9a3e-2d8f0b6c4e51", "name": rumpf["name"] });
                    json_antwort(201, json!({ "schluessel": "kw_geraet_gekoppelt", "konto": "anna", "geraet": geraet, "abmelden": pfad("abmelden") }))
                }
                _ => json_antwort(404, json!({ "detail": "Dieser Code gilt nicht (mehr)." })),
            };
        }
        if g.methode == "POST" && g.ziel == pfad("abmelden") && schluessel == Some("kw_geraet_gekoppelt") {
            return (204, Vec::new(), Vec::new());
        }
        if g.ziel.starts_with(SCHNITTSTELLE) && schluessel == Some("kw_geraet_gekoppelt") {
            return json_antwort(200, json!({ "bereit": true, "version": "0", "speicher": [] }));
        }
        let wege = json!({ "detail": "Anmeldung nötig", "anmelden": pfad("geraet"), "koppeln": pfad("koppeln") });
        (401, vec![("WWW-Authenticate", "Cloud-Sitzung".into()), ("Content-Type", "application/json".into())], wege.to_string().into_bytes())
    }))
}

fn posts(dienst: &Pruefdienst) -> Vec<Gesehen> {
    dienst.gesehen.lock().unwrap().iter().filter(|g| g.methode == "POST").cloned().collect()
}

#[test]
fn koppeln_beim_proxy_legt_den_schluessel_ab_und_gibt_ihn_nie_heraus() {
    // Eine andere Kennung als im Betrieb: Die App nimmt die Pfade aus der Abweisung, keiner steht im Code.
    let proxy = proxy_mit_kopplung("_tor", "ABCDEFGH");
    let (z, tresor) = zugang(&proxy.herkunft);
    let stand = z.koppeln(" abcd efgh ", "  MarkdownCraft auf Prüfrechner ").unwrap();
    assert_eq!(stand.konto.as_deref(), Some("anna"));
    assert_eq!(stand.geraet.as_ref().map(|g| g.name.as_str()), Some("MarkdownCraft auf Prüfrechner"));
    assert!(!serde_json::to_string(&stand).unwrap().contains("kw_geraet_gekoppelt"), "kein Schlüssel in der Oberfläche");
    let gesehen = proxy.gesehen.lock().unwrap().clone();
    assert_eq!((gesehen[0].methode.as_str(), gesehen[0].ziel.as_str(), gesehen[0].kopf(KOPF_SITZUNG)), ("GET", "/api/v1/zustand", None));
    assert_eq!((gesehen[1].methode.as_str(), gesehen[1].ziel.as_str()), ("POST", "/_tor/koppeln"));
    let rumpf: Value = serde_json::from_slice(&gesehen[1].rumpf).unwrap();
    assert_eq!(rumpf, json!({ "code": "ABCDEFGH", "name": "MarkdownCraft auf Prüfrechner" }), "nur Code und Name, kein Name einer App");
    assert_eq!(gesehen[1].kopf(KOPF_SITZUNG), None);
    let abgelegt: Value = serde_json::from_slice(&tresor.eintraege.lock().unwrap()[&format!("sync:{}", proxy.herkunft)]).unwrap();
    assert_eq!(
        abgelegt,
        json!({ "schluessel": "kw_geraet_gekoppelt", "konto": "anna", "geraet": { "id": "0f6c1b2a-1111-4c1d-9a3e-2d8f0b6c4e51", "name": "MarkdownCraft auf Prüfrechner" }, "abmelden": "/_tor/abmelden" })
    );
    // Ab jetzt trägt jede Anfrage an den Sync-Dienst den Schlüssel.
    assert_eq!(z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[])).status, 200);
    assert_eq!(proxy.gesehen.lock().unwrap().last().unwrap().kopf(KOPF_SITZUNG), Some("kw_geraet_gekoppelt"));
    // Trennen geht an den Pfad, den der Proxy beim Koppeln nannte.
    let ab = z.abmelden();
    assert!(ab.getrennt && ab.stand.konto.is_none());
    let trennen = proxy.gesehen.lock().unwrap().last().unwrap().clone();
    assert_eq!((trennen.methode.as_str(), trennen.ziel.as_str(), trennen.kopf(KOPF_SITZUNG)), ("POST", "/_tor/abmelden", Some("kw_geraet_gekoppelt")));
    assert!(tresor.eintraege.lock().unwrap().is_empty());
}

#[test]
fn koppelfehler_in_klaren_arten() {
    let proxy = proxy_mit_kopplung("_proxy", "ABCDEFGH");
    let (z, tresor) = zugang(&proxy.herkunft);
    let art = |code: &str| z.koppeln(code, "g").unwrap_err().art;
    assert_eq!(art("ZZZZZZZZ"), ZugangFehlerArt::CodeUngueltig);
    assert_eq!(z.koppeln("Bremse00", "g").unwrap_err(), ZugangFehler { art: ZugangFehlerArt::ZuViele, warten_s: Some(120) });
    assert_eq!(art("ABGELEHN"), ZugangFehlerArt::EingabeAbgelehnt);
    assert_eq!(art("FREMDKTO"), ZugangFehlerArt::NichtZugelassen, "der Proxy hat das Gerät schon wieder getrennt");
    assert_eq!(art("WOLKEWEG"), ZugangFehlerArt::NichtErreichbar);
    assert_eq!(posts(&proxy).len(), 5);
    assert!(posts(&proxy).iter().all(|g| g.ziel == "/_proxy/koppeln"), "kein eigenes Trennen nach 403");
    // Ein leerer oder zu langer Code und ein leerer Gerätename gehen gar nicht erst hinaus.
    assert_eq!(art(" - "), ZugangFehlerArt::CodeUngueltig);
    assert_eq!(art(&"A".repeat(33)), ZugangFehlerArt::CodeUngueltig);
    assert_eq!(z.koppeln("ABCDEFGH", " \u{7} ").unwrap_err().art, ZugangFehlerArt::EingabeAbgelehnt);
    assert_eq!(proxy.gesehen.lock().unwrap().len(), 10, "je Versuch nur die Frage nach dem Weg und der Code");
    let (ohne_dienst, _) = zugang_mit(Ziele::default());
    assert_eq!(ohne_dienst.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::KeinDienst);
    assert!(!ohne_dienst.stand().verfuegbar);
    let zu = TcpListener::bind("127.0.0.1:0").unwrap();
    let weg = format!("http://{}", zu.local_addr().unwrap());
    drop(zu);
    let (nicht_da, _) = zugang(&weg);
    assert_eq!(nicht_da.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::NichtErreichbar);
    assert!(tresor.eintraege.lock().unwrap().is_empty());
    assert!(z.stand().konto.is_none());
}

/// `Retry-After` darf Sekunden oder ein Datum nennen (RFC 9110); beides ergibt die Wartezeit für die Meldung, etwas
/// anderes keine.
#[test]
fn wartezeit_der_bremse_als_sekunden_oder_datum() {
    let proxy = starten(Box::new(|g| {
        if g.methode != "POST" {
            return abweisung();
        }
        let rumpf: Value = serde_json::from_slice(&g.rumpf).unwrap_or(Value::Null);
        let wert = match rumpf["code"].as_str().unwrap_or_default() {
            "SEKUNDEN" => "90",
            "DATUM" => "Fri, 31 Dec 2100 23:59:59 GMT",
            _ => "bald",
        };
        (429, vec![("Retry-After", wert.into()), ("Content-Type", "application/json".into())], br#"{"detail":"Zu viele falsche Versuche"}"#.to_vec())
    }));
    let (z, _) = zugang(&proxy.herkunft);
    let warten = |code: &str| {
        let fehler = z.koppeln(code, "g").unwrap_err();
        assert_eq!(fehler.art, ZugangFehlerArt::ZuViele, "{code}");
        fehler.warten_s
    };
    assert_eq!(warten("SEKUNDEN"), Some(90));
    let bis_2100 = warten("DATUM").unwrap_or_default();
    assert!(bis_2100 > 70 * 365 * 86_400, "ein Datum ergibt die Sekunden bis dahin, nicht {bis_2100}");
    assert_eq!(warten("SONSTWAS"), None);
}

/// Ohne Proxy, der einen Code annimmt, oder bei einem Sync-Dienst, der gar keine Anmeldung braucht, sagt die App das
/// und schickt den Code nirgendwohin.
#[test]
fn ohne_proxy_mit_kopplung_geht_der_code_nicht_hinaus() {
    let faelle: [(&str, Box<Regel>, ZugangFehlerArt); 5] = [
        ("ohne Anmeldung", Box::new(|_| json_antwort(200, json!({ "bereit": true, "version": "0", "speicher": [] }))), ZugangFehlerArt::OhneAnmeldung),
        (
            "Proxy nur mit Passwort",
            Box::new(|_| (401, vec![("WWW-Authenticate", "Cloud-Sitzung".into())], r#"{"detail":"Anmeldung nötig","anmelden":"/_proxy/geraet"}"#.as_bytes().to_vec())),
            ZugangFehlerArt::NichtAngeboten,
        ),
        ("401 ohne Kennzeichen", Box::new(|_| json_antwort(401, json!({ "koppeln": "/_proxy/koppeln" }))), ZugangFehlerArt::NichtAngeboten),
        ("die Cloud statt des Sync-Dienstes", Box::new(|_| json_antwort(404, json!({ "detail": "Not Found" }))), ZugangFehlerArt::NichtAngeboten),
        ("Sync-Dienst hinter dem Proxy weg", Box::new(|_| (502, Vec::new(), Vec::new())), ZugangFehlerArt::NichtErreichbar),
    ];
    for (fall, regel, erwartet) in faelle {
        let dienst = starten(regel);
        let (z, tresor) = zugang(&dienst.herkunft);
        assert_eq!(z.koppeln("ABCDEFGH", "g").unwrap_err().art, erwartet, "{fall}");
        let gesehen = dienst.gesehen.lock().unwrap().clone();
        assert_eq!(gesehen.len(), 1, "{fall}: nur die Frage nach dem Weg");
        assert_eq!((gesehen[0].methode.as_str(), gesehen[0].kopf(KOPF_SITZUNG)), ("GET", None), "{fall}");
        assert!(tresor.eintraege.lock().unwrap().is_empty(), "{fall}");
    }
}

/// Ein Schlüsselbund, der nichts annimmt.
struct Verweigert;

impl Tresor for Verweigert {
    fn verfuegbar(&self) -> bool {
        true
    }
    fn lesen(&self, _: &str) -> Result<Option<Vec<u8>>, String> {
        Ok(None)
    }
    fn schreiben(&self, _: &str, _: &[u8]) -> Result<(), String> {
        Err("verweigert".into())
    }
    fn loeschen(&self, _: &str) -> Result<(), String> {
        Ok(())
    }
}

/// Ein Schlüsselbund, der nichts annimmt: Der Proxy hat schon gekoppelt, also trennt die App das Gerät gleich wieder,
/// statt es in der Cloud ohne Schlüssel stehen zu lassen.
#[test]
fn laesst_sich_der_schluessel_nicht_ablegen_wird_das_geraet_wieder_getrennt() {
    let proxy = proxy_mit_kopplung("_proxy", "ABCDEFGH");
    let z = Zugang::neu(ziele(&proxy.herkunft), Arc::new(Verweigert), String::new(), (Vertrauen::System, SYSTEM));
    assert_eq!(z.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::KeinTresor);
    let trennen = posts(&proxy).last().unwrap().clone();
    assert_eq!((trennen.ziel.as_str(), trennen.kopf(KOPF_SITZUNG)), ("/_proxy/abmelden", Some("kw_geraet_gekoppelt")));
    assert!(z.stand().konto.is_none());
}

/// Scheitert nach dem Schlüsselbund auch das Trennen (Cloud hinter dem Proxy weg) oder nennt der Proxy keinen
/// Pfad dafür, ist das Gerät in der Cloud noch gekoppelt. Die Art sagt das, damit die Oberfläche bittet, es dort
/// unter Geräte zu trennen.
#[test]
fn scheitern_schluesselbund_und_trennen_bleibt_das_geraet_in_der_cloud() {
    for (fall, abmelden, erwartet_trennen) in [("Cloud weg", "/_proxy/abmelden", true), ("ohne Pfad zum Trennen", "//fremd.test/x", false)] {
        let proxy = starten(Box::new(move |g| match (g.methode.as_str(), g.ziel.as_str()) {
            ("POST", "/_proxy/koppeln") => {
                let geraet = json!({ "id": "1", "name": "g" });
                json_antwort(201, json!({ "schluessel": "kw_geraet_gekoppelt", "konto": "anna", "geraet": geraet, "abmelden": abmelden }))
            }
            ("POST", "/_proxy/abmelden") => json_antwort(503, json!({ "detail": "Die Cloud ist nicht erreichbar; anmelden geht gerade nicht." })),
            _ => abweisung(),
        }));
        let z = Zugang::neu(ziele(&proxy.herkunft), Arc::new(Verweigert), String::new(), (Vertrauen::System, SYSTEM));
        assert_eq!(z.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::KeinTresorNochGekoppelt, "{fall}");
        let versucht = posts(&proxy).iter().any(|g| g.ziel == "/_proxy/abmelden");
        assert_eq!(versucht, erwartet_trennen, "{fall}: getrennt wird nur über einen Pfad auf derselben Herkunft");
        assert!(z.stand().konto.is_none(), "{fall}");
    }
}

/// Attrappe der Cloud: Status ohne Anmeldung und Abmelden mit dem Schlüssel; Koppeln gibt es hier nicht.
fn cloud_attrappe() -> Pruefdienst {
    starten(Box::new(move |g| match (g.methode.as_str(), g.ziel.as_str()) {
        ("GET", "/api/v1/auth/status") => json_antwort(200, json!({ "angemeldet": false, "benutzer": null, "app": null })),
        ("POST", "/api/v1/auth/logout") if g.kopf(KOPF_SITZUNG).is_some() => (204, Vec::new(), Vec::new()),
        _ => json_antwort(404, json!({ "detail": "Not Found" })),
    }))
}

/// Ein Gerät, das die App vor direkt bei der Cloud gekoppelt hat, nennt in seinem Eintrag deren Herkunft
/// statt eines Pfads des Proxys; Trennen geht weiter dorthin.
#[test]
fn ein_frueher_bei_der_cloud_gekoppeltes_geraet_wird_dort_getrennt() {
    let kw = cloud_attrappe();
    let sync = proxy_attrappe("kw_geraet_alt");
    let (z, tresor) = zugang(&sync.herkunft);
    let wert = json!({ "schluessel": "kw_geraet_alt", "konto": "anna", "geraet": { "id": "7", "name": "g" }, "cloud": kw.herkunft });
    tresor.eintraege.lock().unwrap().insert(format!("sync:{}", sync.herkunft), wert.to_string().into_bytes());
    assert_eq!(z.stand().konto.as_deref(), Some("anna"));
    assert!(z.abmelden().getrennt);
    let logout = kw.gesehen.lock().unwrap().last().unwrap().clone();
    assert_eq!((logout.ziel.as_str(), logout.kopf(KOPF_SITZUNG)), ("/api/v1/auth/logout", Some("kw_geraet_alt")));
    assert!(sync.gesehen.lock().unwrap().is_empty());
    assert!(tresor.eintraege.lock().unwrap().is_empty());
}

#[test]
fn eine_neue_adresse_gilt_sofort_mit_ihrem_eigenen_eintrag() {
    let a = proxy_attrappe("kw_geraet_a");
    let b = proxy_attrappe("kw_geraet_b");
    let (z, tresor) = zugang(&a.herkunft);
    anmeldung_ablegen(&tresor, &a.herkunft, "kw_geraet_a");
    let meldungen = Arc::new(Mutex::new(0));
    let m = Arc::clone(&meldungen);
    z.beim_wechsel(move |_| *m.lock().unwrap() += 1);
    assert_eq!(z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[])).status, 200);
    let strom = Arc::new(AtomicBool::new(false));
    z.stroeme.lock().unwrap().insert(99, Arc::clone(&strom));
    z.ziele_setzen(ziele(&b.herkunft));
    assert!(strom.load(Ordering::Relaxed), "offene Ströme des vorigen Dienstes enden");
    assert_eq!(*meldungen.lock().unwrap(), 1);
    assert!(z.stand().konto.is_none(), "für den neuen Dienst gibt es noch keine Verbindung");
    assert_eq!(z.schluessel_fuer(&a.herkunft), None);
    let antwort = z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[]));
    assert_eq!((antwort.status, antwort.kopf(KOPF_ANMELDUNG)), (502, Some("noetig")));
    assert_eq!(b.gesehen.lock().unwrap()[0].kopf(KOPF_SITZUNG), None, "der Schlüssel von a geht nie an b");
    assert_eq!(a.gesehen.lock().unwrap().len(), 1);
    // Zurück zu a: dessen Eintrag gilt wieder, die Bitte um Verbindung für b ist vorbei.
    z.ziele_setzen(ziele(&a.herkunft));
    assert!(!z.stand().noetig);
    assert_eq!(z.stand().konto.as_deref(), Some("anna"));
    assert_eq!(z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[])).status, 200);
    z.ziele_setzen(Ziele::default());
    assert_eq!(z.weiterleiten(&anfrage("GET", "/api/v1/zustand", &[])).status, 404);
    assert_eq!(a.gesehen.lock().unwrap().len(), 2);
}

/// Eine Anfrage, die ihren Dienst nennt, geht genau dorthin oder gar nicht; so landet Ungesendetes für einen
/// Dienst nie bei einem anderen, auch nicht, wenn die Adresse wechselt, während sie unterwegs ist.
#[test]
fn eine_anfrage_geht_nur_an_den_dienst_den_sie_nennt() {
    let regel = || -> Box<Regel> { Box::new(|_| (200, vec![("Content-Type", "text/event-stream".into())], b"data: {}\n\n".to_vec())) };
    let (a, b) = (starten(regel()), starten(regel()));
    let (z, _) = zugang(&a.herkunft);
    let fuer_a = [(KOPF_ZIEL, a.herkunft.as_str())];
    let schreiben = |koepfe: &[(&str, &str)]| z.weiterleiten(&anfrage("PUT", "/api/v1/bereiche/b1/text?pfad=a.md", koepfe));
    assert_eq!(schreiben(&fuer_a).status, 200);
    assert_eq!(a.gesehen.lock().unwrap()[0].kopf(KOPF_ZIEL), None, "der Kopf bleibt auf diesem Rechner");

    z.ziele_setzen(ziele(&b.herkunft));
    let abgewiesen = schreiben(&fuer_a);
    assert_eq!(abgewiesen.status, 421);
    assert_eq!(serde_json::from_slice::<Value>(&abgewiesen.rumpf).unwrap()["art"], "abgebrochen");
    assert_eq!(schreiben(&[(KOPF_ZIEL, b.herkunft.as_str())]).status, 200);
    assert_eq!(schreiben(&[]).status, 200, "ohne Angabe (Bilder, Ton) gilt die eingestellte Adresse");
    let (tx, rx) = mpsc::channel();
    z.strom_oeffnen("/api/v1/bereiche/b1/ereignisse".into(), Some(a.herkunft.clone()), move |s| tx.send(s).is_ok()).unwrap();
    assert_eq!(rx.iter().collect::<Vec<_>>(), vec![SseStueck::Ende], "ein Strom für a endet gleich");
    assert_eq!(a.gesehen.lock().unwrap().len(), 1, "nach dem Wechsel geht nichts mehr an a");
    assert_eq!(b.gesehen.lock().unwrap().len(), 2);

    z.ziele_setzen(Ziele::default());
    assert_eq!(schreiben(&fuer_a).status, 421, "ohne Dienst wartet, was einen nennt");
    z.ziele_setzen(ziele(&a.herkunft));
    assert_eq!(schreiben(&fuer_a).status, 200, "zurück bei a geht es weiter");
    assert_eq!(a.gesehen.lock().unwrap().len(), 2);
}

#[test]
fn abweisung_an_den_vorigen_dienst_bleibt_ohne_folgen() {
    let (z, tresor) = zugang("https://neu.example");
    anmeldung_ablegen(&tresor, "https://neu.example", "kw_geraet_neu");
    let mut koepfe = HeaderMap::new();
    koepfe.insert("www-authenticate", KENNZEICHEN.parse().unwrap());
    assert!(z.abgewiesen("https://alt.example", &koepfe, Some("kw_geraet_alt")));
    assert!(!z.stand().noetig);
    assert_eq!(tresor.eintraege.lock().unwrap().len(), 1);
}

#[test]
fn pruefen_erkennt_sync_dienst_proxy_und_cloud() {
    use crate::konfiguration::{pruefen, PruefArt};
    let frist = std::time::Duration::from_secs(5);
    let art = |adresse: &str, schluessel: Option<&str>| pruefen(adresse, frist, &Vertrauen::System, schluessel).unwrap().art;
    let sync = proxy_attrappe("kw_geraet_a");
    let kw = cloud_attrappe();
    let fremd = starten(Box::new(|_| (200, vec![("Content-Type", "text/html".into())], b"<html></html>".to_vec())));
    assert_eq!(art(&format!("{}/irgendwo", sync.herkunft), None), PruefArt::Verbinden);
    assert_eq!(sync.gesehen.lock().unwrap()[0].ziel, "/api/v1/zustand", "geprüft wird, was der Weg der App ruft");
    assert_eq!(art(&sync.herkunft, Some("kw_geraet_a")), PruefArt::SyncDienst);
    assert_eq!(art(&kw.herkunft, None), PruefArt::Cloud);
    assert_eq!(art(&fremd.herkunft, None), PruefArt::Fremd);
    let zu = TcpListener::bind("127.0.0.1:0").unwrap();
    let weg = format!("http://{}", zu.local_addr().unwrap());
    drop(zu);
    assert_eq!(art(&weg, None), PruefArt::NichtErreichbar);
    assert!(pruefen("wolke.test", frist, &Vertrauen::System, None).is_err());
}

#[test]
fn ein_umgelenkter_pfad_zum_trennen_geht_nicht_hinaus() {
    let dienst = starten(Box::new(|_| (204, Vec::new(), Vec::new())));
    let (z, tresor) = zugang(&dienst.herkunft);
    let wert = json!({ "schluessel": "kw_geraet_abc", "konto": "anna", "geraet": { "id": "7", "name": "g" }, "abmelden": "//fremd.test/x" });
    tresor.eintraege.lock().unwrap().insert(format!("sync:{}", dienst.herkunft), wert.to_string().into_bytes());
    assert!(!z.abmelden().getrennt);
    assert!(dienst.gesehen.lock().unwrap().is_empty());
    assert!(tresor.eintraege.lock().unwrap().is_empty());
}

#[test]
fn schluessel_und_code_gehen_nie_ueber_http_an_einen_anderen_rechner() {
    // Ein Eintrag für einen Sync-Dienst ohne https gilt nicht: Er geht weder bei Anfragen noch beim Prüfen hinaus.
    let herkunft = "http://markdowncraft.example";
    let (z, tresor) = zugang(herkunft);
    anmeldung_ablegen(&tresor, herkunft, "kw_geraet_abc");
    assert!(z.stand().konto.is_none(), "ohne https keine Verbindung");
    assert_eq!(z.schluessel_fuer(herkunft), None);
    assert!(z.anmeldung().is_none());
    // Verbinden mit einem Sync-Dienst ohne https: Der Code geht gar nicht erst hinaus, auch keine Frage nach dem Weg.
    assert_eq!(z.koppeln("ABCDEFGH", "g").unwrap_err().art, ZugangFehlerArt::Unverschluesselt);
    assert_eq!(tresor.eintraege.lock().unwrap().len(), 1, "der frühere Eintrag bleibt unberührt");
}
