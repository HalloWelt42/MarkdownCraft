/**
 * Abbau der Formelansicht: Wird der Editor abgebaut, während das kleine Feld oder die Formel-Werkstatt offen
 * ist, schließt die Ansicht beide. Sonst blieben sie stehen und hielten über ihre Rückrufe den abgebauten Editor.
 * Ihre Eingabe verfällt, geschrieben wird nichts. Das Strukturfeld der Werkstatt ist eine Attrappe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { editorMit, formelFeld, formelFeldSetzen, meldungen } from './bloecke-hilfe';
import { nochLebend } from './speicher-hilfe';
import { WERKSTATT_EREIGNIS } from '../src/editor/erweiterungen/bloecke/formel/knoten';
import { werkstattOffen } from '../src/editor/erweiterungen/bloecke/formel/werkstatt';
import { schwebendOffen } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { formelFeldZeigen } from '../src/editor/erweiterungen/bloecke/formel/feld';

vi.mock('../src/integration/formel/werkstatt/mathlive', async () => {
  const { attrappenFeld } = await import('./formel-werkstatt-attrappe');
  return { mathliveFeld: async (_wirt: HTMLElement, optionen: Parameters<typeof attrappenFeld>[0]) => attrappenFeld(optionen) };
});

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

const werkstatt = () => document.querySelector('.kt-formel-werkstatt');
const feld = () => document.querySelector('.kt-formel-feld');

/** Tippt in die LaTeX-Ansicht der Werkstatt. Ohne Verweis im Test, der sonst das Feld und darüber den Editor hielte. */
function latexTippen(text: string): void {
  const latex = document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;
  latex.value = text;
  latex.dispatchEvent(new Event('input'));
}

afterEach(() => {
  document.querySelectorAll('.kt-formel-werkstatt, .kt-block-schwebend').forEach((el) => el.remove());
  meldungen.length = 0;
});

describe('Abbau der Formelansicht', () => {
  it('schließt die offene Werkstatt, schreibt nichts und gibt den Editor frei', async () => {
    let e: Editor | null = editorMit('Text $x$ hier');
    e.view.dom.querySelector('.kt-formel')!.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
    await warten();
    expect(werkstatt()).not.toBeNull();
    latexTippen('y');
    const verweis = new WeakRef(e);
    e.destroy();
    e = null;
    expect(werkstatt()).toBeNull();
    expect(werkstattOffen()).toBe(false);
    expect(meldungen).toEqual([]);
    expect(await nochLebend([verweis])).toBe(0);
  });

  it('schließt das offene kleine Feld, schreibt nichts und gibt den Editor frei', async () => {
    let e: Editor | null = editorMit('Text $x$ hier');
    e.view.dom.querySelector<HTMLElement>('.kt-formel')!.click();
    expect(feld()).not.toBeNull();
    formelFeldSetzen('y');
    const verweis = new WeakRef(e);
    e.destroy();
    e = null;
    expect(feld()).toBeNull();
    expect(formelFeld()).toBeNull();
    expect(schwebendOffen()).toBe(false);
    expect(await nochLebend([verweis])).toBe(0);
  });

  it('Abbau mit offenem Feld: fertig läuft nicht', () => {
    const besitzer = new AbortController();
    const fertig = vi.fn();
    const anker = document.createElement('span');
    document.body.append(anker);
    formelFeldZeigen(anker, { latex: 'x', abgesetzt: false, fertig, signal: besitzer.signal });
    formelFeldSetzen('y');
    besitzer.abort();
    expect(fertig).not.toHaveBeenCalled();
    expect(feld()).toBeNull();
  });
});
