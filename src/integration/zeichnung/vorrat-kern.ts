/**
 * Kern der mitgelieferten Zeichnungs-Anwendung für den Vorrat ohne Netz: die Dateien, die sie beim Öffnen
 * einer Zeichnung aus MarkdownCraft lädt (eingebettet, mit `configure=1`, deutsche Oberfläche). Im Prüfbrowser
 * aufgezeichnet (`tools/pruefen/ohne-netz.mjs`, Abschnitt Zeichnung). Alles Übrige der Anwendung (Vorlagen,
 * Symbolbibliotheken, Mathematik) kommt beim ersten Gebrauch in den Vorrat.
 *
 * Pfade relativ zum Ordner der Anwendung (`ort.ts`).
 */
export const ZEICHNUNG_KERN: readonly string[] = [
  'index.html',
  'js/bootstrap.js',
  'js/main.js',
  'js/PreConfig.js',
  'js/PostConfig.js',
  'js/app.min.js',
  'js/shapes-14-6-5.min.js',
  'js/stencils.min.js',
  'js/extensions.min.js',
  'styles/grapheditor.css',
  'styles/high-contrast.css',
  'mxgraph/css/common.css',
  'resources/dia_de.txt',
];
