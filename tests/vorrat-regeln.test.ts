/**
 * Vorrat ohne Netz: Zuordnung der gebauten Dateien zu Paketen, Pfade im Vorrat, Einstieg des Baus.
 */
import { describe, expect, it } from 'vitest';
import { fassungAus, paketeBilden, paketVon, vorratPfad, type PaketDatei } from '../src/vorrat/regeln';
import { einstiegAus } from '../src/vorrat/vite-vorrat';
import { ZEICHNUNG_KERN } from '../src/integration/zeichnung/vorrat-kern';

const paket = (pfad: string) => paketVon(pfad)?.name ?? null;

describe('Pakete', () => {
  it('Hülle: App, gebaute Dateien und Symbole, ohne Altformate von Schriften, Prüfstand und Bauhilfen', () => {
    expect(paket('index.html')).toBe('huelle');
    expect(paket('assets/haupt-AbC.js')).toBe('huelle');
    expect(paket('assets/haupt-AbC.css')).toBe('huelle');
    expect(paket('assets/barlow-latin-400-normal-x.woff2')).toBe('huelle');
    expect(paket('assets/KaTeX_Main-Regular-x.woff2')).toBe('huelle');
    expect(paket('favicon.svg')).toBe('huelle');
    expect(paket('apple-touch-icon.png')).toBe('huelle');
    expect(paket('icon-maskierbar-192.png')).toBe('huelle');
    expect(paket('site.webmanifest')).toBe('huelle');
    expect(paket('assets/barlow-latin-400-normal-x.woff')).toBeNull();
    expect(paket('assets/KaTeX_Main-Regular-x.ttf')).toBeNull();
    expect(paket('assets/pruefstand-x.js')).toBeNull();
    expect(paket('assets/manifest-x.webmanifest')).toBeNull();
    expect(paket('icon-mac-1024.png')).toBeNull();
    expect(paket('pruefstand.html')).toBeNull();
    expect(paket('markdowncraft-konfiguration.json')).toBeNull();
  });

  it('Satzkern: WebAssembly, Schriften des Satzes und die Anzeige des PDF, nachgeladen', () => {
    expect(paketVon('assets/typst_ts_web_compiler_bg-x.wasm')).toMatchObject({ name: 'satzkern', art: 'nachgeladen' });
    expect(paket('assets/pdf.worker.min-x.mjs')).toBe('satzkern');
    expect(paket('assets/Barlow_400Regular-x.ttf')).toBe('satzkern');
    expect(paket('assets/stix-two-math-latin-400-normal-x.ttf')).toBe('satzkern');
  });

  it('Lizenzliste des Satzkerns kommt mit dem Satzkern, die der App erst beim Gebrauch', () => {
    // Die Ansicht "Lizenzen" lädt die Liste des Satzkerns auch im Browser; ohne Netz darf sie nicht fehlen.
    expect(paketVon('assets/rust-satzkern-CGWlLUl9.js')).toMatchObject({ name: 'satzkern', art: 'nachgeladen' });
    expect(paketVon('assets/rust-C-GYbHcg.js')).toMatchObject({ name: 'lizenzen-app', art: 'laufzeit' });
  });

  it('Lizenzlisten der App-Oberfläche und des Sync-Dienstes gehören zur Hülle', () => {
    // Die Ansicht "Lizenzen" geht ohne Netz: diese Listen kommen bei der Installation mit, nicht erst beim Öffnen.
    expect(paketVon('assets/oberflaeche-Bx3k9aQe.js')).toMatchObject({ name: 'huelle', art: 'pflicht' });
    expect(paketVon('assets/dienst-D1fW8m0Z.js')).toMatchObject({ name: 'huelle', art: 'pflicht' });
  });

  it('Hilfe, Skizze (ohne CJK-Schrift), Kern der Zeichnung als Pflicht, der Rest beim Gebrauch', () => {
    expect(paketVon('hilfe-bilder/start-hell.png')).toMatchObject({ name: 'hilfe', art: 'pflicht' });
    expect(paketVon('malbuch/ebenen-start.webp')).toMatchObject({ name: 'malbuch', art: 'laufzeit' });
    expect(paketVon('skizze/fonts/Virgil/Virgil-Regular.woff2')).toMatchObject({ name: 'skizze', art: 'pflicht' });
    expect(paketVon('skizze/fonts/Xiaolai/Xiaolai-Regular-x.woff2')).toMatchObject({ name: 'skizze-cjk', art: 'laufzeit' });
    for (const p of ZEICHNUNG_KERN) expect(paketVon(`zeichnung/${p}`)).toMatchObject({ name: 'zeichnung', art: 'pflicht' });
    expect(paketVon('zeichnung/js/app.min.js.map')).toMatchObject({ name: 'zeichnung-rest', art: 'laufzeit' });
    expect(paketVon('zeichnung/templates/basic/flowchart.xml')).toMatchObject({ name: 'zeichnung-rest', art: 'laufzeit' });
  });

  it('bildet Listen je Paket, sortiert, ohne leere Pakete', () => {
    const d = (pfad: string): PaketDatei => ({ pfad, sha256: 'x', bytes: 1 });
    const listen = paketeBilden([d('index.html'), d('assets/b.js'), d('assets/a.js'), d('hilfe-bilder/x.png'), d('fremd.txt')]);
    expect(listen.map((l) => [l.name, l.art, l.dateien.map((x) => x.pfad)])).toEqual([
      ['huelle', 'pflicht', ['assets/a.js', 'assets/b.js', 'index.html']],
      ['hilfe', 'pflicht', ['hilfe-bilder/x.png']],
    ]);
  });
});

describe('Pfade und Fassung', () => {
  it('Pfad im Vorrat: ohne Schrägstrich, entschlüsselt, Ordner als index.html, nie aus der Wurzel', () => {
    expect(vorratPfad('/')).toBe('index.html');
    expect(vorratPfad('/zeichnung/')).toBe('zeichnung/index.html');
    expect(vorratPfad('/assets/a%20b.js')).toBe('assets/a b.js');
    expect(vorratPfad('/a/../b')).toBeNull();
    expect(vorratPfad('/%E0%A4%A')).toBeNull();
  });

  it('Einstiegsskript aus der gebauten index.html', () => {
    expect(einstiegAus('<script type="module" crossorigin src="/assets/haupt-Dia5.js"></script>')).toBe('/assets/haupt-Dia5.js');
    expect(einstiegAus('<script src="/x.js" type="module"></script>')).toBe('/x.js');
    expect(einstiegAus('<p>nichts</p>')).toBe('');
  });

  it('Fassung aus Version und Prüfsumme', () => {
    expect(fassungAus('0.5.1', 'abcdef0123456789')).toBe('0.5.1-abcdef0123');
  });
});
