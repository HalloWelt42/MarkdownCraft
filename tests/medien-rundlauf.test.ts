/**
 * Rundlauf aller Medienformen aus FORMAT.md: laden, speichern, vergleichen, ein zweites Mal (Idempotenz).
 */
import { describe, expect, test } from 'vitest';
import { editorBauen, rundlauf } from './medien-hilfen';

const editor = editorBauen();

/** Formen, die genau so zurückkommen müssen. */
const UNVERAENDERT: [string, string][] = [
  ['Bild schlicht', '![Alt](assets/bild.png)'],
  ['Bild mit Breite', '![Alt](assets/bild.png "width=60")'],
  ['Bild rechts mit Unterschrift', '![Alt](assets/bild.png "width=40; align=right; caption=Ein Text; mit Semikolon")'],
  ['Bild mit Leerzeichen im Pfad', '![Alt](<assets/mein bild.png> "align=left")'],
  ['Bild mit Klammern im Alt-Text', '![Alt \\[1\\]](assets/b.png)'],
  ['Bild mit unbekanntem Titelteil', '![Alt](assets/b.png "width=50; zoom=2")'],
  ['Bild mit freiem Titel', '![Alt](assets/b.png "Ein Titel")'],
  ['Unterschrift nimmt den Rest', '![A](b.png "caption=Text; width=60")'],
  ['Bild im Text', 'Vorher ![x](a.png) nachher'],
  ['Externes Bild', '![Logo](https://example.org/logo.svg "width=20")'],
  ['Skizze', '![Skizze](assets/skizze.excalidraw.svg "width=80")'],
  ['Zeichnung', '![Zeichnung](assets/zeichnung.drawio.svg)'],
  ['Video', '![Film](assets/film.mp4 "width=80")'],
  ['Video links', '![Film](assets/film.webm "width=50; align=left")'],
  ['Audio', '![Ton](assets/ton.mp3)'],
  ['PDF', '![Plan](assets/plan.pdf "height=600")'],
  ['PDF ohne Höhe', '![Plan](assets/plan.pdf)'],
  ['Anhang', '[bericht.zip](assets/bericht.zip "anhang")'],
  ['Anhang mit Leerzeichen', '[Mein Bericht.docx](<assets/Mein Bericht.docx> "anhang")'],
  ['Einbettung', '[Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "embed; height=450")'],
  ['Einbettung ohne Höhe', '[Karte](https://www.openstreetmap.org/#map=15/52.52/13.40 "embed")'],
  ['Link mit Titel bleibt Link', '[Seite](andere.md "Titel")'],
  ['Anhang im Text bleibt Link', 'Siehe [d.zip](d.zip "anhang") hier'],
  ['Bild mit Pixelbreite', '![X](assets/x.png "width=300px")'],
  ['Status', 'Stand: **FERTIG**<!-- kt:status gruen --> heute'],
  ['Status mit Zeichen', '**A \\& B \\<C\\>**<!-- kt:status rot -->'],
  ['Status unbekannte Farbe', '**X**<!-- kt:status orange -->'],
  ['Emoji als Zeichen', 'Gut gemacht 🎉 und 👍🏽'],
  ['Spalten', "::::spalten links-schmal\n\n:::spalte\n\nLinks\n\n:::\n\n:::spalte\n\nRechts **fett**\n\n- a\n- b\n\n:::\n\n::::"],
  // Ein Zaun im Code zählt für die Länge mit: Programme, die Zäune nach der Länge paaren, kennen keinen Code.
  ['Spalten mit Medien und Code', ":::::spalten gleich\n\n:::spalte\n\n![x](y.png \"width=50\")\n\n:::\n\n::::spalte\n\n```\n:::\n```\n\n::::\n\n:::spalte\n\n[d.zip](d.zip \"anhang\")\n\n:::\n\n:::::"],
  ['Verschachtelte Spalten', "::::::spalten gleich\n\n:::::spalte\n\n::::spalten gleich\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::\n\n:::::\n\n:::spalte\n\nc\n\n:::\n\n::::::"],
  ['Bild im Zitat', '> ![a](b.png)'],
  ['Bild in Liste', '- ![a](b.png)\n- x'],
  ['Bild nach Absatzzeile', 'Absatz\n![a](b.png)'],
  ['Bild vor Überschrift', '![a](b.png)\n\n# Titel'],
];

/** Formen, die beim Speichern in die MarkdownCraft-Schreibweise wechseln. */
const NORMALISIERT: [string, string, string][] = [
  ['Standardausrichtung entfällt', '![A](b.png "width=60; align=center")', '![A](b.png "width=60")'],
  ['Großschreibung im Titel', '![A](b.png "Width=60; Align=Right")', '![A](b.png "width=60; align=right")'],
  ['Bild vor Überschrift ohne Leerzeile', '![a](b.png)\n# Titel', '![a](b.png)\n\n# Titel'],
  ['img mit Prozent', '<img src="x.png" width="50%">', '![](x.png "width=50")'],
  // ältere HTML-Formen werden ohne HTML geschrieben.
  ['Spalten ohne Layout', '<div class="kt-spalten">\n<div class="kt-spalte">\n\na\n\n</div>\n<div class="kt-spalte">\n\nb\n\n</div>\n</div>', "::::spalten gleich\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::"],
  ['Spalten ohne Layout im Zaun', '::::spalten\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::', "::::spalten gleich\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::"],
  ['img mit Pixelbreite', '<img src="assets/x.png" alt="X" width="300">', '![X](assets/x.png "width=300px")'],
  ['Status alt', 'Stand: <span class="kt-status kt-gruen">FERTIG</span> heute', 'Stand: **FERTIG**<!-- kt:status gruen --> heute'],
  ['Status alt mit Zeichen', '<span class="kt-status kt-rot">A &amp; B &lt;C&gt;</span>', '**A \\& B \\<C\\>**<!-- kt:status rot -->'],
  ['Status leer entfällt', 'a<span class="kt-status kt-grau"></span>b', 'ab'],
];

describe('Rundlauf Medien', () => {
  test.each(UNVERAENDERT)('%s', (_name, markdown) => {
    const einmal = rundlauf(editor, markdown);
    expect(einmal).toBe(markdown);
    expect(rundlauf(editor, einmal)).toBe(einmal);
  });

  test.each(NORMALISIERT)('%s', (_name, markdown, erwartet) => {
    const einmal = rundlauf(editor, markdown);
    expect(einmal).toBe(erwartet);
    expect(rundlauf(editor, einmal)).toBe(erwartet);
  });
});

describe('Erkennung der Knoten', () => {
  const typen = (markdown: string) => (editor.markdown!.parse(markdown).content ?? []).map((knoten) => knoten.type);

  test('Endung bestimmt die Medienart', () => {
    expect(typen('![a](x.png)')).toEqual(['bild']);
    expect(typen('![a](x.MP4?raw=1)')).toEqual(['video']);
    expect(typen('![a](x.ogg)')).toEqual(['audio']);
    expect(typen('![a](x.pdf)')).toEqual(['pdf']);
    expect(typen('![a](data:image/png;base64,AAAA)')).toEqual(['bild']);
  });

  test('Schlüsselwort im Linktitel', () => {
    expect(typen('[a](x.zip "anhang")')).toEqual(['anhang']);
    expect(typen('[a](https://x.de "embed")')).toEqual(['einbettung']);
    expect(typen('[a](https://x.de "Embed; height=300")')).toEqual(['einbettung']);
    expect(typen('[a](https://x.de "anderes")')).toEqual(['paragraph']);
  });

  test('eingerückter Code bleibt Code', () => {
    expect(typen('    ![a](x.png)')).toEqual(['codeBlock']);
  });

  test('Attribute aus dem Titel', () => {
    const [bild] = editor.markdown!.parse('![A](b.png "width=40; align=right; caption=C")').content ?? [];
    expect(bild.attrs).toMatchObject({ src: 'b.png', alt: 'A', breite: 40, ausrichtung: 'right', unterschrift: 'C' });
  });

  test('Spalten mit Layout und Inhalt', () => {
    const [spalten] = editor.markdown!.parse('<div class="kt-spalten" data-layout="mitte-breit">\n<div class="kt-spalte">\n\na\n\n</div>\n<div class="kt-spalte">\n\n</div>\n<div class="kt-spalte">\n\nc\n\n</div>\n</div>').content ?? [];
    expect(spalten.type).toBe('spalten');
    expect(spalten.attrs?.layout).toBe('mitte-breit');
    expect(spalten.content?.map((spalte) => spalte.content?.[0]?.type)).toEqual(['paragraph', 'paragraph', 'paragraph']);
  });

  test('Spalten mit nur einer Spalte bleiben unberührt', () => {
    const md = '<div class="kt-spalten">\n<div class="kt-spalte">\n\na\n\n</div>\n</div>';
    expect(typen(md)).not.toContain('spalten');
  });
});

describe('Neue Inhalte schreiben', () => {
  test('Knoten aus Befehlen erzeugen die Schreibweise aus FORMAT.md', () => {
    editor.commands.setContent({
      type: 'doc',
      content: [
        { type: 'bild', attrs: { src: 'assets/a b.png', alt: 'Foto', breite: 60, ausrichtung: 'left', unterschrift: 'Unter' } },
        { type: 'video', attrs: { src: 'assets/v.mp4', titel: 'Film' } },
        { type: 'pdf', attrs: { src: 'assets/p.pdf', titel: 'Plan', hoehe: 480 } },
        { type: 'anhang', attrs: { href: 'assets/d.zip', name: 'd.zip', groesse: 1234 } },
        { type: 'einbettung', attrs: { url: 'https://vimeo.com/123', titel: 'Video', hoehe: 300 } },
        { type: 'paragraph', content: [{ type: 'status', attrs: { farbe: 'blau', text: 'IN ARBEIT' } }] },
      ],
    });
    expect(editor.getMarkdown().trim()).toBe(
      [
        '![Foto](<assets/a b.png> "width=60; align=left; caption=Unter")',
        '![Film](assets/v.mp4)',
        '![Plan](assets/p.pdf "height=480")',
        '[d.zip](assets/d.zip "anhang")',
        '[Video](https://vimeo.com/123 "embed; height=300")',
        '**IN ARBEIT**<!-- kt:status blau -->',
      ].join('\n\n'),
    );
  });

  test('leere Einbettung schreibt nichts', () => {
    editor.commands.setContent({ type: 'doc', content: [{ type: 'einbettung' }, { type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] });
    expect(editor.getMarkdown().trim()).toBe('x');
  });

  test('Anführungszeichen in der Unterschrift werden maskiert', () => {
    editor.commands.setContent({ type: 'doc', content: [{ type: 'bild', attrs: { src: 'b.png', alt: '', unterschrift: 'Ein "Zitat"' } }] });
    const md = editor.getMarkdown().trim();
    expect(md).toBe('![](b.png "caption=Ein \\"Zitat\\"")');
    expect(rundlauf(editor, md)).toBe(md);
  });
});
