//! Zugangsdaten im Schlüsselbund des Systems. Unter macOS ein Kennwort-Eintrag im Anmeldeschlüsselbund, Dienst ist
//! die Kennung der App, Konto der Zweck (etwa `sync:https://markdowncraft.example`). Auf anderen Systemen gibt es
//! (noch) keinen Tresor; dann ist keine Anmeldung möglich und nichts landet in einer Datei.

/// Ablage geheimer Werte; Tests setzen eine Attrappe im Speicher ein.
pub trait Tresor: Send + Sync {
    /// Ob der Tresor auf diesem System arbeitet.
    fn verfuegbar(&self) -> bool;
    /// Gespeicherter Wert; None, wenn es keinen Eintrag gibt.
    fn lesen(&self, konto: &str) -> Result<Option<Vec<u8>>, String>;
    /// Legt an oder ersetzt.
    fn schreiben(&self, konto: &str, wert: &[u8]) -> Result<(), String>;
    /// Entfernt den Eintrag; fehlt er schon, ist das kein Fehler.
    fn loeschen(&self, konto: &str) -> Result<(), String>;
}

/// Der Tresor dieses Systems für die App mit der Kennung `dienst`.
pub fn system(dienst: &str) -> Box<dyn Tresor> {
    #[cfg(target_os = "macos")]
    return Box::new(mac::Schluesselbund { dienst: dienst.to_owned() });
    #[cfg(not(target_os = "macos"))]
    {
        let _ = dienst;
        Box::new(KeinTresor)
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use security_framework::passwords::{delete_generic_password, get_generic_password, set_generic_password};

    /// `errSecItemNotFound` aus den Sicherheitsdiensten von macOS.
    const NICHT_GEFUNDEN: i32 = -25300;

    pub struct Schluesselbund {
        pub dienst: String,
    }

    impl super::Tresor for Schluesselbund {
        fn verfuegbar(&self) -> bool {
            true
        }

        fn lesen(&self, konto: &str) -> Result<Option<Vec<u8>>, String> {
            match get_generic_password(&self.dienst, konto) {
                Ok(wert) => Ok(Some(wert)),
                Err(f) if f.code() == NICHT_GEFUNDEN => Ok(None),
                Err(f) => Err(f.to_string()),
            }
        }

        fn schreiben(&self, konto: &str, wert: &[u8]) -> Result<(), String> {
            set_generic_password(&self.dienst, konto, wert).map_err(|f| f.to_string())
        }

        fn loeschen(&self, konto: &str) -> Result<(), String> {
            match delete_generic_password(&self.dienst, konto) {
                Err(f) if f.code() != NICHT_GEFUNDEN => Err(f.to_string()),
                _ => Ok(()),
            }
        }
    }
}

/// Ohne Tresor des Systems: nichts wird gespeichert, eine Anmeldung ist nicht möglich.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub struct KeinTresor;

impl Tresor for KeinTresor {
    fn verfuegbar(&self) -> bool {
        false
    }
    fn lesen(&self, _: &str) -> Result<Option<Vec<u8>>, String> {
        Ok(None)
    }
    fn schreiben(&self, _: &str, _: &[u8]) -> Result<(), String> {
        Err("kein Schlüsselbund auf diesem System".into())
    }
    fn loeschen(&self, _: &str) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
pub mod attrappe {
    use std::collections::HashMap;
    use std::sync::Mutex;

    /// Tresor im Speicher für Tests (der echte Schlüsselbund bleibt unberührt).
    #[derive(Default)]
    pub struct SpeicherTresor {
        pub eintraege: Mutex<HashMap<String, Vec<u8>>>,
    }

    impl super::Tresor for SpeicherTresor {
        fn verfuegbar(&self) -> bool {
            true
        }
        fn lesen(&self, konto: &str) -> Result<Option<Vec<u8>>, String> {
            Ok(self.eintraege.lock().unwrap().get(konto).cloned())
        }
        fn schreiben(&self, konto: &str, wert: &[u8]) -> Result<(), String> {
            self.eintraege.lock().unwrap().insert(konto.to_owned(), wert.to_vec());
            Ok(())
        }
        fn loeschen(&self, konto: &str) -> Result<(), String> {
            self.eintraege.lock().unwrap().remove(konto);
            Ok(())
        }
    }
}
