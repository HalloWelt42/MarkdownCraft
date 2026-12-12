/**
 * Status leichter setzen. Ein Befehl `statusSetzen(farbe)` für alle Wege: Blasenmenü (markierter Text),
 * Werkzeugleiste unter Einfügen und Slash-Menü (Eintrag mit Farben als Wahl), Kontextmenü (Farben bei markiertem Text
 * oder ausgewähltem Status). Geschrieben wird immer `**TEXT**<!-- kt:status farbe -->`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { NodeSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { statusMoeglich, statusSetzen } from '../src/editor/menues/aktionen';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import { mitWahl } from '../src/editor/menues/slash';
import { slashFiltern } from '../src/editor/menues/suche';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';
import { einstellungen } from '../src/kern/einstellungen.svelte';
import { blaseZeigen } from '../src/editor/menues/blase';
import { T } from '../src/texte/editor-menues';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

function auswaehlen(e: MarkdownCraftEditor, wort: string): void {
  let von = -1;
  e.tiptap.state.doc.descendants((k, pos) => {
    if (von === -1 && k.isText && k.text?.includes(wort)) von = pos + k.text.indexOf(wort);
  });
  e.tiptap.commands.setTextSelection({ from: von, to: von + wort.length });
}

const statusPos = (e: MarkdownCraftEditor) => {
  let pos = -1;
  e.tiptap.state.doc.descendants((k, p) => {
    if (k.type.name === 'status') pos = p;
  });
  return pos;
};

describe('Befehl statusSetzen', () => {
  it('macht markierten Text zum Status, ohne HTML in der Datei', () => {
    const e = editor('Stand IN ARBEIT heute.\n');
    auswaehlen(e, 'IN ARBEIT');
    expect(statusMoeglich(e.tiptap)).toBe(true);
    statusSetzen(e.tiptap, 'gelb');
    expect(e.markdown()).toBe('Stand **IN ARBEIT**<!-- kt:status gelb --> heute.\n');
    expect(e.tiptap.state.selection.from).toBe(statusPos(e) + 1);
  });

  it('wechselt am ausgewählten Status die Farbe', () => {
    const e = editor('A **X**<!-- kt:status grau --> B\n');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(NodeSelection.create(e.tiptap.state.doc, statusPos(e))));
    statusSetzen(e.tiptap, 'rot');
    expect(e.markdown()).toBe('A **X**<!-- kt:status rot --> B\n');
  });

  it('setzt ohne Auswahl einen leeren Status und wählt ihn aus, damit sein Feld aufgeht', () => {
    const e = editor('Text\n');
    e.tiptap.commands.setTextSelection(5);
    statusSetzen(e.tiptap, 'gruen');
    const auswahl = e.tiptap.state.selection;
    expect(auswahl instanceof NodeSelection && auswahl.node.type.name).toBe('status');
    // Das Feld schwebt am Seitenkörper, nicht in der Zeile.
    expect(document.querySelector('body > .kt-status-feld input')).not.toBeNull();
  });

  it('nicht in Code und nicht über mehrere Absätze', () => {
    const e = editor('```\ncode\n```\n\nEins\n\nZwei\n');
    auswaehlen(e, 'code');
    expect(statusMoeglich(e.tiptap)).toBe(false);
    e.tiptap.commands.setTextSelection({ from: e.tiptap.state.doc.content.size - 8, to: e.tiptap.state.doc.content.size - 2 });
    expect(statusMoeglich(e.tiptap)).toBe(false);
  });
});

describe('Status verschluckt nichts', () => {
  /** Wählt von der ersten Stelle von `von` bis zum Ende der letzten Stelle von `bis` im Text. */
  function waehlen(e: MarkdownCraftEditor, von: string, bis: string): void {
    let a = -1;
    let b = -1;
    e.tiptap.state.doc.descendants((k, pos) => {
      if (!k.isText) return;
      const t = k.text!;
      if (a === -1 && t.includes(von)) a = pos + t.indexOf(von);
      if (t.includes(bis)) b = pos + t.lastIndexOf(bis) + bis.length;
    });
    e.tiptap.commands.setTextSelection({ from: a, to: b });
  }

  const VERLUSTE: [string, string, string, string][] = [
    ['ein anderer Status', 'A Wort **X**<!-- kt:status grau --> B\n', 'A', 'B'],
    ['eine Formel', 'A $x^2$ B\n', 'A', 'B'],
    ['ein Link (sein Ziel)', 'A [Wort](https://beispiel.de) B\n', 'A', 'B'],
    ['ein harter Umbruch', 'A\\\nB\n', 'A', 'B'],
    ['Kursiv', 'A *kursiv* B\n', 'kursiv', 'kursiv'],
    ['Code', 'A `code` B\n', 'code', 'code'],
    ['Durchgestrichen', 'A ~~weg~~ B\n', 'weg', 'weg'],
    ['eine Markierung', 'A ==Text== B\n', 'Text', 'Text'],
    ['Fett nur an einem Teil', 'A **fett** B\n', 'A', 'B'],
  ];

  it.each(VERLUSTE)('kein Status, wenn %s in der Auswahl steckt; die Datei bleibt', (_fall, md, von, bis) => {
    const e = editor(md);
    waehlen(e, von, bis);
    expect(statusMoeglich(e.tiptap)).toBe(false);
    expect(e.tiptap.commands.statusSetzen('gelb')).toBe(false);
    expect(e.markdown()).toBe(md);
    expect(kontextTeile(e.tiptap, kontext, { pos: e.tiptap.state.selection.from, ziel: null, finger: false }).some((t) => t.art === 'kopf' && t.titel === TEXTE_MEDIEN.status.titel)).toBe(false);
  });

  it('Gegenprobe: schlichter Text und durchgehend fetter Text werden ein Status', () => {
    const schlicht = editor('A Wort B\n');
    waehlen(schlicht, 'Wort', 'Wort');
    expect(statusMoeglich(schlicht.tiptap)).toBe(true);
    schlicht.tiptap.commands.statusSetzen('gelb');
    expect(schlicht.markdown()).toBe('A **Wort**<!-- kt:status gelb --> B\n');
    // Ein Status ist fett; ganz fetter Text verliert dabei nichts.
    const fett = editor('A **fett** B\n');
    waehlen(fett, 'fett', 'fett');
    expect(statusMoeglich(fett.tiptap)).toBe(true);
    fett.tiptap.commands.statusSetzen('gelb');
    expect(fett.markdown()).toBe('A **fett**<!-- kt:status gelb --> B\n');
  });
});

describe('Wege zum Status', () => {
  it('Slash-Menü: bei der Suche "status" ganz oben, mit den Farben als Wahl', () => {
    const e = editor('Text\n');
    const [erste] = slashFiltern(e.tiptap.storage.ktSlash.eintraege, 'status');
    const eintrag = erste.eintraege[0];
    expect(eintrag.id).toBe('medien-status');
    expect(eintrag.wahl?.optionen.map((o) => o.id)).toEqual(['grau', 'blau', 'gruen', 'gelb', 'rot', 'lila']);
    e.tiptap.commands.setTextSelection(5);
    const pos = e.tiptap.state.selection.from;
    mitWahl(eintrag, eintrag.wahl!.optionen[3]).ausfuehren(e.tiptap, { from: pos, to: pos });
    expect(e.tiptap.state.doc.firstChild?.lastChild?.attrs).toMatchObject({ farbe: 'gelb' });
  });

  it('Werkzeugleiste: Einfügen zeigt den Status mit seinen Farben', async () => {
    const { mount, unmount, flushSync } = await import('svelte');
    const EinfuegenListe = (await import('../src/editor/menues/EinfuegenListe.svelte')).default;
    const e = editor('Text\n');
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const komponente = mount(EinfuegenListe, { target: ziel, props: { editor: e.tiptap, fertig: () => {} } });
    flushSync();
    const knoepfe = [...ziel.querySelectorAll<HTMLButtonElement>('.kt-status-farbwahl')];
    expect(knoepfe.map((k) => k.title)).toEqual(['Grau', 'Blau', 'Grün', 'Gelb', 'Rot', 'Lila']);
    e.tiptap.commands.setTextSelection(5);
    knoepfe[1].click();
    expect(e.tiptap.state.doc.firstChild?.lastChild?.attrs).toMatchObject({ farbe: 'blau', text: '' });
    unmount(komponente);
  });

  it('Kontextmenü: Farben bei markiertem Text, nicht an einer bloßen Schreibmarke', () => {
    const e = editor('Ein Wort hier.\n');
    auswaehlen(e, 'Wort');
    const teile = kontextTeile(e.tiptap, kontext, { pos: 6, ziel: null, finger: false });
    const kopf = teile.findIndex((t) => t.art === 'kopf' && t.titel === TEXTE_MEDIEN.status.titel);
    expect(kopf).toBeGreaterThan(-1);
    const farben = teile[kopf + 1];
    expect(farben.art).toBe('farben');
    if (farben.art !== 'farben') return;
    expect(farben.farben).toHaveLength(6);
    farben.farben[4].aktion();
    expect(e.markdown()).toBe('Ein **Wort**<!-- kt:status rot --> hier.\n');
    e.tiptap.commands.setTextSelection(2);
    expect(kontextTeile(e.tiptap, kontext, { pos: 2, ziel: null, finger: false }).some((t) => t.art === 'kopf' && t.titel === TEXTE_MEDIEN.status.titel)).toBe(false);
  });

  it('Blasenmenü: Knopf "Status" mit einer Plakette je Farbe', async () => {
    const { mount, unmount, flushSync } = await import('svelte');
    const Blasenmenue = (await import('../src/editor/menues/Blasenmenue.svelte')).default;
    const e = editor('Ein Wort hier.\n');
    auswaehlen(e, 'Wort');
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const komponente = mount(Blasenmenue, { target: ziel, props: { editor: e.tiptap } });
    flushSync();
    const knopf = ziel.querySelector<HTMLButtonElement>('button[title="Status"], button[aria-label="Status"]');
    expect(knopf).not.toBeNull();
    knopf!.click();
    flushSync();
    const plaketten = [...document.querySelectorAll('.kt-menue-eintrag .kt-status')].map((p) => p.textContent);
    expect(plaketten).toEqual(['Grau', 'Blau', 'Grün', 'Gelb', 'Rot', 'Lila']);
    unmount(komponente);
  });
});

describe('Blase mit Werkzeugleiste', () => {
  const KOMMENTARE = { moeglich: () => true, neu: () => {}, gewaehlt: () => {} };
  let vorher = false;
  beforeEach(() => {
    vorher = einstellungen.werkzeugleiste;
  });
  afterEach(() => {
    einstellungen.werkzeugleiste = vorher;
    document.querySelectorAll('.blase-probe').forEach((el) => el.remove());
  });

  function mitKommentaren(markdown: string): MarkdownCraftEditor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, markdown, { ...kontext, kommentare: KOMMENTARE });
    offen.push(e);
    return e;
  }

  /** Montiert die Blase und liefert die Namen ihrer Knöpfe in der Leiste (ohne die der offenen Menüs). */
  async function blase(e: MarkdownCraftEditor): Promise<{ knoepfe: string[]; ziel: HTMLElement; weg: () => void }> {
    const { mount, unmount, flushSync } = await import('svelte');
    const Blasenmenue = (await import('../src/editor/menues/Blasenmenue.svelte')).default;
    const ziel = document.createElement('div');
    ziel.className = 'blase-probe';
    document.body.append(ziel);
    const komponente = mount(Blasenmenue, { target: ziel, props: { editor: e.tiptap } });
    flushSync();
    const knoepfe = [...ziel.querySelectorAll<HTMLButtonElement>('.blase button')].map((k) => k.getAttribute('aria-label') ?? '');
    return { knoepfe, ziel, weg: () => void unmount(komponente) };
  }

  it('Gegenprobe ohne Werkzeugleiste: alle Formate, Farbe, Ausrichtung, Mehr und Status', async () => {
    einstellungen.werkzeugleiste = false;
    const e = mitKommentaren('Kontext WORT hier.\n');
    auswaehlen(e, 'WORT');
    const { knoepfe, weg } = await blase(e);
    for (const name of [T.blocktyp.umwandeln, T.format.fett, T.format.link, T.format.kommentar, T.farbe.titel, T.status.titel, T.ausrichtung.titel, T.format.mehr]) expect(knoepfe).toContain(name);
    weg();
  });

  it('mit Werkzeugleiste genau Link, Kommentar und Status', async () => {
    einstellungen.werkzeugleiste = true;
    const e = mitKommentaren('Kontext WORT hier.\n');
    auswaehlen(e, 'WORT');
    expect(blaseZeigen(e.tiptap, e.tiptap.state)).toBe(true);
    const { knoepfe, weg } = await blase(e);
    expect(knoepfe).toEqual([T.format.link, T.format.kommentar, T.status.titel]);
    weg();
  });

  it('ohne Kommentare genau Link und Status, ohne möglichen Status nur der Link', async () => {
    einstellungen.werkzeugleiste = true;
    const e = editor('Kontext WORT und *schräg* hier.\n');
    auswaehlen(e, 'WORT');
    const mitStatus = await blase(e);
    expect(mitStatus.knoepfe).toEqual([T.format.link, T.status.titel]);
    mitStatus.weg();
    auswaehlen(e, 'schräg');
    const ohneStatus = await blase(e);
    expect(ohneStatus.knoepfe).toEqual([T.format.link]);
    ohneStatus.weg();
  });

  it('ein Tipp auf die Farbe macht das Wort zum Status und schließt die Farben', async () => {
    const { flushSync } = await import('svelte');
    einstellungen.werkzeugleiste = true;
    const e = editor('Kontext WORT hier.\n');
    auswaehlen(e, 'WORT');
    const { ziel, weg } = await blase(e);
    ziel.querySelector<HTMLButtonElement>(`.blase button[aria-label="${T.status.titel}"]`)!.click();
    flushSync();
    const gruen = [...document.querySelectorAll<HTMLButtonElement>('.kt-menue-eintrag')].find((b) => b.querySelector('.kt-status')?.textContent === 'Grün');
    expect(gruen).toBeDefined();
    gruen!.click();
    flushSync();
    expect(e.markdown()).toBe('Kontext **WORT**<!-- kt:status gruen --> hier.\n');
    expect(document.querySelector('.kt-menue-eintrag .kt-status')).toBeNull();
    weg();
  });

  it('die Blase erscheint, solange nur der Status geht, und bleibt weg, wenn gar nichts geht', () => {
    einstellungen.werkzeugleiste = true;
    const e = editor('Ein Wort und *schräg* hier.\n');
    // Ohne Anbindung für Links geht kein Link; Kommentare gibt es in dieser Umgebung nicht.
    e.tiptap.storage.ktLinks.kontext = null;
    auswaehlen(e, 'Wort');
    expect(statusMoeglich(e.tiptap)).toBe(true);
    expect(blaseZeigen(e.tiptap, e.tiptap.state)).toBe(true);
    auswaehlen(e, 'schräg');
    expect(statusMoeglich(e.tiptap)).toBe(false);
    expect(blaseZeigen(e.tiptap, e.tiptap.state)).toBe(false);
  });
});
