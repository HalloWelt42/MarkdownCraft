/**
 * Bilder aus dem Netz: Endungen je Medientyp nach der gemeinsamen Probe, Dateiname, die Quelle im Browser
 * (Sync-Dienst) und die der App (Rahmen und Fehler von `netzbild_holen`), die Grenzen in der Hilfe.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import probe from '../dienst/tests/gleich_netzbild.json';
import { AnbindungenDienst, AnbindungsFehler } from '../src/kern/anbindungen.svelte';
import { BILD_ENDUNGEN, istNetzAdresse, istNetzMedientyp, netzbildName, NetzbildFehler } from '../src/kern/netzbild';
import { appNetzbild, netzbildAusRahmen, netzbildFehlerText } from '../src/oberflaeche/tauri/netzbild';
import { T } from '../src/texte/huelle';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';

describe('Medientypen und Namen', () => {
  test('jeder Medientyp der gemeinsamen Probe hat Endungen, SVG keine', () => {
    const typen = new Set(probe.proben.map((p) => p.ergebnis).filter((e): e is string => e !== null && e !== 'svg'));
    expect([...typen].sort()).toEqual(Object.keys(BILD_ENDUNGEN).sort());
    expect(istNetzMedientyp('image/svg+xml')).toBe(false);
    expect(istNetzMedientyp('toString')).toBe(false);
  });

  test('nur http und https mit Rechner gelten als Adresse im Netz', () => {
    expect(istNetzAdresse('https://bilder.test/a.png')).toBe(true);
    expect(istNetzAdresse(' HTTP://bilder.test/a.png')).toBe(true);
    expect(istNetzAdresse('assets/a.png')).toBe(false);
    expect(istNetzAdresse('data:image/png;base64,AAAA')).toBe(false);
    expect(istNetzAdresse('ftp://bilder.test/a.png')).toBe(false);
    expect(istNetzAdresse('https:///a.png')).toBe(false);
  });

  test('Name aus dem letzten Teil der Adresse, Endung nach dem Inhalt', () => {
    expect(netzbildName('https://bilder.test/ordner/Foto%20vom%20See.png?groesse=gross#oben', 'image/png', 'Bild')).toBe('Foto vom See.png');
    expect(netzbildName('https://bilder.test/foto.jpeg', 'image/jpeg', 'Bild')).toBe('foto.jpeg');
    expect(netzbildName('https://bilder.test/foto.JPG', 'image/jpeg', 'Bild')).toBe('foto.jpg');
    expect(netzbildName('https://bilder.test/foto.png', 'image/webp', 'Bild')).toBe('foto.webp');
    expect(netzbildName('https://bilder.test/bild.php?id=4', 'image/gif', 'Bild')).toBe('bild.gif');
    expect(netzbildName('https://bilder.test/', 'image/png', 'Bild')).toBe('Bild.png');
    expect(netzbildName('https://bilder.test/a%3Ab%2Fc.png', 'image/png', 'Bild')).toBe('a-b-c.png');
    expect(netzbildName('https://bilder.test/%E0%A4%A.png', 'image/png', 'Bild')).toBe('%E0%A4%A.png');
  });

  test('ein langer Name wird gekürzt, ohne ein Zeichen zu teilen', () => {
    // Das Zeichen auf der Grenze besteht aus zwei Teilen (UTF-16); halb gekürzt wäre der Name kaputt.
    const name = netzbildName(`https://bilder.test/${'a'.repeat(119)}${encodeURIComponent('😀')}b.png`, 'image/png', 'Bild');
    expect(name).toBe(`${'a'.repeat(119)}.png`);
    expect(new File([], name).name).toBe(name);
    expect(() => encodeURIComponent(name)).not.toThrow();
    expect(netzbildName(`https://bilder.test/${encodeURIComponent('😀'.repeat(70))}.png`, 'image/png', 'Bild')).toBe(`${'😀'.repeat(60)}.png`);
  });
});

describe('Im Browser holt der Sync-Dienst', () => {
  const API = 'https://markdowncraft.test/api/v1';
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  function json(daten: unknown, status = 200): Response {
    return new Response(JSON.stringify(daten), { status, headers: { 'Content-Type': 'application/json' } });
  }

  function dienstMit(antwort: (koerper: { adresse: string }) => Response | Promise<Response>, bereit = true) {
    const aufrufe: string[] = [];
    let weg = false;
    const zustand = {
      id: 'netzbild', name: 'Bilder aus dem Netz', eingerichtet: bereit, erreichbar: bereit, bereit, adresse: '', extern: true,
      letzte_pruefung: null, meldung: bereit ? 'Bereit.' : 'Aus. Setz im Sync-Dienst MARKDOWNCRAFT_NETZBILD=true.',
    };
    const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
      const pfad = String(eingabe).slice(API.length);
      aufrufe.push(`${init?.method ?? 'GET'} ${pfad}`);
      if (weg) throw new TypeError('Failed to fetch');
      if (pfad === '/anbindungen') return json([zustand]);
      if (pfad === '/anbindungen/netzbild/holen') return antwort(JSON.parse(String(init?.body)));
      return json({ meldung: 'Gibt es nicht.' }, 404);
    }) as typeof fetch;
    const a = new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen, fenster: undefined });
    return { a, aufrufe, trennen: () => (weg = true) };
  }

  test('liefert Daten und Medientyp aus der Antwort', async () => {
    const { a, aufrufe } = dienstMit(() => new Response(PNG, { headers: { 'Content-Type': 'image/png' } }));
    await a.starten();
    expect(a.kannNetzbild()).toBe(true);
    const bild = await a.netzbildHolen('https://bilder.test/a.png');
    expect(bild).toEqual({ medientyp: 'image/png', daten: PNG });
    expect(aufrufe).toContain('POST /anbindungen/netzbild/holen');
  });

  test('der Satz des Dienstes geht unverändert weiter', async () => {
    const satz = 'Der Server des Bildes antwortet mit Fehler 404. Es wurde nichts geholt.';
    const { a } = dienstMit(() => json({ art: 'abgebrochen', meldung: satz }, 502));
    await expect(a.netzbildHolen('https://bilder.test/fehlt.png')).rejects.toEqual(new AnbindungsFehler(satz, 502));
  });

  test('eine Antwort ohne Bild nimmt die Oberfläche nicht an', async () => {
    const { a } = dienstMit(() => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));
    await expect(a.netzbildHolen('https://bilder.test/a.png')).rejects.toThrow(ANBINDUNG_TEXTE.netzbild.unlesbar);
  });

  test('abgeschaltet: nicht bereit, und eine Absage liest den Zustand neu', async () => {
    const { a, aufrufe } = dienstMit(() => json({ art: 'nicht_gefunden', meldung: 'Aus.' }, 404), false);
    await a.starten();
    expect(a.kannNetzbild()).toBe(false);
    const vorher = aufrufe.filter((x) => x === 'GET /anbindungen').length;
    await expect(a.netzbildHolen('https://bilder.test/a.png')).rejects.toThrow('Aus.');
    await new Promise((fertig) => setTimeout(fertig, 0));
    expect(aufrufe.filter((x) => x === 'GET /anbindungen').length).toBe(vorher + 1);
  });

  test('ohne Verbindung gilt der Dienst als getrennt', async () => {
    const { a, trennen } = dienstMit(() => json({}));
    await a.starten();
    trennen();
    await expect(a.netzbildHolen('https://bilder.test/a.png')).rejects.toThrow(ANBINDUNG_TEXTE.netzbild.keineVerbindung);
    expect(a.dienst).toBe('getrennt');
    expect(a.kannNetzbild()).toBe(false);
  });
});

describe('In der App holt Rust', () => {
  const rahmen = (medientyp: string, daten: number[]) => new Uint8Array([medientyp.length, ...new TextEncoder().encode(medientyp), ...daten]);

  test('Rahmen aus Medientyp und Daten', async () => {
    expect(netzbildAusRahmen(rahmen('image/webp', [1, 2, 3]))).toEqual({ medientyp: 'image/webp', daten: new Uint8Array([1, 2, 3]) });
    expect(netzbildAusRahmen(Array.from(rahmen('image/png', [9])))).toEqual({ medientyp: 'image/png', daten: new Uint8Array([9]) });
    expect(() => netzbildAusRahmen(rahmen('image/svg+xml', [1]))).toThrow(NetzbildFehler);
    expect(() => netzbildAusRahmen(new Uint8Array([40, 1]))).toThrow(T.netzbild.unbekannt);
    const holen = appNetzbild(async (adresse) => {
      expect(adresse).toBe('https://bilder.test/a.png');
      return rahmen('image/gif', [7]);
    });
    expect(await holen('https://bilder.test/a.png')).toEqual({ medientyp: 'image/gif', daten: new Uint8Array([7]) });
  });

  test('jede Art eines Fehlers bekommt den Satz, den auch der Sync-Dienst sagt', async () => {
    const t = T.netzbild;
    expect(netzbildFehlerText({ art: 'adresse', grund: 'schema' })).toBe('Diese Adresse lässt sich nicht abrufen (nur http und https sind erlaubt). Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'zeitgrenze', sekunden: 30 })).toBe('Der Server des Bildes hat nicht innerhalb von 30 s geantwortet. Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'status', status: 404 })).toBe('Der Server des Bildes antwortet mit Fehler 404. Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'umleitungen', anzahl: 3 })).toBe('Der Server des Bildes leitet mehr als 3 Mal um. Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'zu_gross', hoechstens: 25 * 1024 * 1024 })).toBe('Das Bild ist größer als 25 MB. Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'zu_gross', hoechstens: 10485 })).toBe('Das Bild ist größer als 0,01 MB. Es wurde nichts geholt.');
    expect(netzbildFehlerText({ art: 'nicht_erreichbar' })).toBe(t.nichtErreichbar);
    expect(netzbildFehlerText({ art: 'tls' })).toBe(t.tls);
    expect(netzbildFehlerText({ art: 'unbekannt' })).toBe(t.unbekannt);
    expect(netzbildFehlerText({ art: 'abgebrochen' })).toBe(t.abgebrochen);
    expect(netzbildFehlerText({ art: 'svg' })).toBe(t.svg);
    expect(netzbildFehlerText({ art: 'kein_bild' })).toBe(t.keinBild);
    expect(netzbildFehlerText('command netzbild_holen not allowed')).toBe(t.unbekannt);
    const holen = appNetzbild(async () => Promise.reject({ art: 'svg' }));
    await expect(holen('https://bilder.test/a.svg')).rejects.toEqual(new NetzbildFehler(t.svg));
  });
});

describe('Hilfe', () => {
  test('nennt die Grenzen als Vorgabe, wie Dienst und App sie haben, und dass sie sich in beiden ändern lassen', () => {
    const hilfe = readFileSync('src/inhalte/hilfe/medien.md', 'utf-8');
    const abschnitt = hilfe.split('\n## ').find((t) => t.startsWith('Bild aus dem Netz bei der Seite speichern')) ?? '';
    const { hoechstensMb, zeitgrenzeS } = probe.vorgaben;
    const zeile = abschnitt.split('\n').find((z) => z.includes(` ${hoechstensMb} MB`)) ?? '';
    expect(zeile).toMatch(/^- Als Vorgabe /);
    expect(zeile).toContain(` ${zeitgrenzeS} Sekunden`);
    expect(zeile).toMatch(/lassen sich ändern, für den Browser im Sync-Dienst und für die App/);
  });
});
