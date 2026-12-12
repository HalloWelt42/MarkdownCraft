//! Befehle der App sind nur mit ausdrücklicher Berechtigung erreichbar (`capabilities/main.json`).

const BEFEHLE: &[&str] = &[
    "ablage_zuletzt",
    "ablage_speicherbereiche",
    "ablage_vergessen",
    "ablage_seite_merken",
    "ablage_waehlen",
    "ablage_neue_datei",
    "ablage_ordner_von",
    "ablage_oeffnen",
    "ablage_schliessen",
    "ablage_speicherbereich_anlegen",
    "ablage_speicherbereich_folgen",
    "ablage_speicherbereich_papierkorb",
    "ablage_dokument_anlegen",
    "bereich_auflisten",
    "bereich_info",
    "bereich_lesen",
    "bereich_lesen_anfang",
    "bereich_anzeige",
    "bereich_schreiben",
    "bereich_ordner_anlegen",
    "bereich_verschieben",
    "bereich_kopieren",
    "bereich_papierkorb",
    "bereich_zeigen",
    "bereich_ueberwachen",
    "uebergabe_abholen",
    "abgelegt_oeffnen",
    "ziehen_ansehen",
    "ablegen_uebernehmen",
    "konfiguration_lesen",
    "konfiguration_setzen",
    "sync_dienst_pruefen",
    "einbettungen_melden",
    "app_neustart",
    "beenden_angenommen",
    "beenden_bereit",
    "beenden_abgelehnt",
    "sync_zugang_lesen",
    "sync_koppeln",
    "sync_abmelden",
    "cloud_oeffnen",
    "sync_wegmarke",
    "sync_ereignisse_oeffnen",
    "sync_ereignisse_schliessen",
    "sync_zertifizierungsstelle_waehlen",
    "sync_zertifizierungsstelle_zuruecksetzen",
    "pdf_setzen",
    "netzbild_holen",
    "export_beginnen",
    "export_anhaengen",
    "export_abschliessen",
    "export_verwerfen",
];

#[path = "src/vorbelegung.rs"]
mod vorbelegung;

fn konfiguration() -> serde_json::Value {
    let text = std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json fehlt");
    serde_json::from_str(&text).expect("tauri.conf.json ist kein JSON")
}

/// Endungen der Dateizuordnung aus `tauri.conf.json` für den Code (Tauri übernimmt sie nicht in die Laufzeit).
fn dokument_endungen(konfiguration: &serde_json::Value) -> String {
    let zuordnungen = konfiguration["bundle"]["fileAssociations"].as_array().cloned().unwrap_or_default();
    let endungen: Vec<String> = zuordnungen
        .iter()
        .flat_map(|z| z["ext"].as_array().cloned().unwrap_or_default())
        .filter_map(|e| e.as_str().map(|e| e.trim_start_matches('.').to_lowercase()))
        .collect();
    endungen.join(",")
}

/// Ordner unter `bundle.resources` (Quelle endet auf `/`) sind wahlweise befüllt: die Zeichnungs-Anwendung aus
/// `vendor/zeichnung` und die Vorbelegung unserer Fassung. Fehlt einer, legt der Bau ihn leer an und meldet das,
/// statt zu scheitern (Tauri bricht bei fehlenden Ressourcen ab, leere Ordner überspringt es).
fn ordner_ressourcen_pruefen(konfiguration: &serde_json::Value) {
    let Some(ressourcen) = konfiguration["bundle"]["resources"].as_object() else { return };
    for (quelle, ziel) in ressourcen.iter().filter(|(q, _)| q.ends_with('/')) {
        let ordner = std::path::Path::new(quelle);
        println!("cargo:rerun-if-changed={quelle}");
        if !ordner.is_dir() {
            std::fs::create_dir_all(ordner).unwrap_or_else(|f| panic!("Ordner {quelle} lässt sich nicht anlegen: {f}"));
        }
        let leer = std::fs::read_dir(ordner).map(|mut e| e.next().is_none()).unwrap_or(true);
        if leer {
            let ziel = ziel.as_str().unwrap_or_default();
            println!("cargo:warning=Ressource {quelle} ist leer, das Paket enthält nichts unter {ziel} (die App läuft ohne).");
        }
    }
}

/// Die Vorbelegung unserer Fassung (`src/vorbelegung.rs`). Ohne die Datei arbeitet die App nur auf dem Rechner, das
/// meldet der Bau; eine kaputte Datei bricht ihn ab, statt dass die App später still ohne Sync-Dienst startet. Felder,
/// die nicht mehr gebraucht werden, meldet er als Hinweis. Neu läuft die Prüfung mit jeder Änderung im Ordner
/// (`ordner_ressourcen_pruefen`).
fn vorbelegung_pruefen() {
    let datei = vorbelegung::DATEI;
    match std::fs::read_to_string(datei) {
        Ok(inhalt) => match vorbelegung::pruefen(&inhalt) {
            Ok(hinweise) => {
                for hinweis in hinweise {
                    println!("cargo:warning={datei}: {hinweis} (docs/AUSROLLEN.md, Desktop-App).");
                }
            }
            Err(fehler) => panic!("{datei} {fehler}. Welche Felder hineingehören, steht in docs/AUSROLLEN.md, Abschnitt \"Desktop-App\"."),
        },
        // Name vor MarkdownCraft: Die Datei unter altem Namen nähme der Bau still nicht mit.
        Err(_) if std::path::Path::new("vorbelegung/klartext-konfiguration.json").exists() => {
            panic!("vorbelegung/klartext-konfiguration.json trägt den Namen vor MarkdownCraft: in {datei} umbenennen")
        }
        Err(f) if f.kind() == std::io::ErrorKind::NotFound => {
            println!("cargo:warning={datei} fehlt, die App arbeitet ohne Sync-Dienst nur auf dem Rechner (docs/AUSROLLEN.md, Desktop-App).");
        }
        Err(f) => panic!("{datei} lässt sich nicht lesen ({f})"),
    }
}

/// Listen der Rust-Bausteine mit ihren Lizenzen (eine Wahrheit: `src/lizenzen/*.json`, erzeugt von
/// `tools/lizenzen.mjs`, geprüft gegen Cargo.lock und das WASM des Satzkerns). Die Ansicht "Lizenzen" liest die Listen
/// selbst; als Dateien im Paket der App entstehen sie hier bei jedem Bau, statt ein zweites Mal im Repository zu liegen.
/// Ein Crate ohne Lizenztext bricht den Bau ab.
const APP_LIZENZLISTE: &str = "../src/lizenzen/rust.json";
const LIZENZLISTEN: &[(&str, &str)] = &[
    (APP_LIZENZLISTE, "lizenzen/RUST-BAUSTEINE.txt"),
    ("../src/lizenzen/rust-satzkern.json", "lizenzen/RUST-BAUSTEINE-SATZKERN-BROWSER.txt"),
];

fn lizenzdatei_schreiben(liste: &str, datei: &str) {
    println!("cargo:rerun-if-changed={liste}");
    let text = std::fs::read_to_string(liste).unwrap_or_else(|f| panic!("{liste} fehlt ({f}); node tools/lizenzen.mjs"));
    let liste_json: serde_json::Value = serde_json::from_str(&text).unwrap_or_else(|f| panic!("{liste} ist kein JSON ({f})"));
    let crates = liste_json["bausteine"].as_array().cloned().unwrap_or_default();
    let texte = liste_json["texte"].as_array().cloned().unwrap_or_default();
    let feld = |c: &serde_json::Value, k: &str| c[k].as_str().unwrap_or_default().to_owned();
    let nummern = |c: &serde_json::Value| -> Vec<u64> { c["texte"].as_array().map(|t| t.iter().filter_map(|n| n.as_u64()).collect()).unwrap_or_default() };
    let ohne_text: Vec<String> = crates
        .iter()
        .filter(|c| nummern(c).is_empty() || nummern(c).iter().any(|&n| n as usize >= texte.len()))
        .map(|c| format!("{} {}", feld(c, "name"), feld(c, "fassung")))
        .collect();
    assert!(ohne_text.is_empty(), "{liste}: ohne Lizenztext: {}; node tools/lizenzen.mjs", ohne_text.join(", "));
    let trenner = "=".repeat(100);
    let mut aus = vec![
        format!("Rust-Bausteine: {} ({}), {} Crates.", feld(&liste_json, "bezeichnung"), feld(&liste_json, "plattform"), crates.len()),
        format!("Ermittelt aus: {}.", feld(&liste_json, "herkunft")),
        "Zuerst je Crate Name, Fassung und Lizenz, danach die Lizenz- und NOTICE-Texte, jeder Text einmal mit den Crates,".to_owned(),
        "für die er gilt. Über jedem Text steht, woher er kommt (Crate, Repository zum Stand der Veröffentlichung,".to_owned(),
        "Rust-Toolchain oder Standardtext der Lizenz).".to_owned(),
        String::new(),
    ];
    // Lizenzen, die den Quelltext verlangen (MPL und ähnliche): wo genau diese Fassung liegt
    let quelltext = |c: &serde_json::Value| c["quelltext"].as_str().map(|q| format!(" (Quelltext: {q})")).unwrap_or_default();
    aus.extend(crates.iter().map(|c| format!("{} {}: {}{}", feld(c, "name"), feld(c, "fassung"), feld(c, "lizenz"), quelltext(c))));
    aus.push(String::new());
    for (i, t) in texte.iter().enumerate() {
        let fuer: Vec<String> = crates
            .iter()
            .filter(|c| nummern(c).contains(&(i as u64)))
            .map(|c| format!("{} {}", feld(c, "name"), feld(c, "fassung")))
            .collect();
        aus.push(format!("{trenner}\nGilt für: {}\n{trenner}\n{}\n", fuer.join(", "), t.as_str().unwrap_or_default()));
    }
    std::fs::create_dir_all("lizenzen").expect("Ordner lizenzen lässt sich nicht anlegen");
    let neu = format!("{}\n", aus.join("\n"));
    if std::fs::read_to_string(datei).ok().as_deref() != Some(neu.as_str()) {
        std::fs::write(datei, neu).unwrap_or_else(|f| panic!("{datei} lässt sich nicht schreiben ({f})"));
    }
}

/// Die Liste der App nennt die Standardbibliothek der Toolchain, mit der `tools/lizenzen.mjs` lief (std, core, alloc
/// und was sie mitbringt, stehen in keiner Cargo.lock). Baut eine andere Fassung, passt ihr Hinweistext nicht mehr
/// genau; das meldet der Bau, ohne abzubrechen.
fn toolchain_pruefen(liste: &str) {
    let Ok(text) = std::fs::read_to_string(liste) else { return };
    let Ok(liste_json) = serde_json::from_str::<serde_json::Value>(&text) else { return };
    let gelistet = liste_json["bausteine"]
        .as_array()
        .and_then(|c| c.iter().find(|c| c["ausToolchain"] == true && c["name"] == "Rust-Standardbibliothek"))
        .and_then(|c| c["fassung"].as_str().map(str::to_owned));
    let rustc = std::env::var("RUSTC").unwrap_or_else(|_| "rustc".to_owned());
    let gebaut = std::process::Command::new(rustc)
        .arg("-V")
        .output()
        .ok()
        .and_then(|a| String::from_utf8(a.stdout).ok())
        .and_then(|v| v.split_whitespace().nth(1).map(str::to_owned));
    match (gelistet, gebaut) {
        (Some(g), Some(b)) if g == b => {}
        (g, b) => println!(
            "cargo:warning=Lizenzliste {liste} nennt die Rust-Standardbibliothek {}, gebaut wird mit {}; node tools/lizenzen.mjs",
            g.as_deref().unwrap_or("nicht"),
            b.as_deref().unwrap_or("unbekannter Fassung")
        ),
    }
}

fn main() {
    let konfiguration = konfiguration();
    println!("cargo:rerun-if-changed=tauri.conf.json");
    println!("cargo:rustc-env=KT_DOKUMENT_ENDUNGEN={}", dokument_endungen(&konfiguration));
    for (liste, datei) in LIZENZLISTEN {
        lizenzdatei_schreiben(liste, datei);
    }
    toolchain_pruefen(APP_LIZENZLISTE);
    ordner_ressourcen_pruefen(&konfiguration);
    vorbelegung_pruefen();
    let manifest = tauri_build::AppManifest::new().commands(BEFEHLE);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest)).expect("Bau der App fehlgeschlagen");
}
