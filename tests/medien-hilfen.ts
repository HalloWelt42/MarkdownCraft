/**
 * Prüfhilfen der Baugruppe Medien: Editor mit Markdown, Grundknoten und dem Medienpaket,
 * Kontext als Attrappe ohne Netz- und Dateizugriffe.
 */
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Marked } from 'marked';
import type { EditorKontext } from '../src/editor/vertrag';
import { medienPaket } from '../src/editor/erweiterungen/medien';

export interface Attrappe extends EditorKontext {
  abgelegt: File[];
  geschrieben: Map<string, Uint8Array | string>;
  meldungen: { text: string; art?: string }[];
}

export function kontextAttrappe(dateien: Record<string, Uint8Array> = {}): Attrappe {
  const abgelegt: File[] = [];
  const geschrieben = new Map<string, Uint8Array | string>();
  const meldungen: { text: string; art?: string }[] = [];
  return {
    abgelegt,
    geschrieben,
    meldungen,
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async (datei) => {
      abgelegt.push(datei);
      return `assets/${datei.name}`;
    },
    anhangSchreiben: async (verweis, daten) => {
      geschrieben.set(verweis, daten);
    },
    anhangLesen: async (verweis) => dateien[verweis] ?? null,
    anzeigeUrl: async (verweis) => (verweis ? `blob:test/${verweis}` : null),
    seitenSuchen: () => [],
    linkAufSeite: (pfad) => pfad,
    linkOeffnen: () => undefined,
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: (text, art) => {
      meldungen.push({ text, art });
    },
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
}

export function editorBauen(kontext: EditorKontext = kontextAttrappe()): Editor {
  const paket = medienPaket(kontext);
  return new Editor({
    element: document.createElement('div'),
    // Eigene Marked-Instanz: Tokenizer sammeln sich sonst in der geteilten Vorgabe-Instanz an.
    extensions: [StarterKit, Markdown.configure({ marked: new Marked() as never }), ...paket.erweiterungen],
  });
}

/**
 * Lädt Markdown und liefert das gespeicherte Markdown. Der Schlussabsatz der Grundknoten erzeugt am Ende
 * Leerzeilen; Dateiende und Zeilenenden regelt die Markdown-Brücke, deshalb zählt hier der Text ohne sie.
 */
export function rundlauf(editor: Editor, markdown: string): string {
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  return editor.getMarkdown().replace(/\s+$/, '');
}

/** Wartet, bis ausstehende Zusagen (Anzeigeadressen, Ablegen) erledigt sind. */
export async function warten(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((fertig) => setTimeout(fertig, 0));
}
