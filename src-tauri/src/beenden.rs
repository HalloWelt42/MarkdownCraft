//! Beenden der App nur über die Oberfläche: Fenster schließen, "Beenden" im Menü (Cmd+Q), Neustart und jedes
//! andere Beenden halten erst an. Die Oberfläche bekommt `EREIGNIS_BEENDEN`, nimmt an, schließt offene Eingaben ab und
//! sichert (`src/oberflaeche/tauri/beenden.ts`), dann sagt sie "bereit" oder "abgelehnt" (ein Entwurf geht so nicht,
//! jemand hat in der Rückfrage abgebrochen). Erst nach "bereit" geht es zu Ende.
//!
//! Die Regel (`Ablauf`):
//! - Nimmt die Oberfläche eine Anfrage nicht in der Frist `FRIST` an (sie ist nicht geladen, hängt oder ist
//!   abgestürzt), endet die App ohne sie.
//! - Nach der Annahme wartet die App ohne Frist auf die Antwort, denn die Oberfläche kann den Nutzer fragen.
//! - Kommt dann eine weitere Bitte ums Beenden (noch einmal Cmd+Q oder Schließen), fragt die App die Oberfläche erneut,
//!   mit neuer Frist. Lebt sie, nimmt sie wieder an, und eine offene Rückfrage bleibt stehen; antwortet sie nicht mehr,
//!   endet die App nach der Frist. So bleibt immer ein Ausweg, ohne eine Rückfrage still zu übergehen.
//! - Lädt die Oberfläche neu (auch nach einem Absturz des Webinhalts, den Tauri mit Neuladen beantwortet), ist eine
//!   laufende Bitte vorbei: Die alte Oberfläche antwortet nie mehr, die App läuft weiter.
//! - Eine Bitte mit anderem Ziel, solange eine läuft, entfällt; es gilt das Ziel der ersten.
//!
//! Der vorgegebene Menüpunkt "Beenden" des Systems schickt unter macOS `terminate:`, und das beendet ohne
//! `RunEvent::ExitRequested` (tao fragt nicht nach `applicationShouldTerminate`). Das Menü nimmt darum einen eigenen
//! Punkt (`MENUEPUNKT_BEENDEN`), den diese Seite selbst behandelt, damit Cmd+Q auch bei hängender Oberfläche wirkt. Ein
//! Neustart lässt sich in `ExitRequested` nicht aufhalten (Tauri übergeht `prevent_exit` dort), er geht darum vorher
//! durch `erbitten`.
//!
//! Die Ereignisse der App (`lib.rs`) kommen über `fenster_schliessen`, `exit_erbeten`, `menue` und `oberflaeche_laedt`
//! hierher; was sie aufhält, geben sie als `aufhalten` mit. Die Wirkung nach außen (Ereignis senden, Frist stellen,
//! beenden) läuft über `Anschluss`, damit sich der ganze Weg ohne laufende App prüfen lässt.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Ereignis an die Oberfläche: Die App soll enden (Gegenstück `BEENDEN_EREIGNIS` in `src/oberflaeche/tauri/beenden.ts`).
pub const EREIGNIS_BEENDEN: &str = "kt://beenden";
/// Kennung des Menüpunkts "Beenden" (Gegenstück `BEENDEN_MENUEPUNKT` in `src/oberflaeche/tauri/beenden.ts`).
pub const MENUEPUNKT_BEENDEN: &str = "app:beenden";
/// Wie lange das Beenden höchstens auf die Annahme der Oberfläche wartet, und sie auf ein Sichern.
pub const FRIST: Duration = Duration::from_secs(5);

/// Wie die App enden soll.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ziel {
    Beenden(i32),
    Neustart,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Ruhe,
    /// Die Oberfläche ist gefragt; `runde` gehört zu ihrer Frist.
    Fragt { ziel: Ziel, runde: u64 },
    /// Die Oberfläche hat angenommen und schließt ab; sie antwortet selbst.
    Angenommen { ziel: Ziel },
    /// Freigegeben: Die App endet, nichts hält mehr an.
    Frei,
}

/// Was auf eine Bitte ums Beenden folgt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Schritt {
    /// Nichts aufhalten: Die Oberfläche hat schon freigegeben.
    Durchlassen,
    /// Aufhalten und die Oberfläche fragen; ohne Annahme in der Frist endet die Runde mit `frist_um(runde)`.
    Fragen { runde: u64 },
    /// Aufhalten: Die Oberfläche ist gefragt, ihre Frist läuft.
    Abwarten,
}

/// Der Ablauf ohne Tauri, damit er sich ohne laufende App prüfen lässt.
#[derive(Debug)]
pub struct Ablauf {
    phase: Phase,
    runden: u64,
}

impl Default for Ablauf {
    fn default() -> Self {
        Ablauf { phase: Phase::Ruhe, runden: 0 }
    }
}

impl Ablauf {
    /// Jemand will die App beenden. Nach der Annahme fragt eine weitere Bitte erneut, mit neuer Frist.
    pub fn anfrage(&mut self, ziel: Ziel) -> Schritt {
        match self.phase {
            Phase::Frei => Schritt::Durchlassen,
            Phase::Fragt { .. } => Schritt::Abwarten,
            Phase::Angenommen { ziel: erstes } => self.neue_runde(erstes),
            Phase::Ruhe => self.neue_runde(ziel),
        }
    }

    fn neue_runde(&mut self, ziel: Ziel) -> Schritt {
        self.runden += 1;
        self.phase = Phase::Fragt { ziel, runde: self.runden };
        Schritt::Fragen { runde: self.runden }
    }

    /// Die Oberfläche hat die Anfrage angenommen: Ab jetzt antwortet sie selbst, die Frist der Runde entfällt.
    pub fn angenommen(&mut self) {
        if let Phase::Fragt { ziel, .. } = self.phase {
            self.phase = Phase::Angenommen { ziel };
        }
    }

    /// Die Oberfläche hat freigegeben; liefert, wie die App enden soll (None ohne offene Anfrage).
    pub fn bereit(&mut self) -> Option<Ziel> {
        let ziel = match self.phase {
            Phase::Fragt { ziel, .. } | Phase::Angenommen { ziel } => ziel,
            Phase::Ruhe | Phase::Frei => return None,
        };
        self.phase = Phase::Frei;
        Some(ziel)
    }

    /// Die Oberfläche lässt nicht beenden (Entwurf geht nicht, Rückfrage abgebrochen): Die App läuft weiter.
    pub fn abgelehnt(&mut self) {
        self.laufende_bitte_beenden();
    }

    /// Die Oberfläche lädt neu: Die alte antwortet nie mehr, eine laufende Bitte ist vorbei, die App läuft weiter.
    pub fn oberflaeche_neu(&mut self) {
        self.laufende_bitte_beenden();
    }

    fn laufende_bitte_beenden(&mut self) {
        if matches!(self.phase, Phase::Fragt { .. } | Phase::Angenommen { .. }) {
            self.phase = Phase::Ruhe;
        }
    }

    /// Die Frist der Runde `runde` ist um: Hat die Oberfläche bis dahin nicht angenommen, endet die App ohne sie.
    pub fn frist_um(&mut self, runde: u64) -> Option<Ziel> {
        match self.phase {
            Phase::Fragt { ziel, runde: offen } if offen == runde => {
                self.phase = Phase::Frei;
                Some(ziel)
            }
            _ => None,
        }
    }
}

/// Ziel eines `RunEvent::ExitRequested`; None, wenn es sich nicht aufhalten lässt (Neustart, siehe oben).
pub fn ziel_aus_code(code: Option<i32>) -> Option<Ziel> {
    match code {
        Some(tauri::RESTART_EXIT_CODE) => None,
        Some(code) => Some(Ziel::Beenden(code)),
        None => Some(Ziel::Beenden(0)),
    }
}

/// Der Ablauf der App (`manage` in `lib.rs`).
#[derive(Default)]
pub struct Wache(Mutex<Ablauf>);

impl Wache {
    fn mit<T>(&self, f: impl FnOnce(&mut Ablauf) -> T) -> T {
        f(&mut self.0.lock().unwrap_or_else(|v| v.into_inner()))
    }
}

/// Die Wirkung nach außen; in der App die `AppHandle`, in den Tests eine Attrappe.
pub trait Anschluss {
    fn wache(&self) -> &Wache;
    /// Sendet `EREIGNIS_BEENDEN` an die Oberfläche und ruft nach `FRIST` `frist_abgelaufen(runde)`.
    fn fragen(&self, runde: u64);
    fn enden(&self, ziel: Ziel);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Anfrage {
    frist_ms: u64,
}

impl<R: Runtime> Anschluss for AppHandle<R> {
    fn wache(&self) -> &Wache {
        self.state::<Wache>().inner()
    }

    fn fragen(&self, runde: u64) {
        let _ = self.emit(EREIGNIS_BEENDEN, Anfrage { frist_ms: FRIST.as_millis() as u64 });
        let app = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(FRIST);
            frist_abgelaufen(&app, runde);
        });
    }

    fn enden(&self, ziel: Ziel) {
        match ziel {
            Ziel::Beenden(code) => self.exit(code),
            Ziel::Neustart => self.request_restart(),
        }
    }
}

/// Eine Bitte ums Beenden aus einem Ereignis der App: ruft `aufhalten`, solange die Oberfläche nicht freigegeben hat.
fn bitte(a: &impl Anschluss, ziel: Ziel, aufhalten: impl FnOnce()) {
    match a.wache().mit(|ablauf| ablauf.anfrage(ziel)) {
        Schritt::Durchlassen => {}
        Schritt::Abwarten => aufhalten(),
        Schritt::Fragen { runde } => {
            aufhalten();
            a.fragen(runde);
        }
    }
}

/// Schließen eines Fensters (Knopf, Cmd+W): Das Hauptfenster zu beendet die App, darum erst die Oberfläche.
pub fn fenster_schliessen(a: &impl Anschluss, hauptfenster: bool, aufhalten: impl FnOnce()) {
    if hauptfenster {
        bitte(a, Ziel::Beenden(0), aufhalten);
    }
}

/// `RunEvent::ExitRequested` (etwa das letzte Fenster zu); ein Neustart lässt sich hier nicht aufhalten.
pub fn exit_erbeten(a: &impl Anschluss, code: Option<i32>, aufhalten: impl FnOnce()) {
    if let Some(ziel) = ziel_aus_code(code) {
        bitte(a, ziel, aufhalten);
    }
}

/// Ein Menüpunkt wurde gewählt; "Beenden" bittet ums Beenden, auch wenn die Oberfläche hängt.
pub fn menue(a: &impl Anschluss, kennung: &str) {
    if kennung == MENUEPUNKT_BEENDEN {
        erbitten(a, Ziel::Beenden(0));
    }
}

/// Eine Bitte ums Beenden aus einem Befehl (Neustart) oder dem Menü: fragt die Oberfläche oder endet gleich, wenn sie
/// schon freigegeben hat.
pub fn erbitten(a: &impl Anschluss, ziel: Ziel) {
    let mut aufgehalten = false;
    bitte(a, ziel, || aufgehalten = true);
    if !aufgehalten {
        a.enden(ziel);
    }
}

/// Die Oberfläche beginnt zu laden (Neuladen, Absturz des Webinhalts).
pub fn oberflaeche_laedt(a: &impl Anschluss) {
    a.wache().mit(Ablauf::oberflaeche_neu);
}

/// Die Frist der Runde `runde` ist um.
pub fn frist_abgelaufen(a: &impl Anschluss, runde: u64) {
    if let Some(ziel) = a.wache().mit(|ablauf| ablauf.frist_um(runde)) {
        a.enden(ziel);
    }
}

/// Antwort der Oberfläche: angenommen.
pub fn angenommen(a: &impl Anschluss) {
    a.wache().mit(Ablauf::angenommen);
}

/// Antwort der Oberfläche: freigegeben und gesichert, die App endet.
pub fn bereit(a: &impl Anschluss) {
    if let Some(ziel) = a.wache().mit(Ablauf::bereit) {
        a.enden(ziel);
    }
}

/// Antwort der Oberfläche: nicht beenden.
pub fn abgelehnt(a: &impl Anschluss) {
    a.wache().mit(Ablauf::abgelehnt);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn fragt_einmal_und_endet_erst_nach_bereit() {
        let mut a = Ablauf::default();
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Fragen { runde: 1 });
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Abwarten);
        a.angenommen();
        assert_eq!(a.bereit(), Some(Ziel::Beenden(0)));
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Durchlassen);
    }

    #[test]
    fn ohne_annahme_endet_die_frist_die_runde() {
        let mut a = Ablauf::default();
        assert_eq!(a.anfrage(Ziel::Neustart), Schritt::Fragen { runde: 1 });
        assert_eq!(a.frist_um(1), Some(Ziel::Neustart));
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Durchlassen);
    }

    #[test]
    fn nach_der_annahme_wartet_die_frist_nicht_mehr() {
        let mut a = Ablauf::default();
        let Schritt::Fragen { runde } = a.anfrage(Ziel::Beenden(0)) else { panic!("fragt nicht") };
        a.angenommen();
        assert_eq!(a.frist_um(runde), None);
        assert_eq!(a.bereit(), Some(Ziel::Beenden(0)));
    }

    #[test]
    fn abgelehnt_laeuft_weiter_und_eine_alte_frist_beendet_nichts() {
        let mut a = Ablauf::default();
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Fragen { runde: 1 });
        a.abgelehnt();
        assert_eq!(a.frist_um(1), None);
        assert_eq!(a.bereit(), None);
        // Die nächste Bitte fragt neu, mit eigener Frist; die alte Runde gilt nicht für sie.
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Fragen { runde: 2 });
        assert_eq!(a.frist_um(1), None);
        assert_eq!(a.frist_um(2), Some(Ziel::Beenden(0)));
    }

    /// Gegenprüfung Probe 8: Nach der Annahme hing die App für immer, wenn die Oberfläche nicht mehr antwortete.
    #[test]
    fn nach_der_annahme_fragt_eine_weitere_bitte_neu_und_endet_ohne_antwort_nach_der_frist() {
        let mut a = Ablauf::default();
        let Schritt::Fragen { runde: erste } = a.anfrage(Ziel::Beenden(0)) else { panic!("fragt nicht") };
        a.angenommen();
        let Schritt::Fragen { runde: zweite } = a.anfrage(Ziel::Beenden(0)) else { panic!("fragt nicht neu") };
        assert_ne!(erste, zweite);
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Abwarten);
        assert_eq!(a.frist_um(erste), None);
        assert_eq!(a.frist_um(zweite), Some(Ziel::Beenden(0)));
    }

    #[test]
    fn lebt_die_oberflaeche_nimmt_sie_wieder_an_und_die_frist_beendet_nichts() {
        let mut a = Ablauf::default();
        a.anfrage(Ziel::Beenden(0));
        a.angenommen();
        let Schritt::Fragen { runde } = a.anfrage(Ziel::Beenden(0)) else { panic!("fragt nicht neu") };
        a.angenommen();
        assert_eq!(a.frist_um(runde), None);
        assert_eq!(a.bereit(), Some(Ziel::Beenden(0)));
    }

    #[test]
    fn laedt_die_oberflaeche_neu_ist_die_bitte_vorbei() {
        let mut a = Ablauf::default();
        let Schritt::Fragen { runde } = a.anfrage(Ziel::Beenden(0)) else { panic!("fragt nicht") };
        a.angenommen();
        a.oberflaeche_neu();
        assert_eq!(a.bereit(), None);
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Fragen { runde: runde + 1 });
        // Auch vor der Annahme: Die alte Frist beendet nichts mehr.
        a.oberflaeche_neu();
        assert_eq!(a.frist_um(runde + 1), None);
        // Nach der Freigabe ändert ein Neuladen nichts mehr.
        a.anfrage(Ziel::Beenden(0));
        a.bereit();
        a.oberflaeche_neu();
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Durchlassen);
    }

    /// Gegenprüfung Probe 9 (bleibt so): Die erste Bitte bestimmt das Ziel, auch über eine neue Runde hinweg.
    #[test]
    fn die_erste_bitte_bestimmt_das_ziel() {
        let mut a = Ablauf::default();
        a.anfrage(Ziel::Neustart);
        assert_eq!(a.anfrage(Ziel::Beenden(0)), Schritt::Abwarten);
        a.angenommen();
        a.anfrage(Ziel::Beenden(0));
        assert_eq!(a.bereit(), Some(Ziel::Neustart));
        let mut b = Ablauf::default();
        b.anfrage(Ziel::Beenden(0));
        assert_eq!(b.anfrage(Ziel::Neustart), Schritt::Abwarten);
        assert_eq!(b.bereit(), Some(Ziel::Beenden(0)));
    }

    #[test]
    fn neustart_laesst_sich_in_exit_requested_nicht_aufhalten() {
        assert_eq!(ziel_aus_code(Some(tauri::RESTART_EXIT_CODE)), None);
        assert_eq!(ziel_aus_code(None), Some(Ziel::Beenden(0)));
        assert_eq!(ziel_aus_code(Some(3)), Some(Ziel::Beenden(3)));
    }

    #[test]
    fn frist_ist_endlich() {
        assert!(FRIST >= Duration::from_secs(1) && FRIST <= Duration::from_secs(30));
    }

    // ---------- Anschluss an die Ereignisse der App ----------

    #[derive(Default)]
    struct Attrappe {
        wache: Wache,
        gefragt: RefCell<Vec<u64>>,
        beendet: RefCell<Vec<Ziel>>,
    }

    impl Anschluss for Attrappe {
        fn wache(&self) -> &Wache {
            &self.wache
        }
        fn fragen(&self, runde: u64) {
            self.gefragt.borrow_mut().push(runde);
        }
        fn enden(&self, ziel: Ziel) {
            self.beendet.borrow_mut().push(ziel);
        }
    }

    /// Wie oft `aufhalten` gerufen wurde.
    fn gezaehlt(f: impl FnOnce(&mut dyn FnMut())) -> u32 {
        let mut n = 0;
        f(&mut || n += 1);
        n
    }

    #[test]
    fn schliessen_des_hauptfensters_haelt_an_und_fragt_bis_zur_freigabe() {
        let a = Attrappe::default();
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, true, h)), 1);
        assert_eq!(*a.gefragt.borrow(), vec![1]);
        // Noch einmal schließen, solange gefragt wird: weiter aufhalten, nicht noch einmal fragen.
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, true, h)), 1);
        assert_eq!(*a.gefragt.borrow(), vec![1]);
        bereit(&a);
        assert_eq!(*a.beendet.borrow(), vec![Ziel::Beenden(0)]);
        // Freigegeben: Das Schließen, das das Beenden auslöst, geht durch.
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, true, h)), 0);
    }

    #[test]
    fn andere_fenster_schliessen_ohne_frage() {
        let a = Attrappe::default();
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, false, h)), 0);
        assert!(a.gefragt.borrow().is_empty());
    }

    #[test]
    fn exit_requested_haelt_an_ausser_beim_neustart() {
        let a = Attrappe::default();
        assert_eq!(gezaehlt(|h| exit_erbeten(&a, None, h)), 1);
        assert_eq!(*a.gefragt.borrow(), vec![1]);
        abgelehnt(&a);
        assert_eq!(gezaehlt(|h| exit_erbeten(&a, Some(tauri::RESTART_EXIT_CODE), h)), 0);
        assert!(a.beendet.borrow().is_empty());
    }

    #[test]
    fn menue_beenden_fragt_auch_ohne_oberflaeche_und_endet_nach_der_frist() {
        let a = Attrappe::default();
        menue(&a, "datei:neu");
        assert!(a.gefragt.borrow().is_empty());
        menue(&a, MENUEPUNKT_BEENDEN);
        assert_eq!(*a.gefragt.borrow(), vec![1]);
        assert!(a.beendet.borrow().is_empty());
        frist_abgelaufen(&a, 1);
        assert_eq!(*a.beendet.borrow(), vec![Ziel::Beenden(0)]);
    }

    #[test]
    fn haengt_die_oberflaeche_nach_der_annahme_endet_das_zweite_cmd_q_nach_der_frist() {
        let a = Attrappe::default();
        menue(&a, MENUEPUNKT_BEENDEN);
        angenommen(&a);
        frist_abgelaufen(&a, 1);
        assert!(a.beendet.borrow().is_empty());
        menue(&a, MENUEPUNKT_BEENDEN);
        assert_eq!(*a.gefragt.borrow(), vec![1, 2]);
        frist_abgelaufen(&a, 2);
        assert_eq!(*a.beendet.borrow(), vec![Ziel::Beenden(0)]);
    }

    #[test]
    fn neuladen_der_oberflaeche_beendet_die_wartephase() {
        let a = Attrappe::default();
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, true, h)), 1);
        angenommen(&a);
        oberflaeche_laedt(&a);
        bereit(&a);
        assert!(a.beendet.borrow().is_empty());
        assert_eq!(gezaehlt(|h| fenster_schliessen(&a, true, h)), 1);
        assert_eq!(*a.gefragt.borrow(), vec![1, 2]);
    }

    #[test]
    fn neustart_ohne_offene_bitte_fragt_nach_der_freigabe_endet_er_gleich() {
        let a = Attrappe::default();
        erbitten(&a, Ziel::Neustart);
        assert_eq!(*a.gefragt.borrow(), vec![1]);
        bereit(&a);
        assert_eq!(*a.beendet.borrow(), vec![Ziel::Neustart]);
        erbitten(&a, Ziel::Neustart);
        assert_eq!(*a.beendet.borrow(), vec![Ziel::Neustart, Ziel::Neustart]);
    }
}
