//! Sicherheitsregeln (CSP) der Webansicht zur Laufzeit. Grundlage ist die CSP in `tauri.conf.json`: eigene Quellen,
//! Bilder und Medien auch per https-Adresse, eingebettete Seiten nur aus eigenen Quellen. Beim Start kommen hinzu:
//! das Schema des Wegs zum Sync-Dienst (`sync_weg.rs`: Verbindungen, Bilder, Medien, Einbettungen; die Adresse des
//! Dienstes selbst braucht die Webansicht nicht, und so gilt eine geänderte Adresse ohne Neustart), die mitgelieferte Zeichnungs-Anwendung und die
//! Herkünfte eingerichteter Anbindungen (nur Einbettungen, siehe `einbettungen.rs`).
//! Tauri kennt die CSP nur beim Start; neue Einbettungen gelten nach einem Neustart.

/// Anweisungen, in denen der Weg zum Sync-Dienst zusätzlich erlaubt ist (Schnittstelle, Bilder und Medien der Dienste).
const SYNC_ANWEISUNGEN: &[&str] = &["connect-src", "img-src", "media-src", "frame-src"];
/// Anweisung für eingebettete Seiten.
const EINBETTUNG: &str = "frame-src";

/// Was beim Start zur CSP der Konfiguration hinzukommt.
pub struct Zusaetze<'a> {
    /// Herkunft des Wegs zum Sync-Dienst (eigenes Schema).
    pub sync_weg: &'a str,
    /// Herkunft der mitgelieferten Zeichnungs-Anwendung.
    pub zeichnung: &'a str,
    /// Herkünfte eingerichteter Anbindungen.
    pub einbettungen: &'a [String],
}

/// Ergänzt eine Quelle in einer Anweisung genau einmal; fehlt die Anweisung, entsteht sie mit 'self' davor.
fn erlauben(anweisungen: &mut Vec<String>, name: &str, quelle: &str) {
    match anweisungen.iter_mut().find(|a| a.split_whitespace().next() == Some(name)) {
        Some(a) => {
            if !a.split_whitespace().any(|w| w == quelle) {
                a.push(' ');
                a.push_str(quelle);
            }
        }
        None => anweisungen.push(format!("{name} 'self' {quelle}")),
    }
}

/// Anweisung `name` einer CSP als Liste ihrer Quellen.
fn quellen<'a>(csp: &'a str, name: &str) -> Vec<&'a str> {
    csp.split(';').map(str::trim).find(|a| a.split_whitespace().next() == Some(name)).map(|a| a.split_whitespace().skip(1).collect()).unwrap_or_default()
}

/// Quellen, aus denen Rahmen laden dürfen (`frame-src`); der Navigationsschutz liest sie hier (`aussen.rs`).
pub fn rahmen_quellen(csp: &str) -> Vec<&str> {
    quellen(csp, EINBETTUNG)
}

/// CSP der Konfiguration plus die Zusätze des Starts.
pub fn csp_bauen(csp: &str, zusaetze: &Zusaetze<'_>) -> String {
    let mut anweisungen: Vec<String> = csp.split(';').map(str::trim).filter(|a| !a.is_empty()).map(str::to_owned).collect();
    for name in SYNC_ANWEISUNGEN {
        erlauben(&mut anweisungen, name, zusaetze.sync_weg);
    }
    erlauben(&mut anweisungen, EINBETTUNG, zusaetze.zeichnung);
    for herkunft in zusaetze.einbettungen {
        erlauben(&mut anweisungen, EINBETTUNG, herkunft);
    }
    anweisungen.join("; ")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Die CSP aus `tauri.conf.json`, wie Tauri sie beim Bau übernimmt.
    fn konfiguration() -> String {
        let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tauri.conf.json")).unwrap();
        let wert: serde_json::Value = serde_json::from_str(&text).unwrap();
        wert["app"]["security"]["csp"].as_str().unwrap().to_owned()
    }

    #[test]
    fn grundregel_nach_entscheidung_des_nutzers() {
        let csp = konfiguration();
        for name in ["img-src", "media-src"] {
            assert!(quellen(&csp, name).contains(&"https:"), "{name} erlaubt https");
        }
        let rahmen = quellen(&csp, "frame-src");
        assert!(rahmen.contains(&"'self'") && rahmen.contains(&"asset:"));
        assert!(!rahmen.iter().any(|q| matches!(*q, "https:" | "http:" | "*")), "frame-src ohne Platzhalter: {rahmen:?}");
        assert!(!quellen(&csp, "connect-src").iter().any(|q| matches!(*q, "https:" | "http:" | "*")));
    }

    #[test]
    fn zusaetze_genau_einmal_und_nur_wo_sie_hingehoeren() {
        let einbettungen = vec!["https://filme.test".to_owned()];
        let z = Zusaetze { sync_weg: "klartext-sync://localhost", zeichnung: "zeichnung://localhost", einbettungen: &einbettungen };
        let csp = csp_bauen("default-src 'self'; img-src 'self' https:; connect-src ipc: http://ipc.localhost; frame-src 'self'", &z);
        assert_eq!(quellen(&csp, "connect-src"), ["ipc:", "http://ipc.localhost", "klartext-sync://localhost"]);
        assert_eq!(quellen(&csp, "frame-src"), ["'self'", "klartext-sync://localhost", "zeichnung://localhost", "https://filme.test"]);
        assert_eq!(quellen(&csp, "media-src"), ["'self'", "klartext-sync://localhost"]);
        assert!(!quellen(&csp, "connect-src").contains(&"https://filme.test"));
        assert_eq!(csp_bauen(&csp, &z), csp);
        let ohne = csp_bauen("frame-src 'self'", &Zusaetze { sync_weg: "klartext-sync://localhost", zeichnung: "zeichnung://localhost", einbettungen: &[] });
        assert_eq!(ohne, "frame-src 'self' klartext-sync://localhost zeichnung://localhost; connect-src 'self' klartext-sync://localhost; img-src 'self' klartext-sync://localhost; media-src 'self' klartext-sync://localhost");
    }
}
