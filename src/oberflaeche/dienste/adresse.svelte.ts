/**
 * Router der Hülle (Deeplinks, PLAN.md): hält die Adresse des Browsers und den Zustand der App gleich.
 *
 * - Zustand -> Adresse: Ändert sich Bereich, Seite, Sonderansicht oder Einstellungs-Tab, entsteht ein neuer
 *   Eintrag im Verlauf des Browsers; Ansicht und Anker ersetzen den aktuellen.
 * - Adresse -> Zustand: beim Start (Neuladen, Lesezeichen) und bei Zurück/Vor des Browsers.
 * Während eine Adresse angewandt wird, schreibt der Router nichts (keine Zwischenstände im Verlauf).
 * Einstellungen und Hilfe liegen über dem Bereich: Schließen kehrt zur Adresse davor zurück. Die Hilfe kann auch über
 * den Einstellungen liegen: Dann gilt ihre Adresse, und Schließen kehrt zu den Einstellungen zurück.
 * Lehnt die offene Seite Zurück oder Vor ab (ungültiger Entwurf im Seitenkopf, Rückfrage abgebrochen), springt
 * der Verlauf zu der Stelle zurück, deren Adresse zuletzt galt (`angewandt`): Er sieht danach aus wie vorher, auch wenn
 * während der Rückfrage noch einmal Zurück kam.
 */
import { untrack } from 'svelte';
import type { Ablage, RelPfad, ZuletztEintrag } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ereignisse, type Umzug } from '../../kern/ereignisse';
import { T } from '../../texte/huelle';
import { adresseBilden, adresseLesen, adressKern, mitBasis, ohneBasis, ortAusZustand, seiteInAdresse, seitenKandidaten, type Ort } from '../logik/adresse';
import { fehlerText, istAbbruch } from '../logik/fehler';
import { pfadNachUmzuegen } from '../logik/pfade';
import { Verlauf } from '../logik/verlauf';
import { dialoge, dialogOeffnen, dialogSchliessen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { hilfe, hilfeOeffnen, hilfeSchliessen, hilfeUeberDialog } from '../hilfe/zustand.svelte';
import { ablageFinden, ablageVon, LOKAL } from './ablage';
import * as aktion from './aktionen';
import { gezeigteAnsicht } from '../kopf/ansichten';

type BereichsOrt = Extract<Ort, { bereich: string }>;

export interface Wartend {
  ort: BereichsOrt;
  name: string;
}

class AdressZustand {
  /** Die Adresse beim Start wird noch angewandt; bis dahin zeigt die App nichts Falsches. */
  startet = $state(true);
  /** Bereich der Adresse braucht einen Klick (Berechtigung im Browser): Seite "Fortsetzen". */
  wartet = $state.raw<Wartend | null>(null);
  /** Steigt bei jeder Bewegung im Verlauf (für Zurück/Vor-Verfügbarkeit). */
  stand = $state(0);
}

export const adresse = new AdressZustand();

const verlauf = new Verlauf();
/** Zähler statt Schalter: Anwenden kann ineinandergreifen (Fortsetzen ruft Anwenden). */
let still = 0;
/** Umzüge je Bereich, damit alte Adressen im Verlauf ihre Seite wiederfinden. */
const umzuege = new Map<string, Umzug[]>();
/** Adresse vor dem Öffnen der Einstellungen: Schließen geht dorthin zurück, statt einen Eintrag anzuhängen. */
let vorEinstellungen: { adresse: string; stelle: number } | null = null;
/** Adresse vor dem Öffnen der Hilfe: Schließen direkt danach geht zurück, nach Wegen in der Hilfe vorwärts dorthin. */
let vorHilfe: { adresse: string; stelle: number } | null = null;

// ---------- Zustand -> Adresse ----------

function aktuellerOrt(): Ort {
  const dialog = dialoge.offen;
  const bereich = arbeitsbereich.zustand.bereich;
  const dok = dokumente.zustand.aktuell;
  // Eine sehr große Datei in Ausschnitten hat die Adresse ihrer Seite.
  const sonder = sitzung.sonderansicht ?? undefined;
  const gross = sonder?.art === 'grosseDatei' ? sonder : undefined;
  const pfad = gross ? gross.pfad : dok?.pfad;
  return ortAusZustand({
    // Liegt die Hilfe über den Einstellungen, gilt ihre Adresse.
    einstellungen: dialog?.art === 'einstellungen' && !hilfeUeberDialog() ? dialog.tab : undefined,
    hilfe: hilfe.offen ?? undefined,
    speicher: bereich ? (sitzung.speicher ?? LOKAL) : undefined,
    bereich: bereich?.id,
    seite: bereich ? pfad : undefined,
    anker: sitzung.adresseAnker,
    // Bei wörtlichem Text heißt die interne Ansicht 'quelltext' Bearbeiten: kein `?ansicht=quelltext` in der Adresse.
    ansicht: gross ? einstellungen.startModus : gezeigteAnsicht(dok),
    sonder: sonder?.art === 'grosseDatei' ? undefined : sonder,
    wartet: adresse.wartet?.ort,
  });
}

/** Basis der App (`/` oder etwa `/MarkdownCraft/`); die Orte kennen sie nicht, nur dieser Router. */
const BASIS = import.meta.env.BASE_URL;

/** Ort der aktuellen Adresse. */
function hierLesen(): Ort {
  return adresseLesen(ohneBasis(location.pathname, BASIS), location.search, location.hash);
}

/** Adresse eines Ortes (aus `adresseBilden`) unter der Basis, so wie sie im Browser steht. */
function normal(adr: string): string {
  const u = new URL(mitBasis(adr, BASIS), location.origin);
  return u.pathname + u.search + u.hash;
}

function jetzt(): string {
  return location.pathname + location.search + location.hash;
}

function schieben(ziel: string): void {
  history.pushState(verlauf.geschoben(), '', ziel);
  angewandt = verlauf.stelle;
  adresse.stand++;
}

function ersetzenMit(ziel: string): void {
  history.replaceState({ kt: verlauf.stelle }, '', ziel);
}

/** Liegt die gemerkte Adresse direkt vor dem aktuellen Eintrag? Dann geht Schließen dorthin zurück. */
function direktDavor(gemerkt: { adresse: string; stelle: number } | null, ziel: string): boolean {
  return !!gemerkt && gemerkt.adresse === ziel && verlauf.stelle === gemerkt.stelle + 1;
}

/** `ersetzen`: Die Seite bleibt dieselbe, nur ihr Pfad ändert sich (Umbenennen, Verschieben): kein neuer Eintrag. */
function schreiben(ersetzen = false): void {
  if (still > 0 || adresse.startet) return;
  const ort = aktuellerOrt();
  const ziel = normal(adresseBilden(ort, einstellungen.startModus));
  const vorher = jetzt();
  if (ziel === vorher) return;
  const war = hierLesen().art;
  if (ort.art === 'einstellungen') {
    if (war === 'einstellungen') return ersetzenMit(ziel);
    // Die Hilfe über den Einstellungen ist zu: zurück zu deren Eintrag.
    if (war === 'hilfe' && direktDavor(vorHilfe, ziel)) {
      vorHilfe = null;
      history.back();
      return;
    }
    vorEinstellungen = { adresse: vorher, stelle: verlauf.stelle };
    return schieben(ziel);
  }
  if (war === 'einstellungen') {
    // Die Hilfe legt sich über die Einstellungen: ein eigener Eintrag, die Einstellungen bleiben dahinter.
    if (ort.art === 'hilfe' && dialoge.offen?.art === 'einstellungen') {
      vorHilfe = { adresse: vorher, stelle: verlauf.stelle };
      return schieben(ziel);
    }
    const zurueck = vorEinstellungen;
    vorEinstellungen = null;
    if (direktDavor(zurueck, ziel)) {
      history.back();
      return;
    }
    return ersetzenMit(ziel);
  }
  if (ort.art === 'hilfe' && war !== 'hilfe') vorHilfe = { adresse: vorher, stelle: verlauf.stelle };
  if (ort.art !== 'hilfe' && war === 'hilfe') {
    const zurueck = vorHilfe;
    vorHilfe = null;
    if (direktDavor(zurueck, ziel)) {
      history.back();
      return;
    }
    return schieben(ziel);
  }
  if (ersetzen || adressKern(ziel) === adressKern(vorher)) ersetzenMit(ziel);
  else schieben(ziel);
}

/** Nach dem Anwenden: Adresse auf den tatsächlichen Stand bringen (fehlende Seite, gekürzter Pfad), ohne neuen Eintrag. */
function normalisieren(): void {
  if (still > 0) return;
  const ziel = normal(adresseBilden(aktuellerOrt(), einstellungen.startModus));
  if (ziel !== jetzt()) ersetzenMit(ziel);
}

// ---------- Adresse -> Zustand ----------

let kette: Promise<void> = Promise.resolve();
let generation = 0;
/** Stelle im Verlauf, deren Adresse die App zuletzt zeigte (neuer Eintrag oder erfolgreich angewandt). */
let angewandt = 0;
/** Stelle, zu der ein Rücksprung nach einer Ablehnung unterwegs ist: Sein `popstate` wendet nichts an. */
let ruecksprungZiel: number | null = null;

/**
 * Wie ein Weg zu einer Adresse ausging: Die App ist ihr gefolgt, soweit es ging (auch mit Meldung, etwa bei einer
 * fehlenden Seite), oder die offene Seite hat abgelehnt und bleibt (Entwurf geht nicht, Rückfrage abgebrochen).
 */
type Ausgang = 'gefolgt' | 'abgelehnt';

/**
 * Wendet Adressen nacheinander an; kommt während des Anwendens eine neue, zählt nur die neueste. `stelle` ist die
 * Stelle im Verlauf, deren Adresse angewandt wird. Lehnt die offene Seite ab, verfällt auch, was während ihrer
 * Rückfrage noch an Zurück oder Vor kam (sonst käme die Rückfrage ein zweites Mal), und der Verlauf springt zur Stelle
 * zurück, die zuletzt galt, statt einen Eintrag zu überschreiben (sonst wäre der Schritt verloren).
 */
function anwenden(ort: Ort, stelle?: number): Promise<void> {
  const g = ++generation;
  kette = kette.then(async () => {
    if (g !== generation) return;
    still++;
    let ausgang: Ausgang;
    try {
      ausgang = await ortAnwenden(ort);
    } catch {
      // Wirft unterwegs etwas, darf die Kette nicht reißen (sonst wären Zurück und Vor bis zum Neuladen tot): Es gilt
      // wie abgelehnt, der Verlauf springt zurück, und die Meldung sagt es.
      melden(T.adresse.wechselGescheitert, 'fehler');
      ausgang = 'abgelehnt';
    } finally {
      still--;
    }
    if (ausgang === 'abgelehnt') {
      generation++;
      if (angewandt !== verlauf.stelle) zurueckspringen(angewandt);
      return;
    }
    if (stelle !== undefined) angewandt = stelle;
    if (g === generation) normalisieren();
  });
  return kette;
}

function zurueckspringen(ziel: number): void {
  ruecksprungZiel = ziel;
  history.go(ziel - verlauf.stelle);
}

/** Sehr große Datei in Ausschnitten: Sie kennt keine Ansichten. */
function grosseDateiOffen(): boolean {
  return sitzung.sonderansicht?.art === 'grosseDatei';
}

async function ortAnwenden(ort: Ort): Promise<Ausgang> {
  if (ort.art === 'einstellungen') {
    // Die Adresse nennt die Einstellungen: Eine Hilfe über ihnen tritt zurück.
    if (hilfeUeberDialog()) hilfeSchliessen();
    if (dialoge.offen?.art !== 'einstellungen' || dialoge.offen.tab !== ort.tab) dialogOeffnen({ art: 'einstellungen', tab: ort.tab });
    return 'gefolgt';
  }
  if (ort.art === 'hilfe') {
    // Einstellungen über der Hilfe gehen zu; unter einer Hilfe, die sich über sie gelegt hat, bleiben sie.
    if (dialoge.offen?.art === 'einstellungen' && hilfe.offen && !hilfeUeberDialog()) dialogSchliessen();
    if (hilfe.offen?.datei !== ort.datei || hilfe.offen?.anker !== ort.anker) hilfeOeffnen(ort.datei, ort.anker);
    return 'gefolgt';
  }
  if (dialoge.offen?.art === 'einstellungen') dialogSchliessen();
  hilfeSchliessen();
  if (ort.art === 'start') return zurStart();
  const bereich = await bereichSicherstellen(ort);
  if (bereich !== 'offen') return bereich;
  if (ort.art === 'begriffe') return ausgang(await aktion.begriffeOeffnen());
  if (ort.art === 'handschrift') return ausgang(await aktion.handschriftOeffnen(ort.pfad));
  if (ort.art === 'scan') return ausgang(await aktion.scanmappeOeffnen(ort.pfad));
  if (ort.art === 'malerei') return ausgang(await aktion.malereiOeffnen(ort.pfad));
  if (ort.art === 'tonnotizen') return ausgang(await aktion.tonnotizenOeffnen({ id: ort.id }));
  if (ort.art === 'uebersicht') return ausgang(await aktion.uebersichtOeffnen(ort.mappe));
  sitzung.sonderansicht = null;
  if (!ort.seite) return 'gefolgt';
  const pfad = seiteFinden(ort.seite) ?? seiteFinden(ort.seite, await arbeitsbereich.gemerkteUmzuege());
  if (!pfad) {
    melden(T.adresse.seiteFehlt(ort.seite), 'fehler');
    return 'gefolgt';
  }
  const gewechselt = dokumente.zustand.aktuell?.pfad !== pfad;
  if (!(await aktion.seiteOeffnen(pfad, ort.anker))) return 'abgelehnt';
  if (grosseDateiOffen()) return 'gefolgt';
  if (!ort.ansicht || ort.ansicht === gezeigteAnsicht(dokumente.zustand.aktuell)) return 'gefolgt';
  // Nur wenn die Seite schon offen war, heißt eine abgelehnte Ansicht: Die App bleibt, wo sie war. Nach einem Wechsel
  // der Seite, oder wenn die Ansicht hier nicht geht (etwa nur Quelltext), ist die App gefolgt; die Adresse nennt dann
  // die tatsächliche Ansicht.
  const ansicht = await aktion.ansichtWaehlen(ort.ansicht);
  return ansicht === 'abgelehnt' && !gewechselt ? 'abgelehnt' : 'gefolgt';
}

/** Ausgang einer Handlung, die liefert, ob sie stattfand. */
function ausgang(erfolgt: boolean): Ausgang {
  return erfolgt ? 'gefolgt' : 'abgelehnt';
}

async function zurStart(): Promise<Ausgang> {
  adresse.wartet = null;
  if (!arbeitsbereich.zustand.bereich) return 'gefolgt';
  return ausgang(await aktion.bereichSchliessen());
}

async function eintragVon(ablage: Ablage, id: string): Promise<ZuletztEintrag | { id: string; name: string } | undefined> {
  try {
    return (await ablage.zuletzt()).find((e) => e.id === id) ?? (await ablage.speicherbereiche()).find((b) => b.id === id);
  } catch {
    return undefined;
  }
}

/**
 * Öffnet den Bereich der Adresse, wenn er nicht schon offen ist: 'offen', wenn er offen ist; 'gefolgt', wenn er (noch)
 * nicht aufgeht (Fehler gemeldet, Seite "Fortsetzen"); 'abgelehnt', wenn der offene Bereich nicht schließen will.
 */
async function bereichSicherstellen(ort: BereichsOrt): Promise<Ausgang | 'offen'> {
  const offen = arbeitsbereich.zustand.bereich;
  if (offen && offen.id === ort.bereich && (sitzung.speicher ?? LOKAL) === ort.speicher) {
    adresse.wartet = null;
    return 'offen';
  }
  const ablage = await ablageFinden(ort.speicher);
  if (!ablage) {
    melden(T.adresse.speicherFehlt, 'fehler');
    return zurStart();
  }
  const eintrag = await eintragVon(ablage, ort.bereich);
  const recht = ablage.berechtigung ? await ablage.berechtigung(ort.bereich) : 'erteilt';
  if (recht === 'nachfragen') return warten(ort, eintrag?.name);
  // 'fehlt' heißt nur: kein gemerkter Ordner. Ein Bereich, den die Ablage kennt (Speicher im Browser), geht trotzdem auf.
  if (recht === 'verweigert' || (recht === 'fehlt' && !eintrag)) {
    melden(recht === 'verweigert' ? T.adresse.zugriffVerweigert : T.adresse.bereichFehlt, 'fehler');
    return zurStart();
  }
  // Erst Eingaben der offenen Seite abschließen, dann den Bereich holen; nach Ungespeichertem fragt das Öffnen.
  if (!(await aktion.wechselFreigeben())) return 'abgelehnt';
  const erg = await ablage.wiederOeffnen(ort.bereich);
  if (!erg.ok) {
    if (erg.fehler.art === 'keine_berechtigung') return warten(ort, eintrag?.name);
    if (!istAbbruch(erg.fehler)) melden(fehlerText(erg.fehler, 'oeffnen'), 'fehler');
    return zurStart();
  }
  adresse.wartet = null;
  const gemerkt = eintrag && 'seite' in eintrag ? eintrag.seite : undefined;
  const auf = await aktion.bereichOeffnen(erg.wert, { speicher: ort.speicher, seite: gemerkt, ohneSeite: ort.art === 'seite' && !!ort.seite });
  return auf ? 'offen' : 'abgelehnt';
}

async function warten(ort: BereichsOrt, name: string | undefined): Promise<Ausgang> {
  if (arbeitsbereich.zustand.bereich && !(await aktion.bereichSchliessen())) return 'abgelehnt';
  adresse.wartet = { ort, name: name ?? T.adresse.ohneName };
  return 'gefolgt';
}

/**
 * Datei zum Seitenpfad einer Adresse: wie sie heißt, sonst nach den Umzügen dieser Sitzung. Mit `gemerkt` nach den
 * Umzügen aus `.klartext/umzuege.json`, so führen alte Adressen auch nach einem Neustart weiter.
 */
function seiteFinden(adressPfad: string, gemerkt?: readonly Umzug[]): RelPfad | undefined {
  const bereich = arbeitsbereich.zustand.bereich;
  const liste = gemerkt ?? (bereich ? (umzuege.get(bereich.id) ?? []) : []);
  const kandidaten = seitenKandidaten(adressPfad);
  for (const pfad of [...kandidaten, ...kandidaten.map((k) => pfadNachUmzuegen(k, liste))]) {
    const k = arbeitsbereich.knoten(pfad);
    if (k && aktion.oeffnetAlsDokument(k)) return aktion.seitenPfadVon(k);
  }
  return undefined;
}

// ---------- Öffentliche Handlungen ----------

/** "Fortsetzen" auf der wartenden Seite: muss aus dem Klick kommen (Berechtigung im Browser). */
export async function fortsetzen(): Promise<void> {
  const w = adresse.wartet;
  const ablage = w ? ablageVon(w.ort.speicher) : undefined;
  if (!w || !ablage) return;
  const erg = await ablage.wiederOeffnen(w.ort.bereich);
  if (!erg.ok) {
    if (!istAbbruch(erg.fehler)) melden(fehlerText(erg.fehler, 'oeffnen'), 'fehler');
    return;
  }
  still++;
  try {
    adresse.wartet = null;
    if (await aktion.bereichOeffnen(erg.wert, { speicher: w.ort.speicher, ohneSeite: w.ort.art === 'seite' && !!w.ort.seite })) {
      await ortAnwenden(w.ort);
    }
  } finally {
    still--;
  }
  normalisieren();
}

/**
 * Führt eine Handlung mit mehreren Zwischenständen aus (Bereich öffnen, dann Seite) und schreibt erst den
 * Endstand in die Adresse: ein Eintrag im Verlauf statt mehrerer.
 */
export async function gebuendelt<W>(handlung: () => Promise<W>, ersetzen = false): Promise<W> {
  still++;
  try {
    return await handlung();
  } finally {
    still--;
    schreiben(ersetzen);
  }
}

/** Wie `gebuendelt`, aber der Endstand ersetzt den aktuellen Eintrag (dieselbe Seite unter neuem Pfad). */
export function ersetzend<W>(handlung: () => Promise<W>): Promise<W> {
  return gebuendelt(handlung, true);
}

/** Wartende Adresse aufgeben und zur Startseite. */
export function wartenAufgeben(): void {
  adresse.wartet = null;
}

export const kannZurueck = (): boolean => {
  void adresse.stand;
  return verlauf.kannZurueck;
};

export const kannVor = (): boolean => {
  void adresse.stand;
  return verlauf.kannVor;
};

export function zurueck(): void {
  if (verlauf.kannZurueck) history.back();
}

export function vor(): void {
  if (verlauf.kannVor) history.forward();
}

/** Vollständige Adresse einer Seite des offenen Bereichs (zum Teilen und als Lesezeichen). */
export function seitenAdresse(pfad: RelPfad, anker?: string): string {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return location.href;
  const ort: Ort = {
    art: 'seite', speicher: sitzung.speicher ?? LOKAL, bereich: bereich.id, seite: seiteInAdresse(pfad), ...(anker ? { anker } : {}),
  };
  return new URL(mitBasis(adresseBilden(ort), BASIS), location.origin).href;
}

/** Adresse des Bereichs Handschrift oder eines Stapels darin (`~handschrift/<Stapel>`). */
/** Adresse der Übersicht oder einer Mappe darin, für Links, die auch in einem neuen Tab öffnen. */
export function uebersichtAdresse(mappe?: string): string {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return location.href;
  const ort: Ort = { art: 'uebersicht', speicher: sitzung.speicher ?? LOKAL, bereich: bereich.id, ...(mappe ? { mappe } : {}) };
  return new URL(mitBasis(adresseBilden(ort), BASIS), location.origin).href;
}

export function handschriftAdresse(pfad?: string): string {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return location.href;
  const ort: Ort = { art: 'handschrift', speicher: sitzung.speicher ?? LOKAL, bereich: bereich.id, ...(pfad ? { pfad } : {}) };
  return new URL(mitBasis(adresseBilden(ort), BASIS), location.origin).href;
}

function beiZurueckVor(e: PopStateEvent): void {
  verlauf.gesprungen(e.state);
  adresse.stand++;
  const ruecksprung = ruecksprungZiel;
  ruecksprungZiel = null;
  if (ruecksprung !== null && ruecksprung === verlauf.stelle) return;
  void anwenden(hierLesen(), verlauf.stelle);
}

/** Startet den Router (einmal in der Wurzel der Hülle); liefert die Abmeldung. */
export function adresseStarten(): () => void {
  history.replaceState(verlauf.beginnen(history.state), '', location.href);
  angewandt = verlauf.stelle;
  window.addEventListener('popstate', beiZurueckVor);
  const umzugAb = ereignisse.an('verschoben', (d) => {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return;
    umzuege.set(bereich.id, [...(umzuege.get(bereich.id) ?? []), ...d.umzuege]);
  });
  const effektAb = $effect.root(() => {
    $effect(() => {
      aktuellerOrt();
      void einstellungen.startModus;
      untrack(schreiben);
    });
  });
  void anwenden(hierLesen()).finally(() => {
    adresse.startet = false;
    normalisieren();
  });
  return () => {
    window.removeEventListener('popstate', beiZurueckVor);
    umzugAb();
    effektAb();
  };
}
