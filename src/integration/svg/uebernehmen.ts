/**
 * SVG-Datei als SVG-Block übernehmen. In den Block kommt genau das, was die Anzeige von der Datei zeigt
 * (Bereinigung), geordnet wie mit "Code ordnen". Die Bereinigung liest wie ein Browser und repariert dabei kleine
 * Fehler in der Schreibweise; bleibt danach keine `<svg>`-Grafik übrig, steckt in der Datei keine lesbare SVG.
 * Müsste die Bereinigung etwas weglassen, das die Grafik zeigt, wird die Datei kein Block: Ein Block zeigte dann
 * weniger als die Datei, und das ginge beim Übernehmen still verloren. Reine Logik ohne Editor.
 */
import { svgBereinigtLesen } from './bereinigen';
import { svgOrdnen } from './ordnen';

/** Was aus dem Text einer SVG-Datei wird. */
export type SvgUebernahme =
  | { art: 'block'; quelltext: string }
  /** Keine lesbare SVG-Grafik darin. */
  | { art: 'unlesbar' }
  /** Die Bereinigung ließe Sichtbares weg (foreignObject, Verweise nach außen, Animationen). */
  | { art: 'verlust' };

/**
 * Die Grafik aus dem bereinigten Text, ohne was um sie herum steht. Eine DTD mit eigenen Entitäten (`<!DOCTYPE svg
 * [...]>`, so schreiben ältere Zeichenprogramme) liest der Browser nicht als XML: Ihr Rest "]>" bliebe als Text vor
 * der Grafik stehen. Gelesen wird in einer Vorlage, dort lädt und läuft nichts.
 */
function grafikAus(bereinigt: string): string | null {
  const vorlage = document.createElement('template');
  vorlage.innerHTML = bereinigt;
  return vorlage.content.querySelector('svg')?.outerHTML ?? null;
}

/** Quelltext für einen SVG-Block aus dem Text einer SVG-Datei, oder warum es keiner wird. */
export function svgFuerBlock(text: string): SvgUebernahme {
  const { code, verlust } = svgBereinigtLesen(text);
  const grafik = grafikAus(code);
  if (grafik === null) return { art: 'unlesbar' };
  if (verlust) return { art: 'verlust' };
  return { art: 'block', quelltext: svgOrdnen(grafik) ?? grafik };
}
