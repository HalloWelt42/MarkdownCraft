/**
 * Äußere Form einer Datei: BOM, Zeilenenden und Zuordnung zwischen Originaltext und dem
 * vereinheitlichten Text (nur `\n`), mit dem der Parser arbeitet.
 */

export type Zeilenende = '\n' | '\r\n';

export interface ZerlegterText {
  /** Datei begann mit einem BOM (U+FEFF). */
  bom: boolean;
  /** Vorherrschendes Zeilenende; gilt für neu geschriebene Teile. */
  zeilenende: Zeilenende;
  /** Originaltext ohne BOM, Zeichen für Zeichen wie gelesen. */
  original: string;
  /** Text mit `\n` als einzigem Zeilenende (Grundlage für den Parser). */
  einheitlich: string;
  /** Stelle im Originaltext zu einer Stelle im einheitlichen Text (Grenze vor dem Zeichen). */
  originalStelle(stelle: number): number;
}

const BOM = '﻿';

/** Zerlegt den Dateitext so, dass jede Stelle des einheitlichen Texts auf das Original zurückführt. */
export function zerlegeText(text: string): ZerlegterText {
  const bom = text.startsWith(BOM);
  const original = bom ? text.slice(1) : text;
  // Der Regelfall: Ohne `\r` ist der Text schon einheitlich, Hunderttausende Zeichen müssen nicht einzeln wandern.
  if (!original.includes('\r')) return { bom, zeilenende: '\n', original, einheitlich: original, originalStelle: (stelle) => stelle };
  /** Stellen (im einheitlichen Text) der `\n`, vor denen ein `\r` entfernt wurde. */
  const entfernt: number[] = [];
  let einheitlich = '';
  let crlf = 0;
  let lf = 0;
  for (let i = 0; i < original.length; i++) {
    const zeichen = original[i];
    if (zeichen === '\r') {
      if (original[i + 1] === '\n') {
        entfernt.push(einheitlich.length);
        crlf++;
        continue;
      }
      einheitlich += '\n';
      continue;
    }
    if (zeichen === '\n' && original[i - 1] !== '\r') lf++;
    einheitlich += zeichen;
  }
  return {
    bom,
    zeilenende: crlf > lf ? '\r\n' : '\n',
    original,
    einheitlich,
    originalStelle: (stelle) => stelle + anzahlKleiner(entfernt, stelle),
  };
}

/** Anzahl der Werte in der aufsteigend sortierten Liste, die kleiner als `grenze` sind. */
function anzahlKleiner(liste: number[], grenze: number): number {
  let unten = 0;
  let oben = liste.length;
  while (unten < oben) {
    const mitte = (unten + oben) >> 1;
    if (liste[mitte] < grenze) unten = mitte + 1;
    else oben = mitte;
  }
  return unten;
}

/** Wandelt einen neu erzeugten Text (nur `\n`) in das Zeilenende der Datei. */
export function mitZeilenende(text: string, zeilenende: Zeilenende): string {
  return zeilenende === '\n' ? text : text.replace(/\n/g, '\r\n');
}

export function mitBom(text: string, bom: boolean): string {
  return bom ? BOM + text : text;
}
