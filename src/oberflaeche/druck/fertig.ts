/**
 * Wann ist ein gerenderter Inhalt fertig zum Drucken? Wenn keine Ladung mehr offen ist, kein Block mehr
 * `aria-busy` trägt (Diagramm, Formel), jedes Bild geladen ist und sich der Inhalt eine kurze Ruhezeit lang nicht
 * mehr ändert. Gemessen wird, nicht geschätzt; die Frist verhindert endloses Warten.
 */

export interface FertigAngaben {
  /** Offene Ladungen des Editors (Bilder, Zeichnungen, Vorschauen). */
  offen: () => number;
  /** Längste Wartezeit in Millisekunden; danach gilt der Inhalt als so fertig, wie er ist. */
  frist: number;
  /** So lange darf sich nichts mehr ändern (Millisekunden). */
  ruhe: number;
}

export const FERTIG_VORGABE: Omit<FertigAngaben, 'offen'> = { frist: 30_000, ruhe: 250 };

const TAKT_MS = 40;

function bilderGeladen(wurzel: HTMLElement): boolean {
  for (const bild of wurzel.querySelectorAll('img')) {
    // Unsichtbar ausgelegt lädt ein träges Bild nie; für den Druck wird alles gleich geladen.
    if (bild.getAttribute('loading') === 'lazy') bild.setAttribute('loading', 'eager');
    if (bild.getAttribute('src') && !bild.complete) return false;
  }
  return true;
}

/** Ist gerade alles da? (ohne Ruhezeit) */
export function allesDa(wurzel: HTMLElement, offen: () => number): boolean {
  return offen() === 0 && !wurzel.querySelector('[aria-busy="true"]') && bilderGeladen(wurzel);
}

/** Wartet, bis der Inhalt fertig ist; `false`, wenn die Frist vorher ablief. */
export async function fertigWarten(wurzel: HTMLElement, angaben: FertigAngaben): Promise<boolean> {
  let letzteAenderung = performance.now();
  const beobachter = new MutationObserver(() => {
    letzteAenderung = performance.now();
  });
  beobachter.observe(wurzel, { subtree: true, childList: true, attributes: true, characterData: true });
  const ende = performance.now() + angaben.frist;
  try {
    await document.fonts?.ready;
    for (;;) {
      const jetzt = performance.now();
      if (allesDa(wurzel, angaben.offen) && jetzt - letzteAenderung >= angaben.ruhe) return true;
      if (jetzt >= ende) return false;
      await new Promise((weiter) => setTimeout(weiter, TAKT_MS));
    }
  } finally {
    beobachter.disconnect();
  }
}
