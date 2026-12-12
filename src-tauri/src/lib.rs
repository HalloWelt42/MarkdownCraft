//! MarkdownCraft als Desktop-App: dieselbe Oberfläche wie im Web, dazu die Ablage "tauri" (echte Ordner und Dateien),
//! Öffnen von außen (Dateizuordnung, Dock, Einzelinstanz, Ablegen aufs Fenster), die Konfiguration des Sync-Dienstes,
//! der Weg zu ihm als mit einem Code gekoppeltes Gerät der Cloud (Schema `klartext-sync`, Schlüssel im Schlüsselbund),
//! die Sicherheitsregeln der Webansicht, das Öffnen von Links nach außen und die mitgelieferte Zeichnungs-Anwendung
//! unter eigenem Schema.
//! Menü, Fenstertitel und Darstellung baut die Oberfläche selbst aus dem Befehlsregister (`src/oberflaeche/tauri/`).
//! Beenden, Schließen des Fensters und Neustart gehen erst durch die Oberfläche (`beenden.rs`).

mod aussen;
mod beenden;
mod befehle;
mod bereiche;
mod einbettungen;
mod export;
mod fehler;
mod freigaben;
mod cloud;
mod konfiguration;
mod netz;
mod netzbild;
pub mod pdf_satz;
mod pfade;
mod schluesselbund;
mod sicherheit;
mod sync_weg;
mod uebergabe;
mod ueberwachung;
mod umzug;
mod proxy;
/// Prüfung der Vorbelegung beim Bau (`build.rs` bindet sie ein) und die Regeln für Zahlen der Konfiguration, mit denen
/// auch die App ihre Einstellung liest (`konfiguration.rs`). `pruefen` ruft nur der Bau auf.
#[cfg_attr(not(test), allow(dead_code))]
mod vorbelegung;
mod zeichnung;
mod zugang;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::utils::config::Csp;
use tauri::{Emitter, Manager};

use bereiche::OffenerBereich;
use freigaben::Freigaben;

/// Kennzeichen des Hauptfensters in `tauri.conf.json`.
pub const HAUPTFENSTER: &str = "main";
/// Ereignis an die Oberfläche, wenn sich der Zugang zum Sync-Dienst ändert (Gegenstück `src/oberflaeche/tauri/zugang.svelte.ts`).
pub const EREIGNIS_ZUGANG: &str = "kt://sync-zugang";

pub struct Zustand {
    pub freigaben: Freigaben,
    /// Offene Bereiche je Sitzung (eine je Öffnung, siehe `ablage_oeffnen`).
    offene: Mutex<HashMap<String, Arc<OffenerBereich>>>,
    uebergaben: Mutex<Vec<String>>,
    abgelegt: Mutex<Vec<PathBuf>>,
    pub konfiguration: konfiguration::Orte,
    /// Verbindung und Weg zum Sync-Dienst; seine Ziele folgen der Konfiguration zur Laufzeit.
    pub zugang: Arc<zugang::Zugang>,
    /// Orte der Datei der Zertifizierungsstelle (Vertrauen bei TLS).
    pub zertifizierungsstelle: netz::Orte,
    /// Wegmarke dieses Starts für schreibende Anfragen über das Schema.
    pub wegmarke: String,
    /// Gemerkte Herkünfte eingerichteter Anbindungen (`einbettungen.rs`).
    pub einbettungen_datei: PathBuf,
    /// Herkünfte eingerichteter Anbindungen, die beim Start in die CSP kamen.
    pub aktive_einbettungen: Vec<String>,
    /// Ordner der Speicherbereiche in den App-Daten.
    pub speicher_ordner: PathBuf,
    /// Ordner der Dokumente im Speicher der App (neue Dokumente ohne Ort), je Dokument `<id>/<name>`.
    pub dokumente_ordner: PathBuf,
}

fn sperren<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|v| v.into_inner())
}

impl Zustand {
    pub fn offene(&self) -> MutexGuard<'_, HashMap<String, Arc<OffenerBereich>>> {
        sperren(&self.offene)
    }
    pub fn uebergaben(&self) -> MutexGuard<'_, Vec<String>> {
        sperren(&self.uebergaben)
    }
    pub fn abgelegt(&self) -> MutexGuard<'_, Vec<PathBuf>> {
        sperren(&self.abgelegt)
    }
}

pub fn jetzt() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

pub fn run() {
    let mut kontext = tauri::generate_context!();
    // Erster Start nach dem Namenswechsel: Daten der alten Kennung mitnehmen, bevor irgendetwas sie liest (`umzug.rs`).
    for fehler in umzug::beim_start(&umzug::ordner(&kontext.config().identifier), konfiguration::DATEI).into_iter().filter_map(Result::err) {
        eprintln!("Umzug der App-Daten unvollständig: {fehler}");
    }

    // App-Daten und Ressourcen wie der Pfadauflöser von Tauri; nötig vor dem Bau, weil die CSP davon abhängt.
    let app_daten = dirs::data_dir().map(|d| d.join(&kontext.config().identifier)).unwrap_or_else(|| PathBuf::from("."));
    let ressourcen = tauri::utils::platform::resource_dir(kontext.package_info(), &tauri::Env::default()).ok();
    let vorbelegung = ressourcen.map(|r| r.join(konfiguration::VORBELEGUNG_ORDNER));
    let orte = konfiguration::Orte {
        einstellung: app_daten.join(konfiguration::DATEI),
        vorbelegung: vorbelegung.as_ref().map(|v| v.join(konfiguration::DATEI)),
    };
    let zertifizierungsstelle = netz::Orte {
        einstellung: app_daten.join(netz::ZERTIFIZIERUNGSSTELLE_DATEI),
        vorbelegung: vorbelegung.as_ref().map(|v| v.join(netz::ZERTIFIZIERUNGSSTELLE_DATEI)),
    };
    let ziele = konfiguration::laden(&orte).ziele();
    // Anbindungen gibt es nur über den Sync-Dienst; ohne ihn beim Start bleiben auch ihre Einbettungen draußen.
    let einbettungen_datei = app_daten.join(einbettungen::DATEI);
    let aktive_einbettungen = if ziele.sync.is_some() { einbettungen::laden(&einbettungen_datei) } else { Vec::new() };
    let sicherheit = &mut kontext.config_mut().app.security;
    // Die Webansicht erreicht den Dienst nur über das eigene Schema, nie unter seiner Adresse. Das Schema steht
    // immer in der CSP, damit eine später eingetragene Adresse ohne Neustart gilt; ohne Adresse antwortet es 404.
    let zusaetze = sicherheit::Zusaetze {
        sync_weg: &sync_weg::herkunft(),
        zeichnung: &zeichnung::herkunft(),
        einbettungen: &aktive_einbettungen,
    };
    let csp = sicherheit.csp.as_ref().map(|csp| sicherheit::csp_bauen(&csp.to_string(), &zusaetze));
    if let Some(fertig) = &csp {
        sicherheit.csp = Some(Csp::Policy(fertig.clone()));
    }

    let zugang = Arc::new(zugang::Zugang::neu(
        ziele,
        schluesselbund::system(&kontext.config().identifier).into(),
        zugang::rechnername(),
        netz::laden(&zertifizierungsstelle),
    ));
    let weg = Arc::new(sync_weg::Weg {
        urspruenge: sync_weg::eigene_urspruenge(kontext.config().build.dev_url.as_ref().filter(|_| cfg!(debug_assertions))),
        marke: uuid::Uuid::new_v4().to_string(),
    });
    // Was die Webansicht selbst laden darf: die eigene Oberfläche und was in Rahmen laden darf (`aussen.rs`).
    let ladeerlaubnis = aussen::Ladeerlaubnis::neu(weg.urspruenge.clone(), csp.as_deref().unwrap_or_default());
    let zustand = Zustand {
        freigaben: Freigaben::laden(app_daten.join("freigaben.json")),
        offene: Mutex::new(HashMap::new()),
        uebergaben: Mutex::new(Vec::new()),
        abgelegt: Mutex::new(Vec::new()),
        konfiguration: orte,
        zugang: Arc::clone(&zugang),
        zertifizierungsstelle,
        wegmarke: weg.marke.clone(),
        einbettungen_datei,
        aktive_einbettungen,
        speicher_ordner: app_daten.join("bereiche"),
        dokumente_ordner: app_daten.join("dokumente"),
    };

    let app = tauri::Builder::default()
        // Einzelinstanz zuerst: weitere Aufrufe (Datei-Doppelklick unter Windows und Linux) landen hier.
        .plugin(tauri_plugin_single_instance::init(|app, argumente, arbeitsordner| {
            uebergabe::aus_argumenten(app, argumente.get(1..).unwrap_or_default(), arbeitsordner.as_ref());
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(zustand)
        .manage(export::Exporte::default())
        .manage(beenden::Wache::default())
        // Schließen des Hauptfensters (Knopf, Cmd+W) beendet die App; vorher schließt die Oberfläche ab und sichert.
        .on_window_event(|fenster, ereignis| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = ereignis {
                beenden::fenster_schliessen(fenster.app_handle(), fenster.label() == HAUPTFENSTER, || api.prevent_close());
            }
        })
        // "Beenden" im Menü (Cmd+Q) behandelt diese Seite selbst: Es wirkt auch, wenn die Oberfläche hängt.
        .on_menu_event(|app, ereignis| beenden::menue(app, ereignis.id().as_ref()))
        // Mitgelieferte Zeichnungs-Anwendung aus den Ressourcen; Dateien werden außerhalb des Hauptthreads gelesen.
        .register_asynchronous_uri_scheme_protocol(zeichnung::SCHEMA, |kontext, anfrage, antwort| {
            let wurzel = kontext.app_handle().path().resource_dir().ok().map(|r| r.join(zeichnung::ORDNER));
            let pfad = anfrage.uri().path().to_owned();
            tauri::async_runtime::spawn_blocking(move || antwort.respond(zeichnung::antwort(wurzel.as_deref(), &pfad)));
        })
        // Weg zum Sync-Dienst; Anfragen laufen außerhalb des Hauptthreads.
        .register_asynchronous_uri_scheme_protocol(sync_weg::SCHEMA, move |_, anfrage, antwort| {
            let (weg, zugang) = (Arc::clone(&weg), Arc::clone(&zugang));
            tauri::async_runtime::spawn_blocking(move || antwort.respond(sync_weg::antwort(&weg, &zugang, anfrage)));
        })
        .setup(move |app| {
            let melder = app.handle().clone();
            app.state::<Zustand>().zugang.beim_wechsel(move |stand| {
                let _ = melder.emit(EREIGNIS_ZUGANG, stand);
            });
            let fenster = app
                .config()
                .app
                .windows
                .iter()
                .find(|f| f.label == HAUPTFENSTER)
                .cloned()
                .ok_or("Hauptfenster fehlt in tauri.conf.json")?;
            // Ohne den Ablege-Empfänger von Tauri (`dragDropEnabled: false`): Er nähme der Webansicht jedes Ziehen ab.
            // Abgelegte Dateien kommen über die Zieh-Ereignisse der Webansicht, ihre Pfade aus der Ziehablage
            // (`uebergabe.rs`). Die Webansicht lädt nur, was zur App gehört, und öffnet nie selbst ein
            // Fenster: Neue Fenster gibt es nur auf Zutun des Nutzers, erlaubte gehen an das Standardprogramm des
            // Systems; alles andere bleibt zu (`aussen.rs`).
            let wache = Arc::new(aussen::Wache::neu(aussen::AppAusgang(app.handle().clone()), aussen::Schemata::laden(), ladeerlaubnis));
            let wache_fenster = Arc::clone(&wache);
            let hauptfenster = tauri::WebviewWindowBuilder::from_config(app.handle(), &fenster)?
                .on_navigation(move |ziel| wache.navigation(ziel))
                .on_new_window(move |adresse, _| wache_fenster.neues_fenster(&adresse))
                // Lädt die Oberfläche neu (auch nach einem Absturz des Webinhalts), antwortet die alte nie mehr.
                .on_page_load(|fenster, laden| {
                    if laden.event() == tauri::webview::PageLoadEvent::Started {
                        beenden::oberflaeche_laedt(fenster.app_handle());
                    }
                })
                .build()?;
            hauptfenster.with_webview(aussen::neue_fenster_nur_auf_zutun)?;
            let argumente: Vec<String> = std::env::args().skip(1).collect();
            let arbeitsordner = std::env::current_dir().unwrap_or_default();
            uebergabe::aus_argumenten(app.handle(), &argumente, &arbeitsordner);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            befehle::ablage_zuletzt,
            befehle::ablage_speicherbereiche,
            befehle::ablage_vergessen,
            befehle::ablage_seite_merken,
            befehle::ablage_waehlen,
            befehle::ablage_neue_datei,
            befehle::ablage_ordner_von,
            befehle::ablage_oeffnen,
            befehle::ablage_schliessen,
            befehle::ablage_speicherbereich_anlegen,
            befehle::ablage_speicherbereich_folgen,
            befehle::ablage_speicherbereich_papierkorb,
            befehle::ablage_dokument_anlegen,
            befehle::bereich_auflisten,
            befehle::bereich_info,
            befehle::bereich_lesen,
            befehle::bereich_lesen_anfang,
            befehle::bereich_anzeige,
            befehle::bereich_schreiben,
            befehle::bereich_ordner_anlegen,
            befehle::bereich_verschieben,
            befehle::bereich_kopieren,
            befehle::bereich_papierkorb,
            befehle::bereich_zeigen,
            befehle::bereich_ueberwachen,
            befehle::uebergabe_abholen,
            befehle::abgelegt_oeffnen,
            befehle::ziehen_ansehen,
            befehle::ablegen_uebernehmen,
            befehle::konfiguration_lesen,
            befehle::konfiguration_setzen,
            befehle::sync_dienst_pruefen,
            befehle::einbettungen_melden,
            befehle::app_neustart,
            befehle::beenden_angenommen,
            befehle::beenden_bereit,
            befehle::beenden_abgelehnt,
            befehle::sync_zugang_lesen,
            befehle::sync_koppeln,
            befehle::sync_abmelden,
            befehle::cloud_oeffnen,
            befehle::sync_wegmarke,
            befehle::sync_ereignisse_oeffnen,
            befehle::sync_ereignisse_schliessen,
            befehle::sync_zertifizierungsstelle_waehlen,
            befehle::sync_zertifizierungsstelle_zuruecksetzen,
            befehle::pdf_setzen,
            befehle::netzbild_holen,
            befehle::export_beginnen,
            befehle::export_anhaengen,
            befehle::export_abschliessen,
            befehle::export_verwerfen,
        ])
        .build(kontext)
        .expect("MarkdownCraft konnte nicht starten");

    app.run(|app, ereignis| {
        // Jedes andere Beenden (etwa das letzte Fenster zu) geht erst durch die Oberfläche.
        if let tauri::RunEvent::ExitRequested { code, api, .. } = &ereignis {
            beenden::exit_erbeten(app, *code, || api.prevent_exit());
        }
        // macOS: Doppelklick, "Öffnen mit" und Ablegen aufs Dock-Symbol, beim Kaltstart wie zur Laufzeit.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = &ereignis {
            uebergabe::annehmen(app, urls.iter().filter_map(|u| u.to_file_path().ok()));
        }
        let _ = (app, ereignis);
    });
}
