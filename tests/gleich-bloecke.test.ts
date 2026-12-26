/**
 * Gemeinsame Probe der Blöcke mit dem Sync-Dienst. Die Fälle stehen in dienst/tests/gleich_bloecke.json, die auch
 * pytest durchspielt (tests/test_bloecke.py): Art, Auszug und Fingerabdruck eines Blocks sind in App und Dienst gleich,
 * und der Editor zählt die Blöcke einer Seite genauso wie der Dienst, der die Datei Zeile für Zeile zerlegt.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { erstelleEditor } from '../src/editor';
import { seitenBloecke } from '../src/editor/erweiterungen/basis/kommentare';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { blockAbdruck, blockArt, blockAuszug, blockFinden, type BlockAngabe } from '../src/kern/kommentare/bloecke';
import { kontext } from './bloecke-hilfe';

interface Einzeln {
  md: string;
  art: string | null;
  auszug: string | null;
  abdruck: string | null;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_bloecke.json', 'utf-8')) as {
  einzeln: Einzeln[];
  seiten: { md: string; bloecke: BlockAngabe[] }[];
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

describe('Blöcke wie im Sync-Dienst', () => {
  it.each(probe.einzeln.map((f) => [f.md.slice(0, 40), f] as const))('%s', (_, f) => {
    const art = blockArt(f.md);
    expect(art).toBe(f.art);
    if (art) {
      expect(blockAuszug(art, f.md)).toBe(f.auszug);
      expect(blockAbdruck(f.md)).toBe(f.abdruck);
    }
  });

  it.each(probe.seiten.map((s, i) => [i, s] as const))('Seite %i zählt im Editor wie im Dienst', (_, s) => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, s.md, kontext);
    offen.push(e);
    const markdown = e.tiptap.storage.ktGriff?.blockAlsMarkdown;
    expect(markdown).toBeTruthy();
    const angaben = seitenBloecke(e.tiptap.state.doc, markdown!).flatMap((b) => (b.angabe ? [b.angabe] : []));
    expect(angaben).toEqual(s.bloecke);
  });
});

describe('Block wiederfinden', () => {
  const b = (art: BlockAngabe['art'], nr: number, abdruck: string): BlockAngabe => ({ art, nr, auszug: '', abdruck });

  it('findet einen verschobenen Block an seinem Fingerabdruck', () => {
    expect(blockFinden(b('diagramm', 1, 'aaa'), [b('diagramm', 1, 'bbb'), null, b('diagramm', 2, 'aaa')])).toBe(2);
  });

  it('findet einen geänderten Block an Art und Nummer', () => {
    expect(blockFinden(b('formel', 2, 'alt'), [b('formel', 1, 'x'), b('formel', 2, 'neu')])).toBe(1);
  });

  it('nimmt bei gleichen Blöcken den mit der nächsten Nummer und meldet einen fehlenden', () => {
    expect(blockFinden(b('bild', 3, 'g'), [b('bild', 1, 'g'), b('bild', 2, 'g'), b('bild', 3, 'h')])).toBe(1);
    expect(blockFinden(b('ton', 1, 'z'), [b('bild', 1, 'z')])).toBe(-1);
  });
});
