/**
 * Rundlauf der Markdown-Brücke mit dem echten Editor: laden -> speichern ist byte-genau, neu geschriebene
 * Blöcke folgen docs/FORMAT.md, unveränderte Blöcke bleiben nach Änderungen anderswo erhalten.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import beispiel from './korpus/Beispiel.md?raw';
import anleitung from './korpus/Anleitung.md?raw';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { hilfeQuellen } from '../src/inhalte/hilfe/index';

const UNTERSEITEN = [
  { titel: 'Erste', pfad: 'Seite/Erste.md', ort: 'Seite' },
  { titel: 'Zweite', pfad: 'Seite/Zweite.md', ort: 'Seite' },
];

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: (anfrage) => UNTERSEITEN.filter((s) => s.titel === anfrage),
  linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => UNTERSEITEN,
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string, k: EditorKontext = kontext): MarkdownCraftEditor {
  const e = erstelleEditor(document.createElement('div'), markdown, k);
  offen.push(e);
  return e;
}

/** Schreibt das Dokument ohne Rückgriff auf Originaltexte (prüft die Schreibweisen selbst). */
function frisch(e: MarkdownCraftEditor, doc: PMKnoten = e.tiptap.state.doc): string {
  const manager = e.tiptap.markdown!;
  return new MarkdownBruecke({ manager, kern: erstelleMarkedKern(), schema: e.tiptap.schema, rohblock: 'rohblock' }).frischSchreiben(doc);
}

/** Hängt Text an den Anfang des Blocks `index` der obersten Ebene. */
function blockAendern(e: MarkdownCraftEditor, index: number, text: string): void {
  let ziel = -1;
  e.tiptap.state.doc.forEach((_k, pos, i) => {
    if (i === index) ziel = pos;
  });
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(text, ziel + 1));
}

/** Knotenarten der obersten Ebene, ohne den leeren Absatz zum Weiterschreiben am Ende (steht nicht in der Datei). */
const typen = (e: MarkdownCraftEditor) => {
  const kinder = e.tiptap.getJSON().content ?? [];
  const letzter = kinder.at(-1);
  return (letzter?.type === 'paragraph' && !letzter.content?.length ? kinder.slice(0, -1) : kinder).map((k) => k.type);
};

/** Schreibweisen aus docs/FORMAT.md, für die dieses Paket zuständig ist (kanonische Form). */
const EIGENE_SCHREIBWEISEN: Record<string, string> = {
  betonung: '**fett**, *kursiv*, ~~durch~~ und `code`',
  unterstrichen: 'ganz <!-- kt:u -->unterstrichen<!-- /kt:u -->',
  markierung: 'eine ==Markierung== hier',
  markierungFarbig: ['grau', 'braun', 'orange', 'gelb', 'gruen', 'blau', 'lila', 'pink', 'rot'].map((f) => (f === 'gelb' ? '==gelb==' : `==${f}==<!-- kt:mark ${f} -->`)).join(' '),
  textfarbe: `Farben ${['grau', 'rot', 'blau'].map((f) => `<!-- kt:farbe ${f} -->${f}<!-- /kt:farbe -->`).join(' ')}`,
  status: '**FERTIG**<!-- kt:status gruen --> und **IN ARBEIT**<!-- kt:status gelb -->',
  ausrichtung: '<!-- kt:mitte -->\nMittig\n\n<!-- kt:rechts -->\n## Rechts',
  hochTief: 'x^2^ und H~2~O',
  codeInAuszeichnung: '**`name`**, *a `b`*, ==`x`==, ^`2`^ und [`code`](https://example.com)',
  linkRelativ: '[Titel](../Ordner/Seite.md#anker)',
  linkMitTitel: '[Titel](https://example.com "Titel")',
  linkAuto: 'Siehe <https://example.com> und https://example.org',
  wiki: '[[Seite]], [[Seite#Anker]] und [[Seite|Text]]',
  emoji: 'Hallo 👋 und 🚀',
  ueberschriften: '# Eins\n\n## Zwei\n\n### Drei\n\n#### Vier\n\n##### Fünf\n\n###### Sechs',
  listen: '- a\n- b\n  - c',
  nummeriert: '1. a\n2. b\n   1. c',
  aufgaben: '- [ ] offen\n- [x] erledigt',
  zitat: '> Zitat\n> zweite Zeile',
  trennlinie: '---',
  umbruch: 'erste\\\nzweite',
  hinweisbox: '> [!warning] Achtung\n> Text\n>\n> - Liste',
  hinweisboxGross: '> [!NOTE]\n> Notiz',
  hinweisboxAlias: '> [!danger]\n> Gefahr',
  hinweisboxUnbekannt: '> [!abstract] Kurz\n> Inhalt',
  aufklapper: ':::details Titel\n\nInhalt mit **fett**\n\n:::',
  aufklapperOffen: ':::details Offen <!-- kt:offen -->\n\nA\n\n:::',
  seitenumbruch: '<!-- kt:seitenumbruch -->',
  spalten: '::::spalten gleich\n\n:::spalte\n\nLinks\n\n:::\n\n:::spalte\n\nRechts\n\n:::\n\n::::',
  inhaltsverzeichnis: '[TOC]',
  unterseiten: '<!-- kt:unterseiten -->\n- [[Erste]]\n- [[Zweite]]\n<!-- /kt:unterseiten -->',
  rohHtml: '<div class="fremd">\n<b>roh</b>\n</div>',
  rohKommentar: '<!-- Kommentar -->',
  fussnote: 'Text mit Fußnote[^1].\n\n[^1]: Die Fußnote.',
  definitionsliste: 'Begriff\n: Erklärung',
  rohInline: 'Drücke <kbd>Strg</kbd> + <kbd>C</kbd>',
};

/** Weitere Zeilen aus docs/FORMAT.md, die andere Pakete lesen; hier zählt der wörtliche Erhalt. */
const FREMDE_SCHREIBWEISEN: Record<string, string> = {
  unterseitenFrueher: '<!-- kt:unterseiten -->\n- [Erste](Seite/Erste.md)\n- [Zweite](Seite/Zweite.md)\n<!-- /kt:unterseiten -->',
  formelText: 'Die Formel $E = mc^2$ und \\$5',
  // Ältere Formen: bleiben byte-genau, bis sich der Block ändert.
  statusAlt: '<span class="kt-status kt-gruen">FERTIG</span>',
  spaltenAlt: '<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\nLinks\n\n</div>\n<div class="kt-spalte">\n\nRechts\n\n</div>\n</div>',
  aufklapperAlt: '<details>\n  <summary>Titel</summary>\n\nInhalt mit **fett**\n\n</details>',
  seitenumbruchAlt: '<div class="kt-umbruch"></div>',
  ausrichtungAlt: '<div align="center">\n\nMittig\n\n</div>',
  farbenAlt: '<u>u</u> <mark class="kt-mark-blau">m</mark> <span class="kt-farbe-rot">f</span> a<br>b',
  code: '```js\nconst a = 1;\n```',
  formelBlock: '$$\n\\int_0^1 x\\,dx\n$$',
  mermaid: '```mermaid\n%%{init: {"theme": "dark"}}%%\n%% kt-scale: 1.5 %%\nflowchart LR\n  A --> B\n```',
  svg: '```svg w=300 align=center bg=#fff\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>\n```',
  tabelle: '| Links | Mitte | Rechts |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |',
  bild: '![Alt](assets/bild.png "width=60; align=center; caption=Text")',
  bildHtml: '<img src="assets/bild.png" width="300">',
  video: '![Film](assets/film.mp4 "width=80")',
  pdf: '![Plan](assets/plan.pdf "height=600")',
  anhang: '[bericht.zip](assets/bericht.zip "anhang")',
  einbettung: '[Video](https://www.youtube.com/watch?v=x "embed; height=450")',
  skizze: '![Skizze](assets/name.excalidraw.svg)',
  zeichnung: '![Zeichnung](assets/name.drawio.svg)',
};

describe('Schreibweisen aus FORMAT.md', () => {
  for (const [name, markdown] of Object.entries({ ...EIGENE_SCHREIBWEISEN, ...FREMDE_SCHREIBWEISEN })) {
    it(`${name}: laden und speichern ist byte-genau`, () => {
      for (const variante of [markdown, `${markdown}\n`, `${markdown.replace(/\n/g, '\r\n')}\r\n`]) {
        expect(editor(variante).markdown()).toBe(variante);
      }
    });
  }

  for (const [name, markdown] of Object.entries(EIGENE_SCHREIBWEISEN)) {
    it(`${name}: neu geschrieben in der Schreibweise der Datei`, () => {
      expect(frisch(editor(markdown))).toBe(`${markdown}\n`);
    });
  }

  it('alles in einer Datei: neu schreiben ist idempotent', () => {
    const alles = Object.values({ ...EIGENE_SCHREIBWEISEN, ...FREMDE_SCHREIBWEISEN }).join('\n\n');
    const einmal = frisch(editor(alles));
    expect(frisch(editor(einmal))).toBe(einmal);
  });

  it('Rohblöcke und Rohtext für Unbekanntes', () => {
    expect(typen(editor(EIGENE_SCHREIBWEISEN.rohHtml))).toEqual(['rohblock']);
    expect(typen(editor(EIGENE_SCHREIBWEISEN.definitionsliste))).toEqual(['rohblock']);
    expect(typen(editor(EIGENE_SCHREIBWEISEN.fussnote))).toEqual(['paragraph', 'rohblock']);
    const rohtexte: string[] = [];
    editor(EIGENE_SCHREIBWEISEN.rohInline).tiptap.state.doc.descendants((k) => {
      if (k.type.name === 'rohtext') rohtexte.push(k.attrs.quelle as string);
    });
    expect(rohtexte).toEqual(['<kbd>Strg</kbd>', '<kbd>C</kbd>']);
  });

  it('die neuen Bausteine erscheinen als eigene Knoten', () => {
    expect(typen(editor(EIGENE_SCHREIBWEISEN.hinweisbox))).toEqual(['hinweisbox']);
    expect(typen(editor(EIGENE_SCHREIBWEISEN.aufklapper))).toEqual(['details']);
    expect(typen(editor('[TOC]\n\n<!-- kt:seitenumbruch -->\n\n' + EIGENE_SCHREIBWEISEN.unterseiten))).toEqual([
      'inhaltsverzeichnis',
      'seitenumbruch',
      'unterseiten',
    ]);
    expect(editor('> [!danger]\n> x').tiptap.getJSON().content![0].attrs).toMatchObject({ typ: 'caution', schreibweise: 'danger' });
  });
});

describe('Tilde', () => {
  const marken = (markdown: string) =>
    (editor(markdown).tiptap.getJSON().content![0].content ?? []).flatMap((k) => (k.marks ?? []).map((m) => m.type));

  it('~x~ ist Tiefstellung, ~~x~~ Durchstreichen', () => {
    expect(marken('H~2~O')).toEqual(['subscript']);
    expect(marken('~~weg~~')).toEqual(['strike']);
    expect(marken('~a b~')).toEqual([]);
    expect(marken('~~a~~ und ~b~')).toEqual(['strike', 'subscript']);
  });
});

describe('Erhalt unveränderter Blöcke', () => {
  const eigenwillig = [
    'Einleitung',
    '',
    '* Stern',
    '* Liste',
    '',
    '',
    '',
    'Titel',
    '=====',
    '',
    '| a | b |',
    '|-|-|',
    '| lang | x |',
    '',
    '_kursiv_ und __fett__',
    'mit weichem Umbruch',
    '',
    '1) Klammer',
    '2) Liste',
  ].join('\n');

  it('ändert sich ein Block, bleiben alle anderen Zeichen für Zeichen gleich', () => {
    const e = editor(eigenwillig);
    blockAendern(e, 0, 'Neue ');
    expect(e.markdown()).toBe(eigenwillig.replace('Einleitung', 'Neue Einleitung'));
  });

  it('auch in der Mitte und am Ende, samt Leerzeilen dazwischen', () => {
    const e = editor(eigenwillig);
    blockAendern(e, 4, 'X');
    // Der eingefügte Buchstabe übernimmt die Kursivschrift; nur dieser Block wird neu geschrieben.
    expect(e.markdown()).toBe(eigenwillig.replace('_kursiv_ und __fett__\nmit', '*Xkursiv* und **fett**\nmit'));
  });

  it('neue Blöcke kommen mit Leerzeile dazwischen, vorhandene bleiben', () => {
    const e = editor('# A\n\nText\n');
    e.tiptap.commands.insertContentAt(e.tiptap.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'Neu' }] });
    expect(e.markdown()).toBe('# A\n\nText\n\nNeu\n');
  });

  it('gelöschte Blöcke hinterlassen keine Lücke', () => {
    const e = editor('A\n\nB\n\nC\n');
    const doc = e.tiptap.state.doc;
    const b = doc.child(0).nodeSize;
    e.tiptap.view.dispatch(e.tiptap.state.tr.delete(b, b + doc.child(1).nodeSize));
    expect(e.markdown()).toBe('A\n\nC\n');
  });

  it('Vorspann bleibt wörtlich', () => {
    const text = '---\ntitle:   "Seltsam"   \nliste:\n  - a\n---\n\n# Kopf\n\nText\n';
    const e = editor(text);
    blockAendern(e, 1, 'Mehr ');
    expect(e.markdown()).toBe(text.replace('Text', 'Mehr Text'));
    expect(typen(e)).toEqual(['heading', 'paragraph']);
  });

  it('CRLF und BOM bleiben, neue Teile bekommen das Zeilenende der Datei', () => {
    const text = '﻿# Kopf\r\n\r\n* a\r\n* b\r\n';
    const e = editor(text);
    expect(e.markdown()).toBe(text);
    blockAendern(e, 0, 'Neuer ');
    e.tiptap.commands.insertContentAt(e.tiptap.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'Ende' }] });
    expect(e.markdown()).toBe('﻿# Neuer Kopf\r\n\r\n* a\r\n* b\r\n\r\nEnde\r\n');
  });

  it('fehlender oder mehrfacher Schlussumbruch bleibt', () => {
    for (const text of ['A\n\nB', 'A\n\nB\n\n\n', '\n\nA\n']) {
      const e = editor(text);
      blockAendern(e, 0, 'X');
      expect(e.markdown()).toBe(text.replace('A', 'XA'));
    }
  });

  it('leere Datei bleibt leer, erster Inhalt bekommt einen Schlussumbruch', () => {
    const e = editor('');
    expect(e.markdown()).toBe('');
    e.tiptap.commands.insertContent('Hallo');
    expect(e.markdown()).toBe('Hallo\n');
  });

  it('nach dem Speichern gilt der geschriebene Stand als Original', () => {
    const e = editor('A\n\n\n\nB\n');
    blockAendern(e, 0, 'X');
    e.alsGespeichertMarkieren();
    blockAendern(e, 1, 'Y');
    expect(e.markdown()).toBe('XA\n\n\n\nYB\n');
  });
});

describe('Maskierung geänderter Absätze', () => {
  /** Setzt den Absatz auf `text` (wie getippt) und liest das geschriebene Markdown erneut. */
  function rundlauf(text: string) {
    const e = editor('x\n');
    e.tiptap.commands.insertContentAt({ from: 1, to: 2 }, text);
    const markdown = e.markdown();
    return { markdown, zurueck: editor(markdown).tiptap.getJSON().content![0].content };
  }

  it('wörtliches ==, ^ und $ bleibt Text', () => {
    const text = 'a ==b== ^c^ $f$ 2^10 a == b x^ y^ 5$ und 6$ ~d~';
    const { markdown, zurueck } = rundlauf(text);
    expect(markdown).toBe('a \\=\\=b== \\^c^ \\$f$ 2^10 a == b x^ y^ 5$ und 6$ \\~d\\~\n');
    expect(zurueck).toEqual([{ type: 'text', text }]);
  });

  it('ein Rückstrich vor dem Zeichen bleibt ein Rückstrich', () => {
    const { zurueck } = rundlauf('a\\^z^ und \\==m==');
    expect(zurueck).toEqual([{ type: 'text', text: 'a\\^z^ und \\==m==' }]);
  });

  it('Wiki-Links schreiben ihren Text wörtlich', () => {
    const e = editor('[[a_b]] und [[x_y|t_z]]\n');
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('n', 6));
    expect(e.markdown()).toBe('[[a_b]] unnd [[x_y|t_z]]\n');
  });
});

describe('Unterseiten-Liste', () => {
  const datei = 'A\n\n<!-- kt:unterseiten -->\n- [Alt](Seite/Alt.md)\n<!-- /kt:unterseiten -->\n';

  /** Kontext mit eigenen Unterseiten und Seiten des Bereichs (Suche nach genauem Titel). */
  function mitSeiten(unterseiten: typeof UNTERSEITEN, weitere: typeof UNTERSEITEN = []): EditorKontext {
    const alle = [...unterseiten, ...weitere];
    return { ...kontext, unterseiten: () => unterseiten, seitenSuchen: (anfrage) => alle.filter((s) => s.titel === anfrage) };
  }

  it('bleibt beim Öffnen wörtlich, wird bei einer Änderung aus dem Ordner erneuert (als Wiki-Links)', () => {
    const e = editor(datei);
    expect(e.markdown()).toBe(datei);
    expect(e.geaendert()).toBe(false);
    blockAendern(e, 0, 'X');
    expect(e.markdown()).toBe(`XA\n\n${EIGENE_SCHREIBWEISEN.unterseiten}\n`);
  });

  it('frühere Schreibweise mit denselben Unterseiten bleibt nach Änderungen anderswo wörtlich', () => {
    const frueher = `A\n\n${FREMDE_SCHREIBWEISEN.unterseitenFrueher}\n`;
    const e = editor(frueher);
    blockAendern(e, 0, 'X');
    expect(e.markdown()).toBe(`X${frueher}`);
    const crlf = editor(frueher.replace(/\n/g, '\r\n'));
    blockAendern(crlf, 0, 'X');
    expect(crlf.markdown()).toBe(`X${frueher}`.replace(/\n/g, '\r\n'));
  });

  it('Leerzeichen und Umlaute stehen im Titel wörtlich, ohne %20', () => {
    const k = mitSeiten([{ titel: 'Text gestalten', pfad: 'Schreiben/Text gestalten.md', ort: 'Schreiben' }]);
    const e = editor('A\n\n<!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n', k);
    blockAendern(e, 0, 'X');
    expect(e.markdown()).toBe('XA\n\n<!-- kt:unterseiten -->\n- [[Text gestalten]]\n<!-- /kt:unterseiten -->\n');
  });

  it('mehrdeutiger Titel: Pfad ohne Endung, ebenso wenn ein Begriff gleichen Namens woanders hinzeigt', () => {
    const kind = { titel: 'Text gestalten', pfad: 'Schreiben/Text gestalten.md', ort: 'Schreiben' };
    const zwilling = { titel: 'Text gestalten', pfad: 'Text gestalten.md', ort: '' };
    const leer = 'A\n\n<!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n';
    const erwartet = 'XA\n\n<!-- kt:unterseiten -->\n- [[Schreiben/Text gestalten]]\n<!-- /kt:unterseiten -->\n';

    const e = editor(leer, mitSeiten([kind], [zwilling]));
    blockAendern(e, 0, 'X');
    expect(e.markdown()).toBe(erwartet);

    const begriff = editor(leer, {
      ...mitSeiten([kind]),
      linkAufloesen: (ziel) => (ziel === 'Text gestalten' ? { art: 'seite', pfad: 'Handbuch.md' } : { art: 'seite', pfad: `${ziel}.md` }),
    });
    blockAendern(begriff, 0, 'X');
    expect(begriff.markdown()).toBe(erwartet);
  });

  it('Seite mit # in Titel und Pfad: relativer Markdown-Link mit %23, bleibt danach stehen', () => {
    const k = mitSeiten([{ titel: 'C#-Notizen', pfad: 'Seite/C#-Notizen.md', ort: 'Seite' }]);
    const e = editor('A\n\n<!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n', k);
    blockAendern(e, 0, 'X');
    const geschrieben = 'XA\n\n<!-- kt:unterseiten -->\n- [C#-Notizen](Seite/C%23-Notizen.md)\n<!-- /kt:unterseiten -->\n';
    expect(e.markdown()).toBe(geschrieben);
    const wieder = editor(geschrieben, k);
    blockAendern(wieder, 0, 'Y');
    expect(wieder.markdown()).toBe(`Y${geschrieben}`);
  });

  it('Ordnerseite (index.md) und Zeichen mit Sonderbedeutung', () => {
    const k = mitSeiten([
      { titel: 'Pläne', pfad: 'Seite/Pläne/index.md', ort: 'Seite' },
      { titel: 'A|B [neu]', pfad: 'Seite/A|B [neu].md', ort: 'Seite' },
    ]);
    const e = editor('<!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n\nA\n', k);
    blockAendern(e, 1, 'X');
    expect(e.markdown()).toBe('<!-- kt:unterseiten -->\n- [[Pläne]]\n- [[A\\|B \\[neu\\]]]\n<!-- /kt:unterseiten -->\n\nXA\n');
    expect(editor('', mitSeiten([{ titel: 'Pläne', pfad: 'Seite/Pläne/index.md', ort: 'Seite' }], [{ titel: 'Pläne', pfad: 'Pläne.md', ort: '' }])).tiptap
      .markdown!.serialize({ type: 'doc', content: [{ type: 'unterseiten' }] })).toContain('- [[Seite/Pläne]]');
  });
});

describe('Prüfmaterial der alten App', () => {
  for (const [name, text] of Object.entries({ 'Beispiel.md': beispiel, 'Anleitung.md': anleitung })) {
    it(`${name}: laden und speichern ist byte-genau`, () => {
      expect(editor(text).markdown()).toBe(text);
    });

    it(`${name}: Änderung der ersten Überschrift lässt den Rest unberührt`, () => {
      const e = editor(text);
      const erste = typen(e).indexOf('heading');
      blockAendern(e, erste, 'Neu: ');
      const vorher = text.split('\n');
      const nachher = e.markdown().split('\n');
      const zeile = vorher.findIndex((z) => z.startsWith('# '));
      expect(nachher[zeile]).toBe(vorher[zeile].replace('# ', '# Neu: '));
      expect(nachher.filter((_, i) => i !== zeile)).toEqual(vorher.filter((_, i) => i !== zeile));
    });

    it(`${name}: neu schreiben ist idempotent`, () => {
      const einmal = frisch(editor(text));
      expect(frisch(editor(einmal))).toBe(einmal);
    });
  }

  // Je Hilfeseite ein Test: Alle in einem Test liefen unter Last nahe an die Frist.
  const hilfeseiten = hilfeQuellen();
  it('Hilfeseiten: es gibt genug', () => {
    expect(hilfeseiten.length).toBeGreaterThan(20);
  });

  it.each(hilfeseiten.map((q) => [q.datei, q.text] as const))('Hilfeseite %s: laden und speichern ist byte-genau, auch mit CRLF', (_, text) => {
    expect(editor(text).markdown()).toBe(text);
    const crlf = text.replace(/\r?\n/g, '\r\n');
    expect(editor(crlf).markdown()).toBe(crlf);
  });

  it('Anleitung: Hinweisboxen und Vorspann werden erkannt', () => {
    const e = editor(anleitung);
    expect(typen(e).filter((t) => t === 'hinweisbox')).toHaveLength(3);
    expect(e.gliederung()[0]).toMatchObject({ ebene: 1, text: 'Willkommen bei MarkdownCraft', anker: 'willkommen-bei-markdowncraft' });
  });
});
