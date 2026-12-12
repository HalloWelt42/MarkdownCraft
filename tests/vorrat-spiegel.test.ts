/**
 * Medienspiegel: nur Dateien, die kein Text sind, mit Grenze und Kennzeichen-Kopf.
 */
import { describe, expect, it } from 'vitest';
import { MedienSpiegel, spiegelbar, spiegelGrundVon } from '../src/vorrat/dienst/spiegel';
import { KOPF } from '../src/vorrat/regeln';
import { CacheAttrappe, umgeleitet } from './vorrat-attrappe';

const bild = (bytes: number, kopf: Record<string, string> = {}) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'Content-Type': 'image/png', 'X-Klartext-Fassung': 'f1', ...kopf } });
const A = (n: number) => `https://k.test/api/v1/bereiche/nas%3A1/datei?pfad=b${n}.png`;

describe('Spiegel', () => {
  it('spiegelt Bilder, nie Texte, JSON, Umleitungen oder Fehler', () => {
    expect(spiegelbar(bild(3))).toBe(true);
    expect(spiegelbar(new Response('x', { headers: { 'Content-Type': 'image/svg+xml' } }))).toBe(true);
    expect(spiegelbar(new Response('x', { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } }))).toBe(false);
    expect(spiegelbar(new Response('{}', { headers: { 'Content-Type': 'application/json' } }))).toBe(false);
    expect(spiegelbar(new Response('{}', { headers: { 'Content-Type': 'application/ld+json' } }))).toBe(false);
    expect(spiegelbar(umgeleitet(bild(3)))).toBe(false);
    expect(spiegelbar(new Response(null, { status: 304 }))).toBe(false);
    expect(spiegelbar(new Response('', { status: 206, headers: { 'Content-Type': 'video/mp4' } }))).toBe(false);
  });

  it('Gründe für den Spiegel: Anmeldung, Dienst nicht da', () => {
    expect(spiegelGrundVon(new Response('', { status: 401 }))).toBe('anmeldung');
    expect(spiegelGrundVon(new Response('', { status: 503 }))).toBe('dienst');
    expect(spiegelGrundVon(new Response('', { status: 404 }))).toBeNull();
    expect(spiegelGrundVon(bild(1))).toBeNull();
  });

  it('liefert gemerkte Dateien mit Kennzeichen und Fassung', async () => {
    const c = new CacheAttrappe();
    const s = new MedienSpiegel(async () => c.alsCache, 'https://k.test');
    await s.merken(A(1), bild(10), 1000);
    const r = await s.holen(A(1), 'netz');
    expect(r?.headers.get(KOPF.spiegel)).toBe('netz');
    expect(r?.headers.get('X-Klartext-Fassung')).toBe('f1');
    expect((await r!.arrayBuffer()).byteLength).toBe(10);
    expect(await s.holen(A(2), 'netz')).toBeUndefined();
  });

  it('hält die Grenze ein: die am längsten nicht gebrauchten gehen zuerst', async () => {
    const c = new CacheAttrappe();
    let zeit = 0;
    const s = new MedienSpiegel(async () => c.alsCache, 'https://k.test', () => ++zeit);
    await s.merken(A(1), bild(40), 100);
    await s.merken(A(2), bild(40), 100);
    await s.holen(A(1), 'netz'); // b1 frisch gebraucht
    await s.grenzenHalten(100);
    await s.merken(A(3), bild(40), 100);
    expect(await s.holen(A(2), 'netz')).toBeUndefined();
    expect(await s.holen(A(1), 'netz')).toBeDefined();
    expect(await s.holen(A(3), 'netz')).toBeDefined();
    expect(await s.belegung()).toEqual({ dateien: 2, bytes: 80 });
    await s.grenzenHalten(0);
    expect(await s.belegung()).toEqual({ dateien: 0, bytes: 0 });
    // Größer als die ganze Grenze: gar nicht erst ablegen
    await s.merken(A(4), bild(200), 100);
    expect(await s.holen(A(4), 'netz')).toBeUndefined();
  });
});
