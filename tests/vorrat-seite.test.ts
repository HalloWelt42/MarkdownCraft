/**
 * Seitenaufrufe und Konfiguration im Service Worker: erst das Netz, Anmeldung geht durch, sonst Vorrat.
 */
import { describe, expect, it } from 'vitest';
import { seiteAntworten } from '../src/vorrat/dienst/seite';
import { konfigurationAntworten, konfigurationPruefen } from '../src/vorrat/dienst/laufzeit';
import { umgeleitet } from './vorrat-attrappe';

const app = () => new Response('<html>Vorrat</html>', { headers: { 'Content-Type': 'text/html' } });
const html = (text: string, status = 200) => new Response(text, { status, headers: { 'Content-Type': 'text/html' } });

function opakeUmleitung(): Response {
  const r = new Response(null, { status: 200 });
  Object.defineProperty(r, 'type', { value: 'opaqueredirect' });
  Object.defineProperty(r, 'status', { value: 0 });
  return r;
}

describe('Seitenaufruf', () => {
  it('Netz gewinnt, wenn es antwortet; die Seite wird dabei nie abgelegt', async () => {
    const r = await seiteAntworten({ netz: async () => html('frisch'), ausVorrat: async () => app(), fristMs: 1000 });
    expect(await r.text()).toBe('frisch');
  });

  it('Umleitung zur Anmeldung und 401 gehen unverändert durch', async () => {
    const umleitung = await seiteAntworten({ netz: async () => opakeUmleitung(), ausVorrat: async () => app(), fristMs: 1000 });
    expect(umleitung.type).toBe('opaqueredirect');
    const abgewiesen = await seiteAntworten({ netz: async () => html('Anmelden', 401), ausVorrat: async () => app(), fristMs: 1000 });
    expect(abgewiesen.status).toBe(401);
  });

  it('ohne Netz, bei 5xx oder nach der Frist kommt die App aus dem Vorrat', async () => {
    const weg = await seiteAntworten({ netz: () => Promise.reject(new TypeError('weg')), ausVorrat: async () => app(), fristMs: 1000 });
    expect(await weg.text()).toBe('<html>Vorrat</html>');
    const kaputt = await seiteAntworten({ netz: async () => html('Bad Gateway', 502), ausVorrat: async () => app(), fristMs: 1000 });
    expect(await kaputt.text()).toBe('<html>Vorrat</html>');
    const langsam = await seiteAntworten({ netz: () => new Promise<Response>(() => undefined), ausVorrat: async () => app(), fristMs: 20 });
    expect(await langsam.text()).toBe('<html>Vorrat</html>');
  });

  it('ohne Vorrat bleibt das Netz, auch wenn es spät antwortet', async () => {
    const spaet = await seiteAntworten({ netz: () => new Promise<Response>((ok) => setTimeout(() => ok(html('spät')), 40)), ausVorrat: async () => undefined, fristMs: 5 });
    expect(await spaet.text()).toBe('spät');
    const nichts = await seiteAntworten({ netz: () => Promise.reject(new TypeError('weg')), ausVorrat: async () => undefined, fristMs: 5 });
    expect(nichts.type).toBe('error');
  });
});

describe('Konfiguration', () => {
  const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

  it('nur gültiges JSON mit Adresse des Dienstes, ohne Umleitung', async () => {
    expect(await konfigurationPruefen(json({ syncDienst: '/' }), 'https://k.test/')).toEqual({ text: '{"syncDienst":"/"}', schnittstelle: 'https://k.test/api/v1' });
    expect(await konfigurationPruefen(html('<html>'), 'https://k.test/')).toBeNull();
    expect(await konfigurationPruefen(json({}), 'https://k.test/')).toBeNull();
    expect(await konfigurationPruefen(umgeleitet(json({ syncDienst: '/' })), 'https://k.test/')).toBeNull();
    expect(await konfigurationPruefen(json({ syncDienst: '/' }, 401), 'https://k.test/')).toBeNull();
  });

  it('merkt die geprüfte Antwort und nimmt sie ohne Netz oder statt einer Rückfallseite', async () => {
    let gemerkt: string | undefined;
    const wege = (netz: () => Promise<Response>) => ({
      netz,
      gemerkt: async () => (gemerkt ? new Response(gemerkt, { headers: { 'Content-Type': 'application/json' } }) : undefined),
      merken: async (t: string) => void (gemerkt = t),
      basis: 'https://k.test/',
    });
    expect(await (await konfigurationAntworten(wege(async () => json({ syncDienst: '/' })))).json()).toEqual({ syncDienst: '/' });
    expect(gemerkt).toBe('{"syncDienst":"/"}');
    expect(await (await konfigurationAntworten(wege(() => Promise.reject(new TypeError('weg'))))).json()).toEqual({ syncDienst: '/' });
    expect(await (await konfigurationAntworten(wege(async () => html('<html>App</html>')))).json()).toEqual({ syncDienst: '/' });
    // Fehlt die Datei wirklich, gilt das (nur lokal).
    expect((await konfigurationAntworten(wege(async () => new Response('', { status: 404 })))).status).toBe(404);
  });
});
