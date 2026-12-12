/**
 * Lesezeit in der Statusleiste: neben Wörtern und Zeichen, nach dem eingestellten Lesetempo, auf ganze
 * Minuten gerundet, ab einer Stunde mit Stunden. Gegenproben: sehr kurze Seiten zeigen "unter 1 Minute", leere gar
 * keine Lesezeit, Code und Formeln zählen auch im Editor mit, ein anderes Tempo ändert die Anzeige sofort, alte
 * gespeicherte Einstellungen bekommen die Vorgabe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import Statusleiste from '../src/oberflaeche/seite/Statusleiste.svelte';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { lesezeit, lesezeitText, woerter, zaehlText, type Lesezeit } from '../src/oberflaeche/logik/text';
import { einstellungen, einstellungenLesen, LESETEMPO_STUFEN, VORGABEN } from '../src/kern/einstellungen.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

/** Anzeige für eine Seite mit Wörtern (dann gibt es immer eine Lesezeit). */
const anzeige = (anzahlWoerter: number, jeMinute: number) => lesezeitText(lesezeit(anzahlWoerter, jeMinute) as Lesezeit);
const text = (minuten: number, jeMinute = 200) => anzeige(minuten * jeMinute, jeMinute);

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

function editorMit(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  return erstelleEditor(ziel, markdown, kontext, { modus: 'bearbeiten' });
}

describe('Lesezeit', () => {
  it('rundet auf ganze Minuten und nennt ab einer Stunde Stunden', () => {
    expect(text(1)).toBe('1 Minute Lesezeit');
    expect(text(4)).toBe('4 Minuten Lesezeit');
    expect(anzeige(450, 200)).toBe('2 Minuten Lesezeit');
    expect(anzeige(500, 200)).toBe('3 Minuten Lesezeit');
    expect(text(60)).toBe('1 Stunde Lesezeit');
    expect(text(61)).toBe('1 Stunde 1 Minute Lesezeit');
    expect(text(125)).toBe('2 Stunden 5 Minuten Lesezeit');
  });

  it('Gegenprobe: kurze Seiten unter einer Minute, leere ohne Lesezeit', () => {
    expect(anzeige(12, 200)).toBe('unter 1 Minute Lesezeit');
    expect(anzeige(199, 200)).toBe('unter 1 Minute Lesezeit');
    expect(lesezeit(1, 200)).not.toBeNull();
    expect(lesezeit(0, 200)).toBeNull();
    expect(lesezeit(100, 0)).toBeNull();
  });

  it('Code und Formeln zählen im Editor mit, wie im Quelltext', () => {
    const faelle: [string, number][] = [
      ['$$\nx^2 + y^2\n$$\n', 4],
      ['Summe $a+b$ fertig\n', 4],
      ['```js\nconst wert = 1;\n```\n', 3],
      ['![Bild](b.png)\n', 0],
    ];
    for (const [markdown, anzahl] of faelle) {
      const e = editorMit(markdown);
      expect(woerter(zaehlText(e.tiptap.state.doc)), markdown).toBe(anzahl);
      e.zerstoeren();
    }
  });

  it('das Tempo ist eine Einstellung mit Vorgabe 200, auch für alte gespeicherte Stände', () => {
    expect(VORGABEN.woerterJeMinute).toBe(200);
    expect(LESETEMPO_STUFEN).toContain(VORGABEN.woerterJeMinute);
    expect(einstellungenLesen(JSON.stringify({ statusleiste: true })).woerterJeMinute).toBe(200);
    expect(einstellungenLesen(JSON.stringify({ woerterJeMinute: 300 })).woerterJeMinute).toBe(300);
  });
});

describe('Statusleiste', () => {
  afterEach(() => {
    vi.useRealTimers();
    dokumente.zustand.aktuell = null;
    einstellungen.woerterJeMinute = VORGABEN.woerterJeMinute;
    document.body.replaceChildren();
  });

  it('zeigt die Lesezeit neben Wörtern und Zeichen und folgt dem Tempo', () => {
    vi.useFakeTimers();
    sitzung.editor = null;
    sitzung.ansicht = 'bearbeiten';
    const inhalt = Array.from({ length: 600 }, (_, i) => `wort${i}`).join(' ');
    dokumente.zustand.aktuell = { pfad: 'Seite.md', titel: 'Seite', text: `${inhalt}\n`, zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
    const leiste = mount(Statusleiste, { target: document.body });
    flushSync();
    vi.advanceTimersByTime(250);
    flushSync();
    const eintraege = () => [...document.querySelectorAll('.status span')].map((s) => s.textContent);
    expect(eintraege().slice(0, 3)).toEqual(['600 Wörter', expect.stringMatching(/Zeichen$/), '3 Minuten Lesezeit']);
    einstellungen.woerterJeMinute = 300;
    flushSync();
    expect(eintraege()[2]).toBe('2 Minuten Lesezeit');
    void unmount(leiste);
  });

  it('zeigt auf einer leeren Seite keine Lesezeit, auf einer mit nur einer Formel schon', () => {
    vi.useFakeTimers();
    sitzung.ansicht = 'bearbeiten';
    const eintraege = () => [...document.querySelectorAll('.status span')].map((s) => s.textContent);
    const zeigen = (markdown: string) => {
      const e = editorMit(markdown);
      sitzung.editor = e;
      dokumente.zustand.aktuell = { pfad: 'Seite.md', titel: 'Seite', text: markdown, zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
      const leiste = mount(Statusleiste, { target: document.body });
      flushSync();
      vi.advanceTimersByTime(250);
      flushSync();
      const gezeigt = eintraege();
      void unmount(leiste);
      sitzung.editor = null;
      e.zerstoeren();
      return gezeigt;
    };
    expect(zeigen('')).toEqual(['0 Wörter', '0 Zeichen', 'Bearbeiten']);
    expect(zeigen('$$\nE = mc^2\n$$\n')).toContain('unter 1 Minute Lesezeit');
  });
});
