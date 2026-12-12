//! Bilder aus dem Netz: gemeinsame Probe des Bildtyps, Prüfung der Adresse und Abruf gegen einen lokalen Prüfserver
//! mit festen Antworten je Pfad.
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

use std::future::Future;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::task::{Context, Poll, Waker};

use super::*;
use crate::netz::tests::{tls_server_mit, PRUEF_ZERTIFIKAT};
use crate::schluesselbund::KeinTresor;
use crate::zugang::Ziele;

/// Gemeinsame Probe mit dem Sync-Dienst und der Oberfläche.
const PROBE: &str = include_str!("../../../dienst/tests/gleich_netzbild.json");

fn aus_hex(text: &str) -> Vec<u8> {
    (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).unwrap()).collect()
}

fn png() -> Vec<u8> {
    aus_hex("89504e470d0a1a0a0000000d4948445200000001000000010806000000")
}

#[test]
fn vorgaben_wie_im_dienst_und_in_der_hilfe() {
    let probe: serde_json::Value = serde_json::from_str(PROBE).unwrap();
    let v = &probe["vorgaben"];
    assert_eq!(VORGABE.hoechstens, (v["hoechstensMb"].as_f64().unwrap() * 1024.0 * 1024.0) as u64);
    assert_eq!(VORGABE.zeit, Duration::from_secs_f64(v["zeitgrenzeS"].as_f64().unwrap()));
    assert_eq!(u64::from(VORGABE.umleitungen), v["umleitungen"].as_u64().unwrap());
}

#[test]
fn bildtyp_nach_der_gemeinsamen_probe() {
    let probe: serde_json::Value = serde_json::from_str(PROBE).unwrap();
    let proben = probe["proben"].as_array().unwrap();
    let mut gesehen = Vec::new();
    for eintrag in proben {
        let name = eintrag["name"].as_str().unwrap();
        let daten = aus_hex(eintrag["daten"].as_str().unwrap());
        let erwartet = eintrag["ergebnis"].as_str();
        let erkannt = Bildtyp::erkennen(&daten).map(Bildtyp::medientyp);
        match erwartet {
            Some("svg") => {
                assert_eq!(erkannt, None, "{name}: SVG ist nie ein angenommenes Bild");
                assert!(ist_svg(&daten), "{name}");
            }
            _ => {
                assert_eq!(erkannt, erwartet, "{name}");
                assert!(!ist_svg(&daten), "{name}");
            }
        }
        gesehen.extend(erkannt);
    }
    for typ in [Bildtyp::Png, Bildtyp::Jpeg, Bildtyp::Gif, Bildtyp::Webp, Bildtyp::Avif, Bildtyp::Bmp] {
        assert!(gesehen.contains(&typ.medientyp()), "die Probe deckt {} ab", typ.medientyp());
    }
}

#[test]
fn adressen_wie_im_sync_dienst() {
    let grund = |adresse: &str| match adresse_pruefen(adresse) {
        Err(NetzbildFehler::Adresse { grund }) => Some(grund),
        Err(anderer) => panic!("{adresse}: {anderer:?}"),
        Ok(_) => None,
    };
    assert_eq!(grund("https://bilder.example/a.png"), None);
    assert_eq!(grund("  http://127.0.0.1:8080/a.png  "), None, "Heimnetz und Leerraum außen sind erlaubt");
    assert_eq!(grund("http://[::1]/a.png"), None);
    assert_eq!(adresse_pruefen("https://bilder.example/a.png#oben").unwrap().as_str(), "https://bilder.example/a.png", "der Anker geht nie an den Rechner");
    assert_eq!(grund(""), Some(AdressGrund::LeerOderZuLang));
    assert_eq!(grund(&format!("https://bilder.example/{}", "a".repeat(2048))), Some(AdressGrund::LeerOderZuLang));
    assert_eq!(grund("https://bilder.example/ein bild.png"), Some(AdressGrund::Steuerzeichen));
    assert_eq!(grund("https://bilder.example/a\n.png"), Some(AdressGrund::Steuerzeichen));
    assert_eq!(grund("ftp://bilder.example/a.png"), Some(AdressGrund::Schema));
    assert_eq!(grund("javascript:alert(1)"), Some(AdressGrund::Schema));
    assert_eq!(grund("file:///etc/passwd"), Some(AdressGrund::Schema));
    assert_eq!(grund("data:image/png;base64,iVBORw0KGgo="), Some(AdressGrund::Schema));
    assert_eq!(grund("bilder/a.png"), Some(AdressGrund::Schema));
    assert_eq!(grund("http://"), Some(AdressGrund::Rechner));
    assert_eq!(grund("https://name:geheim@bilder.example/a.png"), Some(AdressGrund::Zugangsdaten));
    assert_eq!(grund("https://name@bilder.example/a.png"), Some(AdressGrund::Zugangsdaten));
    assert_eq!(grund("https://bilder.example:99999/a.png"), Some(AdressGrund::Port));
}

/// Eine feste Antwort des Prüfservers: Kopf und Rumpf roh, dazu eine Pause vor der Antwort.
struct Antwort {
    roh: Vec<u8>,
    pause: Duration,
}

fn antwort(status: &str, koepfe: &[(&str, &str)], rumpf: &[u8]) -> Antwort {
    let mut roh = format!("HTTP/1.1 {status}\r\nConnection: close\r\n").into_bytes();
    for (name, wert) in koepfe {
        roh.extend_from_slice(format!("{name}: {wert}\r\n").as_bytes());
    }
    roh.extend_from_slice(format!("Content-Length: {}\r\n\r\n", rumpf.len()).as_bytes());
    roh.extend_from_slice(rumpf);
    Antwort { roh, pause: Duration::ZERO }
}

fn bild(typ: &str, rumpf: &[u8]) -> Antwort {
    antwort("200 OK", &[("Content-Type", typ)], rumpf)
}

fn umleitung(ort: &str) -> Antwort {
    antwort("302 Found", &[("Location", ort)], b"")
}

/// HTTP-Prüfserver: antwortet nach dem Pfad; merkt sich den Kopf jeder Anfrage. Liefert Herkunft und Anfragen.
fn server(antworten: impl Fn(&str) -> Antwort + Send + Sync + 'static) -> (String, Arc<Mutex<Vec<String>>>) {
    let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
    let herkunft = format!("http://127.0.0.1:{}", horcher.local_addr().unwrap().port());
    let anfragen = Arc::new(Mutex::new(Vec::new()));
    let gemerkt = Arc::clone(&anfragen);
    let antworten = Arc::new(antworten);
    std::thread::spawn(move || {
        for verbindung in horcher.incoming().flatten() {
            let (antworten, gemerkt) = (Arc::clone(&antworten), Arc::clone(&gemerkt));
            std::thread::spawn(move || {
                let mut strom = verbindung;
                let mut gelesen = Vec::new();
                let mut puffer = [0u8; 1024];
                while !gelesen.windows(4).any(|w| w == b"\r\n\r\n") {
                    match strom.read(&mut puffer) {
                        Ok(0) | Err(_) => return,
                        Ok(n) => gelesen.extend_from_slice(&puffer[..n]),
                    }
                }
                let kopf = String::from_utf8_lossy(&gelesen).into_owned();
                let pfad = kopf.split_whitespace().nth(1).unwrap_or_default().to_owned();
                gemerkt.lock().unwrap().push(kopf);
                let antwort = antworten(&pfad);
                std::thread::sleep(antwort.pause);
                let _ = strom.write_all(&antwort.roh);
                let _ = strom.flush();
            });
        }
    });
    (herkunft, anfragen)
}

const KURZ: Grenzen = Grenzen { hoechstens: 1024, zeit: Duration::from_secs(5), umleitungen: 3 };

fn holen_bei(herkunft: &str, pfad: &str, grenzen: &Grenzen) -> Result<Netzbild, NetzbildFehler> {
    holen(&format!("{herkunft}{pfad}"), &Vertrauen::System, grenzen)
}

#[test]
fn holt_ein_bild_mit_typ_nach_dem_inhalt() {
    let (herkunft, anfragen) = server(|pfad| match pfad {
        "/bild.png" => bild("image/png", &png()),
        "/roh" => bild("application/octet-stream", &aus_hex("ffd8ffe000104a4649460001")),
        "/ohne-typ" => antwort("200 OK", &[], &png()),
        "/falscher-kopf" => bild("image/png", &aus_hex("ffd8ffe000104a4649460001")),
        _ => antwort("404 Not Found", &[], b""),
    });
    let geholt = holen_bei(&herkunft, "/bild.png#anker", &KURZ).unwrap();
    assert_eq!(geholt, Netzbild { typ: Bildtyp::Png, daten: png() });
    let kopf = anfragen.lock().unwrap()[0].to_lowercase();
    assert!(kopf.starts_with("get /bild.png http/1.1\r\n"), "nur GET, ohne Anker: {kopf}");
    assert!(kopf.contains(&format!("user-agent: {}", KENNUNG.to_lowercase())), "{kopf}");
    assert!(kopf.contains("accept: image/avif"), "{kopf}");
    assert!(!kopf.contains("cookie"), "{kopf}");
    assert_eq!(holen_bei(&herkunft, "/roh", &KURZ).unwrap().typ, Bildtyp::Jpeg, "unbestimmte Daten: der Inhalt entscheidet");
    assert_eq!(holen_bei(&herkunft, "/ohne-typ", &KURZ).unwrap().typ, Bildtyp::Png);
    assert_eq!(holen_bei(&herkunft, "/falscher-kopf", &KURZ).unwrap().typ, Bildtyp::Jpeg, "der Inhalt geht vor dem Kopf");
}

#[test]
fn rahmen_mit_medientyp_vor_den_daten() {
    let rahmen = Netzbild { typ: Bildtyp::Webp, daten: vec![1, 2, 3] }.rahmen();
    assert_eq!(rahmen, [&[10u8][..], b"image/webp", &[1, 2, 3]].concat());
}

#[test]
fn umleitungen_mit_derselben_pruefung() {
    let (herkunft, anfragen) = server(|pfad| match pfad {
        "/relativ" => umleitung("/bilder/a.png"),
        "/bilder/a.png" => bild("image/png", &png()),
        "/ftp" => umleitung("ftp://bilder.example/a.png"),
        "/zugang" => umleitung("http://name:geheim@127.0.0.1/a.png"),
        _ => umleitung("/kreis"),
    });
    assert_eq!(holen_bei(&herkunft, "/relativ", &KURZ).unwrap().typ, Bildtyp::Png);
    assert_eq!(holen_bei(&herkunft, "/ftp", &KURZ), Err(NetzbildFehler::Adresse { grund: AdressGrund::Schema }));
    assert_eq!(holen_bei(&herkunft, "/zugang", &KURZ), Err(NetzbildFehler::Adresse { grund: AdressGrund::Zugangsdaten }));
    let vorher = anfragen.lock().unwrap().len();
    assert_eq!(holen_bei(&herkunft, "/kreis", &KURZ), Err(NetzbildFehler::Umleitungen { anzahl: 3 }));
    assert_eq!(anfragen.lock().unwrap().len() - vorher, 4, "die erste Anfrage und drei Umleitungen");
}

#[test]
fn nur_bilder_und_nie_svg() {
    let svg = b"<?xml version=\"1.0\"?><svg xmlns=\"http://www.w3.org/2000/svg\"/>";
    let (herkunft, _) = server(move |pfad| match pfad {
        "/seite" => antwort("200 OK", &[("Content-Type", "text/html; charset=utf-8")], &png()),
        "/html-als-bild" => bild("image/png", b"<!doctype html><html></html>"),
        "/svg-kopf" => bild("image/svg+xml", &png()),
        "/svg-inhalt" => bild("application/octet-stream", svg),
        "/leer" => bild("image/png", b""),
        _ => antwort("404 Not Found", &[("Content-Type", "image/png")], &png()),
    });
    assert_eq!(holen_bei(&herkunft, "/seite", &KURZ), Err(NetzbildFehler::KeinBild), "eine Seite wird nicht gelesen, auch mit Bild darin");
    assert_eq!(holen_bei(&herkunft, "/html-als-bild", &KURZ), Err(NetzbildFehler::KeinBild));
    assert_eq!(holen_bei(&herkunft, "/svg-kopf", &KURZ), Err(NetzbildFehler::Svg));
    assert_eq!(holen_bei(&herkunft, "/svg-inhalt", &KURZ), Err(NetzbildFehler::Svg));
    assert_eq!(holen_bei(&herkunft, "/leer", &KURZ), Err(NetzbildFehler::KeinBild));
    assert_eq!(holen_bei(&herkunft, "/fehlt", &KURZ), Err(NetzbildFehler::Status { status: 404 }));
}

#[test]
fn groessengrenze_nach_kopf_und_nach_inhalt() {
    let gross = [png(), vec![0u8; 2000]].concat();
    let (herkunft, _) = server(move |pfad| match pfad {
        "/angekuendigt" => bild("image/png", &gross),
        _ => {
            // Ohne Content-Length: erst das Lesen zeigt die Größe.
            let mut roh = b"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: image/png\r\n\r\n".to_vec();
            roh.extend_from_slice(&gross);
            Antwort { roh, pause: Duration::ZERO }
        }
    });
    let zu_gross = Err(NetzbildFehler::ZuGross { hoechstens: 1024 });
    assert_eq!(holen_bei(&herkunft, "/angekuendigt", &KURZ), zu_gross);
    assert_eq!(holen_bei(&herkunft, "/offen", &KURZ), zu_gross);
}

#[test]
fn zeitgrenze_fuer_den_ganzen_abruf() {
    let (herkunft, _) = server(|pfad| match pfad {
        "/langsam" => Antwort { pause: Duration::from_secs(3), ..bild("image/png", &png()) },
        "/umweg" => Antwort { pause: Duration::from_millis(700), ..umleitung("/umweg-2") },
        "/umweg-2" => Antwort { pause: Duration::from_millis(700), ..bild("image/png", &png()) },
        _ => antwort("404 Not Found", &[], b""),
    });
    let knapp = Grenzen { zeit: Duration::from_secs(1), ..KURZ };
    assert_eq!(holen_bei(&herkunft, "/langsam", &knapp), Err(NetzbildFehler::Zeitgrenze { sekunden: 1.0 }));
    assert_eq!(holen_bei(&herkunft, "/umweg", &knapp), Err(NetzbildFehler::Zeitgrenze { sekunden: 1.0 }), "eine Frist für alle Umleitungen zusammen");
}

#[test]
fn nicht_erreichbar_und_ungepruefte_verbindung() {
    let frei = TcpListener::bind("127.0.0.1:0").unwrap();
    let herkunft = format!("http://127.0.0.1:{}", frei.local_addr().unwrap().port());
    drop(frei);
    assert_eq!(holen_bei(&herkunft, "/a.png", &KURZ), Err(NetzbildFehler::NichtErreichbar));
    // Die Prüfstelle des TLS-Prüfservers kennt das System nicht.
    let tls = crate::netz::tests::tls_server();
    assert_eq!(holen_bei(&tls, "/a.png", &KURZ), Err(NetzbildFehler::Tls));
}

#[test]
fn fehler_fuer_die_oberflaeche() {
    let json = |f: NetzbildFehler| serde_json::to_value(f).unwrap();
    assert_eq!(json(NetzbildFehler::Adresse { grund: AdressGrund::LeerOderZuLang }), serde_json::json!({ "art": "adresse", "grund": "leer_oder_zu_lang" }));
    assert_eq!(json(NetzbildFehler::ZuGross { hoechstens: 5 }), serde_json::json!({ "art": "zu_gross", "hoechstens": 5 }));
    assert_eq!(json(NetzbildFehler::NichtErreichbar), serde_json::json!({ "art": "nicht_erreichbar" }));
    assert_eq!(json(NetzbildFehler::KeinBild), serde_json::json!({ "art": "kein_bild" }));
    assert_eq!(json(NetzbildFehler::Unbekannt), serde_json::json!({ "art": "unbekannt" }));
}

/// Wie der Befehl: Vertrauen und Grenzen, die jetzt gelten, dann holen.
fn holen_jetzt(adresse: &str, zugang: &Zugang, konfiguration: &konfiguration::Orte) -> Result<Netzbild, NetzbildFehler> {
    let (vertrauen, grenzen) = jetzt(zugang, konfiguration);
    holen(adresse, &vertrauen, &grenzen)
}

fn zertifizierungsstelle() -> Vertrauen {
    Vertrauen::Zertifizierungsstelle(Arc::new(netz::zertifikate(PRUEF_ZERTIFIKAT.as_bytes()).unwrap()))
}

/// TLS-Prüfserver mit einem Zertifikat der Prüfstelle, der ein PNG liefert; wie ein eigener Dienst im Heimnetz mit dem
/// Zertifikat der Zertifizierungsstelle. Liefert die Adresse des Bildes.
fn bild_im_heimnetz() -> String {
    format!("{}/bild.png", tls_server_mit(bild("image/png", &png()).roh))
}

/// Bilder eigener Dienste im Heimnetz (https mit dem Zertifikat der Zertifizierungsstelle) gehen mit dem Vertrauen der App;
/// ohne Zertifizierungsstelle scheitert die Prüfung wie bei jedem unbekannten Zertifikat.
#[test]
fn vertraut_der_zertifizierungsstelle_der_app() {
    let adresse = bild_im_heimnetz();
    assert_eq!(holen(&adresse, &zertifizierungsstelle(), &KURZ).map(|b| b.typ), Ok(Bildtyp::Png));
    assert_eq!(holen(&adresse, &Vertrauen::System, &KURZ), Err(NetzbildFehler::Tls));
}

/// Eine Zertifizierungsstelle ersetzt bei fremden Adressen das System nicht, sonst gingen keine Bilder fremder Seiten mehr.
#[test]
fn das_system_bleibt_neben_der_zertifizierungsstelle() {
    assert!(matches!(zertifizierungsstelle().fuer_fremde_adressen().as_slice(), [Vertrauen::System, Vertrauen::Zertifizierungsstelle(_)]));
    assert!(matches!(Vertrauen::System.fuer_fremde_adressen().as_slice(), [Vertrauen::System]));
}

/// Die Zertifizierungsstelle kommt bei jedem Abruf aus dem Zugang: gewählt oder zurückgesetzt gilt sie sofort, wie für den Sync-Dienst
/// (`sync_zertifizierungsstelle_waehlen`, `sync_zertifizierungsstelle_zuruecksetzen`).
#[test]
fn eine_zur_laufzeit_gewaehlte_zertifizierungsstelle_gilt_sofort() {
    let ordner = tempfile::tempdir().unwrap();
    let orte = netz::Orte { einstellung: ordner.path().join(netz::ZERTIFIZIERUNGSSTELLE_DATEI), vorbelegung: None };
    let zugang = Zugang::neu(Ziele::default(), Arc::new(KeinTresor), String::new(), netz::laden(&orte));
    let adresse = bild_im_heimnetz();
    let keine = konfiguration::Orte { einstellung: ordner.path().join("fehlt.json"), vorbelegung: None };
    let holen_jetzt = |adresse: &str, zugang: &Zugang| holen_jetzt(adresse, zugang, &keine);
    assert_eq!(holen_jetzt(&adresse, &zugang), Err(NetzbildFehler::Tls), "ohne Zertifizierungsstelle gilt nur das System");
    let gewaehlt = ordner.path().join("gewaehlt.pem");
    std::fs::write(&gewaehlt, PRUEF_ZERTIFIKAT).unwrap();
    netz::einstellen(&orte, &gewaehlt).unwrap();
    zugang.vertrauen_setzen(netz::laden(&orte));
    assert_eq!(holen_jetzt(&adresse, &zugang).map(|b| b.typ), Ok(Bildtyp::Png));
    netz::zuruecksetzen(&orte).unwrap();
    zugang.vertrauen_setzen(netz::laden(&orte));
    assert_eq!(holen_jetzt(&adresse, &zugang), Err(NetzbildFehler::Tls));
}

#[test]
fn grenzen_aus_der_konfiguration() {
    assert_eq!(format!("{:?}", Grenzen::aus(&Konfiguration::default())), format!("{VORGABE:?}"), "ohne Angabe die Vorgaben des Sync-Dienstes");
    let k = Konfiguration { netzbild_hoechstens_mb: Some(0.5), netzbild_zeitgrenze_s: Some(1.5), abruf_umleitungen: Some(0), ..Default::default() };
    let g = Grenzen::aus(&k);
    assert_eq!((g.hoechstens, g.zeit, g.umleitungen), (512 * 1024, Duration::from_millis(1500), 0));
    let riesig = Konfiguration { netzbild_zeitgrenze_s: Some(1e300), ..Default::default() };
    assert_eq!(Grenzen::aus(&riesig).zeit, Duration::from_secs(24 * 60 * 60), "die Frist läuft nie über die Uhr hinaus");
    let json = serde_json::to_value(NetzbildFehler::Zeitgrenze { sekunden: 1.5 }).unwrap();
    assert_eq!(json, serde_json::json!({ "art": "zeitgrenze", "sekunden": 1.5 }));
}

/// Die Grenzen kommen bei jedem Abruf aus der Konfiguration der App: geändert gelten sie sofort.
#[test]
fn eingestellte_grenzen_gelten_sofort() {
    let (herkunft, anfragen) = server(|pfad| match pfad {
        "/umweg" => umleitung("/bild.png"),
        _ => bild("image/png", &[png(), vec![0u8; 2 * 1024 * 1024]].concat()),
    });
    let ordner = tempfile::tempdir().unwrap();
    let orte = konfiguration::Orte { einstellung: ordner.path().join(konfiguration::DATEI), vorbelegung: None };
    let ohne_zertifizierungsstelle = netz::Orte { einstellung: ordner.path().join(netz::ZERTIFIZIERUNGSSTELLE_DATEI), vorbelegung: None };
    let zugang = Zugang::neu(Ziele::default(), Arc::new(KeinTresor), String::new(), netz::laden(&ohne_zertifizierungsstelle));
    let adresse = format!("{herkunft}/umweg");
    assert_eq!(holen_jetzt(&adresse, &zugang, &orte).map(|b| b.daten.len()), Ok(png().len() + 2 * 1024 * 1024), "Vorgabe 25 MB");
    std::fs::write(&orte.einstellung, r#"{ "netzbildHoechstensMb": 1 }"#).unwrap();
    assert_eq!(holen_jetzt(&adresse, &zugang, &orte), Err(NetzbildFehler::ZuGross { hoechstens: 1024 * 1024 }));
    std::fs::write(&orte.einstellung, r#"{ "abrufUmleitungen": 0 }"#).unwrap();
    let vorher = anfragen.lock().unwrap().len();
    assert_eq!(holen_jetzt(&adresse, &zugang, &orte), Err(NetzbildFehler::Umleitungen { anzahl: 0 }));
    assert_eq!(anfragen.lock().unwrap().len() - vorher, 1, "keiner Umleitung gefolgt");
}

/// Prüfserver, der jede Antwort um `pause` verzögert und mitzählt, wie viele Anfragen höchstens zugleich offen waren.
fn langsamer_server(pause: Duration) -> (String, Arc<AtomicUsize>) {
    let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
    let herkunft = format!("http://127.0.0.1:{}", horcher.local_addr().unwrap().port());
    let (offen, hoechstens) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let gemeldet = Arc::clone(&hoechstens);
    std::thread::spawn(move || {
        for verbindung in horcher.incoming().flatten() {
            let (offen, hoechstens) = (Arc::clone(&offen), Arc::clone(&hoechstens));
            std::thread::spawn(move || {
                let mut strom = verbindung;
                let mut puffer = [0u8; 2048];
                let _ = strom.read(&mut puffer);
                hoechstens.fetch_max(offen.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
                std::thread::sleep(pause);
                offen.fetch_sub(1, Ordering::SeqCst);
                let _ = strom.write_all(&bild("image/png", &png()).roh);
            });
        }
    });
    (herkunft, gemeldet)
}

/// Der Befehl holt im Hintergrund: Ein langsamer Server belegt keinen Arbeitsfaden der App, der erste Schritt kehrt
/// sofort zurück (sonst stünden bei einigen langsamen Bildern alle übrigen Befehle still).
#[test]
fn holt_im_hintergrund_ohne_die_app_aufzuhalten() {
    let (herkunft, _) = langsamer_server(Duration::from_millis(1500));
    let mut abruf = Box::pin(holen_im_hintergrund(format!("{herkunft}/bild.png"), Vertrauen::System, KURZ));
    let beginn = Instant::now();
    let erster = abruf.as_mut().poll(&mut Context::from_waker(Waker::noop()));
    assert!(matches!(erster, Poll::Pending), "der Abruf läuft im Hintergrund");
    assert!(beginn.elapsed() < Duration::from_millis(500), "der erste Schritt wartet nicht auf den Server: {:?}", beginn.elapsed());
    assert_eq!(tauri::async_runtime::block_on(abruf).map(|b| b.typ), Ok(Bildtyp::Png));
}

/// Höchstens zwei Bilder zugleich, wie im Sync-Dienst; weitere warten und kommen danach.
#[test]
fn hoechstens_zwei_bilder_zugleich() {
    let (herkunft, hoechstens) = langsamer_server(Duration::from_millis(600));
    let abrufe: Vec<_> = (0..4)
        .map(|i| tauri::async_runtime::spawn(holen_im_hintergrund(format!("{herkunft}/{i}.png"), Vertrauen::System, KURZ)))
        .collect();
    for abruf in abrufe {
        assert_eq!(tauri::async_runtime::block_on(abruf).unwrap().map(|b| b.typ), Ok(Bildtyp::Png));
    }
    assert!(hoechstens.load(Ordering::SeqCst) <= 2, "zugleich offen: {}", hoechstens.load(Ordering::SeqCst));
}
