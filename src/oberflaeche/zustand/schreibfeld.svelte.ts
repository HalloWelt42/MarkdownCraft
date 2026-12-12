/**
 * Schreibfeld der Textseite: offen oder zu, wo es angeboten wird, und das eine Schreibfeld der Sitzung mit
 * seinen Diensten (Erkennen über den Sync-Dienst, Einfügen an der Schreibmarke des Editors, Ablage je Seite).
 *
 * Das Feld gehört immer zur offenen Seite (`schreibfeldAnbinden`): Was darin steht, liegt je Seite in der Ablage
 * (IndexedDB, `handschrift/schreiben/ablage.ts`), überlebt Neuladen und Seitenwechsel und steht beim nächsten Öffnen der
 * Seite wieder da, nie auf einer anderen Seite. Kommt die offene Seite von außen neu (anderes Gerät, Zusammenführen),
 * geht nichts mehr von selbst in den Text: Die Schreibmarke stünde sonst am Anfang der Seite.
 */
import { untrack } from 'svelte';
import { AnbindungsFehler, anbindungen } from '../../kern/anbindungen.svelte';
import { FristVorbei, mitFrist } from '../../kern/frist';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { FeldAblage } from '../../handschrift/schreiben/ablage';
import { dienstStrich } from '../../handschrift/schreiben/dienst';
import { ErkennenFehler, Schreibfeld, type Abschnitt, type FeldStrich } from '../../handschrift/schreiben/feld.svelte';
import { SCHREIBFELD, type Erkennerwahl } from '../../handschrift/schreiben/vorgaben';
import { anSchreibmarke } from '../../handschrift/schreiben/woerter';
import { T } from '../../texte/huelle';
import { ANBINDUNG_TEXTE } from '../../texte/kern';
import { anzeige } from './anzeige.svelte';
import { sitzung } from './sitzung.svelte';
import { AUSGABE } from '$ausgabe';

const STIFT_GESEHEN = 'klartext.stiftGesehen';
/** Kürzere Bildschirmseite eines Telefons in CSS-Pixeln (iPad mini: 744). */
const TELEFON_UNTER_PX = 600;

function gesehenLesen(): boolean {
  try {
    return localStorage.getItem(STIFT_GESEHEN) === '1';
  } catch {
    return false;
  }
}

class StiftZustand {
  offen = $state(false);
  /** Auf diesem Gerät hat schon einmal ein Stift geschrieben: Der Knopf im Kopf steht dann auch ohne Berührung. */
  gesehen = $state(typeof localStorage === 'undefined' ? false : gesehenLesen());

  stiftGesehen(): void {
    if (this.gesehen) return;
    this.gesehen = true;
    try {
      localStorage.setItem(STIFT_GESEHEN, '1');
    } catch {
      /* gilt für diese Sitzung */
    }
  }
}

export const stift = new StiftZustand();

/** Telefon: kurze Bildschirmseite unter 600 CSS-Pixeln und Finger als Zeiger. Dort gibt es kein Schreibfeld. */
export function telefon(): boolean {
  if (typeof screen === 'undefined') return false;
  return anzeige.beruehrung && Math.min(screen.width, screen.height) < TELEFON_UNTER_PX;
}

/** Geht das Schreibfeld hier: Markdown-Seite in der Ansicht Bearbeiten mit Editor, nicht am Telefon. */
export function schreibfeldMoeglich(): boolean {
  // Umgewandelt wird über eine Anbindung; eine Ausgabe ohne Anbindungen (src/ausgabe) hat kein Schreibfeld.
  if (!AUSGABE.faehigkeiten.anbindungen) return false;
  const dok = dokumente.zustand.aktuell;
  return !!dok && dok.art === 'markdown' && sitzung.ansicht === 'bearbeiten' && !!sitzung.editor && !sitzung.sonderansicht && !telefon();
}

/** Knopf im Seitenkopf: auf Tablets und überall, wo schon ein Stift schrieb; am Rechner über Menü und Befehle. */
export function stiftImKopf(): boolean {
  return schreibfeldMoeglich() && (anzeige.beruehrung || stift.gesehen);
}

export function schreibfeldUmschalten(): void {
  if (stift.offen) schreibfeldSchliessen();
  else if (schreibfeldMoeglich()) stift.offen = true;
}

/** Schließen übernimmt, was im Feld steht, sobald es erkannt ist. */
export function schreibfeldSchliessen(): void {
  stift.offen = false;
  schreibfeld.uebernehmen();
}

/** Editor der Seite, zu der das Feld gehört; während eines Seitenwechsels keiner (der Text wartet dann). */
function editorZumSchreiben() {
  const ed = sitzung.editor;
  const dok = dokumente.zustand.aktuell;
  return ed && sitzung.ansicht === 'bearbeiten' && dok?.art === 'markdown' && dok === seite.dokument ? ed : null;
}

/** Erkennen mit Frist: Antwortet der Dienst nicht in `antwortFristMs`, gilt es als ohne Verbindung (erneut senden). */
async function erkennenMitFrist(striche: readonly FeldStrich[], erkenner: Erkennerwahl, signal: AbortSignal) {
  const auftrag = { striche: striche.map(dienstStrich), erkenner, sprachen: SCHREIBFELD.sprachen };
  try {
    return await mitFrist(SCHREIBFELD.antwortFristMs, signal, (frist) => anbindungen.handschriftErkennen(auftrag, frist));
  } catch (fehler) {
    if (fehler instanceof AnbindungsFehler) {
      throw new ErkennenFehler(fehler.message, fehler.status === null || !SCHREIBFELD.endgueltigBei.includes(fehler.status));
    }
    if (fehler instanceof FristVorbei) throw new ErkennenFehler(ANBINDUNG_TEXTE.handschrift.zuLangsam, true);
    throw fehler;
  }
}

// ---- Seite des Felds ----

const ablage = new FeldAblage();
/** Die Seite, zu der das Feld gerade gehört; ohne Bereich und Pfad (Entwurf) liegt der Stand nur in dieser Sitzung. */
let seite: { dokument: object | null; bereichId: string; pfad: string } = { dokument: null, bereichId: '', pfad: '' };
const ohneOrt = new WeakMap<object, readonly Abschnitt[]>();

function sichern(abschnitte: readonly Abschnitt[]): void {
  if (!seite.dokument) return;
  if (seite.bereichId && seite.pfad) ablage.sichern(seite.bereichId, seite.pfad, abschnitte);
  else ohneOrt.set(seite.dokument, abschnitte);
}

/**
 * Bindet das Feld an die offene Seite. Dieselbe Seite an neuem Ort (Umbenennen, Speichern unter, erster Ort eines
 * Entwurfs) nimmt ihren Stand mit; eine andere Seite leert das Feld (ein laufender Auftrag bricht ab) und holt ihren
 * eigenen Stand. Steht darin etwas, geht das Feld auf.
 */
export function seiteBinden(dokument: object | null, bereichId: string | undefined, pfad: string | undefined): void {
  const neu = { dokument, bereichId: bereichId ?? '', pfad: pfad ?? '' };
  if (dokument && dokument === seite.dokument) {
    if (neu.bereichId === seite.bereichId && neu.pfad === seite.pfad) return;
    const alt = seite;
    seite = neu;
    if (alt.bereichId && alt.pfad) ablage.sichern(alt.bereichId, alt.pfad, []);
    sichern(schreibfeld.abschnitte);
    return;
  }
  seite = neu;
  schreibfeld.leeren();
  if (!dokument) return;
  const geladen = neu.bereichId && neu.pfad ? ablage.lesen(neu.bereichId, neu.pfad) : Promise.resolve(ohneOrt.get(dokument) ?? []);
  void geladen.then((abschnitte) => {
    if (seite.dokument !== dokument || !abschnitte.length) return;
    schreibfeld.wiederherstellen(abschnitte);
    if (schreibfeldMoeglich()) stift.offen = true;
  });
}

/** Hängt das Feld an die offene Seite, an Umzüge und an Text von außen (einmal in der Wurzel der Hülle). */
export function schreibfeldAnbinden(): () => void {
  const effekte = $effect.root(() => {
    $effect(() => {
      const dok = dokumente.zustand.aktuell;
      const bereichId = arbeitsbereich.zustand.bereich?.id;
      const pfad = dok?.pfad;
      untrack(() => seiteBinden(dok, bereichId, pfad));
    });
  });
  const abNeu = dokumente.beiNeuGeladen(() => schreibfeld.zurueckhalten(T.schreibfeld.vonAussen));
  const abUmzug = ereignisse.an('verschoben', ({ umzuege }) => {
    const id = arbeitsbereich.zustand.bereich?.id;
    if (id) void ablage.umziehen(id, umzuege);
  });
  return () => {
    effekte();
    abNeu();
    abUmzug();
  };
}

export const schreibfeld = new Schreibfeld({
  erkennen: erkennenMitFrist,
  sichern,
  einfuegen(text, neueZeile) {
    const ed = editorZumSchreiben();
    if (!ed?.textEinfuegen) return false;
    // Am Zeilenende stand nur ein Wort, das eben aus dem Feld kam: Danach getippt oder anderswo gilt die Lage nicht.
    ed.textEinfuegen((davor, fortsetzung) => anSchreibmarke(text, davor, fortsetzung && neueZeile));
    return true;
  },
  absatz() {
    const ed = editorZumSchreiben();
    if (!ed?.absatz) return false;
    ed.absatz();
    return true;
  },
  pauseMs: () => einstellungen.stiftPauseMs,
  erkenner: () => einstellungen.stiftErkenner,
});
