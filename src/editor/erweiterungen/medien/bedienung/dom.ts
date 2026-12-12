/**
 * Kleine DOM-Bausteine für Knotenansichten und Leisten. Nutzen nur die Bausteine aus basis.css.
 */

export interface ElementAngaben {
  klasse?: string;
  text?: string;
  titel?: string;
  attribute?: Record<string, string>;
}

export function element<K extends keyof HTMLElementTagNameMap>(
  name: K,
  angaben: ElementAngaben = {},
  kinder: (Node | null | undefined)[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(name);
  if (angaben.klasse) el.className = angaben.klasse;
  if (angaben.text !== undefined) el.textContent = angaben.text;
  if (angaben.titel) {
    el.title = angaben.titel;
    el.setAttribute('aria-label', angaben.titel);
  }
  for (const [schluessel, wert] of Object.entries(angaben.attribute ?? {})) el.setAttribute(schluessel, wert);
  for (const kind of kinder) if (kind) el.append(kind);
  return el;
}

/** Font-Awesome-Symbol, etwa `symbol('fa-solid fa-image')`. */
export function symbol(klassen: string): HTMLElement {
  return element('i', { klasse: klassen, attribute: { 'aria-hidden': 'true' } });
}

/** Knöpfe nehmen dem Editor beim Drücken weder Fokus noch Auswahl. */
function fokusBehalten(knopf: HTMLButtonElement): void {
  knopf.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
}

export function symbolKnopf(symbolKlassen: string, titel: string, aktion: () => void): HTMLButtonElement {
  return knopfMit(symbol(symbolKlassen), titel, aktion);
}

/** Symbolknopf mit eigenem Inhalt (etwa einer kleinen Layout-Vorschau). */
export function knopfMit(inhalt: Node, titel: string, aktion: () => void): HTMLButtonElement {
  const knopf = element('button', { klasse: 'kt-symbolknopf', titel, attribute: { type: 'button' } }, [inhalt]);
  fokusBehalten(knopf);
  knopf.addEventListener('click', (ereignis) => {
    ereignis.preventDefault();
    ereignis.stopPropagation();
    aktion();
  });
  return knopf;
}

export function textKnopf(text: string, aktion: () => void, klasse = 'kt-knopf'): HTMLButtonElement {
  const knopf = element('button', { klasse, text, attribute: { type: 'button' } });
  fokusBehalten(knopf);
  knopf.addEventListener('click', (ereignis) => {
    ereignis.preventDefault();
    ereignis.stopPropagation();
    aktion();
  });
  return knopf;
}

export function trenner(): HTMLElement {
  return element('span', { klasse: 'kt-trenner-senkrecht', attribute: { 'aria-hidden': 'true' } });
}

/** Bedienelemente in Knotenansichten tragen diese Klasse; ProseMirror lässt ihre Ereignisse in Ruhe. */
export const BEDIENUNG = 'kt-medien-bedienung';

export function istBedienung(ziel: EventTarget | null): boolean {
  return ziel instanceof Element && ziel.closest(`.${BEDIENUNG}`) !== null;
}

/**
 * Link zu einer Adresse draußen in einer Knotenansicht. Er sieht aus wie ein Link, öffnet aber nie selbst:
 * Klick und Mittelklick gehen an `oeffnen` (`MedienDienst.linkOeffnen`), dieselbe Prüfung der Schemata wie für Links
 * in Seiten (`kern/extern.ts`).
 */
export function linkNachAussen(adresse: string, oeffnen: (adresse: string) => void): HTMLAnchorElement {
  const link = element('a', { text: adresse, attribute: { href: adresse, rel: 'noopener noreferrer' } });
  const abfangen = (ereignis: MouseEvent) => {
    if (ereignis.type === 'auxclick' && ereignis.button !== 1) return;
    ereignis.preventDefault();
    ereignis.stopPropagation();
    oeffnen(adresse);
  };
  link.addEventListener('click', abfangen);
  link.addEventListener('auxclick', abfangen);
  return link;
}

/** Ruhiger Hinweis anstelle eines fehlenden Inhalts (Datei nicht gefunden, ohne Netz). */
export function fehltHinweis(symbolKlassen: string, text: string, ...weitere: Node[]): HTMLElement {
  return element('div', { klasse: 'kt-medium-fehlt' }, [symbol(symbolKlassen), element('span', { text }), ...weitere]);
}
