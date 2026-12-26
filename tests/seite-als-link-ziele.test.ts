/**
 *, Gegenprüfung nach dem Zusammenführen: Der Link, den das Ziehen aus dem Seitenbaum setzt, trifft nach dem
 * Speichern und Neuladen genau die gezogene Seite, auch bei gleichen Titeln, Begriffen, Ordnerseiten und `#` im
 * Namen. Ein Heft außerhalb des Ordners Handschrift ergibt keinen toten Link. Abgelegt wird nie mitten in einem
 * Link, und über einem Block ohne Text steht die Linie quer statt null Pixel hoch.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Begriff, Knoten } from '../src/kern/vertrag';
import { Aufloeser } from '../src/kern/begriffe/aufloesung';
import { pfadKodieren } from '../src/kern/links';
import { linkEintrag } from '../src/oberflaeche/logik/baum';
import { eintragLink, linkInhalt } from '../src/editor/erweiterungen/basis/links';
import { vorschlagsZiel } from '../src/editor/menues/links';
import { textStelle, verschiebung } from '../src/editor/ziehen/ablage';
import { linieFuer } from '../src/editor/ziehen/lage';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor, LinkEintrag } from '../src/editor/vertrag';
import { kontext as blockKontext } from './bloecke-hilfe';

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function editor(md: string, k: EditorKontext): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, md, k);
  offen.push(e);
  return e;
}

/** Kontext mit der Auflösung der App (Begriffe, dann Titel, dann Pfad; kern/begriffe/aufloesung.ts). */
function bereich(seiten: { pfad: string; titel: string }[], begriffe: Begriff[] = [], ordner: string[] = []): EditorKontext {
  const a = new Aufloeser({ begriffe, seiten, eintraege: [...seiten.map((s) => ({ pfad: s.pfad, art: 'datei' as const })), ...ordner.map((pfad) => ({ pfad, art: 'ordner' as const }))] });
  return {
    ...blockKontext,
    seitenPfad: () => 'Offen.md',
    seitenSuchen: (q) => seiten.filter((s) => s.titel.toLowerCase().includes(q.toLowerCase())).map((s) => ({ ...s, ort: '' })),
    linkAufSeite: (pfad) => pfadKodieren(pfad),
    linkAufloesen: (z) => a.aufloesen(z).ziel,
  };
}

/** Zieht den Eintrag an Stelle `pos` von `md`, speichert, lädt neu und liefert den Link (Ziel, Schreibweise). */
function ziehenUndNeuLaden(k: EditorKontext, eintrag: LinkEintrag, md = 'Text.\n', pos = 1): { href: string; wiki: boolean; datei: string } | null {
  const link = eintragLink(k, eintrag);
  if (!link) return null;
  const e = editor(md, k);
  const { state } = e.tiptap.view;
  e.tiptap.view.dispatch(verschiebung(state, null, linkInhalt(state.schema, link, eintrag.titel), { pos, art: 'text' })!);
  const datei = e.markdown();
  const neu = editor(datei, k);
  let gefunden: { href: string; wiki: boolean; datei: string } | null = null;
  neu.tiptap.state.doc.descendants((n) => {
    const m = n.marks.find((x) => x.type.name === 'link');
    if (m && !gefunden) gefunden = { href: String(m.attrs.href), wiki: m.attrs.schreibweise === 'wiki', datei };
  });
  return gefunden;
}

/** Löst einen Wiki-Link auf, einen relativen Link liest es als Pfad. */
function ziel(k: EditorKontext, link: { href: string; wiki: boolean } | null): unknown {
  if (!link) return null;
  return link.wiki ? k.linkAufloesen!(link.href) : { art: 'seite', pfad: decodeURIComponent(link.href), anker: undefined };
}

const seite = (pfad: string) => ({ art: 'seite', pfad, anker: undefined });

describe('der gezogene Link trifft nach dem Neuladen die gezogene Seite', () => {
  it('gleicher Titel über den Vorspann: Plan.md und Notizen.md mit "title: Plan"', () => {
    const k = bereich([{ pfad: 'Plan.md', titel: 'Plan' }, { pfad: 'Notizen.md', titel: 'Plan' }]);
    expect(ziel(k, ziehenUndNeuLaden(k, { titel: 'Plan', pfad: 'Plan.md', handschrift: false }))).toEqual(seite('Plan.md'));
    expect(ziel(k, ziehenUndNeuLaden(k, { titel: 'Plan', pfad: 'Notizen.md', handschrift: false }))).toEqual(seite('Notizen.md'));
  });

  it('Ordnerseite Plan/index.md neben Archiv/Plan.md', () => {
    const k = bereich([{ pfad: 'Plan/index.md', titel: 'Plan' }, { pfad: 'Archiv/Plan.md', titel: 'Plan' }]);
    expect(ziel(k, ziehenUndNeuLaden(k, { titel: 'Plan', pfad: 'Plan/index.md', handschrift: false }))).toEqual(seite('Plan/index.md'));
    expect(ziel(k, ziehenUndNeuLaden(k, { titel: 'Plan', pfad: 'Archiv/Plan.md', handschrift: false }))).toEqual(seite('Archiv/Plan.md'));
  });

  it('ein Begriff "Plan" zeigt auf eine andere Seite', () => {
    const k = bereich(
      [{ pfad: 'Plan.md', titel: 'Plan' }, { pfad: 'Projekte/Plan.md', titel: 'Plan' }, { pfad: 'Ziel.md', titel: 'Ziel' }],
      [{ name: 'Plan', ziel: 'Ziel', varianten: [], beschreibung: '', mappe: '' }],
    );
    expect(ziel(k, ziehenUndNeuLaden(k, { titel: 'Plan', pfad: 'Plan.md', handschrift: false }))).toEqual(seite('Plan.md'));
  });

  it('# im Namen: "Sitzung #3.md" neben "Sitzung.md" wird ein relativer Link', () => {
    const k = bereich([{ pfad: 'Sitzung #3.md', titel: 'Sitzung #3' }, { pfad: 'Sitzung.md', titel: 'Sitzung' }]);
    const link = ziehenUndNeuLaden(k, { titel: 'Sitzung #3', pfad: 'Sitzung #3.md', handschrift: false });
    expect(link?.wiki).toBe(false);
    expect(link?.datei).toBe('[Sitzung #3](Sitzung%20%233.md)Text.\n');
    expect(ziel(k, link)).toEqual(seite('Sitzung #3.md'));
  });

  it('# im Namen eines Blatts der Handschrift: kein Link, statt eines, der ins Leere führt', () => {
    const pfad = 'Handschrift/Ideen/Idee #2.handschrift.svg';
    expect(eintragLink(bereich([{ pfad, titel: 'Idee #2' }]), { titel: 'Idee #2', pfad, handschrift: true })).toBeNull();
  });

  it('ein Heft außerhalb des Ordners Handschrift ergibt keinen Link', () => {
    const heft: Knoten = { id: 'Projekte/Mathe', art: 'seite', titel: 'Mathe', ordner: 'Projekte/Mathe', heft: true, kinder: [] };
    expect(linkEintrag(heft)).toBeNull();
  });

  it('das Linkmenü nimmt dieselbe Regel: ein Abschnitt einer Seite mit # im Namen wird ein relativer Link', () => {
    const k = bereich([{ pfad: 'Sitzung #3.md', titel: 'Sitzung #3' }, { pfad: 'Sitzung.md', titel: 'Sitzung' }]);
    const treffer = { titel: 'Sitzung #3', pfad: 'Sitzung #3.md', ort: '' };
    expect(vorschlagsZiel(k, { art: 'seite', treffer }).ziel).toEqual({ href: 'Sitzung%20%233.md', schreibweise: null });
    expect(vorschlagsZiel(k, { art: 'abschnitt', treffer, abschnitt: { anker: 'ziele', text: 'Ziele', ebene: 2 } }).ziel)
      .toEqual({ href: 'Sitzung%20%233.md#ziele', schreibweise: null });
  });
});

describe('Ablegen im Text', () => {
  it('mitten in einem Link landet der neue Link an dessen näherem Rand', () => {
    const k = bereich([{ pfad: 'Plan.md', titel: 'Plan' }, { pfad: 'Alpha.md', titel: 'Alpha' }]);
    const e = editor('Siehe [[Alpha]] hier.\n', k);
    const { state } = e.tiptap.view;
    const slice = linkInhalt(state.schema, eintragLink(k, { titel: 'Plan', pfad: 'Plan.md', handschrift: false })!, 'Plan');
    // "Siehe " sind 6 Zeichen, Absatz ab 1: "Al|pha" liegt bei 9 (näher am Anfang), "Alp|ha" bei 10 (näher am Ende).
    e.tiptap.view.dispatch(verschiebung(state, null, slice, { pos: textStelle(state.doc, 9, slice), art: 'text' })!);
    expect(e.markdown()).toBe('Siehe [[Plan]][[Alpha]] hier.\n');
    const e2 = editor('Siehe [[Alpha]] hier.\n', k);
    const s2 = e2.tiptap.view.state;
    const slice2 = linkInhalt(s2.schema, { href: 'Plan', schreibweise: 'wiki' }, 'Plan');
    e2.tiptap.view.dispatch(verschiebung(s2, null, slice2, { pos: textStelle(s2.doc, 10, slice2), art: 'text' })!);
    expect(e2.markdown()).toBe('Siehe [[Alpha]][[Plan]] hier.\n');
  });

  it('über einem Codeblock steht die Linie quer, abgelegt wird als eigener Absatz', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 100, 300, 40));
    const k = bereich([{ pfad: 'Plan.md', titel: 'Plan' }]);
    const e = editor('Vor.\n\n```js\nlet a = 1;\n```\n\nNach.\n', k);
    const { state } = e.tiptap.view;
    const slice = linkInhalt(state.schema, { href: 'Plan', schreibweise: 'wiki' }, 'Plan');
    const stelle = textStelle(state.doc, 6, slice);
    const linie = linieFuer(e.tiptap.view, { pos: stelle, art: 'text' })!;
    expect(linie.breite).toBeGreaterThan(linie.hoehe);
    expect(linie.hoehe).toBeGreaterThan(0);
    e.tiptap.view.dispatch(verschiebung(state, null, slice, { pos: stelle, art: 'text' })!);
    expect(e.markdown()).toBe('Vor.\n\n[[Plan]]\n\n```js\nlet a = 1;\n```\n\nNach.\n');
  });
});
