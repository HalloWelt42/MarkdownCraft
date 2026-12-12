/**
 * Stift in der Formel-Werkstatt, die Seite der Hülle: Der Auftrag geht über den Sync-Dienst mit genau einem
 * Eingabefeld der Art `zeichen`, die Antwort wird zur Lesung, Fehler kommen als `ZeichenFehler` mit eigenem Satz, und
 * ohne bereiten Dienst sagt `gesperrt`, warum. Dazu: Stift und Zeichenvorrat werden je Gerät gemerkt.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Strich } from '../src/handschrift/modell';
import { ZeichenFehler } from '../src/handschrift/schreiben/zeichenfeld';
import { WerkstattVerlauf } from '../src/integration/formel/werkstatt/verlauf';
import { T } from '../src/texte/huelle';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';

const API = 'https://markdowncraft.test/api/v1';

const welt = vi.hoisted(() => ({
  bereit: true,
  weg: false,
  ohneDienst: false,
  antwort: null as null | ((koerper: Record<string, unknown>) => Response),
  koerper: [] as Record<string, unknown>[],
}));

vi.mock('../src/kern/anbindungen.svelte', async (echt) => {
  const modul = await echt<typeof import('../src/kern/anbindungen.svelte')>();
  const json = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: { 'Content-Type': 'application/json' } });
  const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException('abgebrochen', 'AbortError');
    if (welt.weg) throw new TypeError('Failed to fetch');
    const pfad = String(eingabe).slice(API.length);
    if (pfad === '/anbindungen') {
      return json([{ id: 'handschrift', name: 'Handschrift', eingerichtet: true, erreichbar: true, bereit: welt.bereit, adresse: 'https://kizentrale.test', letzte_pruefung: null, meldung: welt.bereit ? 'Bereit.' : 'MarkdownCraft darf den Dienst nicht aufrufen.' }]);
    }
    if (pfad === '/anbindungen/handschrift/erkennen') {
      const koerper = JSON.parse(String(init?.body)) as Record<string, unknown>;
      welt.koerper.push(koerper);
      if (welt.antwort) return welt.antwort(koerper);
      return json({ text: '', zeilen: [], zeichen: [{ id: 'feld', text: '7', kandidaten: [{ text: '7', zuverlaessigkeit: 0.6 }, { text: '1', zuverlaessigkeit: 0.4 }], rahmen: null, striche: [] }] });
    }
    return json({ art: 'nicht_gefunden', meldung: 'Gibt es nicht.' }, 404);
  }) as typeof fetch;
  const anbindungen = new modul.AnbindungenDienst({
    anbindung: async () => (welt.ohneDienst ? null : { schnittstelle: API }),
    abrufen,
    fenster: undefined,
  });
  return { ...modul, anbindungen };
});

const { formelStift } = await import('../src/oberflaeche/dienste/formel-stift.svelte');
const { anbindungen } = await import('../src/kern/anbindungen.svelte');

const STRICH: Strich = {
  id: 's-1', werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
  punkte: [{ x: 10.123, y: 20.456, t: 0, druck: 0.5, azimut: 1, hoehe: 1.2 }, { x: 30, y: 60, t: 120, druck: 0.6, azimut: 1, hoehe: 1.2 }],
};

beforeEach(() => {
  welt.bereit = true;
  welt.weg = false;
  welt.antwort = null;
  welt.koerper.length = 0;
});

describe('Stift der Formel-Werkstatt über den Sync-Dienst', () => {
  test('ein Auftrag mit genau einem Eingabefeld, Antwort als Lesung', async () => {
    await anbindungen.starten();
    expect(formelStift.gesperrt()).toBeNull();
    const lesung = await formelStift.erkennen({ striche: [STRICH], vorrat: 'ziffern', flaeche: { breite: 320, hoehe: 176 } }, new AbortController().signal);
    expect(lesung).toEqual({ text: '7', kandidaten: [{ text: '7', zuverlaessigkeit: 0.6 }, { text: '1', zuverlaessigkeit: 0.4 }] });
    const [koerper] = welt.koerper;
    expect(koerper.bereiche).toEqual([{ art: 'zeichen', id: 'feld', striche: ['s-1'], zeichenvorrat: 'ziffern', hoechstens: 8, feld: { x: 0, y: 0, breite: 320, hoehe: 176 } }]);
    expect(koerper.erkenner).toBe('beide');
    expect(koerper.striche).toEqual([{ id: 's-1', punkte: [[10.12, 20.46, 0, 0.5, 1, 1.2], [30, 60, 0.12, 0.6, 1, 1.2]] }]);
  });

  test('Fehler als ZeichenFehler: Satz des Dienstes, ohne Verbindung der eigene Satz, Abbruch bleibt Abbruch', async () => {
    await anbindungen.starten();
    const auftrag = { striche: [STRICH], vorrat: 'formelzeichen' as const, flaeche: { breite: 320, hoehe: 176 } };
    welt.antwort = () => new Response(JSON.stringify({ art: 'unbekannt', meldung: 'Diese Striche konnte kein Erkenner lesen. Die Striche bleiben im Feld. Versuch es gleich noch einmal.' }), { status: 503 });
    await expect(formelStift.erkennen(auftrag, new AbortController().signal)).rejects.toEqual(
      new ZeichenFehler('Diese Striche konnte kein Erkenner lesen. Die Striche bleiben im Feld. Versuch es gleich noch einmal.'),
    );
    welt.antwort = () => new Response('kaputt', { status: 200 });
    await expect(formelStift.erkennen(auftrag, new AbortController().signal)).rejects.toEqual(new ZeichenFehler(ANBINDUNG_TEXTE.zeichen.unlesbar));
    welt.weg = true;
    await expect(formelStift.erkennen(auftrag, new AbortController().signal)).rejects.toEqual(new ZeichenFehler(ANBINDUNG_TEXTE.zeichen.keineVerbindung));
    const abbruch = new AbortController();
    abbruch.abort();
    await expect(formelStift.erkennen(auftrag, abbruch.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('gesperrt sagt warum: getrennt, nicht bereit', async () => {
    await anbindungen.starten();
    anbindungen.dienst = 'getrennt';
    expect(formelStift.gesperrt()).toBe(T.formelStift.getrennt);
    anbindungen.dienst = 'verbunden';
    welt.bereit = false;
    await anbindungen.aktualisieren();
    expect(formelStift.gesperrt()).toBe(T.formelStift.nichtBereit('MarkdownCraft darf den Dienst nicht aufrufen.'));
    anbindungen.dienst = 'fehlt';
    expect(formelStift.gesperrt()).toBe(T.formelStift.ohneDienst);
  });
});

describe('Verlauf der Werkstatt', () => {
  test('Stift und Zeichenvorrat je Gerät; Unbekanntes gilt als nicht gewählt', () => {
    const ort = { wert: null as string | null, lesen: () => ort.wert, schreiben: (w: string) => void (ort.wert = w) };
    const v = new WerkstattVerlauf(ort);
    expect(v.stiftOffen).toBe(false);
    expect(v.zeichenvorrat).toBeNull();
    v.stiftOffen = true;
    v.zeichenvorrat = 'formelzeichen';
    const wieder = new WerkstattVerlauf(ort);
    expect(wieder.stiftOffen).toBe(true);
    expect(wieder.zeichenvorrat).toBe('formelzeichen');
    ort.wert = JSON.stringify({ stiftOffen: 'ja', zeichenvorrat: 'alles' });
    const kaputt = new WerkstattVerlauf(ort);
    expect(kaputt.stiftOffen).toBe(false);
    expect(kaputt.zeichenvorrat).toBeNull();
  });
});
