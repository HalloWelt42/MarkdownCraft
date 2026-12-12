/**
 * Passende Bildschirmtastatur je Eingabefeld: Tastenbild (`inputmode`), Beschriftung der Eingabetaste
 * (`enterkeyhint`), Großschreibung, Autokorrektur und Rechtschreibprüfung. Einzige Stelle dafür; Svelte-Felder nutzen
 * die Aktion `tastatur`, Felder aus TypeScript `tastaturSetzen`. Die Systemtastatur selbst lässt sich nicht ersetzen,
 * nur so passend wie möglich wählen.
 */

export type Tastaturart =
  /** Mehrzeiliger Text (Editor, Alt-Text): Satzanfang groß, Korrektur an, Eingabe macht eine neue Zeile. */
  | 'fliesstext'
  /** Eine Zeile Text (Beschreibung, Bildunterschrift): wie Fliesstext, Eingabe übernimmt. */
  | 'zeile'
  /** Seitentitel: Satzanfang groß, ohne Korrektur (Namen), Eingabe springt in den Text. */
  | 'titel'
  /** Namen von Seiten, Bereichen, Ordnern und Geräten: Satzanfang groß, ohne Korrektur. */
  | 'name'
  /** Suchen und Filtern: Suchtaste, keine Großschreibung, keine Korrektur. */
  | 'suche'
  /** Adresse im Netz: Tastenbild für Adressen, nichts verändern. */
  | 'adresse'
  /** Kennungen, Code, LaTeX, Pfade: nichts groß, nichts korrigieren. */
  | 'kennung'
  /** Schlagwörter: klein, ohne Korrektur, Eingabe übernimmt. */
  | 'schlagwort'
  /** Zahlen mit Dezimalzeichen (Eigenschaften): Zifferntastatur, Eingabe übernimmt. */
  | 'zahl'
  /** Schreiben mit dem Stift im Schreibfeld: Schreibmarke bleibt sichtbar, die Bildschirmtastatur erscheint nicht. */
  | 'keine';

export interface TastaturProfil {
  inputmode: 'text' | 'search' | 'url' | 'numeric' | 'decimal' | 'none';
  enterkeyhint: 'enter' | 'done' | 'go' | 'next' | 'search';
  autocapitalize: 'off' | 'none' | 'sentences' | 'words';
  autocorrect: 'on' | 'off';
  spellcheck: boolean;
}

export const TASTATUREN: Record<Tastaturart, TastaturProfil> = {
  fliesstext: { inputmode: 'text', enterkeyhint: 'enter', autocapitalize: 'sentences', autocorrect: 'on', spellcheck: true },
  zeile: { inputmode: 'text', enterkeyhint: 'done', autocapitalize: 'sentences', autocorrect: 'on', spellcheck: true },
  titel: { inputmode: 'text', enterkeyhint: 'next', autocapitalize: 'sentences', autocorrect: 'off', spellcheck: false },
  name: { inputmode: 'text', enterkeyhint: 'done', autocapitalize: 'sentences', autocorrect: 'off', spellcheck: false },
  suche: { inputmode: 'search', enterkeyhint: 'search', autocapitalize: 'off', autocorrect: 'off', spellcheck: false },
  adresse: { inputmode: 'url', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off', spellcheck: false },
  kennung: { inputmode: 'text', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off', spellcheck: false },
  schlagwort: { inputmode: 'text', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off', spellcheck: false },
  zahl: { inputmode: 'decimal', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off', spellcheck: false },
  keine: { inputmode: 'none', enterkeyhint: 'enter', autocapitalize: 'sentences', autocorrect: 'off', spellcheck: false },
};

/** Attribute eines Profils, wie sie am Element stehen. */
export function tastaturAttribute(art: Tastaturart): Record<string, string> {
  const p = TASTATUREN[art];
  return {
    inputmode: p.inputmode,
    enterkeyhint: p.enterkeyhint,
    autocapitalize: p.autocapitalize,
    autocorrect: p.autocorrect,
    spellcheck: String(p.spellcheck),
  };
}

/** Setzt die Tastatur eines Feldes (input, textarea oder bearbeitbares Element). */
export function tastaturSetzen(element: HTMLElement, art: Tastaturart): void {
  for (const [name, wert] of Object.entries(tastaturAttribute(art))) element.setAttribute(name, wert);
}

/** Svelte-Aktion: `<input use:tastatur={'suche'}>`. */
export function tastatur(element: HTMLElement, art: Tastaturart): { update(neu: Tastaturart): void } {
  tastaturSetzen(element, art);
  return { update: (neu) => tastaturSetzen(element, neu) };
}
