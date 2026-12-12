/**
 * Rundläufe über viele Kombinationen aus Behälter x Inhalt x Tiefe (tests/kombinationen-generator.ts).
 * Tiefe 1 und 2 vollständig, Tiefe 3 als feste Auswahl. Je Kombination:
 * - Laden und Speichern ist byte-genau (LF und CRLF), Neuschreiben ergibt genau die Eingabe und ist stabil;
 * - nichts geht verloren (gleiches Dokument nach dem Neuschreiben), kein Block fällt auf den Rohblock zurück;
 * - ein Inhalt liest sich im Behälter genauso wie allein (gleiche Knoten);
 * - die flache Form ohne Einrückung der Tags liest MarkdownCraft gleich, und ein CommonMark-Leser (remark-parse) zeigt sie
 *   gleich wie die eingerückte.
 * Gelesen und geschrieben wird mit dem Dokumentmodell ohne Ansicht (Schema und Brücke wie im Editor); den Editor mit
 * Ansicht, Druck und PDF prüfen kombinationen-editor-*.test.ts und kombinationen-druck-*.test.ts an einer Auswahl.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { wikiTextKodieren } from '../src/editor/erweiterungen/basis/links';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { kontext } from './bloecke-hilfe';
import { gezogen, tiefeEins, tiefeZwei, type Kombination } from './kombinationen-generator';

/** Brücke mit dem vollen Schema des Editors, ohne Ansicht (wie src/editor/modell.ts). */
function bruecke(): MarkdownBruecke {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const editor = new Editor({
    element: null,
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } }),
    ],
  });
  return new MarkdownBruecke({ manager: editor.markdown!, kern, schema: editor.schema, rohblock: 'rohblock', textKodierung: wikiTextKodieren });
}

const b = bruecke();
const json = (markdown: string) => JSON.stringify(b.laden(markdown).toJSON());

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
  position?: unknown;
  [schluessel: string]: unknown;
}

/** Leerraum zwischen Tags zeigt kein Programm an; alles andere am Baum zählt. */
function ohneLeerraum(knoten: MdKnoten): unknown {
  const { position: _position, children, ...rest } = knoten;
  const aus: Record<string, unknown> = { ...rest };
  if (knoten.type === 'html' && knoten.value !== undefined) aus.value = knoten.value.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
  if (children) aus.children = children.map(ohneLeerraum);
  return aus;
}

const commonmark = (markdown: string) => JSON.stringify(ohneLeerraum(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten));

function knotenArten(k: JSONContent, arten: string[] = []): string[] {
  arten.push(k.type ?? '');
  (k.content ?? []).forEach((kind) => knotenArten(kind, arten));
  return arten;
}

const rohbloecke = (markdown: string) => knotenArten(b.laden(markdown).toJSON() as JSONContent).filter((a) => a === 'rohblock').length;

/** Die Knoten, die im innersten Behälter aus dem Inhalt stammen. */
function inneres(k: Kombination, doc: JSONContent): JSONContent[] | undefined {
  let knoten = doc.content;
  for (const behaelter of k.behaelter) knoten = knoten?.[0] ? behaelter.auspacken(knoten[0]) : undefined;
  return knoten;
}

const ALLE = [...tiefeEins(), ...tiefeZwei(), ...gezogen(3, 2000, 35)];
const ALLEIN = new Map<string, { json: string; roh: number }>();

function allein(k: Kombination): { json: string; roh: number } {
  let wert = ALLEIN.get(k.inhalt.name);
  if (!wert) {
    const md = `${k.inhalt.markdown}\n`;
    wert = { json: JSON.stringify(b.laden(md).toJSON().content), roh: rohbloecke(md) };
    ALLEIN.set(k.inhalt.name, wert);
  }
  return wert;
}

type Pruefung = 'byteGenau' | 'schreibweise' | 'stabil' | 'ohneVerlust' | 'ohneRohblock' | 'wieAllein' | 'flachGleich' | 'commonmark';

/** Alle Prüfungen einer Kombination in einem Durchgang (jede Datei wird so selten wie möglich gelesen). */
function pruefen(k: Kombination): Record<Pruefung, boolean> {
  const eingabe = `${k.markdown}\n`;
  const crlf = eingabe.replace(/\n/g, '\r\n');
  const doc = b.laden(eingabe);
  const docJson = doc.toJSON() as JSONContent;
  const einmal = b.frischSchreiben(doc);
  const byteGenau = b.schreiben(doc) === eingabe && b.schreiben(b.laden(crlf)) === crlf;
  const wieder = b.laden(einmal);
  return {
    byteGenau,
    schreibweise: einmal === eingabe,
    stabil: b.frischSchreiben(wieder) === einmal,
    ohneVerlust: JSON.stringify(wieder.toJSON()) === JSON.stringify(docJson),
    ohneRohblock: knotenArten(docJson).filter((a) => a === 'rohblock').length === allein(k).roh,
    wieAllein: !k.inhalt.markdown || JSON.stringify(inneres(k, docJson)) === allein(k).json,
    flachGleich: json(`${k.flach}\n`) === JSON.stringify(docJson),
    commonmark: commonmark(eingabe) === commonmark(`${k.flach}\n`),
  };
}

const ERGEBNISSE = ALLE.map((k) => {
  try {
    return { k, ergebnis: pruefen(k), fehler: null };
  } catch (e) {
    return { k, ergebnis: null, fehler: (e as Error).message };
  }
});

/** Namen der Kombinationen, bei denen `pruefung` scheitert (die ersten 25). */
const gescheitert = (pruefung: Pruefung) =>
  ERGEBNISSE.filter((e) => !e.ergebnis?.[pruefung]).map((e) => (e.fehler ? `${e.k.name}: ${e.fehler}` : e.k.name)).slice(0, 25);

describe(`Kombinationen (${ALLE.length})`, () => {
  it('sind genug und ohne Doppel', () => {
    expect(ALLE.length).toBeGreaterThan(10000);
    expect(new Set(ALLE.map((k) => k.name)).size).toBe(ALLE.length);
  });

  it('Laden und Speichern ist byte-genau, auch mit CRLF', () => {
    expect(gescheitert('byteGenau')).toEqual([]);
  });

  it('neu geschrieben in der Schreibweise der Datei', () => {
    expect(gescheitert('schreibweise')).toEqual([]);
  });

  it('neu schreiben ist stabil und verliert nichts', () => {
    expect(gescheitert('stabil')).toEqual([]);
    expect(gescheitert('ohneVerlust')).toEqual([]);
  });

  it('kein Block fällt auf den Rohblock zurück', () => {
    expect(gescheitert('ohneRohblock')).toEqual([]);
  });

  it('ein Inhalt liest sich im Behälter wie allein', () => {
    expect(gescheitert('wieAllein')).toEqual([]);
  });

  it('die flache Form liest MarkdownCraft gleich', () => {
    expect(gescheitert('flachGleich')).toEqual([]);
  });

  it('CommonMark zeigt die eingerückte Form wie die flache', () => {
    expect(gescheitert('commonmark')).toEqual([]);
  });
});
