//! Vertrauen und Agent; TLS gegen einen lokalen Prüfserver mit Zertifikaten einer eigenen Prüfstelle
//! (`pruefstelle/`, nur für Tests erzeugt).
use std::io::{Read, Write};
use std::net::TcpListener;

use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};

use super::*;

/// Stammzertifikat einer Prüfstelle (nur für Tests, ohne Bedeutung außerhalb). Auch für `netzbild/tests.rs`.
pub const PRUEF_ZERTIFIKAT: &str = include_str!("pruefstelle/stelle.pem");
/// Zertifikat des Prüfservers für `localhost` und `127.0.0.1`, ausgestellt von der Prüfstelle.
const BLATT: &str = include_str!("pruefstelle/blatt.pem");
const BLATT_SCHLUESSEL: &str = include_str!("pruefstelle/blatt-schluessel.pem");

/// TLS-Prüfserver: antwortet jeder Verbindung mit "ok"; liefert seine Adresse.
pub fn tls_server() -> String {
    tls_server_mit(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".to_vec())
}

/// TLS-Prüfserver, der jeder Verbindung mit derselben rohen Antwort antwortet; liefert seine Adresse. Auch für
/// `netzbild/tests.rs`.
pub fn tls_server_mit(antwort: Vec<u8>) -> String {
    let antwort = Arc::new(antwort);
    let zertifikate: Vec<CertificateDer<'static>> = CertificateDer::pem_slice_iter(BLATT.as_bytes()).map(Result::unwrap).collect();
    let schluessel = PrivateKeyDer::from_pem_slice(BLATT_SCHLUESSEL.as_bytes()).unwrap();
    let anbieter = Arc::new(rustls::crypto::ring::default_provider());
    let einstellung = rustls::ServerConfig::builder_with_provider(anbieter)
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(zertifikate, schluessel)
        .unwrap();
    let einstellung = Arc::new(einstellung);
    let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
    let adresse = format!("https://127.0.0.1:{}", horcher.local_addr().unwrap().port());
    std::thread::spawn(move || {
        for verbindung in horcher.incoming().flatten() {
            let (einstellung, antwort) = (Arc::clone(&einstellung), Arc::clone(&antwort));
            std::thread::spawn(move || {
                let Ok(sitzung) = rustls::ServerConnection::new(einstellung) else { return };
                let mut strom = rustls::StreamOwned::new(sitzung, verbindung);
                let mut gelesen = Vec::new();
                let mut puffer = [0u8; 1024];
                while !gelesen.windows(4).any(|w| w == b"\r\n\r\n") {
                    match strom.read(&mut puffer) {
                        Ok(0) | Err(_) => return,
                        Ok(n) => gelesen.extend_from_slice(&puffer[..n]),
                    }
                }
                let _ = strom.write_all(&antwort);
                let _ = strom.flush();
            });
        }
    });
    adresse
}

const FRISTEN: Fristen = Fristen { gesamt: Some(Duration::from_secs(5)), verbinden: Duration::from_secs(5), je_lesen: None };

#[test]
fn tls_vertraut_der_zertifizierungsstelle_und_sonst_niemandem() {
    let adresse = tls_server();
    let zertifizierungsstelle = Vertrauen::Zertifizierungsstelle(Arc::new(zertifikate(PRUEF_ZERTIFIKAT.as_bytes()).unwrap()));
    let mut antwort = agent(&zertifizierungsstelle, FRISTEN).get(&adresse).call().expect("mit der Zertifizierungsstelle geprüft");
    assert_eq!(antwort.body_mut().read_to_string().unwrap(), "ok");
    // Das Blatt selbst ist keine Stelle, das System kennt die Prüfstelle nicht: beides scheitert an der Prüfung.
    let fremd = Vertrauen::Zertifizierungsstelle(Arc::new(zertifikate(BLATT.as_bytes()).unwrap()));
    assert!(agent(&fremd, FRISTEN).get(&adresse).call().is_err());
    assert!(agent(&Vertrauen::System, FRISTEN).get(&adresse).call().is_err());
}

#[test]
fn zertifikate_nur_ohne_privaten_schluessel() {
    assert_eq!(zertifikate(PRUEF_ZERTIFIKAT.as_bytes()).map(|l| l.len()), Ok(1));
    assert_eq!(zertifikate(b"kein pem").err(), Some(PemFehler::KeineZertifikate));
    let mit_schluessel = format!("{PRUEF_ZERTIFIKAT}-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\n-----END PRIVATE KEY-----\n");
    assert_eq!(zertifikate(mit_schluessel.as_bytes()).err(), Some(PemFehler::PrivaterSchluessel));
}

#[test]
fn einstellung_vor_vorbelegung_vor_system() {
    let ordner = tempfile::tempdir().unwrap();
    let vorbelegung = ordner.path().join("vorbelegung.pem");
    let orte = Orte { einstellung: ordner.path().join("daten").join(ZERTIFIZIERUNGSSTELLE_DATEI), vorbelegung: Some(vorbelegung.clone()) };
    assert_eq!(laden(&orte).1, VertrauensStand { quelle: VertrauensQuelle::System, unlesbar: false });
    fs::write(&vorbelegung, PRUEF_ZERTIFIKAT).unwrap();
    assert_eq!(laden(&orte).1.quelle, VertrauensQuelle::Vorbelegung);
    let gewaehlt = ordner.path().join("gewaehlt.pem");
    fs::write(&gewaehlt, PRUEF_ZERTIFIKAT).unwrap();
    einstellen(&orte, &gewaehlt).unwrap();
    assert_eq!(laden(&orte).1.quelle, VertrauensQuelle::Einstellung);
    zuruecksetzen(&orte).unwrap();
    zuruecksetzen(&orte).unwrap();
    assert_eq!(laden(&orte).1.quelle, VertrauensQuelle::Vorbelegung);
    fs::write(&vorbelegung, "kaputt").unwrap();
    assert_eq!(laden(&orte).1, VertrauensStand { quelle: VertrauensQuelle::System, unlesbar: true });
    fs::write(&gewaehlt, "kein zertifikat").unwrap();
    assert_eq!(einstellen(&orte, &gewaehlt), Err(PemFehler::KeineZertifikate));
    assert!(!orte.einstellung.exists());
}

#[test]
fn kurze_antworten_als_json_hoechstens_64_kib() {
    let antwort = |daten: Vec<u8>| ureq::http::Response::new(ureq::Body::builder().data(daten));
    let abweisung = r#"{"detail":"Anmeldung nötig","koppeln":"/_proxy/koppeln"}"#.as_bytes().to_vec();
    assert_eq!(json_lesen(&mut antwort(abweisung)), serde_json::json!({ "detail": "Anmeldung nötig", "koppeln": "/_proxy/koppeln" }));
    assert_eq!(json_lesen(&mut antwort(b"<html></html>".to_vec())), Value::Null);
    assert_eq!(json_lesen(&mut antwort(Vec::new())), Value::Null);
    let rumpf = |n: usize| format!(r#"{{"x":"{}"}}"#, "a".repeat(n)).into_bytes();
    assert!(json_lesen(&mut antwort(rumpf(60 * 1024))).is_object());
    assert_eq!(json_lesen(&mut antwort(rumpf(64 * 1024))), Value::Null, "größer als 64 KiB wird nicht gelesen");
}
