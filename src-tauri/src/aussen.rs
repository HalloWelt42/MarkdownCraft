//! Öffnen nach außen. Die Webansicht des Hauptfensters lädt nur, was zur App gehört, und öffnet nie
//! selbst ein Fenster. Nach außen geht nur, was der Nutzer selbst auslöst: Links aus der Oberfläche
//! (`src/oberflaeche/dienste/extern.ts`) und neue Fenster (`window.open`, Link mit `target="_blank"`). Diese öffnet das
//! Standardprogramm des Systems, wenn ihr Schema erlaubt ist. Die Schemata stehen in `src/kern/extern-schemata.json`,
//! derselben Liste, nach der die Oberfläche schon vorher prüft (`src/kern/extern.ts`): "aussen" (http, https, mailto)
//! geht hinaus, "eigene" (Anzeigeadressen der App) bleiben wie bisher still zu. Alles andere bleibt zu, und die
//! Oberfläche sagt es über `EREIGNIS_GESPERRT`.
//!
//! Neue Fenster nur auf Zutun: WebKit am Mac lässt Skripte ohne Klick neue Fenster anfordern; das schaltet
//! `neue_fenster_nur_auf_zutun` ab. Gemessen mit WebKit unter macOS 15.7: Vorgabe an, `window.open` ohne Klick aus der
//! Seite und aus einem Rahmen mit `allow-popups` kommt hier an; abgeschaltet kommt es nicht mehr an, nach Klick oder
//! Taste weiter (auch nach `await` und Zeitgebern unter einer Sekunde, auch Links mit `target="_blank"`). Unter Linux
//! ist es die Vorgabe der Webansicht; unter Windows reicht Tauri nicht weiter, ob ein Klick vorausging.
//!
//! Eine Navigation (Link ohne Ziel, abgelegter Link, `location`, Rahmen in einer eingebetteten Seite) kann ohne Zutun
//! des Nutzers kommen und öffnet deshalb nie etwas nach außen: Die Webansicht lädt, was sie laden darf, alles andere
//! bleibt zu, und die Oberfläche sagt es über `EREIGNIS_LADEN_GESPERRT`. Laden darf sie die eigene Oberfläche und, was
//! in Rahmen laden darf (`frame-src` der CSP: PDF, Zeichnung, Weg zum Sync-Dienst, Einbettungen eingerichteter
//! Anbindungen). Unter macOS und Linux fragt die Webansicht auch für Rahmen, ohne zu sagen, ob ein Rahmen oder das
//! Hauptfenster lädt; die Quellen der Rahmen gelten deshalb für beide. Unter Windows fragt sie nur für das Hauptfenster.
//!
//! Die Webansicht selbst hat kein Recht zum Öffnen: Das Opener-Plugin ist nicht eingehängt, und die Rechte in
//! `capabilities/main.json` nennen weder `opener:` noch `shell:`. Der Weg hinaus führt nur hier durch.

use serde::Deserialize;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Runtime, Url};

use crate::sicherheit;

/// Ereignis an die Oberfläche mit der gesperrten Adresse (Gegenstück in `src/oberflaeche/tauri/TauriBruecke.svelte`).
pub const EREIGNIS_GESPERRT: &str = "kt://extern-gesperrt";
/// Ereignis an die Oberfläche, wenn das System eine erlaubte Adresse nicht öffnen konnte.
pub const EREIGNIS_FEHLER: &str = "kt://extern-fehler";
/// Ereignis an die Oberfläche, wenn die Webansicht eine Adresse laden wollte, die nicht zur App gehört.
pub const EREIGNIS_LADEN_GESPERRT: &str = "kt://laden-gesperrt";

const SCHEMATA_DATEI: &str = include_str!("../../src/kern/extern-schemata.json");

/// Leere Rahmen und Rahmen mit eigenem Text; sie haben keine Adresse, von der sie laden.
const OHNE_ADRESSE: &[&str] = &["about:blank", "about:srcdoc"];

#[derive(Debug, Clone, Deserialize)]
pub struct Schemata {
    aussen: Vec<String>,
    eigene: Vec<String>,
}

impl Schemata {
    pub fn laden() -> Self {
        serde_json::from_str(SCHEMATA_DATEI).expect("src/kern/extern-schemata.json enthält die Listen aussen und eigene")
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Wahl {
    /// Im Standardprogramm des Systems öffnen.
    ImSystem,
    /// Eigene Anzeigeadresse: zu, ohne Meldung (wie vor).
    Still,
    /// Zu, mit Meldung in der Oberfläche.
    Gesperrt,
}

pub fn einordnen(adresse: &Url, schemata: &Schemata) -> Wahl {
    let schema = adresse.scheme();
    if schemata.aussen.iter().any(|s| s == schema) {
        Wahl::ImSystem
    } else if schemata.eigene.iter().any(|s| s == schema) {
        Wahl::Still
    } else {
        Wahl::Gesperrt
    }
}

/// Herkunft einer Adresse wie in der CSP (`schema://wirt[:port]`), auch für eigene Schemata; ohne Wirt keine.
fn herkunft_von(adresse: &Url) -> Option<String> {
    let wirt = adresse.host_str()?;
    Some(match adresse.port() {
        Some(port) => format!("{}://{wirt}:{port}", adresse.scheme()),
        None => format!("{}://{wirt}", adresse.scheme()),
    })
}

/// Was die Webansicht selbst laden darf.
#[derive(Debug, Clone)]
pub struct Ladeerlaubnis {
    /// Herkünfte der eigenen Oberfläche (`sync_weg::eigene_urspruenge`).
    urspruenge: Vec<String>,
    /// Quellen aus `frame-src` der CSP dieses Starts: Schemata (`blob:`) und Herkünfte (`https://filme.test`).
    rahmen: Vec<String>,
}

impl Ladeerlaubnis {
    /// Aus den eigenen Herkünften und der fertigen CSP dieses Starts; Schlüsselwörter wie `'self'` stehen schon in
    /// den eigenen Herkünften.
    pub fn neu(urspruenge: Vec<String>, csp: &str) -> Self {
        let rahmen = sicherheit::rahmen_quellen(csp).into_iter().filter(|q| !q.starts_with('\'')).map(str::to_owned).collect();
        Self { urspruenge, rahmen }
    }

    pub fn erlaubt(&self, ziel: &Url) -> bool {
        if OHNE_ADRESSE.contains(&ziel.as_str()) {
            return true;
        }
        let herkunft = herkunft_von(ziel);
        if herkunft.as_ref().is_some_and(|h| self.urspruenge.contains(h)) {
            return true;
        }
        self.rahmen.iter().any(|quelle| match quelle.strip_suffix(':') {
            // Schema als Quelle ("blob:", "asset:").
            Some(schema) if !schema.contains('/') => ziel.scheme().eq_ignore_ascii_case(schema),
            // Herkunft als Quelle; Platzhalter und Pfade kommen in dieser CSP nicht vor und passen auf nichts.
            _ => herkunft.as_deref().is_some_and(|h| h.eq_ignore_ascii_case(quelle.trim_end_matches('/'))),
        })
    }
}

/// Was der Weg hinaus braucht: das System, das Adressen öffnet, und die Oberfläche, die davon erfährt.
pub trait Ausgang {
    /// Öffnet die Adresse im Standardprogramm des Systems; `false`, wenn das nicht ging.
    fn im_system_oeffnen(&self, adresse: &Url) -> bool;
    /// Meldet der Oberfläche ein Ereignis mit der Adresse.
    fn melden(&self, ereignis: &str, adresse: &Url);
}

/// Der Ausgang der laufenden App.
pub struct AppAusgang<R: Runtime>(pub AppHandle<R>);

impl<R: Runtime> Ausgang for AppAusgang<R> {
    fn im_system_oeffnen(&self, adresse: &Url) -> bool {
        tauri_plugin_opener::open_url(adresse.as_str(), None::<&str>).is_ok()
    }

    fn melden(&self, ereignis: &str, adresse: &Url) {
        let _ = self.0.emit(ereignis, adresse.as_str());
    }
}

/// Wache des Hauptfensters über beide Wege, neues Fenster und Navigation, mit einer Liste der Schemata und einer
/// Ladeerlaubnis.
pub struct Wache<A: Ausgang> {
    ausgang: A,
    schemata: Schemata,
    laden: Ladeerlaubnis,
}

impl<A: Ausgang> Wache<A> {
    pub fn neu(ausgang: A, schemata: Schemata, laden: Ladeerlaubnis) -> Self {
        Self { ausgang, schemata, laden }
    }

    /// Antwort auf die Anfrage nach einem neuen Fenster, die nur auf Zutun des Nutzers kommt
    /// (`neue_fenster_nur_auf_zutun`): Erlaubtes geht ins System, Eigenes bleibt still zu, alles andere gesperrt mit
    /// Meldung. Die Webansicht öffnet nie selbst ein Fenster.
    pub fn neues_fenster<R: Runtime>(&self, adresse: &Url) -> NewWindowResponse<R> {
        match einordnen(adresse, &self.schemata) {
            Wahl::ImSystem => {
                if !self.ausgang.im_system_oeffnen(adresse) {
                    self.ausgang.melden(EREIGNIS_FEHLER, adresse);
                }
            }
            Wahl::Gesperrt => self.ausgang.melden(EREIGNIS_GESPERRT, adresse),
            Wahl::Still => {}
        }
        NewWindowResponse::Deny
    }

    /// Navigationsschutz: `true` lädt die Webansicht selbst; alles andere bleibt zu, mit Meldung. Nach außen geht
    /// von hier nie etwas, denn eine Navigation kann ohne Zutun des Nutzers kommen.
    pub fn navigation(&self, ziel: &Url) -> bool {
        if self.laden.erlaubt(ziel) {
            return true;
        }
        self.ausgang.melden(EREIGNIS_LADEN_GESPERRT, ziel);
        false
    }
}

/// Schaltet ab, dass Skripte ohne Klick oder Taste neue Fenster anfordern (`WKPreferences`).
#[cfg(target_os = "macos")]
fn ohne_automatische_fenster(einstellungen: &objc2::runtime::AnyObject) {
    // SAFETY: `einstellungen` ist ein WKPreferences; der Setzer nimmt einen BOOL und gibt nichts zurück.
    let _: () = unsafe { objc2::msg_send![einstellungen, setJavaScriptCanOpenWindowsAutomatically: false] };
}

/// Neue Fenster nur auf Zutun des Nutzers, für die Webansicht des Hauptfensters (über `with_webview`). Die
/// Einstellungen gehören der Webansicht; ihre Konfiguration ist eine Kopie, die dieselben Einstellungen hält.
#[cfg(target_os = "macos")]
pub fn neue_fenster_nur_auf_zutun(webansicht: tauri::webview::PlatformWebview) {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    // SAFETY: `inner` ist die WKWebView des Fensters, `with_webview` ruft auf dem Hauptthread; `configuration` und
    // `preferences` liefern Objekte, die Retained hält.
    unsafe {
        let Some(ansicht) = (webansicht.inner() as *mut AnyObject).as_ref() else { return };
        let konfiguration: Retained<AnyObject> = objc2::msg_send![ansicht, configuration];
        let einstellungen: Retained<AnyObject> = objc2::msg_send![&*konfiguration, preferences];
        ohne_automatische_fenster(&einstellungen);
    }
}

/// Unter Linux fordern Skripte ohne Klick schon nach Vorgabe der Webansicht keine Fenster an. WebView2 unter Windows
/// sagt zwar, ob ein Klick vorausging, Tauri reicht das aber nicht weiter; dort bleibt die Lücke offen.
#[cfg(not(target_os = "macos"))]
pub fn neue_fenster_nur_auf_zutun(_webansicht: tauri::webview::PlatformWebview) {}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    fn url(adresse: &str) -> Url {
        Url::parse(adresse).expect("gültige Adresse")
    }

    fn wahl(adresse: &str) -> Wahl {
        einordnen(&url(adresse), &Schemata::laden())
    }

    /// Ausgang zum Mitschreiben: was ins System ging und was die Oberfläche erfuhr.
    #[derive(Default)]
    struct Attrappe {
        system_scheitert: bool,
        system: RefCell<Vec<String>>,
        meldungen: RefCell<Vec<(String, String)>>,
    }

    impl Ausgang for Attrappe {
        fn im_system_oeffnen(&self, adresse: &Url) -> bool {
            self.system.borrow_mut().push(adresse.to_string());
            !self.system_scheitert
        }

        fn melden(&self, ereignis: &str, adresse: &Url) {
            self.meldungen.borrow_mut().push((ereignis.to_owned(), adresse.to_string()));
        }
    }

    /// Die CSP, wie `lib.rs` sie beim Start baut, mit einer eingerichteten Anbindung.
    fn csp_des_starts() -> String {
        let konfiguration: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).expect("gültige Konfiguration");
        let einbettungen = vec!["https://filme.test".to_owned()];
        let zusaetze = sicherheit::Zusaetze {
            sync_weg: &crate::sync_weg::herkunft(),
            zeichnung: &crate::zeichnung::herkunft(),
            einbettungen: &einbettungen,
        };
        sicherheit::csp_bauen(konfiguration["app"]["security"]["csp"].as_str().expect("CSP in tauri.conf.json"), &zusaetze)
    }

    fn wache(attrappe: Attrappe) -> Wache<Attrappe> {
        let entwicklung = url("http://127.0.0.1:1473");
        let laden = Ladeerlaubnis::neu(crate::sync_weg::eigene_urspruenge(Some(&entwicklung)), &csp_des_starts());
        Wache::neu(attrappe, Schemata::laden(), laden)
    }

    #[test]
    fn neues_fenster_oeffnet_die_webansicht_nie_selbst() {
        let w = wache(Attrappe::default());
        for adresse in ["https://example.org", "mailto:jemand@example.org", "file:///etc/passwd", "blob:tauri://localhost/1"] {
            assert!(matches!(w.neues_fenster::<tauri::Wry>(&url(adresse)), NewWindowResponse::Deny), "{adresse}");
        }
        assert_eq!(*w.ausgang.system.borrow(), ["https://example.org/", "mailto:jemand@example.org"]);
        assert_eq!(*w.ausgang.meldungen.borrow(), [(EREIGNIS_GESPERRT.to_owned(), "file:///etc/passwd".to_owned())]);
    }

    #[test]
    fn navigation_laedt_die_eigene_oberflaeche_und_was_rahmen_laden_duerfen() {
        let w = wache(Attrappe::default());
        let eigene = ["tauri://localhost/index.html", "http://tauri.localhost/", "https://tauri.localhost/seite", "http://127.0.0.1:1473/?x=1"];
        let rahmen = [
            "about:blank",
            "about:srcdoc",
            "blob:tauri://localhost/1234",
            "asset://localhost/%2FUsers%2Fdatei.pdf",
            "http://asset.localhost/%2FUsers%2Fdatei.pdf",
            &format!("{}/index.html", crate::zeichnung::herkunft()),
            &format!("{}/einbettung/1", crate::sync_weg::herkunft()),
            "https://filme.test/film/1",
        ];
        for adresse in eigene.iter().chain(rahmen.iter()) {
            assert!(w.navigation(&url(adresse)), "{adresse}");
        }
        assert!(w.ausgang.system.borrow().is_empty() && w.ausgang.meldungen.borrow().is_empty());
    }

    /// Eine Navigation kann ohne Zutun kommen, etwa aus einem Rahmen in einer eingebetteten Seite: Sie öffnet nie etwas
    /// nach außen, auch nicht mit erlaubtem Schema, und die Oberfläche erfährt es.
    #[test]
    fn navigation_weg_von_der_app_oeffnet_nie_etwas_nach_aussen() {
        let w = wache(Attrappe::default());
        let fremde = [
            "https://example.org/",
            "http://127.0.0.1:1474/",
            "https://filme.test.example.org/",
            "https://tauri.localhost.example.org/",
            "mailto:jemand@example.org",
            "file:///etc/passwd",
            "data:text/html,x",
            "smb://server/ordner",
        ];
        for adresse in fremde {
            assert!(!w.navigation(&url(adresse)), "{adresse}");
        }
        assert!(w.ausgang.system.borrow().is_empty(), "nichts geht ins System: {:?}", w.ausgang.system.borrow());
        let gemeldet: Vec<String> = w.ausgang.meldungen.borrow().iter().map(|(e, a)| format!("{e} {a}")).collect();
        let erwartet: Vec<String> = fremde.iter().map(|a| format!("{EREIGNIS_LADEN_GESPERRT} {}", url(a))).collect();
        assert_eq!(gemeldet, erwartet);
    }

    #[test]
    fn scheitert_das_system_erfaehrt_es_die_oberflaeche() {
        let w = wache(Attrappe { system_scheitert: true, ..Attrappe::default() });
        assert!(matches!(w.neues_fenster::<tauri::Wry>(&url("https://example.org/a")), NewWindowResponse::Deny));
        let meldungen: Vec<String> = w.ausgang.meldungen.borrow().iter().map(|(e, _)| e.clone()).collect();
        assert_eq!(meldungen, [EREIGNIS_FEHLER]);
    }

    /// Einstellungen der Webansicht als Attrappe: WKPreferences selbst lässt sich nur auf dem Hauptthread anlegen.
    #[cfg(target_os = "macos")]
    mod einstellungen_attrappe {
        use objc2::rc::Retained;
        use objc2::runtime::NSObject;
        use objc2::{define_class, msg_send, AnyThread, DefinedClass};
        use std::cell::Cell;

        define_class!(
            // SAFETY: NSObject stellt keine Anforderungen an Unterklassen; die Klasse hat kein Drop.
            #[unsafe(super(NSObject))]
            #[name = "MarkdownCraftEinstellungenAttrappe"]
            #[ivars = Cell<bool>]
            pub struct Einstellungen;

            impl Einstellungen {
                #[unsafe(method(setJavaScriptCanOpenWindowsAutomatically:))]
                fn setzen(&self, wert: bool) {
                    self.ivars().set(wert);
                }
            }
        );

        impl Einstellungen {
            /// Wie die Vorgabe von WebKit am Mac: Skripte dürfen ohne Klick neue Fenster anfordern.
            pub fn neu() -> Retained<Self> {
                let this = Self::alloc().set_ivars(Cell::new(true));
                // SAFETY: init von NSObject auf einem frisch angelegten Objekt.
                unsafe { msg_send![super(this), init] }
            }

            pub fn automatisch(&self) -> bool {
                self.ivars().get()
            }
        }
    }

    /// Ohne den Schalter könnte eine eingebettete Seite per `window.open` ohne Klick den Browser des Systems öffnen.
    #[cfg(target_os = "macos")]
    #[test]
    fn skripte_fordern_neue_fenster_nur_auf_zutun_an() {
        let klasse = objc2::runtime::AnyClass::get(c"WKPreferences").expect("WebKit ist eingebunden");
        assert!(klasse.instance_method(objc2::sel!(setJavaScriptCanOpenWindowsAutomatically:)).is_some(), "WebKit kennt den Schalter");
        let einstellungen = einstellungen_attrappe::Einstellungen::neu();
        assert!(einstellungen.automatisch());
        ohne_automatische_fenster(&einstellungen);
        assert!(!einstellungen.automatisch(), "Skripte dürfen nur noch auf Klick oder Taste");
    }

    #[test]
    fn http_https_und_mailto_gehen_ins_system() {
        assert_eq!(wahl("https://example.org/seite?x=1"), Wahl::ImSystem);
        assert_eq!(wahl("HTTP://example.org"), Wahl::ImSystem);
        assert_eq!(wahl("mailto:jemand@example.org"), Wahl::ImSystem);
    }

    #[test]
    fn gegenprobe_andere_schemata_bleiben_zu() {
        for adresse in ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "vscode://datei", "smb://server/ordner", "ftp://example.org"] {
            assert_eq!(wahl(adresse), Wahl::Gesperrt, "{adresse}");
        }
    }

    #[test]
    fn eigene_anzeigeadressen_bleiben_still_zu() {
        assert_eq!(wahl("blob:tauri://localhost/1234"), Wahl::Still);
        assert_eq!(wahl("asset://localhost/%2FUsers%2Fbild.png"), Wahl::Still);
    }

    #[test]
    fn dieselbe_liste_wie_die_oberflaeche() {
        let s = Schemata::laden();
        assert_eq!(s.aussen, ["http", "https", "mailto"]);
        assert!(s.eigene.iter().all(|e| !s.aussen.contains(e)));
    }

    #[test]
    fn die_webansicht_hat_kein_recht_zum_oeffnen() {
        let rechte: serde_json::Value = serde_json::from_str(include_str!("../capabilities/main.json")).expect("gültige Rechte");
        let liste = rechte["permissions"].as_array().expect("Liste der Rechte");
        for recht in liste {
            let name = recht.as_str().or_else(|| recht["identifier"].as_str()).unwrap_or_default();
            assert!(!name.starts_with("opener:") && !name.starts_with("shell:"), "{name}");
        }
        let lib = include_str!("lib.rs");
        assert!(!lib.contains("tauri_plugin_opener::init"), "Opener-Plugin darf nicht eingehängt sein");
    }

    /// Beide Wege hinaus hängen am Hauptfenster, und beide fragen dieselbe Wache.
    #[test]
    fn das_hauptfenster_hat_beide_schutzwege_an_einer_wache() {
        let lib = include_str!("lib.rs");
        let start = lib.find("WebviewWindowBuilder::from_config").expect("Hauptfenster wird in lib.rs gebaut");
        let bau = &lib[start..start + lib[start..].find(".build()").expect("Bau des Hauptfensters")];
        let aufrufe: String = bau.split_whitespace().collect();
        assert!(aufrufe.contains(".on_navigation(move|ziel|wache.navigation(ziel))"), "Navigationsschutz fehlt: {bau}");
        assert!(aufrufe.contains(".on_new_window(move|adresse,_|wache_fenster.neues_fenster(&adresse))"), "Prüfung neuer Fenster fehlt: {bau}");
        assert!(lib.contains("let wache_fenster = Arc::clone(&wache);"), "beide Wege fragen dieselbe Wache");
        let danach: String = lib[start..].split_whitespace().collect();
        assert!(danach.contains(".build()?;hauptfenster.with_webview(aussen::neue_fenster_nur_auf_zutun)?;"), "neue Fenster nur auf Zutun");
    }
}
