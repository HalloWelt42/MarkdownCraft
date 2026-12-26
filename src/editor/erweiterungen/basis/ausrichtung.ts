/**
 * Ausrichtung von Absätzen und Überschriften (links, Mitte, rechts, Blocksatz) über die Tiptap-Erweiterung
 * text-align mit `setTextAlign` und `unsetTextAlign`. Tastenkürzel vergibt sie keine (Befehlsregister).
 *
 * Datei: Markdown kennt keine Ausrichtung. Sie steht als Notiz in der Zeile vor dem Absatz oder der Überschrift
 * (`<!-- kt:mitte -->`); der Block bleibt Markdown (Wiki-Links, Formeln, Status, alles), andere Leser zeigen
 * ihn links. Links ist die Vorgabe und steht ohne Notiz. Gelesen wird auch die ältere Hülle `<div align="center">`.
 *
 * Ohne Ausrichtung bleiben Absätze in Tabellenzellen (dort richtet die Spalte aus) und direkt in Listenpunkten
 * (die Hülle bräche dort die Liste); der Befehl lässt sie aus und ist ohne andere Blöcke nicht verfügbar.
 */
import { Extension, type JSONContent } from '@tiptap/core';
import Heading from '@tiptap/extension-heading';
import TextAlign, { type TextAlignOptions } from '@tiptap/extension-text-align';
import type { EditorState } from '@tiptap/pm/state';
import {
  AUSRICHTUNG_ANFANG,
  AUSRICHTUNGEN,
  ausrichtungSchreiben,
  findeAusrichtung,
  findeAusrichtungsNotiz,
  zeilenAnfangVon,
  type Ausrichtung,
} from '../../../markdown/dialekt';
import { AbsatzMitVorschau } from './linkvorschau';
import { innereBloecke } from '../../../markdown/marked';
import { startVorwaerts } from '../../../markdown/startsuche';
import { ueberschriftMaskieren } from '../../../markdown/maskierung';

const TYPEN = ['paragraph', 'heading'];

/** Token-Arten von marked, die eine Ausrichtung tragen dürfen. */
const TOKEN_ARTEN = new Set(['paragraph', 'heading']);

function istAusrichtung(wert: unknown): wert is Ausrichtung {
  return typeof wert === 'string' && (AUSRICHTUNGEN as readonly string[]).includes(wert);
}

/** Ausrichtung, die eine Hülle braucht (links ist die Vorgabe). */
function huelleNoetig(wert: unknown): wert is Exclude<Ausrichtung, 'left'> {
  return istAusrichtung(wert) && wert !== 'left';
}

/** Eltern, in denen ein Absatz keine Hülle tragen kann. */
const LISTEN_PUNKTE = new Set(['listItem', 'taskItem']);

/** Kann der Block an `pos` eine Ausrichtung tragen (nicht in Tabellenzellen, nicht direkt im Listenpunkt)? */
function ausrichtbar(state: EditorState, pos: number): boolean {
  const $pos = state.doc.resolve(pos);
  if (LISTEN_PUNKTE.has($pos.parent.type.name)) return false;
  for (let tiefe = $pos.depth; tiefe > 0; tiefe--) {
    const rolle = $pos.node(tiefe).type.spec.tableRole;
    if (rolle === 'cell' || rolle === 'header_cell') return false;
  }
  return true;
}

/** Absätze und Überschriften der Auswahl, die sich ausrichten lassen. */
export function ausrichtbareBloecke(state: EditorState): number[] {
  const stellen: number[] = [];
  for (const { $from, $to } of state.selection.ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (knoten, pos) => {
      if (!TYPEN.includes(knoten.type.name)) return true;
      if (ausrichtbar(state, pos) && !stellen.includes(pos)) stellen.push(pos);
      return false;
    });
  }
  return stellen;
}

/**
 * Markdown eines Absatzes oder einer Überschrift, mit Notiz davor, wenn er ausgerichtet ist. Direkt im Listenpunkt
 * (etwa aus eingefügtem HTML) bleibt es ohne Notiz, wie in FORMAT.md.
 */
function mitHuelle(node: JSONContent, markdown: string, eltern: string | undefined): string {
  const ausrichtung = node.attrs?.textAlign;
  const inhalt = markdown.replace(/\n+$/, '');
  if (!huelleNoetig(ausrichtung) || inhalt.trim() === '' || (eltern !== undefined && LISTEN_PUNKTE.has(eltern))) return markdown;
  return ausrichtungSchreiben(ausrichtung, inhalt);
}

/**
 * Ausrichtung, Leser der Hülle und die Absatz- und Überschriftenknoten, die sie schreiben.
 */
export function ausrichtungsTeile() {
  const Ausrichtung = TextAlign.extend<TextAlignOptions>({
    addKeyboardShortcuts: () => ({}),
    addCommands() {
      return {
        ...this.parent?.(),
        setTextAlign:
          (wert: string) =>
          ({ state, tr, dispatch }) => {
            if (!istAusrichtung(wert)) return false;
            const stellen = ausrichtbareBloecke(state);
            if (stellen.length === 0) return false;
            if (dispatch) for (const pos of stellen) tr.setNodeAttribute(pos, 'textAlign', wert === 'left' ? null : wert);
            return true;
          },
      };
    },
  }).configure({ types: TYPEN, alignments: [...AUSRICHTUNGEN], defaultAlignment: null });

  const Leser = Extension.create({
    name: 'ausrichtungLeser',
    markdownTokenName: 'ausrichtung',
    markdownTokenizer: {
      name: 'ausrichtung',
      level: 'block',
      start: startVorwaerts((src: string) => zeilenAnfangVon(src, AUSRICHTUNG_ANFANG)),
      tokenize(src, _tokens, lexer) {
        const notiz = findeAusrichtungsNotiz(src);
        if (notiz) {
          // Der Block direkt nach der Notiz: der erste Block bis zur nächsten Leerzeile.
          const rest = src.slice(notiz.raw.length);
          const block = /^(?:(?!\n[ \t]*(?:\n|$))[\s\S])*\n?/.exec(rest)![0];
          const erster = innereBloecke(lexer, block).find((t) => t.type !== 'space');
          if (!erster || !TOKEN_ARTEN.has(erster.type ?? '') || !rest.startsWith(erster.raw ?? '\0')) return undefined;
          return { type: 'ausrichtung', raw: notiz.raw + erster.raw, ausrichtung: notiz.ausrichtung, tokens: [erster] };
        }
        const treffer = findeAusrichtung(src);
        if (!treffer) return undefined;
        const bloecke = innereBloecke(lexer, treffer.inhalt).filter((t) => t.type !== 'space');
        if (bloecke.length !== 1 || !TOKEN_ARTEN.has(bloecke[0].type ?? '')) return undefined;
        return { type: 'ausrichtung', raw: treffer.raw, ausrichtung: treffer.ausrichtung, tokens: bloecke };
      },
    },
    parseMarkdown: (token, helpers) => {
      const knoten = helpers.parseChildren(token.tokens ?? []);
      const ausrichtung = huelleNoetig(token.ausrichtung) ? token.ausrichtung : null;
      return knoten.map((k) => (TYPEN.includes(k.type ?? '') ? { ...k, attrs: { ...k.attrs, textAlign: ausrichtung } } : k));
    },
  });

  const Absatz = AbsatzMitVorschau.extend({
    renderMarkdown(node, helpers, kontext) {
      return mitHuelle(node, this.parent?.(node, helpers, kontext) ?? '', kontext?.parentType ?? undefined);
    },
  });

  // Text der Überschrift maskiert wie in src/markdown/maskierung.ts (Rauten am Ende, Leerraum am Anfang).
  const Ueberschrift = Heading.extend({
    renderMarkdown(node, helpers, kontext) {
      const ebene = Number(node.attrs?.level ?? 1);
      const markdown = node.content ? `${'#'.repeat(ebene)} ${ueberschriftMaskieren(helpers.renderChildren(node.content))}` : '';
      return mitHuelle(node, markdown, kontext?.parentType ?? undefined);
    },
  }).configure({ levels: [1, 2, 3, 4, 5, 6] });

  return [Ausrichtung, Leser, Absatz, Ueberschrift];
}
