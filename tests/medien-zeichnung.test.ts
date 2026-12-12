/**
 * Zeichnungs-Protokoll: Adresse, Base64-Umwandlung und Nachrichtenablauf init, load, autosave, export.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { datenAdresseAusSvg, svgAusExport, zeichnungStarten, zeichnungsAdresse } from '../src/integration/zeichnung/protokoll';

describe('Adresse der Zeichnungs-Anwendung', () => {
  test('leer = mitgeliefert neben der App, ohne Netz', () => {
    const adresse = zeichnungsAdresse({ quelle: '', dunkel: false }, 'https://markdowncraft.test/app/');
    expect(adresse.origin + adresse.pathname).toBe('https://markdowncraft.test/app/zeichnung/');
    expect(adresse.searchParams.get('embed')).toBe('1');
    expect(adresse.searchParams.get('proto')).toBe('json');
    expect(adresse.searchParams.get('spin')).toBe('1');
    expect(adresse.searchParams.get('libraries')).toBe('1');
    expect(adresse.searchParams.get('offline')).toBe('1');
    expect(adresse.searchParams.get('ui')).toBe('kennedy');
  });
  test('eigene Quelle, dunkel', () => {
    const adresse = zeichnungsAdresse({ quelle: 'https://zeichnen.example.org/', dunkel: true }, 'https://markdowncraft.test/');
    expect(adresse.host).toBe('zeichnen.example.org');
    expect(adresse.searchParams.get('ui')).toBe('dark');
    expect(adresse.searchParams.has('offline')).toBe(false);
  });
});

describe('SVG und Daten-Adresse', () => {
  test('Hin und zurück mit Umlauten', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile/&gt;"><text>Größe</text></svg>';
    expect(svgAusExport(datenAdresseAusSvg(svg))).toBe(svg);
    expect(svgAusExport(`data:image/svg+xml,${encodeURIComponent(svg)}`)).toBe(svg);
    expect(svgAusExport(svg)).toBe(svg);
  });
});

describe('Nachrichtenablauf', () => {
  afterEach(() => document.body.replaceChildren());

  function senden(rahmen: HTMLIFrameElement, inhalt: unknown) {
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(inhalt), source: rahmen.contentWindow }));
  }

  test('init lädt die Zeichnung, autosave markiert, export liefert die SVG', async () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const ereignisse = { bereit: vi.fn(), geaendert: vi.fn(), beendet: vi.fn() };
    const sitzung = zeichnungStarten(ziel, { quelle: '', dunkel: false, svg: '<svg/>' }, ereignisse);
    const rahmen = ziel.querySelector('iframe')!;
    const gesendet = vi.spyOn(rahmen.contentWindow!, 'postMessage').mockImplementation(() => undefined);

    senden(rahmen, { event: 'init' });
    const laden = JSON.parse(String(gesendet.mock.calls[0][0]));
    expect(laden).toMatchObject({ action: 'load', autosave: 1 });
    expect(svgAusExport(laden.xml)).toBe('<svg/>');

    senden(rahmen, { event: 'load' });
    expect(ereignisse.bereit).toHaveBeenCalledOnce();
    expect(sitzung.istGeaendert()).toBe(false);
    senden(rahmen, { event: 'autosave' });
    senden(rahmen, { event: 'autosave' });
    expect(sitzung.istGeaendert()).toBe(true);
    expect(ereignisse.geaendert).toHaveBeenCalledOnce();

    const ergebnis = sitzung.exportieren();
    expect(JSON.parse(String(gesendet.mock.calls[1][0]))).toMatchObject({ action: 'export', format: 'xmlsvg' });
    senden(rahmen, { event: 'export', format: 'xmlsvg', data: datenAdresseAusSvg('<svg>neu</svg>') });
    await expect(ergebnis).resolves.toBe('<svg>neu</svg>');

    senden(rahmen, { event: 'exit' });
    expect(ereignisse.beendet).toHaveBeenCalledOnce();
    sitzung.beenden();
    expect(ziel.querySelector('iframe')).toBeNull();
  });

  test('Nachrichten anderer Fenster werden ignoriert', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const ereignisse = { bereit: vi.fn(), beendet: vi.fn() };
    const sitzung = zeichnungStarten(ziel, { quelle: '', dunkel: false, svg: null }, ereignisse);
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event: 'load' }), source: window }));
    window.dispatchEvent(new MessageEvent('message', { data: '{kaputt', source: ziel.querySelector('iframe')!.contentWindow }));
    expect(ereignisse.bereit).not.toHaveBeenCalled();
    sitzung.beenden();
  });
});
