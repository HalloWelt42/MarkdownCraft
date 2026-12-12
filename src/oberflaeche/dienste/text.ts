/**
 * Zugriff auf den Text der offenen Seite, gleich ob er im Editor, in der Quelltextansicht oder (wörtlicher Text,
 *) im schlichten Texteditor steht. Jede eigene Änderung läuft über `aenderungMelden`, Änderungen von außen
 * über `vonAussenSetzen`.
 */
import { dokumente } from '../../kern/dokument.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { rumpf } from '../logik/vorspann';
import { nurVorspannNeu } from '../../markdown/vorspann';
import type { MarkdownCraftEditor } from '../../editor/vertrag';
import { zaehlText } from '../logik/text';

let still = false;

/**
 * Eine Fläche, die den Dateitext selbst führt: der schlichte Texteditor (Zeichen für Zeichen, BOM, Zeilenenden) und
 * die Schreibseite der Handschrift (schreibt das Blatt als SVG). Liefert den Text und nimmt Text von außen.
 */
export interface ReinTextFlaeche {
  holen(): string;
  setzen(text: string): void;
}

let reinText: ReinTextFlaeche | null = null;

/** Meldet die Fläche für wörtlichen Text oder Handschrift an (in Bearbeiten und Lesen); liefert die Abmeldung. */
export function reinTextAnmelden(flaeche: ReinTextFlaeche): () => void {
  reinText = flaeche;
  return () => {
    if (reinText === flaeche) reinText = null;
  };
}

/** Führt eine eigene Fläche den Text (wörtlicher Text, Handschrift)? */
function istReinText(): boolean {
  const art = dokumente.zustand.aktuell?.art;
  return art === 'text' || art === 'handschrift';
}

export function aktuellerText(): string {
  if (istReinText()) return reinText ? reinText.holen() : (dokumente.zustand.aktuell?.text ?? '');
  if (sitzung.ansicht === 'quelltext' && sitzung.quelltext) return sitzung.quelltext.state.doc.toString();
  if (sitzung.editor) return sitzung.editor.markdown();
  return dokumente.zustand.aktuell?.text ?? '';
}

/** Reiner Text ohne Markdown-Zeichen (für Wörter, Zeichen und Lesezeit); wörtlicher Text zählt ganz. */
export function inhaltsText(): string {
  if (dokumente.zustand.aktuell?.art === 'handschrift') return '';
  if (istReinText()) return aktuellerText();
  const ed = sitzung.editor;
  if (ed && sitzung.ansicht !== 'quelltext') return zaehlText(ed.tiptap.state.doc);
  return rumpf(aktuellerText());
}

export function aenderungMelden(): void {
  sitzung.textStand++;
  if (still) return;
  dokumente.geaendert(aktuellerText);
}

function quelltextSetzen(text: string): void {
  const view = sitzung.quelltext;
  if (!view || view.state.doc.toString() === text) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
}

/** Eigene Änderung am ganzen Text (Vorlage, Schlagwörter, Symbol, Eigenschaften); wird gespeichert. */
export function textErsetzen(text: string): void {
  if (istReinText()) reinText?.setzen(text);
  else if (sitzung.ansicht === 'quelltext' && sitzung.quelltext) quelltextSetzen(text);
  else if (sitzung.editor) editorSetzen(sitzung.editor, text);
  aenderungMelden();
}

/**
 * Ändert sich nur der Vorspann (Eigenschaften, Schlagwörter, Symbol), ist das ein Schritt im Verlauf des Editors, den
 * Rückgängig zurücknimmt. Sonst bekommt der Editor neuen Inhalt.
 */
function editorSetzen(editor: MarkdownCraftEditor, text: string): void {
  const vorspann = nurVorspannNeu(editor.markdown(), text);
  if (vorspann === null) editor.setzeMarkdown(text);
  else editor.setzeVorspann(vorspann);
}

/** Text, der schon in der Datei steht (neu geladen, Konflikt gelöst); löst kein Speichern aus. */
export function vonAussenSetzen(text: string): void {
  if (istReinText()) {
    reinText?.setzen(text);
    return;
  }
  still = true;
  try {
    quelltextSetzen(text);
    if (sitzung.editor && sitzung.editor.markdown() !== text) sitzung.editor.setzeMarkdown(text);
    sitzung.editor?.alsGespeichertMarkieren();
  } finally {
    still = false;
  }
  sitzung.textStand++;
}

/** Beim Verlassen der Quelltextansicht dessen Stand in den Editor übernehmen. */
export function quelltextUebernehmen(): void {
  const view = sitzung.quelltext;
  const ed = sitzung.editor;
  if (!view || !ed) return;
  const text = view.state.doc.toString();
  if (text === ed.markdown()) return;
  still = true;
  try {
    ed.setzeMarkdown(text);
  } finally {
    still = false;
  }
}
