/**
 * Anpassung der Zeichnungs-Anwendung über die `configure`-Aktion des Einbettungsprotokolls: Adresse mit
 * `configure=1`, Antwort mit der Konfiguration aus konfiguration.ts, Stilregel für den Verweis in der Reiterleiste.
 * Die Wirkung in der echten Anwendung prüft tests/zeichnung-netz.mjs.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { zeichnungStarten, zeichnungsAdresse } from '../src/integration/zeichnung/protokoll';
import { ZEICHNUNG_KONFIGURATION, ZEICHNUNG_STIL } from '../src/integration/zeichnung/konfiguration';

describe('configure im Einbettungsprotokoll', () => {
  afterEach(() => document.body.replaceChildren());

  test('Adresse verlangt configure, mitgeliefert wie eigene Quelle', () => {
    expect(zeichnungsAdresse({ quelle: '', dunkel: false }, 'https://markdowncraft.test/').searchParams.get('configure')).toBe('1');
    expect(zeichnungsAdresse({ quelle: 'https://zeichnen.example.org/', dunkel: true }, 'https://markdowncraft.test/').searchParams.get('configure')).toBe('1');
  });

  test('Antwort auf configure trägt die Konfiguration, init folgt wie bisher', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const sitzung = zeichnungStarten(ziel, { quelle: '', dunkel: false, svg: null }, { bereit: vi.fn(), beendet: vi.fn() });
    const rahmen = ziel.querySelector('iframe')!;
    const gesendet = vi.spyOn(rahmen.contentWindow!, 'postMessage').mockImplementation(() => undefined);
    const melden = (inhalt: unknown) => window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(inhalt), source: rahmen.contentWindow }));

    melden({ event: 'configure' });
    expect(JSON.parse(String(gesendet.mock.calls[0][0]))).toEqual({ action: 'configure', config: ZEICHNUNG_KONFIGURATION });
    melden({ event: 'init' });
    expect(JSON.parse(String(gesendet.mock.calls[1][0]))).toMatchObject({ action: 'load' });
    sitzung.beenden();
  });

  test('Stilregel blendet nur den Verweis am Ende der Reiterleiste aus', () => {
    const stil = document.createElement('style');
    stil.textContent = ZEICHNUNG_STIL;
    document.head.append(stil);
    const leiste = document.createElement('div');
    leiste.className = 'geTabContainer';
    const reiter = document.createElement('div');
    const verweis = document.createElement('a');
    verweis.href = 'https://github.com/beispiel/archiv';
    verweis.style.display = 'flex';
    leiste.append(reiter, verweis);
    document.body.append(leiste);
    expect(getComputedStyle(verweis).display).toBe('none');
    expect(getComputedStyle(reiter).display).not.toBe('none');
    stil.remove();
  });
});
