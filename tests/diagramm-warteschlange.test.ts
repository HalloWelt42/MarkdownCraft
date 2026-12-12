/**
 * Warteschlange der Diagramme: Mermaid zeichnet eins nach dem anderen. Ein abgebrochener Auftrag, etwa vom
 * Abbau seines Editors, verlässt die Warteschlange sofort: Er wird nicht gezeichnet, die Diagramme der nächsten Seite
 * warten nur noch auf das laufende, und der abgebaute Editor lebt nicht bis zum Ende der Warteschlange weiter.
 * Mermaid ist eine Attrappe, deren Zeichnen der Test einzeln beendet.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { diagrammZeichnen } from '../src/integration/mermaid/zeichnen';
import { editorMit } from './bloecke-hilfe';
import { nochLebend } from './speicher-hilfe';

const mermaid = vi.hoisted(() => ({ gezeichnet: [] as string[], offen: [] as (() => void)[] }));

vi.mock('mermaid', () => ({
  default: {
    initialize: () => undefined,
    render: (_kennung: string, code: string) =>
      new Promise<{ svg: string }>((fertig) => {
        mermaid.gezeichnet.push(code);
        mermaid.offen.push(() => fertig({ svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }));
      }),
  },
}));

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** Wartet, bis Mermaid (beim ersten Mal erst geladen) genau diese Diagramme angefangen hat. */
async function angefangen(...codes: string[]): Promise<void> {
  await vi.waitFor(() => expect(mermaid.gezeichnet).toEqual(codes));
}

/** Beendet das laufende Zeichnen und lässt den nächsten Auftrag anlaufen. */
async function zuEndeZeichnen(): Promise<void> {
  const fertig = mermaid.offen.shift();
  if (!fertig) throw new Error('Mermaid zeichnet gerade nichts');
  fertig();
  await warten();
}

const diagramm = (name: string) => `flowchart LR\n  ${name}`;
const zaun = (name: string) => `\`\`\`mermaid\n${diagramm(name)}\n\`\`\``;

afterEach(async () => {
  while (mermaid.offen.length) await zuEndeZeichnen();
  mermaid.gezeichnet.length = 0;
});

describe('Warteschlange der Diagramme', () => {
  it('ein abgebrochener wartender Auftrag wird nicht gezeichnet, der nächste startet gleich nach dem laufenden', async () => {
    const a = diagrammZeichnen('A', { dunkel: false });
    const abbruch = new AbortController();
    const b = diagrammZeichnen('B', { dunkel: false, signal: abbruch.signal });
    const c = diagrammZeichnen('C', { dunkel: false });
    await angefangen('A');
    abbruch.abort();
    // Sofort beantwortet, nicht erst, wenn die Warteschlange bei ihm ankäme.
    expect(await b).toEqual({ art: 'abgebrochen' });
    await zuEndeZeichnen();
    expect(await a).toMatchObject({ art: 'grafik' });
    expect(mermaid.gezeichnet).toEqual(['A', 'C']);
    await zuEndeZeichnen();
    expect(await c).toMatchObject({ art: 'grafik' });
  });

  it('bricht der laufende ab, bekommt sein Aufrufer sofort "abgebrochen", und die Warteschlange geht weiter', async () => {
    const abbruch = new AbortController();
    const a = diagrammZeichnen('A', { dunkel: false, signal: abbruch.signal });
    const b = diagrammZeichnen('B', { dunkel: false });
    await angefangen('A');
    abbruch.abort();
    expect(await a).toEqual({ art: 'abgebrochen' });
    await zuEndeZeichnen();
    expect(mermaid.gezeichnet).toEqual(['A', 'B']);
    await zuEndeZeichnen();
    expect(await b).toMatchObject({ art: 'grafik' });
  });

  it('ein schon abgebrochener Auftrag kommt gar nicht erst in die Warteschlange', async () => {
    expect(await diagrammZeichnen('A', { dunkel: false, signal: AbortSignal.abort() })).toEqual({ art: 'abgebrochen' });
    await warten();
    expect(mermaid.gezeichnet).toEqual([]);
  });

  it('Diagramme eines abgebauten Editors werden übersprungen, die nächste Seite wartet nur auf das laufende', async () => {
    let alt: Editor | null = editorMit([zaun('A1'), zaun('A2'), zaun('A3')].join('\n\n'));
    await angefangen(diagramm('A1'));
    const verweis = new WeakRef(alt);
    alt.destroy();
    alt = null;
    const neu = editorMit(zaun('N1'));
    await warten();
    // Der abgebaute Editor lebt nicht weiter, obwohl Mermaid noch an seinem ersten Diagramm zeichnet.
    expect(await nochLebend([verweis])).toBe(0);
    expect(mermaid.gezeichnet).toEqual([diagramm('A1')]);
    await zuEndeZeichnen();
    expect(mermaid.gezeichnet).toEqual([diagramm('A1'), diagramm('N1')]);
    await zuEndeZeichnen();
    expect(neu.view.dom.querySelector('.kt-diagramm-svg svg')).not.toBeNull();
    neu.destroy();
  });

  it('ein neuer Stand ersetzt den wartenden alten, gezeichnet wird nur der neue', async () => {
    const e = editorMit(`${zaun('A1')}\n\n${zaun('B1')}`);
    await angefangen(diagramm('A1'));
    // Der zweite Block wartet; sein Quelltext ändert sich zweimal, bevor er an der Reihe ist.
    let zweiter = -1;
    e.state.doc.forEach((knoten, stelle) => {
      if (knoten.attrs.quelltext === diagramm('B1')) zweiter = stelle;
    });
    for (const name of ['B2', 'B3']) e.view.dispatch(e.state.tr.setNodeAttribute(zweiter, 'quelltext', diagramm(name)));
    await zuEndeZeichnen();
    expect(mermaid.gezeichnet).toEqual([diagramm('A1'), diagramm('B3')]);
    await zuEndeZeichnen();
    e.destroy();
  });
});
