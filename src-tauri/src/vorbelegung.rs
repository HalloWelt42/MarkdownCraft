//! Prüfung der Vorbelegung unserer Fassung beim Bau (`vorbelegung/markdowncraft-konfiguration.json`, nicht im Repository,
//! Felder wie `konfiguration.rs`). Ist die Datei kein JSON-Objekt, ein Feld kein Text oder eine Grenze keine gültige
//! Zahl, bricht der Bau mit einer klaren Meldung ab, statt dass die App später still ohne Sync-Dienst startet. Welche
//! Zahl gilt (`Zahlart`), steht nur hier; die App liest damit auch ihre Einstellung. Nur als Hinweis meldet er Felder
//! früherer Fassungen, die die App überliest (`kopplungFuer`: gekoppelt wird beim Proxy vor dem
//! Sync-Dienst, der seine App selbst kennt), und einen Sync-Dienst ohne Cloud: Verbinden geht auch dann, nur
//! "Cloud öffnen" (ihre Seite Geräte, wo der Code entsteht) bleibt gesperrt, bis jemand die Adresse einträgt.
//!
//! `build.rs` bindet diese Datei über `#[path]` ein; sie braucht darum nur die Standardbibliothek und `serde_json`.

use serde_json::Value;

/// Ort der Datei, vom Ordner `src-tauri` aus.
pub const DATEI: &str = "vorbelegung/markdowncraft-konfiguration.json";
/// Felder, die die App liest.
const FELDER: &[&str] = &["syncDienst", "cloud"];
/// Felder früherer Fassungen, die die App überliest.
const VERALTET: &[&str] = &["kopplungFuer"];

/// Welche Werte eine Zahl der Konfiguration haben darf.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zahlart {
    /// Größer als 0, auch mit Nachkommastellen (Megabyte, Sekunden).
    Positiv,
    /// Ganze Zahl von 0 bis 10.
    Umleitungen,
}

impl Zahlart {
    /// Der Wert als Zahl, wenn er gilt; sonst None.
    pub fn wert(self, wert: &Value) -> Option<f64> {
        let zahl = wert.as_f64()?;
        let gilt = match self {
            Zahlart::Positiv => zahl.is_finite() && zahl > 0.0,
            Zahlart::Umleitungen => zahl.fract() == 0.0 && (0.0..=10.0).contains(&zahl),
        };
        gilt.then_some(zahl)
    }

    fn beschreibung(self) -> &'static str {
        match self {
            Zahlart::Positiv => "eine Zahl größer als 0",
            Zahlart::Umleitungen => "eine ganze Zahl von 0 bis 10",
        }
    }
}

/// Zahlen, die die App liest: Grenzen der Bilder aus dem Netz, gültig wie die Einstellungen des Sync-Dienstes
/// `MARKDOWNCRAFT_NETZBILD_HOECHSTENS_MB`, `MARKDOWNCRAFT_NETZBILD_ZEITGRENZE_S` und `MARKDOWNCRAFT_ABRUF_UMLEITUNGEN`.
pub const ZAHLEN: &[(&str, Zahlart)] =
    &[("netzbildHoechstensMb", Zahlart::Positiv), ("netzbildZeitgrenzeS", Zahlart::Positiv), ("abrufUmleitungen", Zahlart::Umleitungen)];

/// Prüft den Inhalt der Datei. Ok mit den Hinweisen für den Bau (leer: nichts zu sagen); der Fehler ist ein Satz für die
/// Meldung, mit der der Bau abbricht.
pub fn pruefen(inhalt: &str) -> Result<Vec<String>, String> {
    let wert: Value = serde_json::from_str(inhalt).map_err(|f| format!("ist kein gültiges JSON ({f})"))?;
    let objekt = wert.as_object().ok_or("ist kein JSON-Objekt wie { \"syncDienst\": \"https://...\" }")?;
    let mut texte = Vec::new();
    for name in FELDER {
        match objekt.get(*name) {
            None => texte.push((*name, None)),
            Some(Value::String(t)) => texte.push((*name, Some(t.trim()))),
            Some(_) => return Err(format!("Feld {name} muss ein Text sein")),
        }
    }
    for (name, art) in ZAHLEN {
        if objekt.get(*name).is_some_and(|w| art.wert(w).is_none()) {
            return Err(format!("Feld {name} muss {} sein", art.beschreibung()));
        }
    }
    let text = |name: &str| texte.iter().find(|(n, _)| *n == name).and_then(|(_, t)| *t);
    let mut hinweise: Vec<String> = VERALTET
        .iter()
        .filter(|name| objekt.contains_key(**name))
        .map(|name| format!("Feld {name} wird nicht mehr gebraucht und überlesen, die App koppelt beim Proxy vor dem Sync-Dienst"))
        .collect();
    if text("syncDienst").is_some_and(|s| !s.is_empty()) && text("cloud").is_none() {
        hinweise.push(
            "nennt syncDienst, aber nicht cloud: Verbinden geht, nur \"Cloud öffnen\" bleibt gesperrt, bis \
             jemand die Adresse unter Erweitert einträgt (leer heißt bewusst ohne)"
                .to_owned(),
        );
    }
    Ok(hinweise)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn der_bau_prueft_die_datei_die_die_app_liest() {
        assert_eq!(DATEI, format!("{}/{}", crate::konfiguration::VORBELEGUNG_ORDNER, crate::konfiguration::DATEI));
    }

    #[test]
    fn vollstaendig_leer_oder_bewusst_ohne_gibt_keinen_hinweis() {
        assert_eq!(pruefen(r#"{ "syncDienst": "https://markdowncraft.example", "cloud": "https://wolke.example" }"#), Ok(Vec::new()));
        assert_eq!(pruefen(r#"{ "syncDienst": "http://rechner:8597", "cloud": "" }"#), Ok(Vec::new()), "Sync-Dienst ohne Proxy");
        assert_eq!(pruefen(r#"{ "syncDienst": "" }"#), Ok(Vec::new()));
        assert_eq!(pruefen("{}"), Ok(Vec::new()));
    }

    /// Eine Vorbelegung, die noch `kopplungFuer` nennt, bricht den Bau nicht ab; er sagt nur, dass das Feld
    /// nicht mehr gebraucht wird. Der Sync-Dienst ohne Cloud ist ebenso nur ein Hinweis.
    #[test]
    fn fruehere_felder_und_fehlende_cloud_sind_nur_hinweise() {
        let alt = pruefen(r#"{ "syncDienst": "https://markdowncraft.example", "cloud": "https://wolke.example", "kopplungFuer": "Proxy Pi" }"#);
        let alt = alt.unwrap();
        assert_eq!(alt.len(), 1);
        assert!(alt[0].starts_with("Feld kopplungFuer wird nicht mehr gebraucht"), "{alt:?}");
        assert_eq!(pruefen(r#"{ "kopplungFuer": 1 }"#).map(|h| h.len()), Ok(1), "gleich welcher Art, das Feld zählt nicht mehr");
        let ohne_kw = pruefen(r#"{ "syncDienst": "https://markdowncraft.example" }"#).unwrap();
        assert_eq!(ohne_kw.len(), 1);
        assert!(ohne_kw[0].contains("nicht cloud") && ohne_kw[0].contains("Verbinden geht"), "{ohne_kw:?}");
        assert_eq!(pruefen(r#"{ "syncDienst": "https://markdowncraft.example", "kopplungFuer": "Proxy" }"#).unwrap().len(), 2);
    }

    /// Grenzen der Bilder aus dem Netz sind Zahlen; eine ungültige bricht den Bau ab wie ein Feld ohne Text.
    #[test]
    fn grenzen_nur_als_gueltige_zahl() {
        let datei = |grenzen: &str| format!(r#"{{ "syncDienst": "", {grenzen} }}"#);
        assert_eq!(pruefen(&datei(r#""netzbildHoechstensMb": 0.5, "netzbildZeitgrenzeS": 12, "abrufUmleitungen": 0"#)), Ok(Vec::new()));
        assert!(pruefen(&datei(r#""netzbildHoechstensMb": "25""#)).unwrap_err().contains("netzbildHoechstensMb muss eine Zahl größer als 0"));
        assert!(pruefen(&datei(r#""netzbildZeitgrenzeS": 0"#)).unwrap_err().contains("netzbildZeitgrenzeS muss eine Zahl größer als 0"));
        assert!(pruefen(&datei(r#""netzbildZeitgrenzeS": -3"#)).is_err());
        assert!(pruefen(&datei(r#""abrufUmleitungen": 2.5"#)).unwrap_err().contains("abrufUmleitungen muss eine ganze Zahl von 0 bis 10"));
        assert!(pruefen(&datei(r#""abrufUmleitungen": 11"#)).is_err());
        assert_eq!(Zahlart::Umleitungen.wert(&serde_json::json!(10)), Some(10.0));
        assert_eq!(Zahlart::Positiv.wert(&serde_json::json!(null)), None);
    }

    #[test]
    fn eine_kaputte_datei_bricht_den_bau_ab() {
        assert!(pruefen("{ syncDienst: x }").unwrap_err().contains("kein gültiges JSON"));
        assert!(pruefen("[]").unwrap_err().contains("kein JSON-Objekt"));
        assert!(pruefen(r#"{ "syncDienst": 1 }"#).unwrap_err().contains("syncDienst muss ein Text sein"));
        assert!(pruefen(r#"{ "syncDienst": "https://k.test", "cloud": true }"#).unwrap_err().contains("cloud muss ein Text sein"));
    }
}
