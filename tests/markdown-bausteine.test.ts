import { describe, expect, it } from 'vitest';
import { ankerAusText, ankerFuerTexte } from '../src/markdown/anker';
import {
  findeAufklapper,
  findeFussnotenVerweis,
  findeHochgestellt,
  findeHtmlHuelle,
  findeRohesInlineHtml,
  findeTiefgestellt,
  findeUnterseiten,
  findeWikiLink,
  hinweisKopfLesen,
  hinweisTypLesen,
  hinweisTypSchreiben,
  istPalettenHtmlBlock,
  zeilenAnfangVon,
} from '../src/markdown/dialekt';
import { erstelleMarkedKern } from '../src/markdown/marked';
import { mitZeilenende, zerlegeText } from '../src/markdown/textform';
import { vorspannLaenge } from '../src/markdown/vorspann';
import { seitenFelderLesen } from '../src/markdown/eigenschaften';

describe('Anker nach GitHub-Regel', () => {
  it('klein, Satzzeichen weg, Umlaute bleiben, Leerzeichen werden Bindestriche', () => {
    expect(ankerAusText('Hallo Welt!')).toBe('hallo-welt');
    expect(ankerAusText('Größe & Gewicht')).toBe('größe--gewicht');
    expect(ankerAusText('API v2.0 (neu)')).toBe('api-v20-neu');
    expect(ankerAusText('snake_case und kebab-case')).toBe('snake_case-und-kebab-case');
    expect(ankerAusText('Emoji 🚀 drin')).toBe('emoji--drin');
  });

  it('Doppelte bekommen -1, -2 und weichen bestehenden Ankern aus', () => {
    expect(ankerFuerTexte(['A', 'A', 'A'])).toEqual(['a', 'a-1', 'a-2']);
    expect(ankerFuerTexte(['A', 'A-1', 'A'])).toEqual(['a', 'a-1', 'a-2']);
  });
});

describe('Textform', () => {
  it('erkennt BOM und CRLF und führt Stellen auf das Original zurück', () => {
    const z = zerlegeText('﻿a\r\nb\r\n\r\nc');
    expect(z.bom).toBe(true);
    expect(z.zeilenende).toBe('\r\n');
    expect(z.einheitlich).toBe('a\nb\n\nc');
    expect(z.original.slice(z.originalStelle(2), z.originalStelle(3))).toBe('b');
    expect(z.original.slice(z.originalStelle(3), z.originalStelle(5))).toBe('\r\n\r\n');
  });

  it('gemischte Zeilenenden: vorherrschendes gilt für Neues', () => {
    expect(zerlegeText('a\nb\nc\r\n').zeilenende).toBe('\n');
    expect(mitZeilenende('a\n\nb', '\r\n')).toBe('a\r\n\r\nb');
  });
});

describe('Vorspann', () => {
  it('wird erkannt und Felder gelesen', () => {
    const text = '---\ntitle: "Mein Titel"\nicon: 🚀\ntags: [a, b]\n---\n# X\n';
    expect(vorspannLaenge(text)).toBe(text.indexOf('# X'));
    expect(seitenFelderLesen(text)).toEqual({ titel: { schluessel: 'title', text: 'Mein Titel' }, symbol: '🚀', schlagwoerter: ['a', 'b'] });
  });

  it('Listen in Folgezeilen und leerer Vorspann', () => {
    expect(seitenFelderLesen('---\ntags:\n  - x\n  - y\n---').schlagwoerter).toEqual(['x', 'y']);
    expect(vorspannLaenge('---\n---\nText')).toBe(8);
  });

  it('eine Trennlinie mit Leerzeile ist kein Vorspann', () => {
    expect(vorspannLaenge('---\n\nText\n\n---\n')).toBe(0);
    expect(vorspannLaenge('Text\n---\n')).toBe(0);
  });

  it('Text zwischen zwei Trennlinien am Anfang ist kein Vorspann', () => {
    expect(vorspannLaenge('---\nEinleitung mit Satz.\n\nMehr Text\n\n---\n')).toBe(0);
    expect(vorspannLaenge('---\n# Erste Zeile\nText\n---\n')).toBe(0);
    expect(vorspannLaenge('---\ntitle: A\n\n# Kommentar\nliste:\n  - a\n-\n---\n')).toBe(45);
  });

  it('nur Kommentare und Leerzeilen sind ein Vorspann ohne Eigenschaften', () => {
    // Für YAML ein leeres Dokument; die Zeilen gehören dem Nutzer und werden nicht zur Überschrift.
    expect(vorspannLaenge('---\n# bleibt\n---\n# Kopf\n')).toBe(17);
    expect(vorspannLaenge('---\n# eins\n\n  # zwei\n...\nText')).toBe(25);
    expect(vorspannLaenge('---\n# Überschrift\n---\n')).toBe(22);
    // Ganz leer wie bisher; eine Leerzeile direkt nach der Linie bleibt eine Trennlinie.
    expect(vorspannLaenge('---\n---\nText')).toBe(8);
    expect(vorspannLaenge('---\n\n# Kopf\n---\n')).toBe(0);
  });
});

describe('Dialekt', () => {
  it('Hoch- und Tiefstellung', () => {
    expect(findeHochgestellt('^2^ x')).toEqual({ raw: '^2^', inhalt: '2' });
    expect(findeHochgestellt('^a b^')).toBeNull();
    expect(findeTiefgestellt('~2~O')).toEqual({ raw: '~2~', inhalt: '2' });
    expect(findeTiefgestellt('~~x~~')).toBeNull();
  });

  it('Wiki-Links und Fußnotenverweise', () => {
    expect(findeWikiLink('[[Seite#Anker|Text]] weiter')).toMatchObject({ raw: '[[Seite#Anker|Text]]', ziel: 'Seite#Anker', text: 'Text' });
    expect(findeWikiLink('[[Seite]]')?.text).toBe('Seite');
    expect(findeFussnotenVerweis('[^1] x')).toBe('[^1]');
    expect(findeFussnotenVerweis('[^1]: x')).toBeNull();
  });

  it('Inline-HTML: Palette wird durchgelassen, Unbekanntes bleibt roh', () => {
    expect(findeRohesInlineHtml('<kbd>Strg</kbd> + C')).toBe('<kbd>Strg</kbd>');
    expect(findeRohesInlineHtml('<!-- x --> y')).toBe('<!-- x -->');
    expect(findeRohesInlineHtml('<u>x</u>')).toBeNull();
    expect(findeRohesInlineHtml('<span class="kt-status kt-rot">X</span>')).toBeNull();
    expect(findeRohesInlineHtml('<span style="color:red">x</span>')).toBe('<span style="color:red">x</span>');
    expect(findeHtmlHuelle('<mark class="kt-mark-blau">a <mark>b</mark></mark> c', 'mark', 'kt-mark-')).toEqual({
      raw: '<mark class="kt-mark-blau">a <mark>b</mark></mark>',
      wert: 'blau',
      inhalt: 'a <mark>b</mark>',
    });
  });

  it('Hinweisboxen: Typen, Aliase, Schreibweise', () => {
    expect(hinweisKopfLesen('[!WARNING] Achtung')).toEqual({ schreibweise: 'WARNING', titel: 'Achtung' });
    expect(hinweisTypLesen('WARNING')).toBe('warning');
    expect(hinweisTypLesen('danger')).toBe('caution');
    expect(hinweisTypLesen('default')).toBe('neutral');
    expect(hinweisTypLesen('abstract')).toBe('abstract');
    expect(hinweisTypSchreiben('warning', 'WARNING')).toBe('WARNING');
    expect(hinweisTypSchreiben('tip', 'WARNING')).toBe('tip');
  });

  it('Aufklapper, Unterseiten, HTML-Palette', () => {
    const aufklapper = '<details open>\n<summary>T</summary>\n\nA\n\n<details>\n<summary>U</summary>\n\nB\n\n</details>\n\n</details>\nRest';
    expect(findeAufklapper(aufklapper)).toMatchObject({ offen: true, titel: 'T', raw: aufklapper.slice(0, -4) });
    expect(findeUnterseiten('<!-- kt:unterseiten -->\n- [A](A.md)\n<!-- /kt:unterseiten -->\n')?.liste).toBe('- [A](A.md)');
    expect(istPalettenHtmlBlock('<div class="kt-spalten" data-layout="gleich">')).toBe(true);
    expect(istPalettenHtmlBlock('<div class="x">')).toBe(false);
    expect(zeilenAnfangVon('x\n<details>', /<details[\s>]/)).toBe(2);
    expect(zeilenAnfangVon('<details>', /<details[\s>]/)).toBe(-1);
  });
});

describe('marked-Instanz', () => {
  it('eine Tilde streicht nie durch, zwei schon', () => {
    const kern = erstelleMarkedKern();
    const inline = (text: string) => (kern.bloecke(text)[0] as { tokens: { type: string }[] }).tokens.map((t) => t.type);
    expect(inline('~~x~~')).toEqual(['del']);
    expect(inline('~x~')).not.toContain('del');
    expect(inline('~a b~')).not.toContain('del');
  });

  it('jede Instanz ist getrennt', () => {
    const a = erstelleMarkedKern();
    const b = erstelleMarkedKern();
    a.instanz.use({ extensions: [{ name: 'probe', level: 'block', tokenizer: (src: string) => (src.startsWith('@@') ? { type: 'probe', raw: src } : undefined) }] });
    expect(a.bloecke('@@x')[0].type).toBe('probe');
    expect(b.bloecke('@@x')[0].type).toBe('paragraph');
  });
});
