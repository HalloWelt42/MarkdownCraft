/**
 *, Gegenprüfung: Schwebende Flächen behalten ihre Höchsthöhe, wenn sie neu gesetzt werden, und das
 * Emoji-Raster folgt der Schreibmarke beim Rollen und beim Auf- und Zugehen der Bildschirmtastatur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Fläche braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import Schwebend from '../src/oberflaeche/bausteine/Schwebend.svelte';
import { emojiAuswahl } from '../src/editor/erweiterungen/medien/bedienung/emoji-auswahl';

const kasten = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

let groesse: ResizeObserverCallback[] = [];
beforeEach(() => {
  groesse = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(f: ResizeObserverCallback) {
      groesse.push(f);
    }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('innerWidth', 800);
  vi.stubGlobal('innerHeight', 600);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Schwebende Fläche der Oberfläche', () => {
  it('behält die Höchsthöhe, auch wenn sie mehrmals neu gesetzt wird (Größe, Tastatur, Fenster)', async () => {
    const anker = document.createElement('button');
    anker.getBoundingClientRect = () => kasten(100, 100, 80, 20);
    document.body.append(anker);
    // Eine lange Liste: natürlich 2000 px hoch, sonst so hoch, wie die Höchsthöhe erlaubt.
    const echt = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (!this.classList.contains('kt-schwebend')) return echt.call(this);
      const grenze = Number.parseFloat(this.style.maxHeight);
      return kasten(0, 0, 200, Number.isFinite(grenze) ? Math.min(2000, grenze) : 2000);
    };
    const inhalt = createRawSnippet(() => ({ render: () => '<div>Liste</div>' }));
    const instanz = mount(Schwebend, { target: document.body, props: { anker, onschliessen: () => {}, children: inhalt } });
    try {
      await tick();
      await tick();
      flushSync();
      const flaeche = document.querySelector<HTMLElement>('.kt-schwebend')!;
      const erste = flaeche.style.maxHeight;
      expect(Number.parseFloat(erste)).toBe(600 - 120 - 4 - 8);
      // Neu setzen wie nach einer Größenänderung oder beim Rollen der Tastatur: dieselbe Lage, dieselbe Höhe.
      for (const f of groesse) f([], {} as ResizeObserver);
      window.dispatchEvent(new Event('resize'));
      flushSync();
      expect(flaeche.style.maxHeight).toBe(erste);
      expect(Number.parseFloat(flaeche.style.top) + flaeche.getBoundingClientRect().height).toBeLessThanOrEqual(600 - 8);
    } finally {
      // Erst nach dem Fokussieren im Aufbau (zwei Ticks) abbauen.
      await tick();
      HTMLElement.prototype.getBoundingClientRect = echt;
      void unmount(instanz);
    }
  });
});

describe('Menü unter seinem Anker und die Meldungen', () => {
  it('meldet eine Grenze, damit ein Eintrag zu sehen bleibt; über dem Anker keine', async () => {
    const { ebenenGrenzeUnten } = await import('../src/editor/menues/ebene');
    let ankerOben = 40;
    const anker = document.createElement('button');
    anker.getBoundingClientRect = () => kasten(100, ankerOben, 80, 20);
    document.body.append(anker);
    const echt = HTMLElement.prototype.getBoundingClientRect;
    // Kopf des Menüs 70 px hoch, darunter ein Eintrag von 44 px.
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const flaeche = this.closest<HTMLElement>('.kt-schwebend');
      if (!flaeche) return echt.call(this);
      const oben = Number.parseFloat(flaeche.style.top) || 0;
      if (this === flaeche) return kasten(0, oben, 200, 300);
      if (this.classList.contains('kt-menue-eintrag')) return kasten(0, oben + 70, 200, 44);
      return kasten(0, oben, 200, 70);
    };
    const inhalt = createRawSnippet(() => ({ render: () => '<div><p>Kopf</p><button class="kt-menue-eintrag">Eins</button></div>' }));
    const instanz = mount(Schwebend, { target: document.body, props: { anker, onschliessen: () => {}, children: inhalt } });
    try {
      await tick();
      await tick();
      flushSync();
      const flaeche = document.querySelector<HTMLElement>('.kt-schwebend')!;
      const oben = Number.parseFloat(flaeche.style.top);
      expect(oben).toBe(40 + 20 + 4);
      expect(ebenenGrenzeUnten()).toBe(600 - oben - 44 - 8);
      // Anker unten: Das Menü steht darüber, die Meldungen bekommen ihren üblichen Platz.
      ankerOben = 560;
      window.dispatchEvent(new Event('resize'));
      flushSync();
      expect(Number.parseFloat(flaeche.style.top)).toBeLessThan(560);
      expect(ebenenGrenzeUnten()).toBe(Infinity);
    } finally {
      await tick();
      HTMLElement.prototype.getBoundingClientRect = echt;
      void unmount(instanz);
    }
    expect(ebenenGrenzeUnten()).toBe(Infinity);
  });
});

describe('Emoji-Raster', () => {
  it('folgt der Schreibmarke beim Rollen und bei der Bildschirmtastatur', () => {
    let marke = kasten(100, 300, 2, 20);
    const sicht = new EventTarget();
    Object.assign(sicht, { offsetLeft: 0, offsetTop: 0, width: 800, height: 600 });
    vi.stubGlobal('visualViewport', sicht);
    const darstellung = emojiAuswahl();
    const props = { query: 'smi', items: [{ name: 'smile', emoji: ':)', shortcodes: ['smile'], tags: [] }], command: () => {}, clientRect: () => marke };
    darstellung.onStart(props as never);
    const raster = document.querySelector<HTMLElement>('.kt-emoji-auswahl')!;
    raster.getBoundingClientRect = () => kasten(0, 0, 200, 100);
    darstellung.onUpdate(props as never);
    expect(raster.style.top).toBe('324px');
    marke = kasten(100, 200, 2, 20);
    window.dispatchEvent(new Event('scroll'));
    expect(raster.style.top).toBe('224px');
    // Die Tastatur geht auf: unten bleiben nur 250 px sichtbar, das Raster steht über der Zeile.
    Object.assign(sicht, { height: 250 });
    sicht.dispatchEvent(new Event('resize'));
    expect(raster.style.top).toBe(`${200 - 4 - 100}px`);
    darstellung.onExit();
    marke = kasten(100, 50, 2, 20);
    window.dispatchEvent(new Event('scroll'));
    expect(document.querySelector('.kt-emoji-auswahl')).toBeNull();
  });
});

describe('Blasenmenü', () => {
  it('meldet sich als offenes Menü an, solange es steht (Griffe einer Tabelle weichen ihm)', async () => {
    const { erstelleEditor } = await import('../src/editor');
    const { offeneEbenen } = await import('../src/editor/menues/ebene');
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const kontext = {
      seitenPfad: () => 'Seite.md', anhangSpeichern: async () => '', anhangSchreiben: async () => {}, anhangLesen: async () => null,
      anzeigeUrl: async (v: string) => v, seitenSuchen: () => [], linkAufSeite: (p: string) => p, linkOeffnen: () => {},
      seiteAnlegen: async () => null, unterseiten: () => [], melden: () => {}, dunkel: () => false, zeichnungQuelle: () => '',
    };
    // Die Lage rechnet über Bereiche des Textes; jsdom kennt dort keine Rechtecke.
    const bereich = document.createRange();
    const vorlage = Object.getPrototypeOf(bereich) as { getClientRects?: () => unknown; getBoundingClientRect?: () => unknown };
    vorlage.getClientRects ??= () => [kasten(0, 0, 0, 0)];
    vorlage.getBoundingClientRect ??= () => kasten(0, 0, 0, 0);
    const e = erstelleEditor(ziel, '| A | B |\n| --- | --- |\n| Text | 2 |\n', kontext);
    try {
      const ed = e.tiptap;
      ed.view.focus();
      let von = -1;
      ed.state.doc.descendants((k, pos) => {
        if (k.isText && k.text === 'Text') von = pos;
      });
      ed.commands.setTextSelection({ from: von, to: von + 4 });
      await new Promise((r) => setTimeout(r, 300));
      expect(offeneEbenen().some((el) => el.classList.contains('kt-blase-rahmen'))).toBe(true);
      ed.commands.setTextSelection(von + 1);
      await new Promise((r) => setTimeout(r, 300));
      expect(offeneEbenen().some((el) => el.classList.contains('kt-blase-rahmen'))).toBe(false);
    } finally {
      e.zerstoeren();
    }
  });
});
