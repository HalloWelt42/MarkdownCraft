/**
 * Attrappe des Strukturfeldes für die Tests der Formel-Werkstatt. Sie schreibt LaTeX absichtlich anders als
 * geladen (Leerraum zusammengefasst, `\frac12` zu `\frac{1}{2}`), wie es ein echtes Strukturfeld tut, damit die
 * Tests zeigen, dass unveränderte Formeln trotzdem byte-gleich bleiben.
 */
import type { FormelFeld, FormelFeldFabrik, FormelFeldOptionen } from '../src/integration/formel/werkstatt/feld';
import { bereichVerschieben } from '../src/integration/formel/werkstatt/stelle';

/** So schreibt die Attrappe LaTeX. */
export function feldSchreibweise(latex: string): string {
  return latex.replace(/\s+/g, ' ').trim().replace(/\\frac(\d)(\d)/g, '\\frac{$1}{$2}');
}

export interface AttrappenFeld extends FormelFeld {
  /** Inhalt, wie ihn die Attrappe intern hält; Stellen zählen seine Zeichen. */
  inhalt: string;
  /** Auswahl als Bereich im Inhalt (Vorgabe: Schreibmarke am Ende). */
  auswahl: [number, number];
  /** Bildschirmtastatur zugelassen (`tastaturZulassen`). */
  tastatur: boolean;
  /** Wählt einen Bereich wie Antippen und meldet die Änderung der Auswahl. */
  waehlen(von: number, bis?: number): void;
  gesperrt: boolean;
  optionen: FormelFeldOptionen;
  /** Eingabe wie von der Nutzerin oder dem Nutzer (Inhalt ändern und melden). */
  tippen(neu: string): void;
  /** Eingabe-Ereignis ohne Änderung des Inhalts (so feuern manche Felder beim Laden oder Fokus). */
  leereEingabe(): void;
  eingesetzt: string[];
  zerstoert: boolean;
}

export function attrappenFeld(optionen: FormelFeldOptionen): AttrappenFeld {
  const rueckrufe: (() => void)[] = [];
  const auswahlRueckrufe: (() => void)[] = [];
  const feld: AttrappenFeld = {
    inhalt: optionen.latex,
    auswahl: [optionen.latex.length, optionen.latex.length],
    tastatur: true,
    gesperrt: false,
    optionen,
    eingesetzt: [],
    zerstoert: false,
    wert: () => feldSchreibweise(feld.inhalt),
    schreibweise: () => feldSchreibweise(feld.inhalt),
    setzen: (latex) => {
      feld.inhalt = latex;
    },
    unverstanden: () => [...new Set([...feld.inhalt.matchAll(/\\foo[A-Za-z]*/g)].map((t) => t[0]))],
    einfuegen: (baustein) => {
      feld.eingesetzt.push(baustein);
      feld.inhalt = `${feld.inhalt} ${baustein.replace(/#[?@0]/g, '')}`;
      rueckrufe.forEach((r) => r());
    },
    fokus: () => undefined,
    sperren: (an) => {
      feld.gesperrt = an;
    },
    beiEingabe: (r) => void rueckrufe.push(r),
    beiFokus: () => undefined,
    brauchtTaste: () => false,
    stelle: () => ({ von: feld.auswahl[0], bis: feld.auswahl[1], stand: feld.inhalt }),
    stelleGilt: (stelle) => stelle.stand === feld.inhalt,
    ersetzen: (stelle, latex) => {
      const vorher = feld.auswahl;
      feld.inhalt = feld.inhalt.slice(0, stelle.von) + latex + feld.inhalt.slice(stelle.bis);
      const bis = stelle.von + latex.length;
      const unterschied = latex.length - (stelle.bis - stelle.von);
      feld.auswahl = vorher[0] === stelle.von && vorher[1] === stelle.bis ? [bis, bis] : bereichVerschieben(vorher, [stelle.von, stelle.bis], unterschied, bis);
      return { von: stelle.von, bis, stand: feld.inhalt };
    },
    beiAuswahl: (r) => void auswahlRueckrufe.push(r),
    tastaturZulassen: (an) => {
      feld.tastatur = an;
    },
    waehlen: (von, bis = von) => {
      feld.auswahl = [von, bis];
      auswahlRueckrufe.forEach((r) => r());
    },
    zerstoeren: () => {
      feld.zerstoert = true;
    },
    tippen: (neu) => {
      feld.inhalt = neu;
      rueckrufe.forEach((r) => r());
    },
    leereEingabe: () => rueckrufe.forEach((r) => r()),
  };
  return feld;
}

/** Fabrik, die sich die gebauten Felder merkt. */
export function attrappenFabrik(): { fabrik: FormelFeldFabrik; felder: AttrappenFeld[] } {
  const felder: AttrappenFeld[] = [];
  const fabrik: FormelFeldFabrik = async (_wirt, optionen) => {
    const feld = attrappenFeld(optionen);
    felder.push(feld);
    return feld;
  };
  return { fabrik, felder };
}
