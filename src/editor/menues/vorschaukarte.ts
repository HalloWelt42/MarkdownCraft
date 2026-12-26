/**
 * Was beim Überfahren eines Links erscheint: interne Links (Wiki) zeigen eine Karte der Seite,
 * Adressen die Linkleiste. Reine Logik ohne Oberfläche, damit sie sich prüfen lässt.
 */
import type { BegriffVorschau, EditorKontext } from '../vertrag';
import { wikiZielZerlegen } from '../../markdown/dialekt';

/** Pause, bis die Karte eines internen Links erscheint. */
export const KARTE_NACH = 400;
/** Pause, bis die Leiste einer Adresse erscheint. */
export const LEISTE_NACH = 300;
/** Pause, bis Karte oder Leiste nach dem Verlassen verschwinden. */
export const AUSBLENDEN_NACH = 250;

export interface KartenInhalt {
  titel: string;
  ort: string;
  text: string;
  bild?: string;
  /** Der Link geht über einen Begriff: Die Karte zeigt ihn statt der Seite. */
  begriff?: BegriffVorschau;
}

/** Ergebnis für einen überfahrenen Link. */
export type Vorschau =
  | { art: 'karte'; inhalt: KartenInhalt; fehlt: boolean }
  | { art: 'leiste'; href: string };

/** Art des Links am Element: Wiki-Ziel oder Adresse. */
export function linkAusElement(a: HTMLAnchorElement): { wiki: boolean; href: string } {
  return { wiki: a.dataset.schreibweise === 'wiki', href: a.getAttribute('href') ?? '' };
}

/** Wartezeit bis zur Anzeige je Linkart. */
export function verzoegerung(wiki: boolean): number {
  return wiki ? KARTE_NACH : LEISTE_NACH;
}

/**
 * Inhalt für einen Wiki-Link. Löst das Ziel zu einer externen Adresse auf oder zeigt es auf einen Abschnitt
 * der eigenen Seite, erscheint die Leiste; ohne Vorschau der Hülle bleibt es bei der Leiste mit dem Ziel.
 */
export async function vorschauLaden(kontext: EditorKontext, ziel: string): Promise<Vorschau> {
  // Abschnitt der eigenen Seite ("[[#Ziele]]"): eine Karte der Seite, auf der man steht, sagt nichts Neues.
  if (!wikiZielZerlegen(ziel).seite) return { art: 'leiste', href: ziel };
  let aufgeloest: ReturnType<NonNullable<EditorKontext['linkAufloesen']>> | null = null;
  try {
    aufgeloest = kontext.linkAufloesen?.(ziel) ?? null;
  } catch (fehler) {
    console.error(fehler);
  }
  const titel = wikiZielZerlegen(ziel).seite || ziel;
  if (aufgeloest?.art === 'extern') return { art: 'leiste', href: aufgeloest.adresse };
  if (aufgeloest?.art === 'fehlt') return { art: 'karte', inhalt: { titel, ort: '', text: '' }, fehlt: true };
  if (aufgeloest?.ueber && kontext.begriffVorschau) {
    let begriff: BegriffVorschau | null = null;
    try {
      begriff = kontext.begriffVorschau(aufgeloest.ueber);
    } catch (fehler) {
      console.error(fehler);
    }
    if (begriff) return { art: 'karte', inhalt: { titel: begriff.name, ort: '', text: '', begriff }, fehlt: false };
  }
  if (!kontext.seitenVorschau) return { art: 'leiste', href: ziel };
  let daten: Awaited<ReturnType<NonNullable<EditorKontext['seitenVorschau']>>> = null;
  try {
    daten = await kontext.seitenVorschau(ziel);
  } catch (fehler) {
    console.error(fehler);
  }
  if (daten) return { art: 'karte', inhalt: daten, fehlt: false };
  // Ohne Auflösung heißt "keine Vorschau": Ziel unbekannt.
  return { art: 'karte', inhalt: { titel, ort: '', text: '' }, fehlt: aufgeloest === null };
}
