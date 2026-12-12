/**
 * Schwebe-Ebene: Welche Menüs und Auswahlen des Editors gerade offen sind. Jedes schwebende Menü meldet
 * sich beim Öffnen an und beim Schließen ab; wer sie nicht verdecken darf (Griffe und Rand der Tabelle), hört zu.
 * Die Lage rechnet `lage.ts`, hier steht nur, was offen ist.
 * Die Hülle zählt offene Ebenen als Schichten, denen die Meldungen ausweichen; eine Ebene kann dabei eine
 * Grenze setzen, wie viel Platz die Meldungen unten höchstens bekommen.
 */

export interface EbenenOptionen {
  /**
   * Höchstens so viel px vom unteren Fensterrand dürfen die Meldungen neben dieser Ebene belegen. Ändert sie
   * sich, ruft die Ebene `ebenenMelden`.
   */
  grenzeUnten?: () => number;
}

const offen = new Map<HTMLElement, EbenenOptionen>();
const zuhoerer = new Set<() => void>();

/** Sagt allen Zuhörern, dass sich offene Ebenen oder ihre Angaben geändert haben. */
export function ebenenMelden(): void {
  for (const f of [...zuhoerer]) f();
}

/** Meldet ein offenes Menü an; liefert die Abmeldung (mehrfacher Aufruf schadet nicht). */
export function ebeneOeffnen(element: HTMLElement, optionen: EbenenOptionen = {}): () => void {
  offen.set(element, optionen);
  ebenenMelden();
  return () => {
    if (offen.delete(element)) ebenenMelden();
  };
}

/** Offene Menüs, die noch im Dokument hängen. */
export function offeneEbenen(): HTMLElement[] {
  return [...offen.keys()].filter((el) => el.isConnected);
}

/** Kleinste Grenze der offenen Ebenen für den Platz der Meldungen; ohne Grenze unendlich. */
export function ebenenGrenzeUnten(): number {
  let grenze = Infinity;
  for (const [el, o] of offen) if (el.isConnected && o.grenzeUnten) grenze = Math.min(grenze, o.grenzeUnten());
  return grenze;
}

/**
 * Liegt `ziel` in einer Fläche über allen Schichten (die Meldungen, `data-kt-ueber-allem`)? Ein Tipp dort gilt keinem
 * Menü und schließt keins (Aufklappen der Meldungen über dem offenen Seitenmenü).
 */
export function ueberAllen(ziel: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && ziel instanceof Element && ziel.closest('[data-kt-ueber-allem]') !== null;
}

/**
 * Galt ein Zeigerereignis keiner der Flächen `innen` (Menü, Auslöser) und keiner Fläche über allen Schichten? Einzige
 * Stelle, an der Menüs, schwebende Fenster und Felder entscheiden, ob ein Tipp "daneben" war und sie schließt.
 */
export function danebenGetippt(e: Event, ...innen: readonly (Node | null | undefined)[]): boolean {
  const ziel = e.target;
  if (typeof Node === 'undefined' || !(ziel instanceof Node)) return false;
  return !innen.some((el) => el?.contains(ziel)) && !ueberAllen(ziel);
}

/** Ruft `f` bei jedem Öffnen und Schließen; liefert die Abmeldung. */
export function beiEbene(f: () => void): () => void {
  zuhoerer.add(f);
  return () => zuhoerer.delete(f);
}
