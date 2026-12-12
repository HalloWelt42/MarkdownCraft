/**
 * Kleine DOM-Bausteine für NodeViews und schwebende Menüs der Blöcke.
 */

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  klasse = '',
  eigenschaften: Partial<Record<string, string>> = {},
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (klasse) el.className = klasse;
  for (const [name, wert] of Object.entries(eigenschaften)) if (wert != null) el.setAttribute(name, wert);
  return el;
}

export function symbol(klassen: string): HTMLElement {
  const i = element('i', klassen, { 'aria-hidden': 'true' });
  return i;
}

/** Symbolknopf ohne Fokusraub: der Editor behält Auswahl und Fokus. */
export function symbolKnopf(symbolKlassen: string, titel: string, aktion: (ereignis: MouseEvent) => void): HTMLButtonElement {
  const knopf = element('button', 'kt-symbolknopf', { type: 'button', title: titel, 'aria-label': titel });
  knopf.append(symbol(symbolKlassen));
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    aktion(e);
  });
  return knopf;
}

/** Textknopf (kt-knopf) ohne Fokusraub. */
export function textKnopf(text: string, aktion: () => void, klasse = 'flach'): HTMLButtonElement {
  const knopf = element('button', `kt-knopf ${klasse}`.trim(), { type: 'button' });
  knopf.textContent = text;
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    aktion();
  });
  return knopf;
}

/** Leiste, die beim Überfahren des Blocks erscheint (Sparsam) bzw. ruhig sichtbar ist. */
export function werkzeugLeiste(klasse: string): HTMLElement {
  const leiste = element('div', `kt-block-werkzeuge kt-schwebend kt-leiste kt-nicht-drucken ${klasse}`.trim());
  leiste.contentEditable = 'false';
  return leiste;
}

/** Zaun aus Backticks, der länger ist als jede Backtick-Folge am Zeilenanfang des Inhalts. */
export function zaunFuer(inhalt: string): string {
  let laengste = 0;
  for (const treffer of inhalt.matchAll(/^ {0,3}(`{3,})/gm)) laengste = Math.max(laengste, treffer[1].length);
  return '`'.repeat(Math.max(3, laengste + 1));
}

/** Infozeile (alles hinter dem Zaun) aus dem rohen Code-Zaun. */
export function zaunInfo(raw: string | undefined): string {
  const erste = (raw ?? '').split('\n')[0] ?? '';
  const treffer = /^ {0,3}(?:`{3,}|~{3,})(.*)$/.exec(erste);
  return treffer ? treffer[1].trim() : '';
}

export function ersteWort(text: string): string {
  return text.trim().split(/\s+/)[0] ?? '';
}

/** Rückruf nach einer Ruhepause von `ms` Millisekunden. */
export function verzoegert<A extends unknown[]>(ms: number, rueckruf: (...a: A) => void): ((...a: A) => void) & { abbrechen(): void; sofort(): void } {
  let zeitgeber: ReturnType<typeof setTimeout> | undefined;
  let letzte: A | undefined;
  const aufruf = ((...a: A) => {
    letzte = a;
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(() => {
      zeitgeber = undefined;
      rueckruf(...a);
    }, ms);
  }) as ((...a: A) => void) & { abbrechen(): void; sofort(): void };
  aufruf.abbrechen = () => {
    clearTimeout(zeitgeber);
    zeitgeber = undefined;
  };
  aufruf.sofort = () => {
    if (zeitgeber === undefined || !letzte) return;
    clearTimeout(zeitgeber);
    zeitgeber = undefined;
    rueckruf(...letzte);
  };
  return aufruf;
}
