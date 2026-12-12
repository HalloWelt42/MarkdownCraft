/**
 * Wörtlicher Text für den schlichten Texteditor, ohne Oberfläche und darum prüfbar.
 *
 * Die Datei bleibt Zeichen für Zeichen, wie sie war: Der Editor nimmt das Zeilenende der Datei als einzigen Trenner
 * (CRLF-Dateien bleiben CRLF, auch für neue Zeilen und Eingefügtes), ein BOM steht außerhalb des Editors und kommt beim
 * Zusammensetzen zurück, der Schlusszeilenumbruch ist eine leere letzte Zeile. Gemischte Zeilenenden bleiben als
 * Zeichen im Text stehen (Trenner `\n`), dann ändert sich auch dort nichts.
 * Setzt jemand den ganzen Dateitext samt BOM in den Editor (Konflikt "Datei übernehmen"), fällt das BOM am Anfang
 * gleich wieder heraus; sonst stünde es beim Speichern doppelt in der Datei.
 */
import { EditorState, type Extension } from '@codemirror/state';

const BOM = '﻿';

/** Ein BOM gehört nie in den Editor: am Anfang eingefügt, wird es in derselben Änderung wieder entfernt. */
const bomAussenVor: Extension = EditorState.transactionFilter.of((tr) =>
  tr.docChanged && tr.newDoc.sliceString(0, BOM.length) === BOM ? [tr, { changes: { from: 0, to: BOM.length }, sequential: true }] : tr,
);

export interface TextForm {
  bom: boolean;
  trenner: '\n' | '\r\n';
}

/** BOM und Zeilenende: CRLF nur, wenn jede Zeile so endet. */
export function textForm(text: string): TextForm {
  const bom = text.startsWith(BOM);
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const alle = text.match(/\r\n|\r|\n/g)?.length ?? 0;
  return { bom, trenner: crlf > 0 && crlf === alle ? '\r\n' : '\n' };
}

/** Zeilenende des Dokuments für Eingefügtes (Zwischenablage). */
export function zeilenendenAngleichen(text: string, trenner: string): string {
  return text.replace(/\r\n|\r|\n/g, trenner);
}

/** Zustand des Editors für einen Dateitext; `weitere` sind Erweiterungen der Ansicht. */
export function textZustand(text: string, weitere: Extension[] = []): { state: EditorState; form: TextForm } {
  const form = textForm(text);
  const state = EditorState.create({
    doc: form.bom ? text.slice(BOM.length) : text,
    extensions: [EditorState.lineSeparator.of(form.trenner), bomAussenVor, ...weitere],
  });
  return { state, form };
}

/** Dateitext aus dem Editor: mit dem Trenner der Datei (`sliceDoc`, nicht `doc.toString`) und dem BOM. */
export function textAus(state: EditorState, form: TextForm): string {
  return (form.bom ? BOM : '') + state.sliceDoc();
}
