/**
 * Tabellenknoten: Tabelle, Zeile, Zelle, Kopfzelle mit Zellfarbe, Markdown als GFM mit Notiz,
 * Spaltenbreite ziehen (nur Anzeige), Tab springt zur nächsten Zelle (aus der Tabellenerweiterung), Strg/Cmd+A wählt
 * erst den Zellinhalt, Sortieren per Kopfzelle im Lesemodus (nur Anzeige). Eine Zelle hält genau einen Absatz, Enter
 * setzt dort einen Zeilenumbruch.
 */
import { Extension, type JSONContent, type MarkdownToken, type MarkdownTokenizer } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import type { ErweiterungsPaket } from '../../../vertrag';
import { alsTextEinfuegen, nurTextAn } from '../../../textstelle';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { HaftendeKopfzeile } from './kopfzeile';
import { TabellenSortierung } from './sortieren';
import { TabellenGriffe } from './griffe';
import { zeileDarueber, zeileDarunter } from './zeilen';
import { zellinhaltWaehlen } from './zellauswahl';
import { startVorwaerts } from '../../../../markdown/startsuche';
import {
  farbeAusKlasse,
  notizFolgtVielleicht,
  htmlTabelleTokenisieren,
  htmlTabelleZuDokument,
  istZellFarbe,
  notizAnhaengen,
  notizAnwenden,
  tabelleSchreiben,
  ZELL_KLASSE,
  type HtmlTabellenToken,
  type TabellenToken,
} from './markdown';

/** Mindestbreite einer Spalte beim Ziehen in rem. */
const ZELLE_MIN_REM = 3;

function remInPixel(rem: number): number {
  if (typeof document === 'undefined') return rem * 16;
  const groesse = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return rem * (Number.isFinite(groesse) && groesse > 0 ? groesse : 16);
}

const farbAttribut = {
  farbe: {
    default: null,
    parseHTML: (el: HTMLElement) => farbeAusKlasse(el.getAttribute('class')),
    renderHTML: (attrs: Record<string, unknown>) => (istZellFarbe(attrs.farbe) ? { class: `${ZELL_KLASSE}${attrs.farbe}` } : {}),
  },
};

/** Was GFM in einer Zelle fasst: genau ein Absatz (Text, Auszeichnung, Formel und Bild im Text, Umbrüche). */
const ZELL_INHALT = 'paragraph';

const Zelle = TableCell.extend({
  content: ZELL_INHALT,
  addAttributes() {
    return { ...this.parent?.(), ...farbAttribut };
  },
});

const Kopfzelle = TableHeader.extend({
  content: ZELL_INHALT,
  addAttributes() {
    return { ...this.parent?.(), ...farbAttribut };
  },
});

const gfmLeser = Table.config.markdownTokenizer as MarkdownTokenizer;
const gfmZuDokument = Table.config.parseMarkdown!;
/** Die ersten `anzahl` Zeilen von `src`. */
function ersteZeilen(src: string, anzahl: number): string {
  let ende = -1;
  for (let i = 0; i < anzahl; i++) {
    ende = src.indexOf('\n', ende + 1);
    if (ende < 0) return src;
  }
  return src.slice(0, ende);
}

/** Liest der Tokenizer gerade selbst die Tabelle (über `blockTokens`), greift er dort nicht noch einmal. */
let imLesen = false;

const Tabelle = Table.extend({
  renderMarkdown: (node, h) => tabelleSchreiben(node, h),
  // Die GFM-Tabelle liest Tiptap oder marked; gehört eine Notiz darunter, liest dieser Tokenizer beides zusammen.
  markdownTokenizer: {
    ...gfmLeser,
    // Tiptap teilt dafür den ganzen Rest der Datei in Zeilen, sieht aber nur die ersten zwei an.
    start: (src) => (gfmLeser.start as (src: string) => number)(ersteZeilen(src, 2)),
    tokenize: (src, tokens, lexer) => {
      const eigen = gfmLeser.tokenize(src, tokens, lexer) ?? undefined;
      if (imLesen || !notizFolgtVielleicht(src)) return eigen;
      imLesen = true;
      let token: MarkdownToken | undefined;
      try {
        token = eigen ?? lexer.blockTokens(src.split(/\n[ \t]*\n/)[0])[0];
      } finally {
        imLesen = false;
      }
      return token?.type === 'table' ? notizAnhaengen(token, src) : eigen;
    },
  },
  parseMarkdown: (token, h) => {
    const tabelle = gfmZuDokument.call(undefined as never, token, h) as JSONContent;
    const notiz = (token as TabellenToken).ktNotiz;
    return notiz ? notizAnwenden(tabelle, notiz) : tabelle;
  },
  // Neue Zeilen übernehmen die Ausrichtung ihrer Spalte, damit die Tabelle Markdown bleibt.
  addCommands() {
    return {
      ...this.parent?.(),
      addRowBefore: () => ({ state, dispatch }) => zeileDarueber(state, dispatch),
      addRowAfter: () => ({ state, dispatch }) => zeileDarunter(state, dispatch),
    };
  },
  // Strg/Cmd+A wählt in einer Zelle erst deren Inhalt, beim zweiten Druck das Dokument.
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      'Mod-a': () => zellinhaltWaehlen(this.editor.state, this.editor.view.dispatch),
    };
  },
});

/** Liest alte HTML-Tabellen `<table class="kt-tabelle">` aus dem Markdown; gespeichert werden sie als GFM. */
const HtmlTabelle = Extension.create({
  name: 'ktHtmlTabelle',
  markdownTokenName: 'ktHtmlTabelle',
  markdownTokenizer: {
    name: 'ktHtmlTabelle',
    level: 'block',
    start: startVorwaerts((src: string) => {
      const stelle = src.search(/\n {0,3}<table[\s>]/i);
      return stelle < 0 ? -1 : stelle + 1;
    }),
    tokenize: (src, _tokens, lexer) => htmlTabelleTokenisieren(src, lexer),
  },
  parseMarkdown: (token, h) => htmlTabelleZuDokument(token as HtmlTabellenToken, h),
});

/**
 * Regeln für Zellen, die genau einen Absatz fassen: Enter setzt einen Zeilenumbruch, eingefügte und
 * abgelegte Blöcke kommen als Text. Mit niedrigem Vorrang, damit Vorschlagslisten (Slash, Emoji) Enter vorher bekommen.
 */
const ZellRegeln = Extension.create({
  name: 'ktZellRegeln',
  priority: 50,
  addKeyboardShortcuts() {
    return {
      // Eine Zellauswahl bleibt Sache der Tabellenbefehle; Enter dort ersetzte sonst den Inhalt aller Zellen.
      Enter: () => {
        const { selection } = this.editor.state;
        return !(selection instanceof CellSelection) && nurTextAn(selection.$from) && this.editor.commands.setHardBreak();
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('ktZellRegeln'),
        props: {
          transformPasted: (slice, view) => (nurTextAn(view.state.selection.$from) ? alsTextEinfuegen(slice, view.state.schema) : slice),
        },
      }),
    ];
  },
});

export function tabellenErweiterungen(): ErweiterungsPaket['erweiterungen'] {
  const tabelle = Tabelle.configure({
    resizable: true,
    lastColumnResizable: true,
    cellMinWidth: remInPixel(ZELLE_MIN_REM),
    HTMLAttributes: { class: 'kt-tabelle' },
  });
  return [tabelle, TableRow, Zelle, Kopfzelle, HtmlTabelle, ZellRegeln, TabellenGriffe, HaftendeKopfzeile, TabellenSortierung];
}
