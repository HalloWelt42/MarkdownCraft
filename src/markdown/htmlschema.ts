/**
 * HTML im Text mit dem Schema des Dokuments lesen (Laufzeit). Tiptap liest ein HTML-Stück im Markdown
 * (`parseHTMLToken` in @tiptap/markdown) mit `generateJSON`, und das baut je Stück aus allen Erweiterungen ein neues
 * Schema: Millisekunden je Stück, mehr als das Lesen des ganzen Absatzes. Das Schreiben liest HTML zur Probe oft (die
 * Auswege als HTML, src/markdown/schachtelung.ts), so kostete das allein ein Vielfaches der übrigen Arbeit. Hier liest
 * der Manager dasselbe mit dem Schema des Dokuments; dessen DOMParser baut ProseMirror einmal und merkt ihn am Schema.
 * Was Tiptap dabei sonst entscheidet (unbekanntes HTML als Text, ohne `window`), bleibt bei Tiptap.
 */
import { elementFromString, type JSONContent } from '@tiptap/core';
import { DOMParser, type Schema } from '@tiptap/pm/model';

interface HtmlToken {
  text?: string;
  raw?: string;
  block?: boolean;
}

/** Ausschnitt des MarkdownManagers, der HTML liest (in Tiptap nicht öffentlich typisiert). */
interface HtmlLesenderManager {
  parseHTMLToken(token: HtmlToken): JSONContent | JSONContent[] | null;
  isUnrecognizedHtml(html: string): boolean;
  toInlineContent(inhalt: JSONContent[]): JSONContent[];
}

const ergaenzt = new WeakSet<object>();

/**
 * Setzt das Lesen von HTML mit dem Schema `schema` in den Manager. Mehrfacher Aufruf mit demselben Manager wirkt nur
 * einmal; ohne die erwarteten Teile (andere Tiptap-Version) bleibt er unverändert.
 */
export function htmlMitSchemaLesen(manager: object, schema: Schema): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as HtmlLesenderManager;
  if (![ziel.parseHTMLToken, ziel.isUnrecognizedHtml, ziel.toInlineContent].every((teil) => typeof teil === 'function')) return;
  const tiptap = ziel.parseHTMLToken.bind(manager);
  ziel.parseHTMLToken = (token) => {
    const html = token.text || token.raw || '';
    if (!html.trim() || ziel.isUnrecognizedHtml(html) || typeof window === 'undefined' || typeof window.DOMParser === 'undefined') return tiptap(token);
    let gelesen: JSONContent;
    try {
      gelesen = DOMParser.fromSchema(schema).parse(elementFromString(html)).toJSON() as JSONContent;
    } catch (fehler) {
      throw new Error(`Failed to parse HTML in markdown: ${fehler}`);
    }
    if (gelesen.type !== 'doc' || !gelesen.content) return gelesen;
    if (token.block) return gelesen.content;
    const imText = ziel.toInlineContent(gelesen.content);
    return imText.length > 0 ? imText : null;
  };
  ergaenzt.add(manager);
}
