/**
 * Einlagern ohne Vergiftung: Prüfsumme je Datei, Kopieren aus dem alten Vorrat, nie eine Umleitung,
 * Anmeldung oder Rückfallseite im Vorrat.
 */
import { describe, expect, it } from 'vitest';
import { EinlagernFehler, paketEinlagern, pruefen, pruefsummeVon, schluessel } from '../src/vorrat/dienst/einlagern';
import { KOPF, type PaketDatei, type PaketListe } from '../src/vorrat/regeln';
import { CacheAttrappe, umgeleitet } from './vorrat-attrappe';

const BASIS = 'https://k.test';
const kodiert = (t: string) => new TextEncoder().encode(t);

async function datei(pfad: string, inhalt: string): Promise<PaketDatei> {
  return { pfad, sha256: await pruefsummeVon(kodiert(inhalt)), bytes: kodiert(inhalt).length };
}

function server(inhalte: Record<string, string | Response>) {
  const geholt: string[] = [];
  const holen = async (adresse: string) => {
    geholt.push(adresse);
    const pfad = new URL(adresse).pathname.slice(1);
    const w = inhalte[pfad];
    if (w instanceof Response) return w;
    if (w === undefined) return new Response('<html>App</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return new Response(w, { status: 200, headers: { 'Content-Type': 'text/javascript' } });
  };
  return { holen, geholt };
}

describe('Einlagern', () => {
  it('legt jede Datei mit Prüfsumme ab und kennt sie danach als vorhanden', async () => {
    const liste: PaketListe = { name: 'huelle', art: 'pflicht', dateien: [await datei('assets/a.js', 'a'), await datei('assets/b.js', 'bb')] };
    const ziel = new CacheAttrappe();
    const s = server({ 'assets/a.js': 'a', 'assets/b.js': 'bb' });
    expect(await paketEinlagern({ liste, ziel: ziel.alsCache, basis: BASIS, holen: s.holen })).toEqual({ vorhanden: 0, kopiert: 0, geholt: 2, bytes: 3 });
    const a = await ziel.match(schluessel('assets/a.js', BASIS));
    expect(await a?.text()).toBe('a');
    expect(a?.headers.get(KOPF.pruefsumme)).toBe(liste.dateien[0].sha256);
    expect(a?.headers.get('Content-Type')).toBe('text/javascript');
    expect(await paketEinlagern({ liste, ziel: ziel.alsCache, basis: BASIS, holen: s.holen })).toMatchObject({ vorhanden: 2, geholt: 0 });
    expect(s.geholt).toHaveLength(2);
  });

  it('kopiert Unverändertes aus dem Vorrat der vorigen Fassung, holt nur Geändertes', async () => {
    const alt = new CacheAttrappe();
    const a = await datei('assets/a.js', 'a');
    await alt.put(schluessel(a.pfad, BASIS), new Response('a', { headers: { [KOPF.pruefsumme]: a.sha256 } }));
    await alt.put(schluessel('index.html', BASIS), new Response('alt', { headers: { [KOPF.pruefsumme]: 'veraltet' } }));
    const liste: PaketListe = { name: 'huelle', art: 'pflicht', dateien: [a, await datei('index.html', 'neu')] };
    const s = server({ 'index.html': 'neu' });
    const ziel = new CacheAttrappe();
    expect(await paketEinlagern({ liste, ziel: ziel.alsCache, alt: [alt.alsCache], basis: BASIS, holen: s.holen })).toMatchObject({ kopiert: 1, geholt: 1 });
    expect(s.geholt).toEqual([`${BASIS}/index.html`]);
  });

  it('eine abweichende Prüfsumme lässt das ganze Paket scheitern (Rückfallseite statt Skript)', async () => {
    const liste: PaketListe = { name: 'huelle', art: 'pflicht', dateien: [await datei('assets/a.js', 'a'), await datei('assets/fehlt.js', 'f')] };
    const s = server({ 'assets/a.js': 'a' });
    const ziel = new CacheAttrappe();
    await expect(paketEinlagern({ liste, ziel: ziel.alsCache, basis: BASIS, holen: s.holen, gleichzeitig: 1 })).rejects.toBeInstanceOf(EinlagernFehler);
    expect(ziel.eintraege.has(schluessel('assets/fehlt.js', BASIS))).toBe(false);
  });

  it('nie abgelegt: Umleitung, 401 des Proxys, halb übertragene Datei', async () => {
    const soll = await datei('assets/a.js', 'inhalt');
    expect(await pruefen(umgeleitet(new Response('inhalt')), soll)).toMatch(/umgeleitet/);
    expect(await pruefen(new Response('{"detail":"Anmeldung"}', { status: 401 }), soll)).toMatch(/401/);
    expect(await pruefen(new Response('inha'), soll)).toMatch(/Prüfsumme/);
    expect(await pruefen(new Response('inhalt'), soll)).toBeInstanceOf(Response);
  });

  it('Netzfehler werden zu EinlagernFehler mit Pfad', async () => {
    const liste: PaketListe = { name: 'hilfe', art: 'pflicht', dateien: [await datei('hilfe-bilder/x.png', 'x')] };
    const fehler = await paketEinlagern({ liste, ziel: new CacheAttrappe().alsCache, basis: BASIS, holen: () => Promise.reject(new TypeError('weg')) }).catch((f: unknown) => f);
    expect(fehler).toBeInstanceOf(EinlagernFehler);
    expect((fehler as EinlagernFehler).pfad).toBe('hilfe-bilder/x.png');
  });
});
