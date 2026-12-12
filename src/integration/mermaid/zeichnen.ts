/**
 * Zeichnet Diagramme aus Text. Mermaid wird erst beim ersten Diagramm geladen; Aufträge laufen
 * nacheinander, weil `initialize` für alle gilt.
 *
 * Ein abgebrochener Auftrag (`signal`, etwa beim Abbau seiner Ansicht) verlässt die Warteschlange sofort und wird nicht
 * gezeichnet: Die Aufträge dahinter warten nicht auf ihn, und die Warteschlange hält nichts mehr von ihm fest
 *. Bricht ein laufender Auftrag ab, bekommt sein Aufrufer sofort `abgebrochen`; Mermaid zeichnet zu Ende,
 * das Bild verfällt.
 */
import { diagrammKonfiguration, fehlerZeile, type DiagrammFarben, type SatzVorgaben } from './kern';

export type ZeichenErgebnis =
  | { art: 'grafik'; svg: string }
  /** `zeile`: wie der Parser sie zählt (ohne Vorspann), siehe befund.ts. */
  | { art: 'fehler'; zeile: number | null; unbekannteArt: boolean }
  | { art: 'nicht-geladen' }
  | { art: 'abgebrochen' };

export interface ZeichenVorgaben {
  dunkel: boolean;
  /** Die Farben kommen aus den CSS-Variablen an diesem Element (Vorgabe: das Dokument), gelesen beim Start. */
  farbWurzel?: HTMLElement;
  /** Zeichnet für den PDF-Satz. */
  satz?: SatzVorgaben;
  signal?: AbortSignal;
}

type MermaidModul = typeof import('mermaid')['default'];

interface Auftrag {
  readonly code: string;
  readonly vorgaben: ZeichenVorgaben;
  readonly erledigen: (ergebnis: ZeichenErgebnis) => void;
  /** Nimmt den Abbruch im Warten zurück, sobald der Auftrag läuft. */
  readonly abmelden: (() => void) | null;
}

const ABGEBROCHEN: ZeichenErgebnis = { art: 'abgebrochen' };

let modul: Promise<MermaidModul> | null = null;
const wartend: Auftrag[] = [];
let laeuft = false;
let zaehler = 0;

function mermaidLaden(): Promise<MermaidModul> {
  modul ??= import('mermaid').then((m) => m.default);
  modul.catch(() => {
    modul = null;
  });
  return modul;
}

function variable(stil: CSSStyleDeclaration, name: string, ersatz: string): string {
  return stil.getPropertyValue(`--kt-${name}`).trim() || ersatz;
}

/** Liest die Farben des aktiven Schemas aus den CSS-Variablen. */
export function schemaFarben(wurzel: HTMLElement = document.documentElement): DiagrammFarben {
  const stil = getComputedStyle(wurzel);
  return {
    flaeche: variable(stil, 'flaeche-inhalt', 'white'),
    knoten: variable(stil, 'flaeche-code', 'whitesmoke'),
    text: variable(stil, 'text', 'black'),
    linie: variable(stil, 'linie-stark', 'gray'),
    rahmen: variable(stil, 'linie-stark', 'gray'),
    gedimmt: variable(stil, 'text-gedimmt', 'gray'),
    schrift: variable(stil, 'schrift-ui', 'sans-serif'),
  };
}

async function zeichnenJetzt(code: string, dunkel: boolean, farben: DiagrammFarben, satz?: SatzVorgaben): Promise<ZeichenErgebnis> {
  let mermaid: MermaidModul;
  try {
    mermaid = await mermaidLaden();
  } catch {
    return { art: 'nicht-geladen' };
  }
  try {
    mermaid.initialize(diagrammKonfiguration(code, dunkel, farben, satz) as Parameters<MermaidModul['initialize']>[0]);
    const { svg } = await mermaid.render(`kt-diagramm-${zaehler++}`, code);
    return { art: 'grafik', svg };
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message : String(fehler);
    const unbekannteArt = (fehler instanceof Error && fehler.name === 'UnknownDiagramError') || /no diagram type detected/i.test(meldung);
    return { art: 'fehler', zeile: unbekannteArt ? null : fehlerZeile(meldung), unbekannteArt };
  }
}

/**
 * Meldet `rueckruf` für den Abbruch an; die Rückgabe meldet wieder ab. Eine eigene Funktion, damit nur die Abmeldung
 * das Signal hält und nicht alles, was neben ihr entsteht: Der Abbruchgrund trägt einen Stapel mit den Objekten des
 * Aufrufers, beim Abbau einer Ansicht also ihren Editor.
 */
function beimAbbruch(signal: AbortSignal | undefined, rueckruf: () => void): (() => void) | null {
  if (!signal) return null;
  signal.addEventListener('abort', rueckruf, { once: true });
  return () => signal.removeEventListener('abort', rueckruf);
}

/**
 * Startet den nächsten Auftrag. Der laufende hält nur Text, Farben und seinen Abschluss, weder sein Element noch,
 * nach einem Abbruch, sein Signal; fortgesetzt wird über `then` statt einer Schleife, damit kein wartender Rahmen einen
 * fertigen Auftrag festhält.
 */
function naechsterAuftrag(): void {
  const auftrag = wartend.shift();
  if (!auftrag) {
    laeuft = false;
    return;
  }
  auftrag.abmelden?.();
  const { code, erledigen } = auftrag;
  const { dunkel, satz, signal } = auftrag.vorgaben;
  const farben = schemaFarben(auftrag.vorgaben.farbWurzel);
  let abmelden = beimAbbruch(signal, () => {
    abmelden = null;
    erledigen(ABGEBROCHEN);
  });
  const fertig = (ergebnis: ZeichenErgebnis) => {
    abmelden?.();
    abmelden = null;
    erledigen(ergebnis);
    naechsterAuftrag();
  };
  zeichnenJetzt(code, dunkel, farben, satz).then(fertig, () => fertig({ art: 'fehler', zeile: null, unbekannteArt: false }));
}

/**
 * Zeichnet ein Diagramm; die Farben kommen aus den CSS-Variablen an `farbWurzel` (Vorgabe: das Dokument). Die
 * Druckansicht zeichnet so im hellen Schema, auch wenn die App dunkel ist; `satz` zeichnet für den PDF-Satz.
 * Gestartet wird frühestens nach dem laufenden Code, wenn die Ansicht ihr Element eingehängt hat.
 */
export function diagrammZeichnen(code: string, vorgaben: ZeichenVorgaben): Promise<ZeichenErgebnis> {
  const { signal } = vorgaben;
  if (signal?.aborted) return Promise.resolve(ABGEBROCHEN);
  return new Promise<ZeichenErgebnis>((erledigen) => {
    const auftrag: Auftrag = {
      code,
      vorgaben,
      erledigen,
      abmelden: beimAbbruch(signal, () => {
        const stelle = wartend.indexOf(auftrag);
        if (stelle >= 0) wartend.splice(stelle, 1);
        erledigen(ABGEBROCHEN);
      }),
    };
    wartend.push(auftrag);
    if (laeuft) return;
    laeuft = true;
    queueMicrotask(naechsterAuftrag);
  });
}
