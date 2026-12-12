/**
 * Reine Bausteine der Medien: Titel-Schreibweise, Dateiarten, Markdown-Teile, Spaltenraster, Größe beim Ziehen.
 */
import { describe, expect, test } from 'vitest';
import { titelLesen, titelSchreiben, titelSchluessel, titelNachSchluessel, titelMitSchluessel } from '../src/editor/erweiterungen/medien/medientitel';
import { artAusDatei, artAusPfad, dateiSymbol, dateinameAusPfad, istSkizze, istZeichnung, typSymbol } from '../src/editor/erweiterungen/medien/dateiarten';
import { bildSchreiben, htmlEntschluesseln, linkSchreiben, tagAttributeLesen, zielSchreiben } from '../src/editor/erweiterungen/medien/schreibweise';
import { layoutsFuer, raster, spaltenZerlegen } from '../src/editor/erweiterungen/medien/knoten/spalten';
import { breiteNachZug } from '../src/editor/erweiterungen/medien/bedienung/griffe';
import { farbeAusKlassen, findeStatus, statusSchreiben } from '../src/editor/erweiterungen/medien/knoten/status';
import { stehtAllein } from '../src/editor/erweiterungen/medien/knoten/medienzeile';
import { datumText, groesseText } from '../src/texte/editor-medien';

describe('Medientitel', () => {
  test('liest bekannte Teile und hält Unbekanntes', () => {
    expect(titelLesen('width=60; align=right; foo=1; caption=Text; mit; Rest')).toEqual({
      breite: 60, hoehe: null, ausrichtung: 'right', unterschrift: 'Text; mit; Rest', weitere: ['foo=1'],
    });
  });
  test('ungültige Werte bleiben wörtlich', () => {
    expect(titelLesen('width=abc; align=oben').weitere).toEqual(['width=abc', 'align=oben']);
    expect(titelLesen('width=0').breite).toBeNull();
    expect(titelLesen('width=150').weitere).toEqual(['width=150']);
  });
  test('Prozent und Pixel als Einheit', () => {
    expect(titelLesen('width=60%').breite).toBe(60);
    expect(titelLesen('height=450px').hoehe).toBe(450);
  });
  test('schreibt nur Abweichungen in fester Reihenfolge', () => {
    expect(titelSchreiben({ ausrichtung: 'center' })).toBe('');
    expect(titelSchreiben({ unterschrift: 'U', breite: 10, ausrichtung: 'left', weitere: ['x=1'] })).toBe('width=10; align=left; x=1; caption=U');
  });
  test('Schlüsselwörter für Einbettung und Anhang', () => {
    expect(titelSchluessel('embed; height=300')).toBe('embed');
    expect(titelSchluessel('ANHANG')).toBe('anhang');
    expect(titelSchluessel('Ein Titel')).toBeNull();
    expect(titelNachSchluessel('embed; height=300').hoehe).toBe(300);
    expect(titelMitSchluessel('embed', { hoehe: null })).toBe('embed');
    expect(titelMitSchluessel('embed', { hoehe: 200 })).toBe('embed; height=200');
  });
});

describe('Dateiarten', () => {
  test('Endungen', () => {
    expect(artAusPfad('a/B.JPG')).toBe('bild');
    expect(artAusPfad('film.mov?x=1#t')).toBe('video');
    expect(artAusPfad('ton.m4a')).toBe('audio');
    expect(artAusPfad('plan.pdf')).toBe('pdf');
    expect(artAusPfad('daten.zip')).toBe('datei');
    expect(artAusPfad('ohne-endung')).toBe('datei');
  });
  test('MIME-Typ vor Endung', () => {
    expect(artAusDatei({ name: 'x.bin', type: 'image/png' })).toBe('bild');
    expect(artAusDatei({ name: 'x.pdf', type: '' })).toBe('pdf');
  });
  test('Skizze und Zeichnung', () => {
    expect(istSkizze('assets/a.excalidraw.svg')).toBe(true);
    expect(istZeichnung('assets/a.DRAWIO.svg')).toBe(true);
    expect(istSkizze('assets/a.svg')).toBe(false);
  });
  test('Symbol und Name', () => {
    expect(dateiSymbol('a.zip')).toBe('fa-regular fa-file-zipper');
    expect(dateiSymbol('a.csv')).toBe('fa-regular fa-file-excel');
    expect(dateiSymbol('a.xyz')).toBe('fa-regular fa-file');
    expect(dateinameAusPfad('assets/Mein%20Bericht.pdf')).toBe('Mein Bericht.pdf');
  });
  test('Symbol nach Medientyp: genau oder über den Anfang, ohne Parameter, sonst ein leeres Blatt', () => {
    expect(typSymbol('application/pdf')).toBe('fa-regular fa-file-pdf');
    expect(typSymbol('Image/JPEG')).toBe('fa-regular fa-file-image');
    expect(typSymbol('text/plain; charset=utf-8')).toBe('fa-regular fa-file-lines');
    expect(typSymbol('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('fa-regular fa-file-excel');
    expect(typSymbol('text/x-python')).toBe('fa-regular fa-file-code');
    expect(typSymbol('application/pdfx')).toBe('fa-regular fa-file');
    expect(typSymbol('application/octet-stream')).toBe('fa-regular fa-file');
  });
});

describe('Schreibweise', () => {
  test('Ziel mit spitzen Klammern bei Leerzeichen oder Klammern', () => {
    expect(zielSchreiben('a/b.png')).toBe('a/b.png');
    expect(zielSchreiben('a b.png')).toBe('<a b.png>');
    expect(zielSchreiben('a(1).png')).toBe('<a(1).png>');
  });
  test('Bild und Link', () => {
    expect(bildSchreiben('A [1]', 'b.png', 'width=5')).toBe('![A \\[1\\]](b.png "width=5")');
    expect(linkSchreiben('d.zip', 'd.zip', 'anhang')).toBe('[d.zip](d.zip "anhang")');
  });
  test('HTML-Attribute und Entitäten', () => {
    expect(tagAttributeLesen('<img SRC="a.png" width=300 alt=\'X &amp; Y\'>')).toEqual({ src: 'a.png', width: '300', alt: 'X & Y' });
    expect(htmlEntschluesseln('&lt;&#65;&#x42;&quot;&unbekannt;')).toBe('<AB"&unbekannt;');
  });
  test('Status', () => {
    expect(statusSchreiben('gruen', 'A<B')).toBe('**A\\<B**<!-- kt:status gruen -->');
    expect(statusSchreiben('gelb', ' IN ARBEIT ')).toBe('**&#32;IN ARBEIT&#32;**<!-- kt:status gelb -->');
    expect(statusSchreiben('grau', '')).toBe('');
    expect(findeStatus('**A\\<B**<!-- kt:status gruen --> x')).toEqual({ raw: '**A\\<B**<!-- kt:status gruen -->', farbe: 'gruen', text: 'A<B' });
    expect(findeStatus('**A** <!-- kt:status gruen -->')).toBeNull();
    expect(farbeAusKlassen('kt-status kt-rot')).toBe('rot');
    expect(farbeAusKlassen('kt-status')).toBe('grau');
  });
});

describe('Alleinstehende Medienzeile', () => {
  test('Leerzeile, Ende oder unterbrechender Block', () => {
    expect(stehtAllein('')).toBe(true);
    expect(stehtAllein('\nText')).toBe(true);
    expect(stehtAllein('# Titel\n')).toBe(true);
    expect(stehtAllein('- Punkt\n')).toBe(true);
    expect(stehtAllein('Text\n')).toBe(false);
    expect(stehtAllein('---\n')).toBe(false);
  });
});

describe('Spalten', () => {
  test('Raster je Layout, immer mit minmax', () => {
    expect(raster('gleich', 2)).toBe('minmax(0, 1fr) minmax(0, 1fr)');
    expect(raster('links-schmal', 3)).toBe('minmax(0, 1fr) minmax(0, 2fr) minmax(0, 2fr)');
    expect(raster('rechts-schmal', 2)).toBe('minmax(0, 2fr) minmax(0, 1fr)');
    expect(raster('mitte-breit', 3)).toBe('minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr)');
    expect(raster('mitte-breit', 2)).toBe('minmax(0, 1fr) minmax(0, 1fr)');
    expect(raster('unbekannt', 2)).toBe('minmax(0, 1fr) minmax(0, 1fr)');
  });
  test('Layouts je Anzahl', () => {
    expect(layoutsFuer(2)).toEqual(['gleich', 'links-schmal', 'rechts-schmal']);
    expect(layoutsFuer(3)).toContain('mitte-breit');
  });
  test('Zerlegen kennt Code-Zäune und Verschachtelung', () => {
    const src = '<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\n~~~\n</div>\n~~~\n\n</div>\n<div class="kt-spalte">\n\n<div class="kt-umbruch"></div>\n\n</div>\n</div>\nRest';
    const zerlegt = spaltenZerlegen(src);
    expect(zerlegt?.spalten).toEqual(['~~~\n</div>\n~~~', '<div class="kt-umbruch"></div>']);
    expect(zerlegt?.raw.endsWith('</div>\n')).toBe(true);
    expect(src.slice(zerlegt?.raw.length)).toBe('Rest');
  });
  test('falsche Form wird nicht zerlegt', () => {
    expect(spaltenZerlegen('<div class="kt-spalten">\nText\n</div>\n')).toBeNull();
    expect(spaltenZerlegen('<div class="anders">\n</div>\n')).toBeNull();
  });
});

describe('Größe beim Ziehen', () => {
  test('mittig wächst nach beiden Seiten, Grenzen 5 bis 100', () => {
    expect(breiteNachZug(400, 100, 'rechts', 'left', 800)).toBe(63);
    expect(breiteNachZug(400, 100, 'rechts', 'center', 800)).toBe(75);
    expect(breiteNachZug(400, 100, 'links', 'right', 800)).toBe(38);
    expect(breiteNachZug(400, 1000, 'rechts', 'left', 800)).toBe(100);
    expect(breiteNachZug(400, -1000, 'rechts', 'left', 800)).toBe(5);
  });
});

describe('Texte', () => {
  test('Datum und Größe deutsch', () => {
    expect(datumText(new Date(2026, 11, 2))).toBe('02.12.2026');
    expect(groesseText(512)).toBe('512 B');
    expect(groesseText(1536)).toBe('1,50 KB');
    expect(groesseText(15 * 1024 * 1024)).toBe('15,00 MB');
    // Höchstens drei Ziffern vor dem Komma: ab 1000 die nächste Einheit, auch wenn erst die Rundung 1000 ergibt.
    expect(groesseText(1000)).toBe('0,98 KB');
    expect(groesseText(1021 * 1024)).toBe('1,00 MB');
    expect(groesseText(447 * 1024 ** 3)).toBe('447,0 GB');
    expect(groesseText(Math.round(999.97 * 1024))).toBe('0,98 MB');
  });
});
