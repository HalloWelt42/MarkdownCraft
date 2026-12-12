/**
 * Kein Schreibweg an der Ansicht Lesen vorbei (Gegenprüfung): Ablegen am Rand der Seite und das
 * Kontextmenü eines Mediums ändern im Lesemodus nichts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import type { MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
beforeEach(() => zuruecksetzen());
afterEach(() => {
  while (offen.length) offen.pop()!.zerstoeren();
  document.body.replaceChildren();
});

function editor(md: string, modus: 'lesen' | 'bearbeiten'): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, md, kontext, { modus });
  offen.push(e);
  return e;
}

function uebergabe() {
  const d = new Map<string, string>();
  return {
    files: [] as File[], types: [] as string[], effectAllowed: 'all', clearData: () => d.clear(),
    setData: (t: string, w: string) => void d.set(t, w), getData: (t: string) => d.get(t) ?? '',
  };
}

const ereignis = (art: string, angaben: Record<string, unknown>) => Object.assign(new Event(art, { bubbles: true, cancelable: true }), angaben);

/** Zieht das Unterseiten-Verzeichnis an den Rand der Seite (außerhalb des Editors) und legt es dort ab. */
function verzeichnisAnDenRand(e: MarkdownCraftEditor): { ueber: Event } {
  e.tiptap.view.dom.querySelector('nav[data-unterseiten]')!.dispatchEvent(ereignis('dragstart', { dataTransfer: uebergabe(), clientX: 1, clientY: 1 }));
  const rand = document.createElement('div');
  document.body.append(rand);
  const ueber = ereignis('dragover', { clientX: 10, clientY: 100, dataTransfer: uebergabe() });
  rand.dispatchEvent(ueber);
  rand.dispatchEvent(ereignis('drop', { clientX: 10, clientY: 100 }));
  return { ueber };
}

const eintraege = (t: MenueTeil[]): Extract<MenueTeil, { art: 'eintrag' }>[] =>
  t.flatMap((x) => (x.art === 'eintrag' ? [x] : x.art === 'gruppe' ? eintraege(x.teile) : []));

const VERZEICHNIS = 'Oben.\n\n<!-- kt:unterseiten -->\n- [[Text gestalten]]\n<!-- /kt:unterseiten -->\n\nUnten.';

describe('Lesemodus: nichts ändert das Dokument', () => {
  it('ein Block, an den Rand der Seite gezogen, bleibt stehen, ohne Linie', () => {
    const e = editor(VERZEICHNIS, 'lesen');
    const { ueber } = verzeichnisAnDenRand(e);
    expect(ueber.defaultPrevented).toBe(false);
    expect(document.querySelector('.kt-ablagelinie')).toBeNull();
    expect(e.markdown()).toBe(VERZEICHNIS);
  });

  it('Gegenprobe: beim Bearbeiten wandert der Block an den Rand', () => {
    const e = editor(VERZEICHNIS, 'bearbeiten');
    verzeichnisAnDenRand(e);
    expect(e.markdown()).not.toBe(VERZEICHNIS);
  });

  it('das Kontextmenü an einem Bild bietet nur an, was nichts ändert', () => {
    const e = editor('![Hafen](assets/hafen.jpg)\n', 'lesen');
    const img = e.tiptap.view.dom.querySelector('img')!;
    const titel = eintraege(kontextTeile(e.tiptap, kontext, { pos: 0, ziel: img, finger: false })).map((t) => t.titel);
    const L = TEXTE_MEDIEN.leiste;
    for (const aendert of [L.loeschen, L.rechts, L.links, L.mitte, L.unterschrift, L.altText, L.ersetzen]) expect(titel, aendert).not.toContain(aendert);
    expect(titel).toContain(L.herunterladen);
  });

  it('Gegenprobe: beim Bearbeiten bietet das Kontextmenü am Bild Löschen und Ausrichten an', () => {
    const e = editor('![Hafen](assets/hafen.jpg)\n', 'bearbeiten');
    const img = e.tiptap.view.dom.querySelector('img')!;
    const titel = eintraege(kontextTeile(e.tiptap, kontext, { pos: 0, ziel: img, finger: false })).map((t) => t.titel);
    expect(titel).toContain(TEXTE_MEDIEN.leiste.loeschen);
    expect(titel).toContain(TEXTE_MEDIEN.leiste.rechts);
  });
});
