/**
 * Eine Seite oder Notiz aus dem Seitenbaum in den Text ziehen legt einen Wiki-Link an. Welche Einträge einen
 * Link ergeben, welches Ziel er bekommt (Titel, bei gleichen Titeln der Pfad, Notizen als `~handschrift/...`, ein Heft
 * als Ganzes) und dass der Zug von außen genau an der Ablage einen Link in einem Schritt einfügt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { undo } from '@tiptap/pm/history';
import type { Knoten } from '../src/kern/vertrag';
import { handschriftWikiZiel } from '../src/kern/links';
import { linkEintrag } from '../src/oberflaeche/logik/baum';
import { eintragLink, linkInhalt } from '../src/editor/erweiterungen/basis/links';
import { verschiebung } from '../src/editor/ziehen/ablage';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor, SeitenTreffer } from '../src/editor/vertrag';

const seite = (datei: string, titel = datei.replace(/\.(md|txt|handschrift\.svg)$/, '').split('/').pop()!): Knoten => ({ id: datei, art: 'seite', titel, datei, kinder: [] });

const SEITEN: SeitenTreffer[] = [
  { titel: 'Plan', pfad: 'Plan.md', ort: '' },
  { titel: 'Alpha', pfad: 'Projekte/Alpha.md', ort: 'Projekte' },
  { titel: 'Alpha', pfad: 'Archiv/Alpha.md', ort: 'Archiv' },
  { titel: 'Notiz', pfad: 'Plan/Notiz.handschrift.svg', ort: 'Plan' },
];

function kontext(): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => '',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: (anfrage) => SEITEN.filter((s) => s.titel.toLowerCase().includes(anfrage.toLowerCase())),
    linkAufSeite: (pfad) => pfad,
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
}

describe('Welche Einträge einen Link ergeben', () => {
  it('Seiten und Notizen mit ihrem Pfad, Notizen im Ordner Handschrift als Handschrift', () => {
    expect(linkEintrag(seite('Plan.md'))).toEqual({ titel: 'Plan', pfad: 'Plan.md', handschrift: false });
    expect(linkEintrag(seite('Liste.txt'))).toEqual({ titel: 'Liste', pfad: 'Liste.txt', handschrift: false });
    expect(linkEintrag(seite('Handschrift/Ideen/Skizze.handschrift.svg'))).toEqual({ titel: 'Skizze', pfad: 'Handschrift/Ideen/Skizze.handschrift.svg', handschrift: true });
    // Eine Notiz unter einer Seite löst wie eine Seite auf (FORMAT.md).
    expect(linkEintrag(seite('Plan/Notiz.handschrift.svg'))?.handschrift).toBe(false);
  });

  it('Stapel und Heft mit ihrem Ordner, die Seiten eines Hefts nicht einzeln', () => {
    const stapel: Knoten = { id: 'Handschrift/Ideen', art: 'seite', titel: 'Ideen', ordner: 'Handschrift/Ideen', kinder: [seite('Handschrift/Ideen/Skizze.handschrift.svg')] };
    const heft: Knoten = { id: 'Handschrift/Mathe', art: 'seite', titel: 'Mathe', ordner: 'Handschrift/Mathe', heft: true, kinder: [seite('Handschrift/Mathe/seite-1.handschrift.svg')] };
    expect(linkEintrag(stapel)).toEqual({ titel: 'Ideen', pfad: 'Handschrift/Ideen', handschrift: true });
    expect(linkEintrag(heft)).toEqual({ titel: 'Mathe', pfad: 'Handschrift/Mathe', handschrift: true });
  });

  it('Ordner ohne Seite, Dateien und der Ordner Handschrift selbst ergeben keinen Link', () => {
    expect(linkEintrag({ id: 'Bilder', art: 'ordner', titel: 'Bilder', ordner: 'Bilder', kinder: [] })).toBeNull();
    expect(linkEintrag({ id: 'Bilder/a.png', art: 'datei', titel: 'a.png', kinder: [] })).toBeNull();
    expect(linkEintrag({ id: 'Handschrift', art: 'ordner', titel: 'Handschrift', ordner: 'Handschrift', kinder: [] })).toBeNull();
  });
});

/** Wiki-Ziel des Links auf den Eintrag (ein relativer Link ergibt null). */
const eintragWikiZiel = (k: EditorKontext, eintrag: Parameters<typeof eintragLink>[1]) => {
  const link = eintragLink(k, eintrag);
  return link?.schreibweise === 'wiki' ? link.href : null;
};
const wikiLinkInhalt = (schema: Parameters<typeof linkInhalt>[0], ziel: string) => linkInhalt(schema, { href: ziel, schreibweise: 'wiki' }, ziel);

describe('Ziel des Links', () => {
  it('Notizen im Ordner Handschrift als ~handschrift/..., ohne Endung', () => {
    expect(handschriftWikiZiel('Handschrift/Ideen/Skizze.handschrift.svg')).toBe('~handschrift/Ideen/Skizze');
    expect(handschriftWikiZiel('Handschrift/Einkauf.handschrift.svg')).toBe('~handschrift/Einkauf');
    expect(handschriftWikiZiel('Handschrift/Mathe')).toBe('~handschrift/Mathe');
    expect(handschriftWikiZiel('Handschrift')).toBeNull();
    expect(handschriftWikiZiel('Plan/Notiz.handschrift.svg')).toBeNull();
  });

  it('eindeutiger Titel, bei gleichen Titeln der Pfad wie in FORMAT.md', () => {
    const k = kontext();
    expect(eintragWikiZiel(k, { titel: 'Plan', pfad: 'Plan.md', handschrift: false })).toBe('Plan');
    expect(eintragWikiZiel(k, { titel: 'Alpha', pfad: 'Projekte/Alpha.md', handschrift: false })).toBe('Projekte/Alpha');
    expect(eintragWikiZiel(k, { titel: 'Alpha', pfad: 'Archiv/Alpha.md', handschrift: false })).toBe('Archiv/Alpha');
    expect(eintragWikiZiel(k, { titel: 'Notiz', pfad: 'Plan/Notiz.handschrift.svg', handschrift: false })).toBe('Notiz');
    expect(eintragWikiZiel(k, { titel: 'Skizze', pfad: 'Handschrift/Ideen/Skizze.handschrift.svg', handschrift: true })).toBe('~handschrift/Ideen/Skizze');
  });
});

describe('Ablegen im Text', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

  function editor(markdown: string, modus: 'bearbeiten' | 'lesen' = 'bearbeiten'): MarkdownCraftEditor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, markdown, kontext(), { modus });
    offen.push(e);
    return e;
  }

  it('der Link landet an der Ablage, ein Schritt für Rückgängig', () => {
    const e = editor('Siehe hier.\n');
    const { state } = e.tiptap.view;
    const tr = verschiebung(state, null, wikiLinkInhalt(state.schema, 'Projekte/Alpha'), { pos: 7, art: 'text' })!;
    e.tiptap.view.dispatch(tr);
    expect(e.markdown()).toBe('Siehe [[Projekte/Alpha]]hier.\n');
    undo(e.tiptap.view.state, e.tiptap.view.dispatch);
    expect(e.markdown()).toBe('Siehe hier.\n');
  });

  it('Notiz als ~handschrift-Link, zwischen zwei Blöcken als eigener Absatz', () => {
    const e = editor('Eins.\n\nZwei.\n');
    const { state } = e.tiptap.view;
    const tr = verschiebung(state, null, wikiLinkInhalt(state.schema, '~handschrift/Ideen/Skizze'), { pos: 7, art: 'text' })!;
    e.tiptap.view.dispatch(tr);
    expect(e.markdown()).toBe('Eins.\n\n[[~handschrift/Ideen/Skizze]]\n\nZwei.\n');
  });

  it('linkZiehen beginnt nur, wenn sich der Text bearbeiten lässt, und hinterlässt ohne Ablage nichts', () => {
    expect(editor('Text.\n', 'lesen').linkZiehen?.({ titel: 'Plan', pfad: 'Plan.md', handschrift: false })).toBeNull();
    const e = editor('Text.\n');
    const zug = e.linkZiehen!({ titel: 'Plan', pfad: 'Plan.md', handschrift: false })!;
    expect(zug).not.toBeNull();
    expect(e.tiptap.view.dom.classList.contains('kt-zieht')).toBe(true);
    // Ohne Lage (kein Punkt über dem Text) legt Loslassen nichts ab.
    expect(zug.beenden(true)).toBe(false);
    expect(e.markdown()).toBe('Text.\n');
    expect(e.tiptap.view.dom.classList.contains('kt-zieht')).toBe(false);
  });
});
