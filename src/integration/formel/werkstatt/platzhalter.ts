/**
 * Platzhalter in der LaTeX-Ansicht. Bausteine tragen die Platzhalter des Formelfeldes (`#?`, `#@`, `#0`);
 * als Text werden daraus leere Gruppen `{}`, in die Tab springt. Steht ein Platzhalter schon in einer Gruppe
 * (`\frac{#?}{#?}`), bleibt die Gruppe einfach leer.
 */

const PLATZHALTER = /#[?@0]/g;

export interface TextEinsatz {
  text: string;
  /** Lage der Schreibmarke im eingesetzten Text: im ersten Platzhalter, sonst am Ende. */
  marke: number;
}

/** Trägt der Baustein Platzhalter? */
export function hatPlatzhalter(baustein: string): boolean {
  return baustein.search(PLATZHALTER) >= 0;
}

/** Ist die Auswahl ein einzelnes Zeichen oder Befehl, braucht sie als Argument keine Klammer. */
function einzeln(auswahl: string): boolean {
  return /^(?:[A-Za-z0-9]|\\[A-Za-z]+)$/.test(auswahl.trim());
}

/** Baustein als LaTeX-Text an der Stelle einer Auswahl (`#@` und `#0` nehmen die Auswahl auf). */
export function bausteinAlsText(baustein: string, auswahl = ''): TextEinsatz {
  let text = '';
  let marke = -1;
  let rest = auswahl;
  let letzte = 0;
  for (const treffer of baustein.matchAll(PLATZHALTER)) {
    const stelle = treffer.index;
    text += baustein.slice(letzte, stelle);
    letzte = stelle + treffer[0].length;
    const inGruppe = baustein[stelle - 1] === '{' && baustein[letzte] === '}';
    const nimmtAuswahl = treffer[0] !== '#?' && rest !== '';
    if (nimmtAuswahl) {
      text += inGruppe || einzeln(rest) ? rest : `{${rest}}`;
      rest = '';
      continue;
    }
    if (inGruppe) {
      if (marke < 0) marke = text.length;
    } else {
      if (marke < 0) marke = text.length + 1;
      text += '{}';
    }
  }
  text += baustein.slice(letzte);
  return { text, marke: marke < 0 ? text.length : marke };
}

/**
 * Nächster Platzhalter (leere Gruppe `{}`) von `pos` aus; liefert die Lage zwischen den Klammern oder null.
 * Steht die Marke schon in einer leeren Gruppe, gilt diese als erledigt.
 */
export function naechsterPlatzhalter(text: string, pos: number, rueckwaerts = false): number | null {
  const stellen: number[] = [];
  for (let i = text.indexOf('{}'); i >= 0; i = text.indexOf('{}', i + 1)) {
    if (i > 0 && text[i - 1] === '\\') continue;
    stellen.push(i + 1);
  }
  if (rueckwaerts) {
    const davor = stellen.filter((s) => s < pos);
    return davor.length ? davor[davor.length - 1] : null;
  }
  return stellen.find((s) => s > pos) ?? null;
}

/** Platzhalter für die Anzeige einer Kachel: ein Kästchen je Platzhalter (in `\text{}` als kleine Formel). */
export function alsMuster(baustein: string): string {
  return baustein.replace(/\\text\{#[?@0]\}/g, () => '\\text{$\\square$}').replace(PLATZHALTER, '\\square');
}
