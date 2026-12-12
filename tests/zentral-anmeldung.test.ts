/**
 * Ohne Netz und mit abgelaufener Anmeldung: Der Proxy weist mit 401 ohne Fehlerart ab (oder leitet zur
 * Anmeldeseite um); das ist kein "verbunden", der Ausgang wartet. Dateien aus dem Spiegel des Service Workers sind
 * gültige Antworten, setzen aber nie "verbunden".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Getrennt, SyncDienst, proxyWeistAb } from '../src/ablage/zentral-dienst';
import { ZentralAnschluss, ZentralArbeitsbereich } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { KOPF } from '../src/vorrat/regeln';
import { umgeleitet } from './vorrat-attrappe';
import { warteBis } from './zentral-hilfe';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });
const proxy401 = () => json({ detail: 'Anmeldung nötig' }, 401);

const angehalten: { anhalten(): void }[] = [];
afterEach(() => {
  for (const a of angehalten.splice(0)) a.anhalten();
});

describe('Anmeldung des Proxys', () => {
  it('401 ohne Fehlerart heißt Anmeldung, nicht verbunden; der Aufruf gilt als getrennt', async () => {
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: async () => proxy401() });
    const zustaende: string[] = [];
    d.beiVerbindung((z) => zustaende.push(z));
    await expect(d.baum('nas:1')).rejects.toBeInstanceOf(Getrennt);
    expect(d.verbindung).toBe('anmeldung');
    expect(zustaende).toEqual(['anmeldung']);
  });

  it('eine Umleitung auf die Anmeldeseite zählt genauso', async () => {
    expect(await proxyWeistAb(umgeleitet(new Response('<html>', { headers: { 'Content-Type': 'text/html' } })))).toBe(true);
    expect(await proxyWeistAb(json({ art: 'keine_berechtigung', meldung: 'nein' }, 401))).toBe(false);
    expect(await proxyWeistAb(json({ art: 'nicht_gefunden' }, 404))).toBe(false);
  });

  it('401 mit Fehlerart des Dienstes bleibt ein Fehler des Dienstes (verbunden)', async () => {
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: async () => json({ art: 'keine_berechtigung', meldung: 'nein' }, 401) });
    expect(await d.baum('nas:1')).toEqual({ ok: false, fehler: { art: 'keine_berechtigung', pfad: undefined, ursache: 'nein' } });
    expect(d.verbindung).toBe('verbunden');
  });

  it('eine Datei aus dem Spiegel ist gültig, setzt aber nie verbunden', async () => {
    const aus = (grund: string) => async () =>
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png', 'X-Klartext-Fassung': 'f7', [KOPF.spiegel]: grund } });
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: aus('netz') });
    const r = await d.datei('nas:1', 'bild.png');
    expect(r.ok && !r.wert.unveraendert && [...r.wert.daten]).toEqual([1, 2, 3]);
    expect(d.verbindung).toBe('getrennt');
    const a = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: aus('anmeldung') });
    await a.datei('nas:1', 'bild.png');
    expect(a.verbindung).toBe('anmeldung');
  });

  it('der Ausgang wartet während der Anmeldung und geht danach hinaus', async () => {
    let angemeldet = false;
    const gesendet: string[] = [];
    const abrufen: typeof fetch = async (eingabe, init) => {
      if (!angemeldet) return proxy401();
      const adresse = String(eingabe);
      if (init?.method === 'PUT') {
        const { text } = JSON.parse(String(init.body)) as { text: string };
        gesendet.push(text);
        return json({ fassung: 'f2', text, zusammengefuehrt: false, bereich_fassung: 2 });
      }
      if (adresse.includes('/baum')) return json([]);
      return json({ art: 'nicht_gefunden', meldung: '' }, 404);
    };
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen,
      zwischenspeicher: arbeitsspeicherZwischenspeicher(),
      sse: () => ({ schliessen() {} }),
      ausgang: { sperren: null, wiederholenAbMs: 10, wiederholenBisMs: 10 },
    });
    angehalten.push(anschluss);
    const bereich = new ZentralArbeitsbereich(anschluss, { id: 'nas:1', speicher: 'nas', name: 'Notizen', fassung: 0 }, 0);
    angehalten.push({ anhalten: () => bereich.schliessen() });
    const r = await bereich.schreibeText('a.md', 'unterwegs', { basisText: '' });
    expect(r.ok).toBe(true);
    expect(anschluss.dienst.verbindung).toBe('anmeldung');
    expect(bereich.ausstehend('a.md')).toBe(true);
    // Ein zweiter Schreibvorgang geht ohne Versuch gleich in den Ausgang (wie getrennt).
    await bereich.schreibeText('a.md', 'unterwegs, mehr', { basisText: '' });
    expect(gesendet).toEqual([]);
    angemeldet = true;
    await warteBis(() => gesendet.length > 0, 2000, 5);
    expect(gesendet).toEqual(['unterwegs, mehr']);
    expect(anschluss.dienst.verbindung).toBe('verbunden');
    await warteBis(() => !bereich.ausstehend('a.md'), 2000, 5);
  });
});
