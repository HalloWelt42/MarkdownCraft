/**
 * Weg einer Anfrage im Service Worker: Vorrat, Seite, Konfiguration, Spiegel oder nicht anfassen.
 */
import { describe, expect, it } from 'vitest';
import { wegWaehlen, type WegAnfrage } from '../src/vorrat/dienst/wege';

const U = 'https://markdowncraft.example.org';
const weg = (pfad: string, o: Partial<WegAnfrage> = {}) =>
  wegWaehlen({ url: pfad.startsWith('http') ? pfad : `${U}${pfad}`, methode: 'GET', modus: 'cors', ursprung: U, ...o });

describe('Weg je Anfrage', () => {
  it('Dateien der Pakete kommen zuerst aus dem Vorrat', () => {
    expect(weg('/assets/haupt-x.js')).toEqual({ art: 'vorrat', pfad: 'assets/haupt-x.js', paket: 'huelle' });
    expect(weg('/hilfe-bilder/a-hell.png')).toMatchObject({ art: 'vorrat', paket: 'hilfe' });
    expect(weg('/skizze/fonts/Virgil/Virgil-Regular.woff2')).toMatchObject({ art: 'vorrat', paket: 'skizze' });
    expect(weg('/assets/typst_ts_web_compiler_bg-x.wasm')).toMatchObject({ art: 'vorrat', paket: 'satzkern' });
    expect(weg('/favicon.svg')).toMatchObject({ art: 'vorrat', paket: 'huelle' });
  });

  it('die eingebettete Zeichnung ist ein Seitenaufruf, kommt aber aus dem Vorrat (mit Anfrageteil)', () => {
    expect(weg('/zeichnung/?embed=1&proto=json', { modus: 'navigate' })).toEqual({ art: 'vorrat', pfad: 'zeichnung/index.html', paket: 'zeichnung' });
    expect(weg('/zeichnung/js/app.min.js')).toMatchObject({ art: 'vorrat', paket: 'zeichnung' });
    expect(weg('/zeichnung/img/lib/x.png')).toMatchObject({ art: 'vorrat', paket: 'zeichnung-rest' });
  });

  it('Seitenaufrufe der App gehen zuerst übers Netz', () => {
    expect(weg('/', { modus: 'navigate' })).toEqual({ art: 'seite' });
    expect(weg('/index.html', { modus: 'navigate' })).toEqual({ art: 'seite' });
    expect(weg('/cloud/abc/Seite', { modus: 'navigate' })).toEqual({ art: 'seite' });
    expect(weg('/~hilfe/start', { modus: 'navigate' })).toEqual({ art: 'seite' });
  });

  it('Konfiguration und Dateien zentraler Bereiche', () => {
    expect(weg('/markdowncraft-konfiguration.json')).toEqual({ art: 'konfiguration' });
    expect(weg('/api/v1/bereiche/nas%3A1/datei?pfad=bild.png')).toEqual({ art: 'spiegel' });
    // Schnittstelle unter einer anderen Adresse aus der Konfiguration
    expect(weg('https://sync.test/api/v1/bereiche/x/datei?pfad=a.png', { schnittstelle: 'https://sync.test/api/v1' })).toEqual({ art: 'spiegel' });
    expect(weg('/api/v1/bereiche/x/datei?pfad=a.png', { schnittstelle: 'https://sync.test/api/v1' })).toEqual({ art: 'durch' });
  });

  it('nicht anfassen: Schnittstelle, Ströme, Schreiben, Anmeldung, Entwürfe, Prüfstand, Fremdes, Unbekanntes', () => {
    expect(weg('/api/v1/bereiche')).toEqual({ art: 'durch' });
    expect(weg('/api/v1/bereiche/x/ereignisse?seit=3')).toEqual({ art: 'durch' });
    expect(weg('/api/v1/bereiche/x/datei?pfad=a.png', { methode: 'PUT' })).toEqual({ art: 'durch' });
    expect(weg('/assets/haupt-x.js', { methode: 'POST' })).toEqual({ art: 'durch' });
    expect(weg('/_proxy/anmelden?ziel=/', { modus: 'navigate' })).toEqual({ art: 'durch' });
    expect(weg('/entwurf/01/', { modus: 'navigate' })).toEqual({ art: 'durch' });
    expect(weg('/pruefstand', { modus: 'navigate' })).toEqual({ art: 'durch' });
    expect(weg('/pruefstand.html')).toEqual({ art: 'durch' });
    expect(weg('https://tile.openstreetmap.org/1/1/1.png')).toEqual({ art: 'durch' });
    expect(weg('/assets/x.woff')).toEqual({ art: 'durch' });
    expect(weg('/sw.js')).toEqual({ art: 'durch' });
    expect(weg('/vorrat/huelle.abc.json')).toEqual({ art: 'durch' });
  });
});
