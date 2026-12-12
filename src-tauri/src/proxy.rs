//! Was die App vom Proxy vor dem Sync-Dienst braucht, um sich mit einem Code aus der Cloud zu koppeln und wieder
//! zu trennen (Posten des Appkerns, `appkern/posten/dienst.py`). Den Code erzeugt der Mensch angemeldet in der
//! Cloud unter Geräte. Wo der Proxy ihn annimmt, sagt seine Abweisung einer Anfrage ohne Anmeldung: 401 mit dem
//! Kennzeichen `WWW-Authenticate: Cloud-Sitzung` und im JSON den Pfad `koppeln`. Dort löst die App den Code ein
//! (`{code, name}`). Der Proxy bindet den Geräteschlüssel selbst an seine App in der Cloud und trennt ein Konto,
//! das bei ihm nicht zugelassen ist, gleich wieder (403). Seine Antwort nennt Schlüssel, Konto, Gerät und den Pfad
//! `abmelden`, der das Gerät mit dem Schlüssel im Kopf wieder trennt. Die App braucht dafür weder den Namen der App des
//! Proxys noch die Adresse der Cloud; im Code steht kein Pfad des Proxys.

use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use ureq::http::{HeaderMap, Request};

use crate::netz;
use crate::zugang::{self, Geraet, ZugangFehler, ZugangFehlerArt, KOPF_SITZUNG, SCHNITTSTELLE};

/// Längster Gerätename, den der Proxy annimmt (Zeichen, nicht Byte).
const NAME_MAX: usize = 60;
/// Längster Code, den der Proxy annimmt; die Cloud erzeugt acht Zeichen.
const CODE_MAX: usize = 32;

/// Ein neu gekoppeltes Gerät. Kein `Debug`, damit der Schlüssel nie in einem Protokoll landet.
pub struct Gekoppelt {
    pub schluessel: String,
    pub konto: String,
    pub geraet: Geraet,
    /// Pfad, über den der Proxy das Gerät wieder trennt.
    pub abmelden: Option<String>,
}

/// Code wie getippt oder angezeigt ("abcd efgh", "ABCD-EFGH") in der Form, die Proxy und Cloud annehmen.
fn code_normal(code: &str) -> String {
    code.chars().filter(char::is_ascii_alphanumeric).map(|z| z.to_ascii_uppercase()).collect()
}

/// Gerätename ohne Steuerzeichen und Ränder, gekürzt auf die Länge, die der Proxy annimmt.
fn name_normal(name: &str) -> String {
    let ohne: String = name.chars().filter(|z| !z.is_control()).collect();
    ohne.trim().chars().take(NAME_MAX).collect::<String>().trim_end().to_owned()
}

/// Pfad, den der Proxy nennt (koppeln, abmelden): nur ein Pfad auf derselben Herkunft, nie eine andere Adresse.
fn pfad(pfad: &str) -> Option<&str> {
    let pfad = pfad.trim();
    let gut = pfad.starts_with('/')
        && !pfad.starts_with("//")
        && pfad.len() <= 512
        && !pfad.chars().any(|z| z.is_control() || z.is_whitespace() || z == '\\' || z == '#')
        && !pfad.split(['/', '?']).any(|t| t == "..");
    gut.then_some(pfad)
}

fn fehler(art: ZugangFehlerArt) -> ZugangFehler {
    ZugangFehler::neu(art)
}

/// Wartezeit aus `Retry-After` in Sekunden ab `jetzt`. Der Kopf nennt Sekunden oder ein Datum (RFC 9110); als Datum
/// versteht die App die übliche Form "Sun, 06 Nov 1994 08:49:37 GMT", jede andere ergibt keine Wartezeit (die Meldung
/// sagt dann allgemein, dass man warten soll). Ein Datum, das schon vorbei ist, heißt null Sekunden.
fn warten_s(kopf: &str, jetzt: SystemTime) -> Option<u64> {
    let kopf = kopf.trim();
    if let Ok(sekunden) = kopf.parse() {
        return Some(sekunden);
    }
    let bis = http_datum(kopf)?;
    Some(bis.saturating_sub(jetzt.duration_since(UNIX_EPOCH).ok()?.as_secs()))
}

/// Sekunden seit 1970 eines Datums der Form "Sun, 06 Nov 1994 08:49:37 GMT" (IMF-fixdate, RFC 9110).
fn http_datum(text: &str) -> Option<u64> {
    const MONATE: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let teile: Vec<&str> = text.split_whitespace().collect();
    let [_, tag, monat, jahr, uhrzeit, "GMT"] = teile.as_slice() else { return None };
    let tag: u64 = tag.parse().ok().filter(|t| (1..=31).contains(t))?;
    let monat = MONATE.iter().position(|m| m == monat)? as u64 + 1;
    let jahr: u64 = jahr.parse().ok().filter(|j| *j >= 1970)?;
    let zeit: Vec<u64> = uhrzeit.split(':').map(str::parse).collect::<Result<_, _>>().ok()?;
    let [stunde, minute, sekunde] = zeit[..] else { return None };
    if stunde > 23 || minute > 59 || sekunde > 60 {
        return None;
    }
    // Tage seit 1970 nach dem gregorianischen Kalender, das Jahr beginnt dafür im März (days_from_civil).
    let (j, m) = if monat <= 2 { (jahr - 1, monat + 9) } else { (jahr, monat - 3) };
    let (zyklus, im_zyklus) = (j / 400, j % 400);
    let tag_im_jahr = (153 * m + 2) / 5 + tag - 1;
    let tage = zyklus * 146_097 + im_zyklus * 365 + im_zyklus / 4 - im_zyklus / 100 + tag_im_jahr - 719_468;
    Some(tage * 86_400 + stunde * 3_600 + minute * 60 + sekunde)
}

fn text(wert: &Value) -> Option<String> {
    match wert {
        Value::String(t) if !t.trim().is_empty() => Some(t.trim().to_owned()),
        Value::Number(z) => Some(z.to_string()),
        _ => None,
    }
}

/// Weg zum Koppeln aus der Antwort des Sync-Dienstes auf eine Anfrage ohne Anmeldung. Nur die Abweisung des Proxys
/// (401 mit Kennzeichen) nennt ihn; antwortet der Sync-Dienst ohne Anmeldung, braucht er keine Verbindung.
fn koppel_weg(status: u16, koepfe: &HeaderMap, inhalt: &Value) -> Result<String, ZugangFehler> {
    match status {
        401 if zugang::hat_kennzeichen(koepfe) => {
            inhalt.get("koppeln").and_then(Value::as_str).and_then(pfad).map(str::to_owned).ok_or(fehler(ZugangFehlerArt::NichtAngeboten))
        }
        200..=299 if zugang::ist_zustand(inhalt) => Err(fehler(ZugangFehlerArt::OhneAnmeldung)),
        502..=504 => Err(fehler(ZugangFehlerArt::NichtErreichbar)),
        _ => Err(fehler(ZugangFehlerArt::NichtAngeboten)),
    }
}

/// Fragt den Sync-Dienst ohne Anmeldung nach seinem Zustand, wie es der Weg der App tut, und liest den Weg zum Koppeln
/// aus der Abweisung.
fn koppel_weg_fragen(agent: &ureq::Agent, herkunft: &str) -> Result<String, ZugangFehler> {
    let anfrage = Request::builder().method("GET").uri(format!("{herkunft}{SCHNITTSTELLE}/zustand")).header("accept", "application/json").body(());
    let anfrage = anfrage.map_err(|_| fehler(ZugangFehlerArt::Unbekannt))?;
    let mut antwort = agent.run(anfrage).map_err(|_| fehler(ZugangFehlerArt::NichtErreichbar))?;
    let (status, koepfe) = (antwort.status().as_u16(), antwort.headers().clone());
    koppel_weg(status, &koepfe, &netz::json_lesen(&mut antwort))
}

/// Antwort des Proxys auf den Code in festen Fehlerarten; Erfolg ist ein Gerät mit Schlüssel, Konto und Kennung.
fn gekoppelt_aus(status: u16, warten_s: Option<u64>, inhalt: &Value, name: String) -> Result<Gekoppelt, ZugangFehler> {
    match status {
        200 | 201 => {}
        404 => return Err(fehler(ZugangFehlerArt::CodeUngueltig)),
        422 => return Err(fehler(ZugangFehlerArt::EingabeAbgelehnt)),
        429 => return Err(ZugangFehler { art: ZugangFehlerArt::ZuViele, warten_s }),
        403 => return Err(fehler(ZugangFehlerArt::NichtZugelassen)),
        502..=504 => return Err(fehler(ZugangFehlerArt::NichtErreichbar)),
        _ => return Err(fehler(ZugangFehlerArt::Unbekannt)),
    }
    let geraet = &inhalt["geraet"];
    let (Some(schluessel), Some(konto), Some(id)) = (text(&inhalt["schluessel"]), text(&inhalt["konto"]), text(&geraet["id"])) else {
        return Err(fehler(ZugangFehlerArt::Unbekannt));
    };
    Ok(Gekoppelt {
        schluessel,
        konto,
        geraet: Geraet { id, name: text(&geraet["name"]).unwrap_or(name) },
        abmelden: inhalt["abmelden"].as_str().and_then(pfad).map(str::to_owned),
    })
}

/// Löst einen Code beim Proxy vor dem Sync-Dienst unter `herkunft` ein. Ein leerer oder zu langer Code und ein leerer
/// Name gehen nicht hinaus.
pub fn koppeln(agent: &ureq::Agent, herkunft: &str, code: &str, name: &str) -> Result<Gekoppelt, ZugangFehler> {
    let code = code_normal(code);
    if code.is_empty() || code.len() > CODE_MAX {
        return Err(fehler(ZugangFehlerArt::CodeUngueltig));
    }
    let name = name_normal(name);
    if name.is_empty() {
        return Err(fehler(ZugangFehlerArt::EingabeAbgelehnt));
    }
    let weg = koppel_weg_fragen(agent, herkunft)?;
    let rumpf = json!({ "code": code, "name": name }).to_string();
    let anfrage = Request::builder()
        .method("POST")
        .uri(format!("{herkunft}{weg}"))
        .header("accept", "application/json")
        .header("content-type", "application/json")
        .body(rumpf.into_bytes())
        .map_err(|_| fehler(ZugangFehlerArt::Unbekannt))?;
    let mut antwort = agent.run(anfrage).map_err(|_| fehler(ZugangFehlerArt::NichtErreichbar))?;
    let status = antwort.status().as_u16();
    let warten = antwort.headers().get("retry-after").and_then(|w| w.to_str().ok()).and_then(|w| warten_s(w, SystemTime::now()));
    gekoppelt_aus(status, warten, &netz::json_lesen(&mut antwort), name)
}

/// Trennt das Gerät über den Pfad `abmelden` des Proxys, mit dem Schlüssel im Kopf. True, wenn der Proxy es bestätigt
/// oder den Schlüssel mit seinem Kennzeichen abweist (dann war es schon getrennt); ein Pfad, der woandershin führt, geht
/// nicht hinaus.
pub fn trennen(agent: &ureq::Agent, herkunft: &str, abmelden: &str, schluessel: &str) -> bool {
    let Some(pfad) = pfad(abmelden) else { return false };
    let anfrage = Request::builder().method("POST").uri(format!("{herkunft}{pfad}")).header("accept", "application/json").header(KOPF_SITZUNG, schluessel).body(());
    let Some(antwort) = anfrage.ok().and_then(|a| agent.run(a).ok()) else { return false };
    let status = antwort.status().as_u16();
    (200..300).contains(&status) || (status == 401 && zugang::hat_kennzeichen(antwort.headers()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn koepfe(kennzeichen: bool) -> HeaderMap {
        let mut k = HeaderMap::new();
        k.insert("content-type", "application/json".parse().unwrap());
        if kennzeichen {
            k.insert("www-authenticate", zugang::KENNZEICHEN.parse().unwrap());
        }
        k
    }

    #[test]
    fn code_und_name_wie_der_proxy_sie_annimmt() {
        assert_eq!(code_normal(" abcd efgh "), "ABCDEFGH");
        assert_eq!(code_normal("ABCD-EFGH"), "ABCDEFGH");
        assert_eq!(code_normal("äöü"), "");
        assert_eq!(name_normal("  MarkdownCraft\u{7} auf Mac  "), "MarkdownCraft auf Mac");
        let lang = "x".repeat(80);
        assert_eq!(name_normal(&lang).chars().count(), NAME_MAX);
        assert_eq!(name_normal(&format!("{} ü", "a".repeat(59))).chars().count(), 59, "kein Rand am Ende nach dem Kürzen");
    }

    #[test]
    fn nur_pfade_auf_derselben_herkunft() {
        assert_eq!(pfad(" /_proxy/koppeln "), Some("/_proxy/koppeln"));
        for fremd in ["//fremd.test/x", "https://fremd.test/x", "_proxy/koppeln", "/_proxy/../x", "/a b", "/a#b", "/a\\b", ""] {
            assert_eq!(pfad(fremd), None, "{fremd}");
        }
        assert_eq!(pfad(&format!("/{}", "x".repeat(600))), None);
    }

    #[test]
    fn wartezeit_aus_sekunden_oder_datum() {
        // Das Beispiel aus RFC 9110: Sun, 06 Nov 1994 08:49:37 GMT sind 784111777 Sekunden seit 1970.
        let jetzt = UNIX_EPOCH + std::time::Duration::from_secs(784_111_777);
        assert_eq!(warten_s(" 120 ", jetzt), Some(120));
        assert_eq!(warten_s("Sun, 06 Nov 1994 08:49:37 GMT", jetzt), Some(0));
        assert_eq!(warten_s("Sun, 06 Nov 1994 08:51:37 GMT", jetzt), Some(120));
        assert_eq!(warten_s("Mon, 07 Nov 1994 08:49:37 GMT", jetzt), Some(86_400));
        assert_eq!(warten_s("Sun, 06 Nov 1994 08:00:00 GMT", jetzt), Some(0), "schon vorbei");
        // Schalttage und der Jahreswechsel.
        assert_eq!(http_datum("Thu, 01 Jan 1970 00:00:00 GMT"), Some(0));
        assert_eq!(http_datum("Thu, 29 Feb 2024 12:00:00 GMT"), Some(1_709_208_000));
        assert_eq!(http_datum("Fri, 01 Mar 2024 00:00:00 GMT"), Some(1_709_251_200));
        assert_eq!(http_datum("Fri, 31 Dec 2100 23:59:59 GMT"), Some(4_133_980_799));
        for unklar in ["", "-5", "1.5", "bald", "Sun, 06 Nov 1994 08:49:37 CET", "Sun, 06 Foo 1994 08:49:37 GMT", "Sun, 06 Nov 1994 25:00:00 GMT", "Sun, 06 Nov 1994 08:49 GMT"] {
            assert_eq!(warten_s(unklar, jetzt), None, "{unklar}");
        }
    }

    #[test]
    fn der_weg_zum_koppeln_steht_in_der_abweisung_des_proxys() {
        // So antwortet der Proxy im Betrieb (gemessen an https://markdowncraft.example.org am 04.12.2026).
        let abweisung = json!({ "detail": "Anmeldung nötig", "anmelden": "/_proxy/geraet", "koppeln": "/_proxy/koppeln" });
        assert_eq!(koppel_weg(401, &koepfe(true), &abweisung), Ok("/_proxy/koppeln".to_owned()));
        let art = |status: u16, kennzeichen: bool, inhalt: Value| koppel_weg(status, &koepfe(kennzeichen), &inhalt).unwrap_err().art;
        // Ein Proxy, der nur die Anmeldung mit Passwort kennt, oder ein Weg, der woandershin führt.
        assert_eq!(art(401, true, json!({ "detail": "Anmeldung nötig", "anmelden": "/_proxy/geraet" })), ZugangFehlerArt::NichtAngeboten);
        assert_eq!(art(401, true, json!({ "koppeln": "https://fremd.test/koppeln" })), ZugangFehlerArt::NichtAngeboten);
        assert_eq!(art(401, true, Value::Null), ZugangFehlerArt::NichtAngeboten);
        // Ohne Kennzeichen ist es nicht der Proxy, auch wenn der Rumpf so aussieht.
        assert_eq!(art(401, false, abweisung.clone()), ZugangFehlerArt::NichtAngeboten);
        // Der Sync-Dienst antwortet ohne Anmeldung: Es gibt nichts zu verbinden.
        assert_eq!(art(200, false, json!({ "bereit": true, "version": "0", "speicher": [] })), ZugangFehlerArt::OhneAnmeldung);
        // Etwas anderes antwortet (eine Webseite, die Cloud ohne diesen Pfad).
        assert_eq!(art(200, false, Value::Null), ZugangFehlerArt::NichtAngeboten);
        assert_eq!(art(404, false, json!({ "detail": "Not Found" })), ZugangFehlerArt::NichtAngeboten);
        for status in [502, 503, 504] {
            assert_eq!(art(status, false, Value::Null), ZugangFehlerArt::NichtErreichbar);
        }
    }

    #[test]
    fn antworten_auf_den_code_in_festen_arten() {
        let name = || "MarkdownCraft auf Mac".to_owned();
        let erfolg = json!({ "schluessel": "kw_geraet_x", "konto": "anna", "geraet": { "id": "g1", "name": "MarkdownCraft auf Mac" }, "abmelden": "/_proxy/abmelden" });
        let neu = gekoppelt_aus(201, None, &erfolg, name()).unwrap();
        assert_eq!((neu.schluessel.as_str(), neu.konto.as_str(), neu.abmelden.as_deref()), ("kw_geraet_x", "anna", Some("/_proxy/abmelden")));
        assert_eq!(neu.geraet, Geraet { id: "g1".into(), name: "MarkdownCraft auf Mac".into() });
        let ohne_namen = json!({ "schluessel": "kw_geraet_x", "konto": "anna", "geraet": { "id": 7 }, "abmelden": "//fremd.test/x" });
        let neu = gekoppelt_aus(201, None, &ohne_namen, name()).unwrap();
        assert_eq!((neu.geraet.id.as_str(), neu.geraet.name.as_str(), neu.abmelden), ("7", "MarkdownCraft auf Mac", None));
        // Gekoppelt hat kein `Debug` (Schlüssel), darum `err()` statt `unwrap_err()`.
        let art = |status: u16| gekoppelt_aus(status, None, &json!({ "detail": "x" }), name()).err().unwrap().art;
        assert_eq!(art(404), ZugangFehlerArt::CodeUngueltig);
        assert_eq!(art(422), ZugangFehlerArt::EingabeAbgelehnt);
        assert_eq!(art(403), ZugangFehlerArt::NichtZugelassen);
        assert_eq!(art(429), ZugangFehlerArt::ZuViele);
        assert_eq!(gekoppelt_aus(429, Some(90), &Value::Null, name()).err(), Some(ZugangFehler { art: ZugangFehlerArt::ZuViele, warten_s: Some(90) }));
        for status in [502, 503, 504] {
            assert_eq!(art(status), ZugangFehlerArt::NichtErreichbar);
        }
        assert_eq!(art(500), ZugangFehlerArt::Unbekannt);
        assert_eq!(art(201), ZugangFehlerArt::Unbekannt, "ohne Schlüssel, Konto und Gerät kein Erfolg");
    }
}
