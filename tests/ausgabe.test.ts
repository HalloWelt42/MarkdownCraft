/**
 * Ausgaben Basic und Pro: Fähigkeiten, Unterpfad auf GitHub Pages, Hilfe je Ausgabe, Service Worker unter
 * einem Unterpfad, Startseite und Manifest des Baus für Pages.
 */
import { describe, expect, it } from 'vitest';
import { AUSGABE as BASIC } from '../src/ausgabe/basic';
import { AUSGABE as PRO } from '../src/ausgabe/pro';
import { einstellungsTabs } from '../src/ausgabe/schnittstelle';
import { BAUSTEINE_DATEI, bausteineTags, webManifest, webStartseite } from '../src/ausgabe/vite-web';
import { paketVon } from '../src/vorrat/regeln';
import { einstiegAus } from '../src/vorrat/vite-vorrat';
import { AUSGABE } from '$ausgabe';
import { ausgabeFiltern, hilfeFuerAusgabe } from '../src/oberflaeche/hilfe/logik';
import { adresseBilden, adresseLesen, mitBasis, ohneBasis } from '../src/oberflaeche/logik/adresse';
import { schluessel } from '../src/vorrat/dienst/einlagern';
import { wegWaehlen } from '../src/vorrat/dienst/wege';

describe('Fähigkeiten', () => {
  it('Basic kann nichts, was einen Server braucht; Pro alles; die Prüfungen laufen gegen Pro', () => {
    expect(Object.values(BASIC.faehigkeiten).every((f) => !f)).toBe(true);
    expect(Object.values(PRO.faehigkeiten).every((f) => f)).toBe(true);
    expect(AUSGABE.art).toBe('pro');
    expect(BASIC.name).toBe('MarkdownCraft');
  });

  it('Basic zeigt den Tab Anbindungen nicht, Pro alle', () => {
    expect(einstellungsTabs(BASIC.faehigkeiten)).not.toContain('anbindungen');
    expect(einstellungsTabs(BASIC.faehigkeiten)).toContain('info');
    expect(einstellungsTabs(PRO.faehigkeiten)).toContain('anbindungen');
  });
});

describe('Adressen unter einem Unterpfad', () => {
  const B = '/MarkdownCraft/';
  it('nimmt die Basis ab und setzt sie davor, ohne Basis bleibt alles gleich', () => {
    expect(ohneBasis('/MarkdownCraft/~hilfe/suchen', B)).toBe('/~hilfe/suchen');
    expect(ohneBasis('/MarkdownCraft/', B)).toBe('/');
    expect(ohneBasis('/MarkdownCraft', B)).toBe('/');
    expect(ohneBasis('/anderes/x', B)).toBe('/anderes/x');
    expect(mitBasis('/~einstellungen/editor', B)).toBe('/MarkdownCraft/~einstellungen/editor');
    expect(mitBasis('/', B)).toBe('/MarkdownCraft/');
    expect(ohneBasis('/~hilfe', '/')).toBe('/~hilfe');
    expect(mitBasis('/~hilfe', '/')).toBe('/~hilfe');
  });

  it('Hin und zurück ergibt denselben Ort', () => {
    const ort = { art: 'seite', speicher: 'lokal', bereich: 'b1', seite: 'Projekte/Plan' } as const;
    expect(adresseLesen(ohneBasis(mitBasis(adresseBilden(ort), B), B))).toMatchObject(ort);
  });
});

describe('Hilfe je Ausgabe', () => {
  const text = ['---', 'title: T', '---', 'Für alle.', '<!-- ausgabe: pro -->', '- Nur Pro.', '<!-- /ausgabe -->', 'Wieder für alle.'].join('\n');

  it('Basic lässt Pro-Abschnitte weg, Pro zeigt sie ohne die Marken', () => {
    expect(ausgabeFiltern(text, false)).not.toMatch(/Nur Pro|ausgabe/);
    expect(ausgabeFiltern(text, false)).toContain('Wieder für alle.');
    expect(ausgabeFiltern(text, true)).toContain('- Nur Pro.');
    expect(ausgabeFiltern(text, true)).not.toContain('<!--');
  });

  it('Zeilen mit `ausgabe: basic` gelten nur in Basic', () => {
    const zwei = ['Für alle.', '<!-- ausgabe: pro -->', 'Speicher: Cloud, NAS, Browser.', '<!-- /ausgabe -->',
      '<!-- ausgabe: basic -->', 'Speicher: Browser.', '<!-- /ausgabe -->', 'Ende.'].join('\n');
    expect(ausgabeFiltern(zwei, false)).toBe('Für alle.\nSpeicher: Browser.\nEnde.');
    expect(ausgabeFiltern(zwei, true)).toBe('Für alle.\nSpeicher: Cloud, NAS, Browser.\nEnde.');
  });

  it('eine Seite mit `ausgabe: pro` gibt es nur in Pro', () => {
    const quellen = [{ datei: 'a', text }, { datei: 'b', text: '---\ntitle: B\nausgabe: pro\n---\nText' }];
    expect(hilfeFuerAusgabe(quellen, false).map((q) => q.datei)).toEqual(['a']);
    expect(hilfeFuerAusgabe(quellen, true).map((q) => q.datei)).toEqual(['a', 'b']);
  });
});

describe('Service Worker unter einem Unterpfad', () => {
  const U = 'https://beispiel.example';
  const weg = (pfad: string, modus: RequestMode = 'cors') =>
    wegWaehlen({ url: `${U}${pfad}`, methode: 'GET', modus, ursprung: U, wurzel: '/MarkdownCraft/' });

  it('Pfade gelten ab der Wurzel der App, alles daneben bleibt unberührt', () => {
    expect(weg('/MarkdownCraft/assets/haupt-x.js')).toEqual({ art: 'vorrat', pfad: 'assets/haupt-x.js', paket: 'huelle' });
    expect(weg('/MarkdownCraft/~hilfe/suchen', 'navigate')).toEqual({ art: 'seite' });
    expect(weg('/AndereApp/assets/haupt-x.js')).toEqual({ art: 'durch' });
    expect(weg('/assets/haupt-x.js')).toEqual({ art: 'durch' });
  });

  it('Schlüssel im Vorrat liegen unter der Wurzel', () => {
    expect(schluessel('assets/a.js', `${U}/MarkdownCraft/`)).toBe(`${U}/MarkdownCraft/assets/a.js`);
    expect(schluessel('assets/a.js', U)).toBe(`${U}/assets/a.js`);
  });
});

describe('Bau für GitHub Pages', () => {
  it('die Startseite zeigt mit <base> auf die Basis', () => {
    expect(webStartseite('<head><base href="/" /></head>', '/MarkdownCraft/')).toBe('<head><base href="/MarkdownCraft/" /></head>');
  });

  it('das Manifest nennt Kennung, Start, Gültigkeit und Symbole unter der Basis', () => {
    const m = JSON.parse(webManifest(JSON.stringify({ id: '/', name: 'MarkdownCraft', start_url: '/', icons: [{ src: '/icon-192.png' }] }), '/MarkdownCraft/'));
    expect(m).toMatchObject({ id: '/MarkdownCraft/', start_url: '/MarkdownCraft/', scope: '/MarkdownCraft/', name: 'MarkdownCraft' });
    expect(m.icons[0].src).toBe('/MarkdownCraft/icon-192.png');
  });
});

describe('Bausteine der öffentlichen Seite', () => {
  it('lädt sie unter der Basis und nennt Titel und Adresse', () => {
    const tags = bausteineTags('/Probe/', 'Titel');
    expect(tags.at(-1)).toMatchObject({ attrs: { type: 'module', src: `/Probe/${BAUSTEINE_DATEI}?projekt=Probe&name=Probe` }, injectTo: 'body' });
    expect(tags.map((t) => t.attrs?.content)).toEqual(expect.arrayContaining(['Titel', 'https://hallowelt42.github.io/Probe/']));
  });

  it('gehören zur Hülle ohne Netz, das Einstiegsskript bleibt das erste', () => {
    expect(paketVon(BAUSTEINE_DATEI)?.name).toBe('huelle');
    const html = `<head><script type="module" src="/Probe/assets/haupt-1.js"></script></head><body><script type="module" src="/Probe/${BAUSTEINE_DATEI}?projekt=Probe"></script></body>`;
    expect(einstiegAus(html)).toBe('/Probe/assets/haupt-1.js');
  });
});
