//! Befehle für die Oberfläche (`src/ablage/tauri.ts`). Die Oberfläche nennt Bereiche nur über ihre Kennung und Pfade
//! nur relativ; jeder Befehl prüft beides hier. Rechte je Befehl stehen in `capabilities/main.json`.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::{Channel, InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::bereiche::{Eintrag, Fassung, OffenerBereich};
use crate::beenden;
use crate::einbettungen;
use crate::export::Exporte;
use crate::fehler::{Ergebnis, Fehler, FehlerArt};
use crate::freigaben::Freigabe;
use crate::cloud;
use crate::konfiguration::{self, Feld, Pruefung, Stand};
use crate::netz::{self, PemFehler};
use crate::netzbild::{self, NetzbildFehler};
use crate::uebergabe::{self, Abgelegt, Art};
use crate::zugang::{Abmeldung, SseStueck, ZugangFehler, ZugangFehlerArt, ZugangStand};
use crate::{jetzt, ueberwachung, Zustand};

/// Frist für die Prüfung der Adresse des Sync-Dienstes.
const PRUEF_FRIST: Duration = Duration::from_secs(6);

/// Offener Bereich einer Sitzung (`ablage_oeffnen`); jede Öffnung hat ihre eigene, auch bei derselben Freigabe.
fn offen(zustand: &Zustand, sitzung: &str) -> Ergebnis<Arc<OffenerBereich>> {
    zustand.offene().get(sitzung).cloned().ok_or_else(|| Fehler::neu(FehlerArt::KeineBerechtigung))
}

/// Antwort aus Fassung und Inhalt in einem Stück: 8 Byte Änderungszeit, 8 Byte Größe (je little-endian), dann die Daten.
/// Gegenstück: `rahmenLesen` in `src/ablage/tauri.ts`.
fn rahmen(daten: Vec<u8>, fassung: Fassung) -> Response {
    let mut aus = Vec::with_capacity(16 + daten.len());
    aus.extend_from_slice(&fassung.geaendert.to_le_bytes());
    aus.extend_from_slice(&fassung.groesse.to_le_bytes());
    aus.extend_from_slice(&daten);
    Response::new(aus)
}

// ---- Zuletzt geöffnet, Auswahl, Speicherbereiche ----

#[tauri::command(async)]
pub fn ablage_zuletzt(zustand: State<'_, Zustand>) -> Vec<Freigabe> {
    zustand.freigaben.zuletzt()
}

#[tauri::command(async)]
pub fn ablage_speicherbereiche(zustand: State<'_, Zustand>) -> Vec<Freigabe> {
    zustand.freigaben.speicherbereiche()
}

#[tauri::command(async)]
pub fn ablage_vergessen(zustand: State<'_, Zustand>, id: String) -> Ergebnis<()> {
    zustand.freigaben.vergessen(&id).map_err(Fehler::from)
}

#[tauri::command(async)]
pub fn ablage_seite_merken(zustand: State<'_, Zustand>, id: String, seite: Option<String>) -> Ergebnis<()> {
    zustand.freigaben.seite_merken(&id, seite, jetzt()).map_err(Fehler::from)
}

/// Dialog des Systems; Texte kommen aus der Oberfläche (`src/texte/tauri.ts`). None bei Abbruch.
#[tauri::command(async)]
pub fn ablage_waehlen(app: AppHandle, art: String, titel: String, filter: String) -> Ergebnis<Option<Freigabe>> {
    let dialog = app.dialog().file().set_title(titel);
    let gewaehlt = match art.as_str() {
        "ordner" => dialog.blocking_pick_folder(),
        "datei" => {
            // Gefiltert wird nach dem letzten Teil der Endung; ein gewähltes Bild im SVG-Format lehnt
            // `freigabe_aus_pfad` ab, bevor es in "Zuletzt geöffnet" kommt.
            let endungen = uebergabe::dialog_endungen(uebergabe::dokument_endungen().iter().map(String::as_str));
            dialog.add_filter(filter, &endungen.iter().map(String::as_str).collect::<Vec<_>>()).blocking_pick_file()
        }
        _ => return Err(Fehler::neu(FehlerArt::UngueltigerName)),
    };
    let Some(gewaehlt) = gewaehlt else { return Ok(None) };
    let pfad = gewaehlt.into_path().map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    uebergabe::freigabe_aus_pfad(&app, &pfad).map(Some)
}

/// "Speichern unter": Speicherdialog des Systems mit den Endungen zur Art des Vorschlags; die gewählte Datei wird ein
/// Einzeldokument (leer angelegt, falls neu). Eine Handschrift-Notiz behält ihre Endung (`uebergabe::speicher_ziel`).
#[tauri::command(async)]
pub fn ablage_neue_datei(app: AppHandle, titel: String, filter: String, vorschlag: String) -> Ergebnis<Option<Freigabe>> {
    let endungen = uebergabe::dokument_endungen();
    let filter_endungen = uebergabe::speicher_endungen(&vorschlag, &endungen);
    let filter_endungen: Vec<&str> = filter_endungen.iter().map(String::as_str).collect();
    let dialog = app.dialog().file().set_title(titel).set_file_name(&vorschlag).add_filter(filter, &filter_endungen);
    let Some(gewaehlt) = dialog.blocking_save_file() else { return Ok(None) };
    let pfad = gewaehlt.into_path().map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    // Vor dem Anlegen prüfen: ein Name ohne Endung eines Dokuments hinterließe sonst eine leere fremde Datei.
    let Some(ziel) = uebergabe::speicher_ziel(&pfad, &vorschlag, &endungen) else {
        return Err(Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(&pfad.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
    };
    uebergabe::speicher_ziel_anlegen(&pfad, &ziel)?;
    uebergabe::freigabe_aus_pfad(&app, &ziel).map(Some)
}

/// "In Ordner öffnen": der Ordner einer Einzeldatei als eigener Bereich.
#[tauri::command(async)]
pub fn ablage_ordner_von(zustand: State<'_, Zustand>, id: String) -> Ergebnis<Freigabe> {
    let freigabe = zustand.freigaben.lesen(&id).ok_or_else(|| Fehler::neu(FehlerArt::NichtGefunden))?;
    if freigabe.einzeldatei.is_none() {
        return Err(Fehler::neu(FehlerArt::UngueltigerName));
    }
    let wurzel = freigabe.wurzel.canonicalize().map_err(Fehler::from)?;
    let name = wurzel.file_name().and_then(|n| n.to_str()).map_or_else(|| wurzel.display().to_string(), str::to_owned);
    zustand.freigaben.eintragen(wurzel, None, name, jetzt()).map_err(Fehler::from)
}

/// Geöffnete Freigabe mit der Kennung ihrer Sitzung, über die alle Dateibefehle laufen.
#[derive(Serialize)]
pub struct Geoeffnet {
    #[serde(flatten)]
    freigabe: Freigabe,
    sitzung: String,
}

/// Öffnet eine Freigabe: Ort muss noch da sein; erst dann gibt es Datei- und Anzeigezugriff. Jede Öffnung bekommt
/// eine eigene Sitzung, damit das Schließen eines alten Bereichs eine neue Öffnung derselben Freigabe nicht trifft.
#[tauri::command(async)]
pub fn ablage_oeffnen(app: AppHandle, zustand: State<'_, Zustand>, id: String) -> Ergebnis<Geoeffnet> {
    let freigabe = zustand.freigaben.lesen(&id).ok_or_else(|| Fehler::neu(FehlerArt::NichtGefunden))?;
    let wurzel = freigabe.wurzel.canonicalize().map_err(Fehler::from)?;
    if let Some(datei) = &freigabe.einzeldatei {
        if !wurzel.join(datei).is_file() {
            return Err(Fehler::neu(FehlerArt::NichtGefunden).mit_pfad(datei));
        }
    }
    app.asset_protocol_scope().allow_directory(&wurzel, true).map_err(Fehler::from)?;
    zustand.freigaben.beruehren(&id, jetzt()).map_err(Fehler::from)?;
    let sitzung = uuid::Uuid::new_v4().to_string();
    let bereich = Arc::new(OffenerBereich::neu(wurzel, freigabe.einzeldatei.clone()));
    zustand.offene().insert(sitzung.clone(), bereich);
    Ok(Geoeffnet { freigabe, sitzung })
}

#[tauri::command(async)]
pub fn ablage_schliessen(zustand: State<'_, Zustand>, sitzung: String) {
    if let Some(bereich) = zustand.offene().remove(&sitzung) {
        ueberwachung::beenden(&bereich);
    }
}

#[tauri::command(async)]
pub fn ablage_speicherbereich_anlegen(zustand: State<'_, Zustand>, name: String) -> Ergebnis<Freigabe> {
    zustand.freigaben.speicherbereich_anlegen(&zustand.speicher_ordner, name, jetzt()).map_err(Fehler::from)
}

/// Nur Speicherbereiche der App: selbst geöffnete Ordner und Dateien löscht MarkdownCraft nie.
fn eigener_speicherbereich(zustand: &Zustand, id: &str) -> Ergebnis<(Freigabe, PathBuf)> {
    let freigabe = zustand.freigaben.lesen(id).ok_or_else(|| Fehler::neu(FehlerArt::NichtGefunden))?;
    if !freigabe.speicher {
        return Err(Fehler::neu(FehlerArt::KeineBerechtigung));
    }
    let wurzel = freigabe.wurzel.canonicalize().map_err(Fehler::from)?;
    let basis = zustand.speicher_ordner.canonicalize().map_err(Fehler::from)?;
    if wurzel.parent() != Some(basis.as_path()) {
        return Err(Fehler::neu(FehlerArt::KeineBerechtigung));
    }
    Ok((freigabe, wurzel))
}

/// Inhalt eines Speicherbereichs für die Folgenvorschau.
#[derive(Serialize)]
pub struct BereichInhalt {
    #[serde(flatten)]
    freigabe: Freigabe,
    eintraege: Vec<Eintrag>,
}

#[tauri::command(async)]
pub fn ablage_speicherbereich_folgen(zustand: State<'_, Zustand>, id: String) -> Ergebnis<BereichInhalt> {
    let (freigabe, wurzel) = eigener_speicherbereich(&zustand, &id)?;
    let eintraege = OffenerBereich::neu(wurzel, None).auflisten("", true)?;
    Ok(BereichInhalt { freigabe, eintraege })
}

/// Speicherbereich in den Papierkorb des Systems (dort zurücklegen holt ihn zurück); offene Sitzungen enden vorher.
#[tauri::command(async)]
pub fn ablage_speicherbereich_papierkorb(zustand: State<'_, Zustand>, id: String) -> Ergebnis<Freigabe> {
    let (freigabe, wurzel) = eigener_speicherbereich(&zustand, &id)?;
    {
        let mut offene = zustand.offene();
        let sitzungen: Vec<String> = offene.iter().filter(|(_, b)| b.wurzel == wurzel).map(|(s, _)| s.clone()).collect();
        for sitzung in sitzungen {
            if let Some(bereich) = offene.remove(&sitzung) {
                ueberwachung::beenden(&bereich);
            }
        }
    }
    trash::delete(&wurzel).map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    zustand.freigaben.speicherbereich_entfernt(&id).map_err(Fehler::from)?;
    Ok(freigabe)
}

/// Neues Dokument im Speicher der App: leere Datei `<App-Daten>/dokumente/<id>/<name>`, gemerkt wie ein
/// Speicherbereich mit Einzeldatei. Die Kennung kommt von der Oberfläche (UUID), der Name muss ein Dokument sein.
#[tauri::command(async)]
pub fn ablage_dokument_anlegen(zustand: State<'_, Zustand>, id: String, name: String) -> Ergebnis<Freigabe> {
    let id = uuid::Uuid::parse_str(&id).map_err(|_| Fehler::neu(FehlerArt::UngueltigerName))?.to_string();
    if !dokument_name(&name) {
        return Err(Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(&name));
    }
    zustand.freigaben.dokument_anlegen(&zustand.dokumente_ordner, &id, name, jetzt()).map_err(Fehler::from)
}

/// Ein einzelner Dateiname mit der Endung eines Dokuments, ohne Weg.
fn dokument_name(name: &str) -> bool {
    let teil = std::path::Path::new(name);
    !name.is_empty()
        && !name.contains(['/', '\\'])
        && name != "."
        && name != ".."
        && teil.file_name().and_then(|n| n.to_str()) == Some(name)
        && uebergabe::art_von(teil, &uebergabe::dokument_endungen()) == Art::Dokument
}

// ---- Dateien eines offenen Bereichs ----

#[tauri::command(async)]
pub fn bereich_auflisten(zustand: State<'_, Zustand>, sitzung: String, ordner: String, rekursiv: bool) -> Ergebnis<Vec<Eintrag>> {
    offen(&zustand, &sitzung)?.auflisten(&ordner, rekursiv)
}

#[tauri::command(async)]
pub fn bereich_info(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<Eintrag> {
    offen(&zustand, &sitzung)?.info(&pfad)
}

#[tauri::command(async)]
pub fn bereich_lesen(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<Response> {
    let (daten, fassung) = offen(&zustand, &sitzung)?.lesen(&pfad)?;
    Ok(rahmen(daten, fassung))
}

/// Höchstens `laenge` Bytes ab `von`, im selben Rahmen wie `bereich_lesen` (Fassung der ganzen Datei).
#[tauri::command(async)]
pub fn bereich_lesen_stueck(zustand: State<'_, Zustand>, sitzung: String, pfad: String, von: u64, laenge: u64) -> Ergebnis<Response> {
    let (daten, fassung) = offen(&zustand, &sitzung)?.lesen_stueck(&pfad, von, laenge)?;
    Ok(rahmen(daten, fassung))
}

#[derive(Serialize)]
pub struct Anzeige {
    pfad: PathBuf,
    fassung: Fassung,
}

/// Systempfad für `convertFileSrc`; die Wurzel ist beim Öffnen fürs Asset-Protokoll freigegeben.
#[tauri::command(async)]
pub fn bereich_anzeige(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<Anzeige> {
    let (pfad, fassung) = offen(&zustand, &sitzung)?.anzeige_pfad(&pfad)?;
    Ok(Anzeige { pfad, fassung })
}

fn kopf<'a>(anfrage: &'a Request<'_>, name: &str) -> Option<&'a str> {
    anfrage.headers().get(name).and_then(|w| w.to_str().ok())
}

fn dekodiert(wert: &str) -> Ergebnis<String> {
    percent_encoding::percent_decode_str(wert)
        .decode_utf8()
        .map(|t| t.into_owned())
        .map_err(|_| Fehler::neu(FehlerArt::UngueltigerName))
}

/// Inhalt kommt roh im Rumpf; Sitzung, Pfad (kodiert), erwartete Fassung (`geaendert:groesse`) und `neu` als Kopfzeilen.
#[tauri::command(async)]
pub fn bereich_schreiben(zustand: State<'_, Zustand>, anfrage: Request<'_>) -> Ergebnis<Fassung> {
    let InvokeBody::Raw(daten) = anfrage.body() else { return Err(Fehler::neu(FehlerArt::Unbekannt)) };
    let sitzung = kopf(&anfrage, "kt-sitzung").ok_or_else(|| Fehler::neu(FehlerArt::KeineBerechtigung))?;
    let pfad = dekodiert(kopf(&anfrage, "kt-pfad").unwrap_or_default())?;
    let erwartet = match kopf(&anfrage, "kt-erwartet") {
        Some(wert) => {
            let (g, s) = wert.split_once(':').ok_or_else(|| Fehler::neu(FehlerArt::Unbekannt))?;
            let zahl = |t: &str| t.parse::<u64>().map_err(|_| Fehler::neu(FehlerArt::Unbekannt));
            Some(Fassung { geaendert: zahl(g)?, groesse: zahl(s)? })
        }
        None => None,
    };
    let neu = kopf(&anfrage, "kt-neu") == Some("1");
    offen(&zustand, sitzung)?.schreiben(&pfad, daten, erwartet, neu)
}

#[tauri::command(async)]
pub fn bereich_ordner_anlegen(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<()> {
    offen(&zustand, &sitzung)?.ordner_anlegen(&pfad)
}

#[tauri::command(async)]
pub fn bereich_verschieben(zustand: State<'_, Zustand>, sitzung: String, pfad: String, ziel: String) -> Ergebnis<String> {
    offen(&zustand, &sitzung)?.verschieben(&pfad, &ziel)
}

#[tauri::command(async)]
pub fn bereich_kopieren(zustand: State<'_, Zustand>, sitzung: String, pfad: String, ziel: String) -> Ergebnis<String> {
    offen(&zustand, &sitzung)?.kopieren(&pfad, &ziel)
}

#[tauri::command(async)]
pub fn bereich_papierkorb(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<()> {
    offen(&zustand, &sitzung)?.in_papierkorb(&pfad)
}

/// Zeigt Datei oder Ordner im Finder bzw. Dateimanager.
#[tauri::command(async)]
pub fn bereich_zeigen(zustand: State<'_, Zustand>, sitzung: String, pfad: String) -> Ergebnis<()> {
    let bereich = offen(&zustand, &sitzung)?;
    let ziel = crate::pfade::aufloesen(&bereich.wurzel, &pfad)?;
    tauri_plugin_opener::reveal_item_in_dir(ziel).map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))
}

#[tauri::command(async)]
pub fn bereich_ueberwachen(app: AppHandle, zustand: State<'_, Zustand>, sitzung: String, an: bool, verzoegerung_ms: u64) -> Ergebnis<()> {
    let bereich = offen(&zustand, &sitzung)?;
    if an {
        ueberwachung::starten(app, sitzung, &bereich, Duration::from_millis(verzoegerung_ms))
    } else {
        ueberwachung::beenden(&bereich);
        Ok(())
    }
}

// ---- Übergabe von außen ----

/// Kennungen der Freigaben, die von außen kamen (Doppelklick, Öffnen mit, Dock, Startargument), älteste zuerst.
#[tauri::command(async)]
pub fn uebergabe_abholen(zustand: State<'_, Zustand>) -> Vec<String> {
    std::mem::take(&mut *zustand.uebergaben())
}

/// Ordner oder Dokument aus dem letzten Ablegen als Freigabe; liefert ihre Kennung.
#[tauri::command(async)]
pub fn abgelegt_oeffnen(app: AppHandle, nr: usize) -> Ergebnis<String> {
    let pfad = uebergabe::abgelegter_pfad(&app, nr)?;
    Ok(uebergabe::freigabe_aus_pfad(&app, &pfad)?.id)
}

/// Was beim Loslassen über dem Fenster öffnen würde (Ordner oder Dokument im laufenden Zug), für den Hinweis.
#[tauri::command(async)]
pub fn ziehen_ansehen() -> Option<Art> {
    uebergabe::ziehen_ansehen()
}

/// Übernimmt das Ablegen aufs Fenster: Pfade aus der Ziehablage zu den Namen, die die Webansicht beim Ablegen sah.
/// Die Oberfläche bekommt Nummer, Name und Art, öffnen geht danach über `abgelegt_oeffnen`.
#[tauri::command(async)]
pub fn ablegen_uebernehmen(app: AppHandle, namen: Vec<String>) -> Vec<Abgelegt> {
    uebergabe::ablegen(&app, &namen)
}

// ---- Konfiguration ----

#[tauri::command(async)]
pub fn konfiguration_lesen(zustand: State<'_, Zustand>) -> Stand {
    konfiguration::stand(&zustand.konfiguration)
}

/// Setzt die Adresse des Sync-Dienstes oder der Cloud (None: ohne, auch gegen die Vorbelegung); gilt sofort.
#[tauri::command(async)]
pub fn konfiguration_setzen(zustand: State<'_, Zustand>, feld: Feld, wert: Option<String>) -> Ergebnis<Stand> {
    konfiguration::setzen(&zustand.konfiguration, feld, wert.as_deref())?;
    zustand.zugang.ziele_setzen(konfiguration::laden(&zustand.konfiguration).ziele());
    Ok(konfiguration::stand(&zustand.konfiguration))
}

/// Prüft eine Adresse mit dem Vertrauen der App; für die Herkunft der Verbindung mit dem Geräteschlüssel.
#[tauri::command(async)]
pub fn sync_dienst_pruefen(zustand: State<'_, Zustand>, adresse: String) -> Ergebnis<Pruefung> {
    let schluessel = konfiguration::herkunft(&adresse).and_then(|h| zustand.zugang.schluessel_fuer(&h));
    konfiguration::pruefen(&adresse, PRUEF_FRIST, &zustand.zugang.vertrauen(), schluessel.as_deref())
}

/// Herkünfte der eingerichteten Anbindungen (aus dem Sync-Dienst) für die Einbettungen beim nächsten Start.
#[tauri::command(async)]
pub fn einbettungen_melden(zustand: State<'_, Zustand>, herkuenfte: Vec<String>) -> Ergebnis<einbettungen::Stand> {
    let neu = einbettungen::bereinigen(&herkuenfte);
    if einbettungen::laden(&zustand.einbettungen_datei) != neu {
        einbettungen::speichern(&zustand.einbettungen_datei, &neu).map_err(Fehler::from)?;
    }
    Ok(einbettungen::stand(&neu, &zustand.aktive_einbettungen))
}

/// Neustart, damit neue Einbettungen in die Sicherheitsregeln (CSP) kommen; vorher schließt die Oberfläche ab.
#[tauri::command]
pub fn app_neustart(app: AppHandle) {
    beenden::erbitten(&app, beenden::Ziel::Neustart);
}

/// Antworten der Oberfläche auf die Bitte ums Beenden.
#[tauri::command]
pub fn beenden_angenommen(app: AppHandle) {
    beenden::angenommen(&app);
}

#[tauri::command]
pub fn beenden_bereit(app: AppHandle) {
    beenden::bereit(&app);
}

#[tauri::command]
pub fn beenden_abgelehnt(app: AppHandle) {
    beenden::abgelehnt(&app);
}

// ---- Zugang zum Sync-Dienst (`zugang.rs`, `proxy.rs`, `cloud.rs`, `sync_weg.rs`) ----

#[tauri::command(async)]
pub fn sync_zugang_lesen(zustand: State<'_, Zustand>) -> ZugangStand {
    zustand.zugang.stand()
}

/// Verbindet dieses Gerät mit einem Code aus der Cloud beim Proxy vor dem Sync-Dienst; zurück kommen Konto und
/// Gerät, nie der Schlüssel.
#[tauri::command(async)]
pub fn sync_koppeln(zustand: State<'_, Zustand>, code: String, geraetename: String) -> Result<ZugangStand, ZugangFehler> {
    zustand.zugang.koppeln(&code, &geraetename)
}

#[tauri::command(async)]
pub fn sync_abmelden(zustand: State<'_, Zustand>) -> Abmeldung {
    zustand.zugang.abmelden()
}

/// Öffnet die Seite "Geräte" der eingestellten Cloud im Standardbrowser (dort entsteht der Code).
#[tauri::command(async)]
pub fn cloud_oeffnen(zustand: State<'_, Zustand>) -> Result<(), ZugangFehler> {
    let herkunft = konfiguration::laden(&zustand.konfiguration).cloud_herkunft().ok_or(ZugangFehler::neu(ZugangFehlerArt::KeineCloud))?;
    tauri_plugin_opener::open_url(cloud::geraete_seite(&herkunft), None::<&str>).map_err(|_| ZugangFehler::neu(ZugangFehlerArt::Unbekannt))
}

/// Wegmarke dieses Starts für schreibende Anfragen über das Schema `klartext-sync`.
#[tauri::command(async)]
pub fn sync_wegmarke(zustand: State<'_, Zustand>) -> String {
    zustand.wegmarke.clone()
}

/// Öffnet einen Ereignisstrom des Dienstes (`pfad` unter `/api/v1`, samt Abfrage); die Stücke kommen über `kanal`.
/// `ziel` ist die Herkunft des Dienstes, für den der Strom gedacht ist; gilt eine andere, endet er gleich.
#[tauri::command(async)]
pub fn sync_ereignisse_oeffnen(zustand: State<'_, Zustand>, pfad: String, ziel: Option<String>, kanal: Channel<SseStueck>) -> Result<u64, ZugangFehler> {
    zustand.zugang.strom_oeffnen(pfad, ziel, move |stueck| kanal.send(stueck).is_ok())
}

#[tauri::command(async)]
pub fn sync_ereignisse_schliessen(zustand: State<'_, Zustand>, id: u64) {
    zustand.zugang.strom_schliessen(id);
}

fn pem_fehler(fehler: PemFehler) -> ZugangFehler {
    ZugangFehler::neu(match fehler {
        PemFehler::PrivaterSchluessel => ZugangFehlerArt::PrivaterSchluessel,
        PemFehler::Unlesbar | PemFehler::KeineZertifikate => ZugangFehlerArt::KeinZertifikat,
    })
}

/// Stammzertifikat der Zertifizierungsstelle aus einer Datei wählen (Dialog des Systems); gilt sofort. None bei Abbruch.
#[tauri::command(async)]
pub fn sync_zertifizierungsstelle_waehlen(app: AppHandle, zustand: State<'_, Zustand>, titel: String, filter: String) -> Result<Option<ZugangStand>, ZugangFehler> {
    let gewaehlt = app.dialog().file().set_title(titel).add_filter(filter, &["pem", "crt", "cer"]).blocking_pick_file();
    let Some(gewaehlt) = gewaehlt else { return Ok(None) };
    let pfad = gewaehlt.into_path().map_err(|_| ZugangFehler::neu(ZugangFehlerArt::KeinZertifikat))?;
    netz::einstellen(&zustand.zertifizierungsstelle, &pfad).map_err(pem_fehler)?;
    zustand.zugang.vertrauen_setzen(netz::laden(&zustand.zertifizierungsstelle));
    Ok(Some(zustand.zugang.stand()))
}

/// Entfernt die gewählte Zertifizierungsstelle; danach gilt die mitgelieferte bzw. die des Systems.
#[tauri::command(async)]
pub fn sync_zertifizierungsstelle_zuruecksetzen(zustand: State<'_, Zustand>) -> Result<ZugangStand, ZugangFehler> {
    netz::zuruecksetzen(&zustand.zertifizierungsstelle).map_err(|_| ZugangFehler::neu(ZugangFehlerArt::Unbekannt))?;
    zustand.zugang.vertrauen_setzen(netz::laden(&zustand.zertifizierungsstelle));
    Ok(zustand.zugang.stand())
}

// ---- PDF ----

/// Setzt ein Satzpaket (roh im Rumpf, `src/pdf/paketformat.ts`) zu einem PDF mit PDF/UA-1 und PDF/A-2a. Der Satz
/// läuft außerhalb des Hauptthreads; die Antwort ist ein Byte Art und dann PDF oder Fehler (`pdf_satz::Satzlauf`).
#[tauri::command]
pub async fn pdf_setzen(anfrage: Request<'_>) -> Ergebnis<Response> {
    let InvokeBody::Raw(daten) = anfrage.body() else { return Err(Fehler::neu(FehlerArt::Unbekannt)) };
    let daten = daten.clone();
    let antwort = tauri::async_runtime::spawn_blocking(move || crate::pdf_satz::setzen_roh(&daten))
        .await
        .map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    Ok(Response::new(antwort))
}

// ---- Export sichern ----

/// Dateiarten, die die Oberfläche über den Speicherdialog sichert: Endung des Namens und Filter im Dialog.
const EXPORT_ARTEN: &[(&str, &str)] = &[("pdf", "PDF"), ("png", "PNG"), ("zip", "ZIP")];

/// Filter des Speicherdialogs (Bezeichnung, Endung) zur Endung des vorgeschlagenen Namens; None für andere Arten.
fn export_filter(name: &str) -> Option<(&'static str, &'static str)> {
    let endung = std::path::Path::new(name).extension()?.to_str()?.to_lowercase();
    EXPORT_ARTEN.iter().find(|(e, _)| *e == endung).map(|(e, bezeichnung)| (*bezeichnung, *e))
}

/// Beginnt das Sichern eines fertigen Exports (PDF, PNG oder ZIP) über den Speicherdialog des Systems mit Vorschlag
/// `name` und `titel` (Texte aus `src/texte`). Die Art folgt aus der Endung des Vorschlags, andere Endungen weist der
/// Befehl ab. Liefert die Kennung für `export_anhaengen` und `export_abschliessen`, None bei Abbruch (`export.rs`).
#[tauri::command(async)]
pub fn export_beginnen(app: AppHandle, exporte: State<'_, Exporte>, name: String, titel: String) -> Ergebnis<Option<String>> {
    let (bezeichnung, endung) = export_filter(&name).ok_or_else(|| Fehler::neu(FehlerArt::UngueltigerName))?;
    let gewaehlt = app.dialog().file().set_title(titel).set_file_name(name).add_filter(bezeichnung, &[endung]).blocking_save_file();
    let Some(gewaehlt) = gewaehlt else { return Ok(None) };
    let pfad = gewaehlt.into_path().map_err(|f| Fehler::neu(FehlerArt::Unbekannt).mit_ursache(f))?;
    exporte.beginnen(pfad).map(Some)
}

/// Hängt ein Stück (roh im Rumpf) an den Export mit der Kennung aus der Kopfzeile `kt-kennung`.
#[tauri::command(async)]
pub fn export_anhaengen(exporte: State<'_, Exporte>, anfrage: Request<'_>) -> Ergebnis<()> {
    let InvokeBody::Raw(daten) = anfrage.body() else { return Err(Fehler::neu(FehlerArt::Unbekannt)) };
    exporte.anhaengen(kopf(&anfrage, "kt-kennung").unwrap_or_default(), daten)
}

/// Schließt einen Export ab; liefert den Pfad der Datei.
#[tauri::command(async)]
pub fn export_abschliessen(exporte: State<'_, Exporte>, kennung: String) -> Ergebnis<String> {
    exporte.abschliessen(&kennung).map(|pfad| pfad.display().to_string())
}

/// Verwirft einen Export samt Zwischendatei.
#[tauri::command]
pub fn export_verwerfen(exporte: State<'_, Exporte>, kennung: String) {
    exporte.verwerfen(&kennung);
}

#[cfg(test)]
mod tests {
    use super::export_filter;

    #[test]
    fn export_filter_folgt_der_endung() {
        assert_eq!(export_filter("Bericht.pdf"), Some(("PDF", "pdf")));
        assert_eq!(export_filter("Bericht.png"), Some(("PNG", "png")));
        assert_eq!(export_filter("Straße 2026.ZIP"), Some(("ZIP", "zip")));
        assert_eq!(export_filter("Bericht-01.png"), Some(("PNG", "png")));
    }

    #[test]
    fn export_filter_weist_andere_arten_ab() {
        for name in ["Bericht", "Bericht.md", "Bericht.pdf.exe", ".zip", ""] {
            assert_eq!(export_filter(name), None, "{name}");
        }
    }
}

// ---- Bilder aus dem Netz ----

/// Holt das Bild einer Adresse nach den Regeln in `netzbild.rs`, mit den Zertifikaten des Systems und der Zertifizierungsstelle und
/// mit den Grenzen der Konfiguration, wie sie gerade gelten; im Hintergrund und höchstens zwei zugleich. Die Antwort ist
/// ein Rahmen aus Medientyp und Daten (`Netzbild::rahmen`). Abgelegt wird es von der Oberfläche über die Ablage.
#[tauri::command]
pub async fn netzbild_holen(zustand: State<'_, Zustand>, adresse: String) -> Result<Response, NetzbildFehler> {
    let (vertrauen, grenzen) = netzbild::jetzt(&zustand.zugang, &zustand.konfiguration);
    netzbild::holen_im_hintergrund(adresse, vertrauen, grenzen).await.map(|bild| Response::new(bild.rahmen()))
}
