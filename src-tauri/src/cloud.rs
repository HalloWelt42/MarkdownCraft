//! Was die App von der Cloud selbst noch braucht (Cloud, `backend/module/geraete/api.py`). Den Code zum
//! Koppeln erzeugt der Mensch dort angemeldet im Browser auf der Seite Geräte; die App öffnet sie ihm. Eingelöst wird der
//! Code beim Proxy vor dem Sync-Dienst (`proxy.rs`), nicht hier. Erkannt wird die Cloud an
//! `GET /api/v1/auth/status`, das sie ohne Anmeldung beantwortet ("Prüfen" sagt so, wenn eine Adresse vertauscht ist).
//!
//! Ein Gerät, das die App früher direkt bei der Cloud gekoppelt hat (ihr Eintrag nennt die Herkunft der
//! Cloud statt eines Pfads des Proxys), trennt das Abmelden mit dem Schlüssel dort (`POST /api/v1/auth/logout`).

use serde_json::Value;
use ureq::http::Request;

use crate::netz;
use crate::zugang::KOPF_SITZUNG;

const ABMELDEN: &str = "/api/v1/auth/logout";
const STATUS: &str = "/api/v1/auth/status";
/// Seite "Geräte" der Oberfläche der Cloud, dort entsteht der Code.
const GERAETE_SEITE: &str = "/einstellungen/geraete";

/// Adresse der Seite "Geräte" der Cloud unter dieser Herkunft.
pub fn geraete_seite(herkunft: &str) -> String {
    format!("{}{GERAETE_SEITE}", herkunft.trim_end_matches('/'))
}

/// Ob unter dieser Herkunft die Cloud antwortet: Ihr Status ohne Anmeldung ist ein Gegenstand mit `angemeldet`.
pub fn ist_cloud(agent: &ureq::Agent, herkunft: &str) -> bool {
    let Ok(mut antwort) = agent.get(format!("{herkunft}{STATUS}")).header("accept", "application/json").call() else { return false };
    antwort.status().is_success() && netz::json_lesen(&mut antwort).get("angemeldet").is_some_and(Value::is_boolean)
}

/// Trennt ein früher direkt hier gekoppeltes Gerät mit seinem Schlüssel; true, wenn die Cloud es bestätigt.
pub fn abmelden(agent: &ureq::Agent, herkunft: &str, schluessel: &str) -> bool {
    let anfrage = Request::builder().method("POST").uri(format!("{herkunft}{ABMELDEN}")).header(KOPF_SITZUNG, schluessel).body(());
    anfrage.ok().and_then(|a| agent.run(a).ok()).is_some_and(|a| a.status().is_success())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seite_geraete_unter_der_herkunft() {
        assert_eq!(geraete_seite("https://wolke.example/"), "https://wolke.example/einstellungen/geraete");
        assert_eq!(geraete_seite("https://wolke.example"), "https://wolke.example/einstellungen/geraete");
    }
}
