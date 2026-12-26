/**
 * Blöcke, die ihren Inhalt aus dem Umfeld beziehen: Inhaltsverzeichnis `[TOC]` (aus den Überschriften)
 * und Unterseiten-Liste zwischen `<!-- kt:unterseiten -->`-Marken (aus dem Ordner über den Kontext; je Unterseite
 * ein Wiki-Link). Dazu der Seitenumbruch `<!-- kt:seitenumbruch -->` (gelesen auch die ältere Hülle `<div class="kt-umbruch"></div>`).
 */
import { Node, type Editor } from '@tiptap/core';
import type { EditorKontext, SeitenTreffer } from '../../vertrag';
import {
  findeUnterseiten,
  INHALTSVERZEICHNIS_MARKE,
  istInhaltsverzeichnis,
  istSeitenumbruch,
  SEITENUMBRUCH,
  UNTERSEITEN_ANFANG,
  UNTERSEITEN_ENDE,
  wikiLinkSchreiben,
  zeilenAnfangVon,
} from '../../../markdown/dialekt';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { Grundabsatz } from './absatz';
import { element, symbol } from './dom';
import { seitenWikiZiel } from './links';
import { springeZuAnker } from './klappen';
import { ueberschriftenListe } from './ueberschriften';
import { startVorwaerts } from '../../../markdown/startsuche';

/**
 * Absatz, der `[TOC]` allein in einer Zeile als Inhaltsverzeichnis liest. Ein Bild allein bleibt im Absatz: Tiptap
 * packte es aus, und wo keine Medienzeile greift (erster Block eines Behälters in einem Listenpunkt), stünde ein Bild
 * im Text ohne Absatz da und der ganze Block fiele auf den Rohblock zurück.
 */
export const AbsatzMitVerzeichnis = Grundabsatz.extend({
  parseMarkdown(token, helpers) {
    if (istInhaltsverzeichnis(token.raw ?? '')) return helpers.createNode('inhaltsverzeichnis');
    const tokens = token.tokens ?? [];
    if (tokens.length === 1 && tokens[0].type === 'image') return helpers.createNode('paragraph', undefined, helpers.parseInline(tokens));
    return this.parent?.(token, helpers) ?? [];
  },
});

/** Liste, die sich bei jeder Änderung des Dokuments neu zeichnet, bis die Ansicht entfernt wird. */
function lebendeListe(editor: Editor, klasse: string, zeichnen: (liste: HTMLElement) => void) {
  const liste = element('div', `${klasse}-liste`);
  const neu = () => zeichnen(liste);
  editor.on('update', neu);
  neu();
  return { liste, abmelden: () => editor.off('update', neu) };
}

function eintragKnopf(text: string, klasse: string, ausfuehren: () => void): HTMLButtonElement {
  const knopf = element('button', klasse, text);
  knopf.type = 'button';
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', (e) => {
    e.preventDefault();
    ausfuehren();
  });
  return knopf;
}

export const Inhaltsverzeichnis = Node.create({
  name: 'inhaltsverzeichnis',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'nav[data-inhaltsverzeichnis]' }];
  },

  renderHTML() {
    return ['nav', { 'data-inhaltsverzeichnis': '', class: 'kt-verzeichnis' }];
  },

  renderMarkdown: () => INHALTSVERZEICHNIS_MARKE,

  addNodeView() {
    return ({ editor }) => {
      const { liste, abmelden } = lebendeListe(editor, 'kt-verzeichnis', (ziel) => {
        const eintraege = ueberschriftenListe(editor.state.doc).map((u) => {
          const knopf = eintragKnopf(u.text, 'kt-verzeichnis-eintrag', () => springeZuAnker(editor, u.anker));
          knopf.dataset.ebene = String(u.ebene);
          // Ziel des Eintrags; die Druckansicht macht daraus einen Sprung im Dokument.
          knopf.dataset.anker = u.anker;
          return knopf;
        });
        ziel.replaceChildren(...(eintraege.length ? eintraege : [element('span', 'kt-gedimmt', T.inhaltsverzeichnis.leer)]));
      });
      const kopf = element('div', 'kt-verzeichnis-kopf', symbol('fa-solid fa-list'), T.inhaltsverzeichnis.titel);
      const dom = element('nav', 'kt-verzeichnis', kopf, liste);
      dom.dataset.inhaltsverzeichnis = '';
      return { dom, destroy: abmelden, stopEvent: (e) => e.target instanceof HTMLButtonElement, ignoreMutation: () => true };
    };
  },
});

/** Eintrag als relativer Markdown-Link (`[Titel](Ordner/Seite%20A.md)`), so wie frühere Fassungen die Liste schrieben. */
function markdownZeile(titel: string, link: string): string {
  return `- [${titel.replace(/([\\[\]])/g, '\\$1')}](${link})`;
}

const fruehereZeile = (kontext: EditorKontext, seite: SeitenTreffer): string => markdownZeile(seite.titel, kontext.linkAufSeite(seite.pfad));

/**
 * Zeilen der Linkliste in der heutigen Schreibweise: `- [[Titel]]`, bei mehrdeutigem Titel `- [[Pfad]]`. Eine Seite,
 * die kein Wiki-Link treffen kann (`#` in Titel und Pfad), steht als relativer Markdown-Link da, `#` als `%23`.
 */
function unterseitenZeilen(kontext: EditorKontext, seiten: SeitenTreffer[]): string[] {
  return seiten.map((s) => {
    const ziel = seitenWikiZiel(kontext, s);
    if (ziel !== null) return `- ${wikiLinkSchreiben(ziel)}`;
    return markdownZeile(s.titel, kontext.linkAufSeite(s.pfad).replace(/#/g, '%23'));
  });
}

/** Linkliste der Unterseiten in der Schreibweise der Datei. */
function unterseitenMarkdown(kontext: EditorKontext, seiten: SeitenTreffer[]): string {
  return [UNTERSEITEN_ANFANG, ...unterseitenZeilen(kontext, seiten), UNTERSEITEN_ENDE].join('\n');
}

/**
 * Nennt die Liste in der Datei (`original`, ganzer Block) noch genau die Unterseiten, heute oder in der früheren
 * Schreibweise? Dann bleibt sie wörtlich; umgeschrieben wird sie erst, wenn sich die Unterseiten ändern.
 */
export function unterseitenNochAktuell(kontext: EditorKontext, original: string): boolean {
  const liste = findeUnterseiten(original)?.liste;
  if (liste === undefined) return false;
  const seiten = kontext.unterseiten();
  return liste === unterseitenZeilen(kontext, seiten).join('\n') || liste === seiten.map((s) => fruehereZeile(kontext, s)).join('\n');
}

export function unterseitenListe(kontext: EditorKontext) {
  return Node.create({
    name: 'unterseiten',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,

    parseHTML() {
      return [{ tag: 'nav[data-unterseiten]' }];
    },

    renderHTML() {
      return ['nav', { 'data-unterseiten': '', class: 'kt-verzeichnis' }];
    },

    markdownTokenName: 'unterseiten',
    markdownTokenizer: {
      name: 'unterseiten',
      level: 'block',
      start: startVorwaerts((src: string) => zeilenAnfangVon(src, /<!-- kt:unterseiten -->/)),
      tokenize(src) {
        const treffer = findeUnterseiten(src);
        return treffer ? { type: 'unterseiten', raw: treffer.raw, text: treffer.liste } : undefined;
      },
    },
    parseMarkdown: (_token, helpers) => helpers.createNode('unterseiten'),
    renderMarkdown: () => unterseitenMarkdown(kontext, kontext.unterseiten()),

    addNodeView() {
      return ({ editor }) => {
        const { liste, abmelden } = lebendeListe(editor, 'kt-verzeichnis', (ziel) => {
          const seiten = kontext.unterseiten();
          const eintraege = seiten.map((s) =>
            eintragKnopf(s.titel, 'kt-verzeichnis-eintrag', () => kontext.linkOeffnen(kontext.linkAufSeite(s.pfad))),
          );
          ziel.replaceChildren(...(eintraege.length ? eintraege : [element('span', 'kt-gedimmt', T.unterseiten.leer)]));
        });
        const kopf = element('div', 'kt-verzeichnis-kopf', symbol('fa-solid fa-folder-tree'), T.unterseiten.titel);
        const dom = element('nav', 'kt-verzeichnis', kopf, liste);
        dom.dataset.unterseiten = '';
        return { dom, destroy: abmelden, stopEvent: (e) => e.target instanceof HTMLButtonElement, ignoreMutation: () => true };
      };
    },
  });
}

export const Seitenumbruch = Node.create({
  name: 'seitenumbruch',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  priority: 50,

  parseHTML() {
    return [{ tag: 'div.kt-umbruch' }];
  },

  renderHTML() {
    return ['div', { class: 'kt-umbruch', 'data-beschriftung': T.seitenumbruch }];
  },

  markdownTokenName: 'html',
  parseMarkdown: (token, helpers) => (token.block && istSeitenumbruch(token.raw ?? '') ? helpers.createNode('seitenumbruch') : []),
  renderMarkdown: () => SEITENUMBRUCH,
});
