/**
 * Leisten am unteren Rand: Zellauswahl der Tabelle, Tastaturleiste, Schreibfeld, Blättern im Stapel,
 * Kommentare am Telefon. Sie werden für Meldungen nicht kürzer; die Hülle stellt die Meldungen über die höchste von
 * ihnen (`oberflaeche/logik/meldungsplatz.ts`, `meldungsAbstand`). Hier steht nur, welche gerade offen sind; jede
 * meldet sich beim Erscheinen an und beim Verschwinden ab.
 */

const offen = new Set<HTMLElement>();
const zuhoerer = new Set<() => void>();

function melden(): void {
  for (const f of [...zuhoerer]) f();
}

/** Meldet eine Leiste am unteren Rand an; liefert die Abmeldung (mehrfacher Aufruf schadet nicht). */
export function leisteUntenOeffnen(element: HTMLElement): () => void {
  offen.add(element);
  melden();
  return () => {
    if (offen.delete(element)) melden();
  };
}

/** Offene Leisten am unteren Rand, die noch im Dokument hängen. */
export function offeneLeistenUnten(): HTMLElement[] {
  return [...offen].filter((el) => el.isConnected);
}

/** Ruft `f` bei jedem Öffnen und Schließen einer Leiste; liefert die Abmeldung. */
export function beiLeisteUnten(f: () => void): () => void {
  zuhoerer.add(f);
  return () => zuhoerer.delete(f);
}
