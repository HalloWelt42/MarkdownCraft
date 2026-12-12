/**
 * Ort der mitgelieferten Zeichnungs-Anwendung. `tools/zeichnung-holen.sh` legt sie unter `vendor/<ZEICHNUNG_ORDNER>/`
 * ab, das Vite-Plugin (`vite-zeichnung.ts`) liefert sie im Dev-Server unter `/<ZEICHNUNG_ORDNER>/` aus und kopiert
 * sie beim Bau nach `dist/<ZEICHNUNG_ORDNER>/`. Einzige Stelle für diesen Pfad.
 */
export const ZEICHNUNG_ORDNER = 'zeichnung';

/** Ablage der geholten Anwendung im Repository, relativ zur Wurzel des Projekts. */
export const ZEICHNUNG_VENDOR = ['vendor', ZEICHNUNG_ORDNER];
