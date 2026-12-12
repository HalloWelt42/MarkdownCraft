/**
 * Diagramme aus Text: Stil-Zeile `%%{init: ...}%%` und Anzeigegröße `%% kt-scale: 1.5 %%` im Quelltext
 * lesen und setzen, Thema aus den Farben des Schemas ableiten. Reine Logik ohne Mermaid selbst.
 */

/** Anzeigegröße ohne `kt-scale`-Zeile; so zeigte schon die alte App ihre Dateien. */
export const MASSSTAB_STANDARD = 2;
export const MASSSTAB_MIN = 0.5;
export const MASSSTAB_MAX = 4;
export const MASSSTAB_SCHRITT = 0.25;
/** Schriftgröße der Beschriftung, in der Mermaid zeichnet (Vorgabe von Mermaid, in Pixeln des SVG). */
export const DIAGRAMM_SCHRIFT_PX = 16;

const INIT_ZEILE = /^\s*%%\{\s*init/;
const MASSSTAB_ZEILE = /^\s*%%\s*kt-scale:/;

export function hatEigenesInit(code: string): boolean {
  return /%%\{\s*init/.test(code);
}

export function massstabBegrenzen(wert: number): number {
  return Math.min(MASSSTAB_MAX, Math.max(MASSSTAB_MIN, Math.round(wert * 100) / 100));
}

export function massstabLesen(code: string): number {
  const treffer = /%%\s*kt-scale:\s*([\d.]+)/.exec(code);
  const wert = treffer ? Number(treffer[1]) : MASSSTAB_STANDARD;
  return Number.isFinite(wert) ? massstabBegrenzen(wert) : MASSSTAB_STANDARD;
}

/** Setzt oder entfernt die `kt-scale`-Zeile (direkt nach einer Stil-Zeile). */
export function massstabSetzen(code: string, wert: number): string {
  const begrenzt = massstabBegrenzen(wert);
  const zeilen = code.split('\n').filter((zeile) => !MASSSTAB_ZEILE.test(zeile));
  const stelle = zeilen[0] && INIT_ZEILE.test(zeilen[0]) ? 1 : 0;
  if (Math.abs(begrenzt - MASSSTAB_STANDARD) > 0.001) zeilen.splice(stelle, 0, `%% kt-scale: ${begrenzt} %%`);
  return zeilen.join('\n');
}

export type StilId = 'auto' | 'hand' | 'klar' | 'neutral' | 'wald' | 'dunkel';

export interface DiagrammStil {
  id: StilId;
  look?: 'handDrawn' | 'classic';
  theme?: string;
}

export const STILE: DiagrammStil[] = [
  { id: 'auto' },
  { id: 'hand', look: 'handDrawn' },
  { id: 'klar', look: 'classic' },
  { id: 'neutral', theme: 'neutral' },
  { id: 'wald', theme: 'forest' },
  { id: 'dunkel', theme: 'dark' },
];

/** Setzt die Stil-Zeile am Anfang oder entfernt sie bei "automatisch". */
export function stilSetzen(code: string, stil: DiagrammStil): string {
  const zeilen = code.split('\n');
  if (zeilen.length && INIT_ZEILE.test(zeilen[0])) zeilen.shift();
  const rest = zeilen.join('\n');
  if (stil.id === 'auto') return rest;
  const konfiguration: Record<string, string> = {};
  if (stil.look) konfiguration.look = stil.look;
  if (stil.theme) konfiguration.theme = stil.theme;
  return `%%{init: ${JSON.stringify(konfiguration)}}%%\n${rest}`;
}

function initWert(zeile: string, schluessel: string): string | null {
  const treffer = new RegExp(`["']?${schluessel}["']?\\s*:\\s*["']?([\\w-]+)`).exec(zeile);
  return treffer ? treffer[1] : null;
}

export function stilErkennen(code: string): StilId {
  const erste = code.split('\n')[0] ?? '';
  if (!INIT_ZEILE.test(erste)) return 'auto';
  const look = initWert(erste, 'look');
  const thema = initWert(erste, 'theme');
  if (look === 'handDrawn') return 'hand';
  if (thema === 'neutral') return 'neutral';
  if (thema === 'forest') return 'wald';
  if (thema === 'dark') return 'dunkel';
  if (look === 'classic') return 'klar';
  return 'auto';
}

/** Farben des aktiven Schemas, aus denen das Diagrammthema entsteht. */
export interface DiagrammFarben {
  flaeche: string;
  knoten: string;
  text: string;
  linie: string;
  rahmen: string;
  gedimmt: string;
  schrift: string;
}

/** Vorgaben für ein Diagramm im PDF-Satz. */
export interface SatzVorgaben {
  /** Satzbreite in Pixeln des Zeichners: so breit legen Diagramme aus, die sich nach ihrem Platz richten (Gantt). */
  breitePx: number;
}

/**
 * Für den PDF-Satz: Beschriftungen als SVG-Text statt HTML (der Satz kennt kein `foreignObject`), Diagramme, die
 * sich nach ihrem Platz richten, in Satzbreite statt in Fensterbreite (sonst hinge das PDF vom Gerät ab und die
 * Schrift würde winzig), Formen mit fester Zufallssaat (sonst zeichnen Klassen- und ER-Diagramme ihre Linien bei
 * jedem Lauf etwas anders und gleiche Seiten ergäben verschiedene PDF, Prüfliste Nr. 28). Schatten entfernt die
 * Aufbereitung (pdf/aufbereiten/grafik.ts). Gilt auch bei eigenem `%%{init}%%`, das nur Stil und Thema wählt.
 */
function satzKonfiguration(satz: SatzVorgaben): Record<string, unknown> {
  return {
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    class: { htmlLabels: false },
    state: { htmlLabels: false },
    gantt: { useWidth: Math.round(satz.breitePx) },
    handDrawnSeed: 1,
  };
}

/**
 * Mermaid-Konfiguration für das Schema; ein eigenes `%%{init}%%` im Quelltext hat Vorrang. `satz`: für den
 * PDF-Satz (Beschriftung als SVG-Text, Satzbreite).
 *
 * Fehler zeigt die App mit eigenem Hinweis: Ohne `suppressErrorRendering` zeichnete Mermaid sein Fehlerbild
 * in sein Hilfselement im body und ließe es dort stehen, bei jedem fehlerhaften Zeichnen eines mehr. Den Schalter kann
 * ein `%%{init}%%` nicht umstellen (Mermaid führt ihn unter `secure`).
 */
export function diagrammKonfiguration(code: string, dunkel: boolean, farben: DiagrammFarben, satz?: SatzVorgaben): Record<string, unknown> {
  const grund: Record<string, unknown> = {
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, ...(satz ? satzKonfiguration(satz) : {}),
  };
  if (hatEigenesInit(code)) return { ...grund, theme: dunkel ? 'dark' : 'default' };
  return {
    ...grund,
    theme: 'base',
    darkMode: dunkel,
    fontFamily: farben.schrift,
    themeVariables: {
      darkMode: dunkel,
      fontFamily: farben.schrift,
      background: farben.flaeche,
      mainBkg: farben.knoten,
      primaryColor: farben.knoten,
      primaryTextColor: farben.text,
      primaryBorderColor: farben.rahmen,
      secondaryColor: farben.flaeche,
      tertiaryColor: farben.flaeche,
      lineColor: farben.linie,
      textColor: farben.text,
      nodeBorder: farben.rahmen,
      clusterBkg: farben.flaeche,
      clusterBorder: farben.linie,
      titleColor: farben.text,
      edgeLabelBackground: farben.flaeche,
      nodeTextColor: farben.text,
      noteBkgColor: farben.knoten,
      noteTextColor: farben.gedimmt,
    },
  };
}

/** Zeilennummer aus einer Fehlermeldung des Zeichners, falls sie eine nennt. */
export function fehlerZeile(meldung: string): number | null {
  const treffer = /line\s+(\d+)/i.exec(meldung);
  return treffer ? Number(treffer[1]) : null;
}
