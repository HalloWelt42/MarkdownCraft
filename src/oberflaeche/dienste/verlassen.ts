/**
 * Vor dem Verlassen des offenen Dokuments: Seite wechseln, Bereich schließen, Begriffe oder Handschrift,
 * neues Dokument, Seite in den Papierkorb. Ist automatisches Speichern hier aus und gibt es ungespeicherte Änderungen,
 * fragt ein Dialog im Stil der App: Speichern, Nicht speichern oder Abbrechen. Beim Schließen des Tabs erlaubt der
 * Browser nur seinen eigenen Hinweis (`beforeunload` im Dokument-Kern) und wartet auf nichts; offene Eingaben merkt
 * sich dann der Tab (`entwuerfe.ts`). Beenden und Schließen der Desktop-App gehen wie das Schließen des Bereichs durch
 * diese Pforte (`beendenFreigeben`).
 *
 * Mit automatischem Speichern, bei Fehlern und Konflikten gelten die bisherigen Wege (der Kern speichert selbst,
 * Fehler und Konflikt fragen eigens nach); ein Entwurf ohne Ort fragt beim Schließen nach seinem Ort.
 *
 * Jede Handlung, die die offene Seite wechselt, verlässt, löscht oder schließt, geht durch `freigeben`:
 * erst laufende Eingaben abschließen, dann Ziele bestimmen.
 *
 * Offene Eingaben sind eine Liste von Teilnehmern: Wer eine Eingabe hält, die vor dem Verlassen in die Seite muss,
 * meldet sich mit `vorVerlassenAnmelden` an (Seitenkopf, Schreibseite; ebenso Eingaben im Editor wie Formelfeld,
 * Formel-Werkstatt, Quelltext von Diagramm und SVG oder Rohblock). `freigeben` schließt sie im Schritt
 * `offeneEingabenAbschliessen` ab, vor allem anderen; niemand wird dort fest aufgerufen.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ereignisse, type Umzug } from '../../kern/ereignisse';
import { abwarten } from '../../kern/frist';
import { dateiName } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import { pfadNachUmzuegen } from '../logik/pfade';
import { rueckfrageBisErledigt, ungesichertFragen } from '../zustand/dialoge.svelte';
import { ueberlagerteLeisteSchliessen } from '../zustand/flaechen';
import { melden, type MeldungsAktion } from '../zustand/meldungen.svelte';
import { einzelModus } from '../zustand/modus';
import { speicherRegister } from './ablage';
import { entwuerfeMerken } from './entwuerfe';
import { bereichsOrtName } from './speicherorte';

/** Ort der offenen Datei für die Folgenvorschau: Speicherort, Bereich (außer bei einer Einzeldatei) und Pfad. */
export function offenerOrt(): string {
  const doc = dokumente.zustand.aktuell;
  const bereich = arbeitsbereich.zustand.bereich;
  if (!doc?.pfad || !bereich) return doc?.titel ?? '';
  const teile = [bereichsOrtName(bereich, speicherRegister.liste()), einzelModus(bereich) ? undefined : bereich.name, doc.pfad];
  return teile.filter(Boolean).join(' / ');
}

/**
 * Anlass, zu dem offene Eingaben abschließen: Wechsel (andere Seite, Bereich, Begriffe oder Handschrift, Schließen),
 * Wechsel der Ansicht (Bearbeiten, Lesen, Quelltext, Fokus), Löschen der offenen Seite (verwerfen statt übernehmen)
 * oder Speichern mit Mod+S (die Seite bleibt offen).
 */
export type Anlass = 'wechseln' | 'ansicht' | 'loeschen' | 'speichern';

/**
 * Eine laufende Eingabe, die vor dem Verlassen der Seite abgeschlossen wird, damit nichts still verloren geht
 * (Seitenkopf: Titel, Schlagwort, Werte und neue Eigenschaft der Karte,; Schreibseite: der Strich unter dem
 * Stift).
 */
export interface Eingabe {
  /**
   * Anlässe, zu denen die Eingabe abschließt; ohne Angabe alle. Ein Formelfeld etwa bleibt bei Mod+S offen und schließt
   * erst beim Verlassen.
   */
  anlaesse?: readonly Anlass[];
  /**
   * Übernimmt den Entwurf; ein Versprechen, solange die Übernahme läuft (Umbenennen im Titel). `false` heißt: Er geht
   * so nicht (Name vergeben, ungültiger Wert, Folgenvorschau abgebrochen). Er bleibt stehen, und die Eingabe hat
   * gesagt, warum.
   */
  abschliessen(): void | boolean | Promise<void | boolean>;
  /**
   * Verwirft den Entwurf, statt ihn zu übernehmen (die Seite geht in den Papierkorb); ein Versprechen, solange eine
   * schon begonnene Übernahme noch läuft. Ohne `verwerfen` wird die Eingabe auch dann abgeschlossen.
   */
  verwerfen?(): void | Promise<void>;
  /** Holt den Fokus zum Entwurf, wenn ein Wechsel an ihm scheitert. */
  fokussieren?(): void;
}

const eingaben = new Set<Eingabe>();

/**
 * Knopf "Verwerfen" in der Meldung zu einem Entwurf, der so nicht geht (Titel, Wert einer Eigenschaft): Er holt den
 * gespeicherten Stand zurück und lässt den Wechsel wieder zu. Telefon und Tablet haben dafür kein Esc.
 */
export function verwerfenKnopf(eingabe: { verwerfen(): void }): MeldungsAktion {
  return { titel: T.seite.entwurfVerwerfen, ausfuehren: () => eingabe.verwerfen() };
}

/** Meldet eine laufende Eingabe an; liefert die Abmeldung. */
export function vorVerlassenAnmelden(eingabe: Eingabe): () => void {
  eingaben.add(eingabe);
  return () => eingaben.delete(eingabe);
}

/**
 * Verlässt der Fokus ein Feld nur für einen Dialog (Folgenvorschau, Rückfrage zum Papierkorb), ist das kein Verlassen:
 * Der Dialog gibt den Fokus danach zurück, und bis dahin bleibt der Entwurf, wie er ist.
 */
export function fokusGehtInDialog(e: FocusEvent): boolean {
  const ziel = e.relatedTarget;
  return ziel instanceof Element && !!ziel.closest('[role="dialog"]');
}

/**
 * Der Schritt "offene Eingaben abschließen" (beim Löschen: verwerfen, wo es geht): die angemeldeten Teilnehmer, einer
 * nach dem anderen, damit nie zwei Rückfragen zugleich offen sind (Folgenvorschau zum Titel, Rückfrage einer
 * Werkstatt). Lehnt einer ab (Abbrechen in seiner Rückfrage, ungültige Eingabe), endet die Runde sofort: Spätere
 * übernehmen nichts, was vorher übernommen ist, bleibt. Liefert den, der abgelehnt hat, sonst null.
 *
 * Danach merkt sie gleich, was noch offen ist: Übernommenes und Verworfenes gilt nicht mehr als Entwurf, auch
 * wenn keine Eingabe mehr folgt (ein Befehl im Menü der App).
 */
async function offeneEingabenAbschliessen(anlass: Anlass): Promise<Eingabe | null> {
  try {
    for (const eingabe of [...eingaben]) {
      if (eingabe.anlaesse && !eingabe.anlaesse.includes(anlass)) continue;
      if (!(await teilnehmerAbschliessen(eingabe, anlass))) return eingabe;
    }
    return null;
  } finally {
    entwuerfeMerken();
  }
}

/**
 * Ein Teilnehmer schließt ab (beim Löschen verwirft er, wo er kann). Wirft er, gilt das wie eine Ablehnung: Die
 * Handlung unterbleibt mit einer Meldung, und die Pforte bleibt für die nächste Runde benutzbar.
 */
async function teilnehmerAbschliessen(eingabe: Eingabe, anlass: Anlass): Promise<boolean> {
  try {
    const ergebnis = anlass === 'loeschen' && eingabe.verwerfen ? await eingabe.verwerfen() : await eingabe.abschliessen();
    return ergebnis !== false;
  } catch {
    melden(T.seite.eingabeGescheitert, 'fehler');
    return false;
  }
}

/**
 * Schließt laufende Eingaben ab, ohne die Seite zu verlassen (Mod+S, Wechsel des Sync-Dienstes): Was geht, zählt danach
 * zum Ungespeicherten; erfüllt ist das Versprechen, wenn auch die übrigen fertig sind. False, wenn ein Entwurf so nicht
 * geht. Der Fokus bleibt dabei, wo er ist.
 */
export async function eingabenAbschliessen(): Promise<boolean> {
  return (await offeneEingabenAbschliessen('speichern')) === null;
}

/** Was eine Handlung mit der offenen Seite vorhat: wechseln (andere Seite, Bereich schließen), die Ansicht wechseln oder löschen. */
export type Vorhaben = Exclude<Anlass, 'speichern'>;

export interface FreigabeOptionen {
  /** Ungespeichertes klären (Rückfrage ohne automatisches Speichern); nicht beim Wechsel der Ansicht. Vorgabe: ja. */
  nachfragen?: boolean;
  /** Scheitert ein Entwurf, Fokus zu ihm und überlagerte Seitenleiste zu; nicht beim Wechsel des Sync-Dienstes. Vorgabe: ja. */
  zeigen?: boolean;
  /**
   * Wie lange das Speichern nach "Speichern" in der Rückfrage höchstens abgewartet wird (Beenden der Desktop-App,
   *). Ist es dann nicht fertig, kommt die Rückfrage wieder; wird es fertig, solange sie steht, geht sie zu.
   */
  fristMs?: number;
}

/** Freigabe einer Handlung: Ziele, die sie vorher kannte, rechnet `nach` auf den Stand nach dem Abschließen um. */
export interface Freigabe {
  nach(pfad: RelPfad): RelPfad;
}

/** Umzüge ab dem Beginn einer Handlung: `nach` rechnet einen Pfad von damals auf heute um, `ende` hört auf. */
export interface Umzugsverfolgung extends Freigabe {
  ende(): void;
}

/** Verfolgt Umbenennen und Verschieben ab jetzt, auch das eines Entwurfs im Titel. */
export function umzuegeVerfolgen(): Umzugsverfolgung {
  const umzuege: Umzug[] = [];
  const ende = ereignisse.an('verschoben', (d) => void umzuege.push(...d.umzuege));
  return { nach: (pfad) => pfadNachUmzuegen(pfad, umzuege), ende };
}

/**
 * Die eine Pforte für jede Handlung, die die offene Seite wechselt, verlässt, löscht oder schließt: Erst
 * schließt sie laufende Eingaben ab und klärt, was ungespeichert ist; dann bestimmt die Handlung ihre Ziele über die
 * Freigabe, denn ein Entwurf im Titel kann die Seite dabei umbenannt haben. Geht ein Entwurf nicht, kommt der Fokus zu
 * ihm, eine überlagerte Seitenleiste geht zu, damit man ihn sieht, und die Handlung unterbleibt (null).
 *
 * Beim Löschen ist die Reihenfolge umgekehrt: erst alle Rückfragen, dann verwerfen. Wer bei der Frage zum
 * Ungespeicherten abbricht, hat dann nichts verloren; die Rückfrage zum Papierkorb stellt die Handlung vorher selbst.
 * Auch "Nicht speichern" wirkt erst, wenn alle Teilnehmer verworfen haben: Lehnt einer ab oder wirft er, unterbleibt
 * die Handlung, und das Ungespeicherte ist noch da.
 */
export async function freigeben(vorhaben: Vorhaben = 'wechseln', optionen: FreigabeOptionen = {}): Promise<Freigabe | null> {
  const { nachfragen = true, zeigen = true, fristMs } = optionen;
  const loeschen = vorhaben === 'loeschen';
  const verfolgung = umzuegeVerfolgen();
  try {
    if (!loeschen && !(await eingabenBeenden(vorhaben, zeigen))) return null;
    const ungespeichert = nachfragen ? await ungespeichertKlaeren(fristMs) : NICHTS_OFFEN;
    if (!ungespeichert) return null;
    if (loeschen && !(await eingabenBeenden(vorhaben, zeigen))) return null;
    ungespeichert.abschliessen();
    return { nach: verfolgung.nach };
  } finally {
    verfolgung.ende();
  }
}

/** Offene Eingaben zum Anlass beenden; geht ein Entwurf nicht und soll er sich zeigen, Fokus zu ihm. False: abgelehnt. */
async function eingabenBeenden(anlass: Anlass, zeigen: boolean): Promise<boolean> {
  const gescheitert = await offeneEingabenAbschliessen(anlass);
  if (gescheitert && zeigen) {
    ueberlagerteLeisteSchliessen();
    gescheitert.fokussieren?.();
  }
  return !gescheitert;
}

/** Was nach der Klärung des Ungespeicherten noch zu tun ist, sobald die Handlung sicher stattfindet. */
interface Klaerung {
  abschliessen(): void;
}

const NICHTS_OFFEN: Klaerung = { abschliessen: () => undefined };

/**
 * Ist automatisches Speichern aus und gibt es Ungespeichertes, fragt der Dialog: Speichern, Nicht speichern, Abbrechen.
 * Speichern geschieht sofort (scheitert es, unterbleibt die Handlung); "Nicht speichern" verwirft erst über
 * `abschliessen`, wenn die Handlung sicher stattfindet. null: abgebrochen oder nicht gesichert.
 *
 * Mit `fristMs` wartet "Speichern" höchstens so lange. Läuft es dann noch, kommt dieselbe Rückfrage wieder (die
 * Änderungen sind ja noch nicht gespeichert), und sie geht von selbst zu, sobald es fertig ist. "Speichern" wartet dann
 * weiter auf dasselbe Speichern, statt ein zweites zu beginnen.
 */
async function ungespeichertKlaeren(fristMs?: number): Promise<Klaerung | null> {
  const doc = dokumente.zustand.aktuell;
  if (!doc || doc.pfad === undefined || doc.zustand !== 'ungespeichert') return NICHTS_OFFEN;
  if (dokumente.automatisch() || !dokumente.hatUngespeichertes()) return NICHTS_OFFEN;
  const anfrage = { name: dateiName(doc.pfad), ort: offenerOrt() };
  const fragen = () => ungesichertFragen(anfrage);
  let laufend: { gesichert: Promise<boolean>; fertig: boolean } | null = null;
  for (;;) {
    const wahl = laufend && !laufend.fertig ? await rueckfrageBisErledigt(fragen, laufend.gesichert, 'gesichert' as const) : await fragen();
    if (wahl === 'gesichert') return NICHTS_OFFEN;
    if (wahl === 'abbrechen') return null;
    if (wahl === 'verwerfen') return { abschliessen: () => dokumente.aenderungenVerwerfen() };
    if (!laufend || laufend.fertig) laufend = speichernBeginnen();
    if (fristMs !== undefined && !(await abwarten(fristMs, laufend.gesichert))) continue;
    if (await laufend.gesichert) return NICHTS_OFFEN;
    melden(T.speichern.nichtGesichert, 'fehler');
    return null;
  }
}

/** Speichert jetzt; `gesichert` sagt danach, ob nichts mehr ungespeichert ist, `fertig`, ob es vorbei ist. */
function speichernBeginnen(): { gesichert: Promise<boolean>; fertig: boolean } {
  const lauf = { gesichert: Promise.resolve(false), fertig: false };
  lauf.gesichert = dokumente.jetztSpeichern().then(
    () => !dokumente.hatUngespeichertes(),
    () => false,
  ).finally(() => (lauf.fertig = true));
  return lauf;
}
