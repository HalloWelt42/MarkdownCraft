/**
 * Einzeldokumente: Datei öffnen, Hineinziehen auf Startseite und offenes Fenster, neues Dokument ohne Ort,
 * "Speichern unter" und "In Ordner öffnen". Einzige Stelle, an der Dateien von außen zu einem offenen Dokument werden.
 *
 * Schnittstelle für die Hülle der App (`src/oberflaeche/tauri/`):
 * - `dateiOeffnen(bereich)` öffnet einen Bereich als Dokument: einen Einzeldatei-Bereich (`einzeldatei` gesetzt,
 *   `faehigkeiten.ordner` false) mit seiner Datei, einen Ordner mit `optionen.seite` oder seiner ersten Seite.
 * - `uebergabeOeffnen(dateien)` nimmt, was von außen kam: einen fertigen Bereich (wie `dateiOeffnen`) oder `File`-Objekte;
 *   von diesen öffnet die erste `.md`/`.markdown`/`.txt` als Kopie im Speicher des Browsers (mit Hinweis).
 * - `einzeldateiZieleSetzen(ziele)` nennt die Orte für "Speichern unter" der Plattform (jederzeit, die Oberfläche folgt).
 * - `neuesDokument(art, vorlage)` öffnet ein neues Dokument ohne Ort, leer oder mit Text (auch aus der Hilfe). Wo es
 *   den Speicher im Browser bzw. der App gibt, sichert es sich dort ab der ersten Änderung, sonst bleibt es
 *   ein Entwurf, bis "Speichern unter" einen Ort wählt.
 * - `speichern()` ist Mod+S: ein Dokument ohne Ort öffnet "Speichern unter", sonst wird gespeichert.
 * - `speichernUnter(ort, name)` und `speichernInBereich(ziel, name)` legen das offene Dokument an einen neuen Ort;
 *   die Sicherung eines Dokuments ohne Ort kommt danach in den Papierkorb (im Browser bzw. des Systems).
 * - Ein Einzeldatei-Bereich mit `ordnerOeffnen()` (`EinzeldateiOrdner` in `ablage/gemeinsam.ts`) bekommt "In Ordner öffnen".
 * - Der Zustand der Seite auf diesem Gerät (Klappzustand, Breite) zieht bei "Speichern unter" und "In Ordner öffnen"
 *   mit an den neuen Ort.
 */
import { einstellungen } from '../../kern/einstellungen.svelte';
import type { AblageFehler, Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { EntwurfBereich, mitOrdnerZugang, type EinzeldateiZiele } from '../../ablage/gemeinsam';
import { browserDokumente, uebergabeMitGriffen, uebergabeWaehlen } from '../../ablage/browser-ordner';
import { SicherungsBereich } from '../../ablage/sicherung';
import { ohneOrt, ohneOrtVon } from '../../kern/ohne-ort.svelte';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { dateiName, istSeitenDatei, type DokumentArt } from '../../kern/pfade';
import { KERN_TEXTE } from '../../texte/kern';
import { blattSchreiben } from '../../handschrift/format/svg';
import { neuesBlatt } from '../../handschrift/modell';
import { T } from '../../texte/huelle';
import { fehlerStufe, fehlerText, istAbbruch, type Vorgang } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { einzelModus } from '../zustand/modus';
import { ablage } from '../dienste/ablage';
import { offeneSeite } from '../dienste/seitenzustand';
import * as aktion from '../dienste/aktionen';
import { eingabenAbschliessen } from '../dienste/verlassen';
import { aktuellerText } from '../dienste/text';
import { bearbeitenAnsicht } from '../kopf/ansichten';
import { dateinameFuer, namensVorschlag } from './dateiname';
import { speicherZiele } from './ziele.svelte';
import { speicherwahl } from '../dienste/speicherwahl.svelte';
import { erreichbareSpeicher, freierPfad, zentralBereich, zentralZielName, type ZentralZiel } from '../dienste/uebernehmen';

/** Meldet einen Fehler der Ablage verständlich; eine abgebrochene Auswahl ist keiner. */
export function fehlerMelden(fehler: AblageFehler, vorgang: Vorgang): void {
  if (!istAbbruch(fehler)) melden(fehlerText(fehler, vorgang), fehlerStufe(fehler));
}

// ---------- Orte für "Speichern unter" ----------

export function einzeldateiZiele(): EinzeldateiZiele {
  return speicherZiele.aktuell;
}

/**
 * Die App setzt hier ihre eigenen Orte (Speicherdialog des Systems); ohne Aufruf gelten die der Browser-Ablage.
 * Auch nach dem ersten Anzeigen möglich: Startseite und Kopf folgen.
 */
export function einzeldateiZieleSetzen(neu: EinzeldateiZiele): void {
  speicherZiele.aktuell = neu;
}

/** Lässt sich eine Datei als Kopie in den Speicher des Browsers legen (Datei öffnen ohne echte Dateien)? */
export function kopieMoeglich(): boolean {
  return !!speicherZiele.aktuell.imSpeicherAnlegen;
}

// ---------- Öffnen ----------

export interface DateiOeffnenOptionen {
  /** Seite im Bereich (Ordner); ohne Angabe die Einzeldatei bzw. die erste Seite. */
  seite?: RelPfad;
  /** Speicher aus dem Register; ohne Angabe der lokale. */
  speicher?: string;
}

/** Öffnet einen Bereich als Dokument; false, wenn der bisherige Bereich offen bleibt (Nachfrage abgelehnt). */
export function dateiOeffnen(bereich: Arbeitsbereich, optionen: DateiOeffnenOptionen = {}): Promise<boolean> {
  return aktion.bereichOeffnen(bereich, { seite: optionen.seite ?? bereich.einzeldatei, speicher: optionen.speicher });
}

/**
 * "Datei öffnen" der Startseite: Eingaben der offenen Seite abschließen, dann die Auswahl der Ablage (braucht die
 * Nutzergeste des Klicks), dann öffnen.
 */
export async function dateiWaehlen(): Promise<boolean> {
  if (!(await aktion.wechselFreigeben())) return false;
  const r = await ablage.dateiWaehlen();
  if (!r.ok) {
    // Gewählt, aber keine Seite (etwa ein Bild als .svg): Die Ablage lehnt sie vor "Zuletzt geöffnet" ab.
    if (r.fehler.art === 'ungueltiger_name') melden(T.einzel.nurTextdateien, 'fehler');
    else fehlerMelden(r.fehler, 'oeffnen');
    return false;
  }
  // Ablagen ohne eigene Prüfung (App): andere Dateien öffnen nicht als Dokument.
  if (r.wert.einzeldatei && !istSeitenDatei(r.wert.einzeldatei)) {
    r.wert.schliessen();
    melden(T.einzel.nurTextdateien, 'fehler');
    return false;
  }
  return dateiOeffnen(r.wert);
}

/** Was von außen kam: ein fertiger Bereich, oder Dateien, deren erste Seitendatei als Kopie im Browser öffnet. */
export async function uebergabeOeffnen(dateien: File[] | Arbeitsbereich): Promise<boolean> {
  if (!Array.isArray(dateien)) return dateiOeffnen(dateien);
  const datei = dateien.find((d) => istSeitenDatei(d.name));
  if (!datei) {
    melden(T.einzel.nurTextdateien, 'fehler');
    return false;
  }
  const anlegen = speicherZiele.aktuell.imSpeicherAnlegen;
  if (!anlegen) {
    fehlerMelden({ art: 'unbekannt' }, 'oeffnen');
    return false;
  }
  // Erst freigeben, dann anlegen: Bleibt der offene Bereich, entsteht keine Kopie.
  if (!(await aktion.schliessenFreigeben())) return false;
  // Bytes statt Text: so bleiben BOM und Zeilenenden der Datei unverändert.
  const r = await anlegen(datei.name, new Uint8Array(await datei.arrayBuffer()));
  if (!r.ok) {
    fehlerMelden(r.fehler, 'oeffnen');
    return false;
  }
  const offen = await dateiOeffnen(r.wert);
  if (offen) melden(T.einzel.kopieImBrowser(datei.name), 'info');
  return offen;
}

/**
 * Abgelegte Dateien (Startseite, offenes Fenster). Sofort im `drop`-Ereignis aufrufen, die Übergabe ist danach nicht
 * mehr lesbar. Mit Griffen (Chromium) öffnet die echte Datei oder der Ordner, sonst die Datei als Kopie im Browser.
 */
export function ablageAnnehmen(daten: DataTransfer): Promise<boolean> {
  const wahl = uebergabeWaehlen(daten);
  if (!wahl) {
    melden(T.einzel.nurTextdateien, 'fehler');
    return Promise.resolve(false);
  }
  if (ablage.ausUebergabe && uebergabeMitGriffen(daten)) {
    const datei = wahl.datei;
    return ablage.ausUebergabe(daten).then((r) => {
      if (r.ok) return dateiOeffnen(r.wert);
      // Kein Griff (Quelle ohne echte Datei) oder kein Schreibzugriff: die Datei geht noch als Kopie im Browser.
      if (r.fehler.art === 'keine_berechtigung' && datei) return uebergabeOeffnen([datei]);
      fehlerMelden(r.fehler, 'oeffnen');
      return false;
    });
  }
  if (!wahl.datei) {
    melden(T.einzel.ordnerNurKopie, 'info');
    return Promise.resolve(false);
  }
  return uebergabeOeffnen([wahl.datei]);
}

/** Dateien, die mit Dateien gezogen werden (nicht Text oder Links aus der Seite). */
function mitDateien(e: DragEvent): e is DragEvent & { dataTransfer: DataTransfer } {
  return !!e.dataTransfer && e.dataTransfer.types.includes('Files');
}

/**
 * Ablegen auf das offene Fenster: Was der Editor nicht selbst nimmt (er legt Dateien als Anhang ab und meldet das mit
 * `preventDefault`), öffnet als Dokument, statt dass der Browser die Datei anzeigt und MarkdownCraft verlässt.
 */
export function fensterAblageAnmelden(fenster: Window = window): () => void {
  const ueber = (e: DragEvent) => {
    if (e.defaultPrevented || !mitDateien(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const ab = (e: DragEvent) => {
    if (e.defaultPrevented || !mitDateien(e)) return;
    e.preventDefault();
    void ablageAnnehmen(e.dataTransfer);
  };
  fenster.addEventListener('dragover', ueber);
  fenster.addEventListener('drop', ab);
  return () => {
    fenster.removeEventListener('dragover', ueber);
    fenster.removeEventListener('drop', ab);
  };
}

/**
 * Dateien, die auf den schlichten Texteditor fallen, öffnen als Dokument wie auf dem Fenster; sonst fügte der Editor
 * ihren Inhalt in die offene Datei ein. Hört in der Einfangphase, also vor dem Editor, der dann nichts davon sieht.
 */
export function dateiAblageUmleiten(element: HTMLElement): () => void {
  const ueber = (e: DragEvent) => {
    if (!mitDateien(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };
  const ab = (e: DragEvent) => {
    if (!mitDateien(e)) return;
    e.preventDefault();
    e.stopPropagation();
    void ablageAnnehmen(e.dataTransfer);
  };
  element.addEventListener('dragover', ueber, true);
  element.addEventListener('drop', ab, true);
  return () => {
    element.removeEventListener('dragover', ueber, true);
    element.removeEventListener('drop', ab, true);
  };
}

// ---------- Neues Dokument, Speichern unter, In Ordner öffnen ----------

/** Ausgangsstand eines neuen Dokuments, etwa ein Beispiel der Hilfe ("Ausprobieren"). */
export interface DokumentVorlage {
  titel: string;
  text: string;
}

/**
 * Neues Dokument der gewählten Art, leer oder mit dem Text einer Vorlage; einen Ort bekommt es erst mit
 * "Speichern unter". Bis dahin sichert es sich ab der ersten Änderung im Speicher des Browsers bzw. der App (unter
 * "Im Browser"); ohne diesen Speicher bleibt es ein Entwurf. False, wenn der bisherige Bereich offen bleibt.
 */
export async function neuesDokument(art: DokumentArt, vorlage: DokumentVorlage | undefined = leereVorlage(art)): Promise<boolean> {
  const titel = vorlage?.titel ?? KERN_TEXTE.ohneTitel;
  const anlegen = speicherZiele.aktuell.imSpeicherAnlegen;
  const id = crypto.randomUUID();
  const bereich = anlegen
    ? new SicherungsBereich({
        id, name: dateinameFuer(titel, art, KERN_TEXTE.ohneTitel), anlegen, ort: ablage.orte.includes('app') ? 'app' : 'browser',
        angelegt: () => ohneOrt.merken(id),
      })
    : new EntwurfBereich(`entwurf-${id}`, T.einzel.bereichName);
  if (!(await aktion.bereichOeffnen(bereich, { ohneSeite: true }))) return false;
  const r = await dokumente.neu(titel, art, vorlage?.text, bereich instanceof SicherungsBereich ? bereich.einzeldatei : undefined);
  if (!r.ok) return false;
  sitzung.ansicht = bearbeitenAnsicht(art);
  return true;
}

/**
 * Ausgangsstand eines leeren neuen Dokuments: Text und Markdown beginnen leer, eine Handschrift-Notiz mit
 * einem leeren Blatt und ihrem eigenen Titel, damit Schreibseite und Datei gleich ein gültiges Blatt haben.
 */
function leereVorlage(art: DokumentArt): DokumentVorlage | undefined {
  return art === 'handschrift' ? { titel: T.schreibseite.ohneTitel, text: blattSchreiben(neuesBlatt(einstellungen.papierwahl.neue)) } : undefined;
}

/** Ist das offene Dokument noch ohne Ort (Entwurf oder Sicherung)? */
export function offenOhneOrt(): boolean {
  const doc = dokumente.zustand.aktuell;
  return !!doc && (doc.pfad === undefined || ohneOrtVon(arbeitsbereich.zustand.bereich));
}

export type SpeicherOrt = 'datei' | 'browser';

/** Orte, die "Speichern unter" hier anbieten kann (leer: kein Knopf). */
export function speicherOrte(): SpeicherOrt[] {
  const ziele = speicherZiele.aktuell;
  const orte: SpeicherOrt[] = [];
  if (ziele.neueDateiWaehlen) orte.push('datei');
  if (ziele.imSpeicherAnlegen) orte.push('browser');
  return orte;
}

/** Gibt es einen Ort für "Speichern unter": auf dem Gerät, im Browser oder einen erreichbaren zentralen Speicher? */
export function speichernUnterMoeglich(): boolean {
  return speicherOrte().length > 0 || erreichbareSpeicher(speicherwahl.spalten).length > 0;
}

/**
 * Wird "Speichern unter" angeboten? Für ein einzelnes offenes Dokument (ohne Seitenbaum), wo es einen Ort gibt; dann
 * steht die Taste am Kopf der Datei bzw. im Menü der Schreibseite.
 */
export function speichernUnterAngeboten(): boolean {
  return !!dokumente.zustand.aktuell && einzelModus() && speichernUnterMoeglich();
}

/** Öffnet die Auswahl "Speichern unter" am Kopf der Datei bzw. in der Leiste der Schreibseite. */
export function speichernUnterOeffnen(): void {
  sitzung.darstellungOffen = false;
  sitzung.speichernUnterOffen = true;
}

/**
 * Speichern (Mod+S, Menü): Ein Dokument ohne Ort bekommt erst über "Speichern unter" einen, darum öffnet sich dort
 * dessen Auswahl am Kopf; sonst wird sofort gespeichert. Mit Mod+S bleibt der Fokus, wo er ist: Eine laufende Eingabe
 * (Wert einer Eigenschaft, Strich unter dem Stift, Titel) wird vorher abgeschlossen und mitgespeichert. Geht ein
 * Entwurf so nicht (Name vergeben), bleibt er im Feld, und der Text der Seite wird trotzdem gespeichert.
 */
export async function speichern(): Promise<void> {
  await eingabenAbschliessen();
  if (offenOhneOrt() && speichernUnterMoeglich()) {
    // Die Sicherung ohne Ort speichert ohnehin sofort (hier ohne Tipp-Pause); Mod+S fragt nach dem Ort.
    if (dokumente.zustand.aktuell?.pfad !== undefined) await dokumente.sichernWennAutomatisch();
    speichernUnterOeffnen();
    return;
  }
  await aktion.jetztSpeichern();
}

/** Vorschlag für den Dateinamen: der bisherige, sonst aus der ersten Zeile des Texts. */
export function dateinameVorschlag(): string {
  const doc = dokumente.zustand.aktuell;
  if (!doc) return '';
  if (doc.pfad && !offenOhneOrt()) return dateiName(doc.pfad);
  // Handschrift hat keinen lesbaren Text (das Blatt ist SVG): der Titel der Notiz.
  if (doc.art === 'handschrift') return dateinameFuer(doc.titel, doc.art, T.schreibseite.ohneTitel);
  return namensVorschlag(aktuellerText(), doc.art, KERN_TEXTE.ohneTitel);
}

/**
 * Legt das offene Dokument an einen neuen Ort und öffnet es dort als Einzeldokument. Eine offene Datei behält ihren
 * gespeicherten Stand, die neue Datei bekommt den aktuellen Text; die Sicherung eines Dokuments ohne Ort kommt danach
 * in den Papierkorb.
 */
export async function speichernUnter(ort: SpeicherOrt, eingabe: string): Promise<boolean> {
  if (!dokumente.zustand.aktuell) return false;
  // Erst freigeben (ohne Dialog, die Nutzergeste bleibt für den Speicherdialog), dann Ziel wählen und schreiben: Was im
  // Seitenkopf in Arbeit ist, gehört zum Text, der an den neuen Ort geht.
  if (!(await aktion.wechselFreigeben())) return false;
  const doc = dokumente.zustand.aktuell;
  if (!doc) return false;
  const name = dateinameFuer(eingabe, doc.art, KERN_TEXTE.ohneTitel);
  const ziele = speicherZiele.aktuell;
  const ziel = ort === 'datei' ? await ziele.neueDateiWaehlen?.(name) : await ziele.imSpeicherAnlegen?.(name, new Uint8Array());
  if (!ziel) return false;
  if (!ziel.ok) {
    fehlerMelden(ziel.fehler, 'speichern');
    return false;
  }
  const pfad = ziel.wert.einzeldatei ?? name;
  return amNeuenOrtWeiter(ziel.wert, pfad, T.einzel.gespeichertAls(dateiName(pfad)));
}

/**
 * "Speichern unter" in einen Bereich von Cloud oder NAS: Datei mit freiem Namen in der Wurzel des
 * Bereichs, danach geht es dort weiter, mit dem Dokument als offener Seite.
 */
export async function speichernInBereich(ziel: ZentralZiel, eingabe: string): Promise<boolean> {
  if (!dokumente.zustand.aktuell) return false;
  if (!(await aktion.wechselFreigeben())) return false;
  const doc = dokumente.zustand.aktuell;
  if (!doc) return false;
  const bereich = await zentralBereich(ziel);
  if (!bereich.ok) {
    fehlerMelden(bereich.fehler, 'speichern');
    return false;
  }
  const pfad = await freierPfad(bereich.wert, '', dateinameFuer(eingabe, doc.art, KERN_TEXTE.ohneTitel));
  const meldung = T.speichern.gespeichertIn(dateiName(pfad), zentralZielName(ziel, speicherwahl.spalten));
  return amNeuenOrtWeiter(bereich.wert, pfad, meldung, ziel.speicher);
}

/** Schreibt den aktuellen Text an den neuen Ort und arbeitet dort weiter; danach erscheint `meldung`. */
async function amNeuenOrtWeiter(bereich: Arbeitsbereich, pfad: RelPfad, meldung: string, speicher?: string): Promise<boolean> {
  const doc = dokumente.zustand.aktuell;
  if (!doc) return false;
  const vorher = arbeitsbereich.zustand.bereich;
  const sicherung = ohneOrtVon(vorher) ? vorher : null;
  // Nur automatisch: ohne automatisches Speichern behält die bisherige Datei ihren gespeicherten Stand. Die Sicherung
  // ohne Ort sichert immer; abgeschlossen, damit ein laufendes erstes Schreiben sie nicht erst nach dem Ablegen anlegt.
  if (doc.pfad !== undefined) await dokumente.sichernWennAutomatisch();
  const r = await dokumente.inBereichSichern(bereich, pfad);
  if (!r.ok) {
    bereich.schliessen();
    fehlerMelden(r.fehler, 'speichern');
    return false;
  }
  // Der Text steht jetzt am neuen Ort; was am alten noch offen war (Entwurf, Konflikt), wird nicht mehr gebraucht.
  if (dokumente.hatUngespeichertes()) dokumente.verwerfen();
  offeneSeite.mitnehmen(bereich.id, pfad);
  const offen = speicher ? await bereichMitSeite(bereich, pfad, speicher) : await dateiOeffnen(bereich);
  if (!offen) return false;
  melden(meldung, 'erfolg');
  if (sicherung) await sicherungAblegen(sicherung);
  return true;
}

function bereichMitSeite(bereich: Arbeitsbereich, pfad: RelPfad, speicher: string): Promise<boolean> {
  return aktion.bereichOeffnen(bereich, { speicher, seite: pfad });
}

/**
 * Die Sicherung eines Dokuments ohne Ort wird nach "Speichern unter" nicht mehr gebraucht: Sie kommt in den Papierkorb
 * im Browser bzw. in der App in den Papierkorb des Systems (von dort zurückholbar) und gilt nicht mehr als ohne Ort.
 * Nie geschrieben, gibt es nichts abzulegen.
 */
async function sicherungAblegen(sicherung: Arbeitsbereich): Promise<void> {
  ohneOrt.vergessen(sicherung.id);
  const angelegt = sicherung instanceof SicherungsBereich ? sicherung.angelegt : sicherung;
  if (!angelegt) return;
  const imBrowser = browserDokumente(ablage);
  if (imBrowser) {
    const r = await imBrowser.inPapierkorb(sicherung.id);
    if (r.ok) melden(T.speichern.sicherungImKorb(T.speichern.korbBrowser), 'info');
    return;
  }
  const wieder = await ablage.wiederOeffnen(sicherung.id);
  if (!wieder.ok) return;
  const r = await wieder.wert.inPapierkorb(wieder.wert.einzeldatei ?? '');
  wieder.wert.schliessen();
  if (!r.ok) return;
  await ablage.vergessen(sicherung.id);
  melden(T.speichern.sicherungImKorb(T.speichern.korbSystem), 'info');
}

/** Bietet der Bereich seinen Ordner an ("In Ordner öffnen")? */
export function ordnerZugaenglich(bereich: Arbeitsbereich | null = arbeitsbereich.zustand.bereich): boolean {
  return einzelModus(bereich) && mitOrdnerZugang(bereich) !== null;
}

/** Öffnet den Ordner der Einzeldatei als Bereich, mit dieser Datei als offener Seite. */
export async function imOrdnerOeffnen(): Promise<boolean> {
  const zugang = mitOrdnerZugang(arbeitsbereich.zustand.bereich);
  if (!zugang) return false;
  // Erst Eingaben abschließen (ohne Dialog), dann die Ordnerwahl, sie braucht die Nutzergeste; gespeichert wird beim
  // Wechsel des Bereichs.
  if (!(await aktion.wechselFreigeben())) return false;
  const r = await zugang.ordnerOeffnen();
  if (!r.ok) {
    if (r.fehler.art === 'nicht_gefunden') melden(T.einzel.ordnerOhneDatei, 'fehler');
    else fehlerMelden(r.fehler, 'oeffnen');
    return false;
  }
  offeneSeite.mitnehmen(r.wert.bereich.id, r.wert.seite);
  return dateiOeffnen(r.wert.bereich, { seite: r.wert.seite });
}
