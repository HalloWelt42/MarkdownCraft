/**
 * Abbau über Signale: Was am Signal eines Besitzers hängt, räumt sich mit dessen Abbruch selbst ab. Schwebende
 * Fenster und Menüs schließen mit dem Signal, das sie mitbekommen; der Editor hat ein eigenes Signal, das am Anfang
 * seines Abbaus abbricht.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; das Fenster braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { abgeleitet, beimAbbau, editorAbbauen, editorSignal, spaeter } from '../src/editor/abbau';
import { menueZeigen, schwebendOffen, schwebendZeigen, type SchliessGrund } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { Schwebend } from '../src/editor/menues/schwebend';
import { erstelleEditor } from '../src/editor';
import EinfuegenWahl from '../src/editor/menues/EinfuegenWahl.svelte';
import { kontext } from './bloecke-hilfe';

afterEach(() => document.body.replaceChildren());

describe('beimAbbau und abgeleitet', () => {
  it('räumt beim Abbruch auf, sofort bei einem schon abgebrochenen Signal, nie doppelt', () => {
    const besitzer = new AbortController();
    const auf = vi.fn();
    beimAbbau(besitzer.signal, auf);
    expect(auf).not.toHaveBeenCalled();
    besitzer.abort();
    besitzer.abort();
    expect(auf).toHaveBeenCalledTimes(1);
    const spaet = vi.fn();
    beimAbbau(besitzer.signal, spaet);
    expect(spaet).toHaveBeenCalledTimes(1);
  });

  it('`solange` löst die Bindung, bevor der Besitzer abbricht', () => {
    const besitzer = new AbortController();
    const menue = new AbortController();
    const auf = vi.fn();
    beimAbbau(besitzer.signal, auf, menue.signal);
    menue.abort();
    besitzer.abort();
    expect(auf).not.toHaveBeenCalled();
  });

  it('ein abgeleiteter Controller bricht mit den Eltern ab, allein aber nicht umgekehrt', () => {
    const eltern = new AbortController();
    const kind = abgeleitet(eltern.signal);
    eltern.abort();
    expect(kind.signal.aborted).toBe(true);
    const eltern2 = new AbortController();
    const kind2 = abgeleitet(eltern2.signal);
    kind2.abort();
    expect(eltern2.signal.aborted).toBe(false);
  });
});

describe('spaeter', () => {
  it('läuft nach der Frist, außer das Signal bricht vorher ab; danach hängt nichts mehr am Signal', async () => {
    const besitzer = new AbortController();
    const lief = vi.fn();
    spaeter(besitzer.signal, lief);
    await new Promise((r) => setTimeout(r, 5));
    expect(lief).toHaveBeenCalledTimes(1);
    const abgebrochen = vi.fn();
    spaeter(besitzer.signal, abgebrochen, 5);
    besitzer.abort();
    await new Promise((r) => setTimeout(r, 15));
    expect(abgebrochen).not.toHaveBeenCalled();
    const spaet = vi.fn();
    spaeter(besitzer.signal, spaet);
    await new Promise((r) => setTimeout(r, 5));
    expect(spaet).not.toHaveBeenCalled();
  });
});

describe('Schwebendes schließt mit dem Signal seines Besitzers', () => {
  it('schwebendZeigen: Abbruch schließt mit Grund "abbau" und meldet alle Listener ab', () => {
    const besitzer = new AbortController();
    const gruende: SchliessGrund[] = [];
    schwebendZeigen(document.body, document.createElement('div'), { signal: besitzer.signal, beimSchliessen: (g) => gruende.push(g) });
    expect(schwebendOffen()).toBe(true);
    const offen = vi.fn();
    document.addEventListener('keydown', offen, true);
    besitzer.abort();
    expect(gruende).toEqual(['abbau']);
    expect(schwebendOffen()).toBe(false);
    expect(document.querySelector('.kt-block-schwebend')).toBeNull();
    // Escape erreicht kein geschlossenes Fenster mehr: Es hätte sie geschluckt.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(offen).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', offen, true);
  });

  it('menueZeigen reicht das Signal durch; ein von selbst geschlossenes Menü hängt nicht mehr am Signal', () => {
    const besitzer = new AbortController();
    const gruende: SchliessGrund[] = [];
    const menue = menueZeigen(document.body, [{ art: 'eintrag', titel: 'Eins', aktion: () => {} }], {
      signal: besitzer.signal,
      beimSchliessen: (g) => gruende.push(g),
    });
    menue.schliessen();
    besitzer.abort();
    expect(gruende).toEqual(['aufruf']);
    menueZeigen(document.body, [{ art: 'eintrag', titel: 'Zwei', aktion: () => {} }], { signal: besitzer.signal });
    expect(document.querySelector('.kt-menue'), 'schon abgebrochen: gleich wieder zu').toBeNull();
  });

  it('das Fenster der Menüs (Svelte) schließt mit dem Signal', () => {
    const besitzer = new AbortController();
    const zu = vi.fn();
    const fenster = new Schwebend(EinfuegenWahl, { alsLink: () => {}, alsEinbettung: () => {} }, { anker: () => ({ left: 0, top: 0, right: 0, bottom: 0 }), signal: besitzer.signal, beiSchliessen: zu });
    expect(fenster.offen).toBe(true);
    besitzer.abort();
    expect(fenster.offen).toBe(false);
    expect(zu).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.kt-schwebe-rahmen')).toBeNull();
  });
});

describe('Signal des Editors', () => {
  it('bricht am Anfang von zerstoeren() ab, solange die Ansicht noch steht', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const editor = erstelleEditor(ziel, 'Text', kontext);
    const signal = editorSignal(editor.tiptap);
    let ansichtDa: boolean | null = null;
    beimAbbau(signal, () => (ansichtDa = !editor.tiptap.isDestroyed));
    editor.zerstoeren();
    expect(signal.aborted).toBe(true);
    expect(ansichtDa).toBe(true);
  });

  it('bricht auch ab, wenn Tiptap allein abgebaut wird, und ist für einen abgebauten Editor schon abgebrochen', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const editor = erstelleEditor(ziel, 'Text', kontext);
    const signal = editorSignal(editor.tiptap);
    editor.tiptap.destroy();
    expect(signal.aborted).toBe(true);
    const zweiter = erstelleEditor(document.createElement('div'), 'Text', kontext);
    editorAbbauen(zweiter.tiptap);
    expect(editorSignal(zweiter.tiptap).aborted).toBe(true);
    zweiter.zerstoeren();
  });
});
