/**
 *, Gegenprüfung an der Oberfläche: Die Schlagwörter lassen sich nur ändern, wo `schlagwoerterSetzen` sie
 * ändern kann (Schlagwoerter.svelte, `bearbeitbar`). Lässt sich ein Symbol nicht setzen, nennt die Meldung den Grund
 * statt "Versuch es noch einmal", und bleibt beim Umbenennen der alte Titel im Vorspann stehen, sagt das eine Meldung.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Komponente braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { vorspannFinden } from '../src/markdown/vorspann';
import Schlagwoerter from '../src/oberflaeche/seite/Schlagwoerter.svelte';
import * as aktionen from '../src/oberflaeche/dienste/aktionen';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { T } from '../src/texte/huelle';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const texte = () => meldungen.liste.map((m) => m.text);

afterEach(() => {
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
});

describe('Schlagwörter auf der Seite: änderbar nur, wo es geht', () => {
  let text = '';
  let instanz: ReturnType<typeof mount> | null = null;
  const vorher = { bereich: arbeitsbereich.zustand.bereich, editor: sitzung.editor, ansicht: sitzung.ansicht };
  const editor = {
    markdown: () => text,
    setzeVorspann: (vorspann: string) => {
      text = vorspann + text.slice(vorspannFinden(text)?.laenge ?? 0);
    },
    setzeMarkdown: (neu: string) => {
      text = neu;
    },
  };

  function zeigen(anfang: string): void {
    text = anfang;
    dokumente.zustand.aktuell = { pfad: 'Rezept.md', titel: 'Rezept', text, zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
    instanz = mount(Schlagwoerter, { target: document.body });
    flushSync();
  }
  const chips = () => [...document.querySelectorAll('.schlagwoerter .chip')].map((c) => c.textContent?.trim());
  const hinzu = () => document.querySelector<HTMLButtonElement>('.schlagwoerter button.hinzu');
  const entfernen = () => [...document.querySelectorAll<HTMLButtonElement>('.schlagwoerter button.weg')];

  beforeEach(() => {
    arbeitsbereich.zustand.bereich = { id: 'notizen', faehigkeiten: { schreiben: true } } as never;
    sitzung.editor = editor as never;
    sitzung.ansicht = 'bearbeiten';
  });
  afterEach(() => {
    if (instanz) unmount(instanz);
    instanz = null;
    dokumente.zustand.aktuell = null;
    arbeitsbereich.zustand.bereich = vorher.bereich;
    sitzung.editor = vorher.editor;
    sitzung.ansicht = vorher.ansicht;
    document.body.replaceChildren();
  });

  it('eine Liste über mehrere Zeilen zeigt alle Schlagwörter; Entfernen lässt die übrigen stehen', () => {
    zeigen('---\ntags: [a,\n  b]\n---\nText');
    expect(chips()).toEqual(['a', 'b']);
    expect(hinzu()).not.toBeNull();
    entfernen()[0].click();
    expect(text).toBe('---\ntags: [b]\n---\nText');
  });

  it('eine Zeile, die YAML ablehnt, ist lesbar und änderbar; Ändern schreibt gültiges YAML', () => {
    zeigen('---\ntitle: Brot: Rezept\ntags: rot, grün\n---\nText');
    expect(chips()).toEqual(['rot', 'grün']);
    entfernen()[1].click();
    expect(text).toBe('---\ntitle: "Brot: Rezept"\ntags: rot\n---\nText');
  });

  it('ein Vorspann, der kein gültiges YAML ist: nichts zu ändern, kein Hinzufügen', () => {
    zeigen('---\ntitle: T\n\tx: 1\ntags: [a]\n---\nText');
    expect(chips()).toEqual([]);
    expect(hinzu()).toBeNull();
  });

  it('Schlagwörter, die nur der Quelltext ändert: sichtbar, aber ohne Entfernen und Hinzufügen', () => {
    zeigen('---\ntags: [a, {b: 1}]\n---\nText');
    expect(hinzu()).toBeNull();
    expect(entfernen()).toEqual([]);
    zeigen('---\ntags: true\n---\nText');
    expect(hinzu()).toBeNull();
  });

  it('in der Leseansicht und ohne Schreibrecht gibt es nichts zu ändern', () => {
    sitzung.ansicht = 'lesen';
    zeigen('---\ntags: [a]\n---\nText');
    expect(chips()).toEqual(['a']);
    expect(hinzu()).toBeNull();
    expect(entfernen()).toEqual([]);
  });
});

describe('Symbol und Titel, die MarkdownCraft nicht ändern kann: die Meldung nennt den Grund', () => {
  const KAPUTT = '---\ntitle: Alt\nicon: 📘\nicon: 📙\n---\nText';
  const vorher = { editor: sitzung.editor, ansicht: sitzung.ansicht };

  async function bereich(dateien: Record<string, string>) {
    const fs = await attrappe(dateien).bereit();
    await arbeitsbereich.oeffnen(
      new OrdnerArbeitsbereich({
        id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
        uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
      }),
    );
    return fs;
  }

  beforeEach(() => {
    sitzung.editor = null;
    sitzung.ansicht = 'bearbeiten';
  });
  afterEach(() => {
    arbeitsbereich.schliessen();
    dokumente.zustand.aktuell = null;
    sitzung.editor = vorher.editor;
    sitzung.ansicht = vorher.ansicht;
  });

  it('offene Seite: Grund und Zeile, kein "Versuch es noch einmal"', () => {
    dokumente.zustand.aktuell = { pfad: 'A.md', titel: 'A', text: KAPUTT, zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
    aktionen.offenesSymbolSetzen('🚀');
    expect(texte()).toEqual([
      'Das Symbol lässt sich nicht ändern, weil der Vorspann kein gültiges YAML ist. Den Schlüssel "icon" gibt es zweimal, das zweite Mal in Zeile 4. Ändern kannst du ihn im Quelltext.',
    ]);
    expect(dokumente.zustand.aktuell.text).toBe(KAPUTT);
  });

  it('Seite im Seitenbaum: dieselbe Meldung, die Datei bleibt', async () => {
    const fs = await bereich({ 'A.md': KAPUTT, 'B.md': '---\nicon: |\n  📘\n---\n' });
    await aktionen.symbolSetzen(arbeitsbereich.knoten('A.md')!, '🚀');
    await aktionen.symbolSetzen(arbeitsbereich.knoten('B.md')!, null);
    expect(texte()).toEqual([
      'Das Symbol lässt sich nicht ändern, weil der Vorspann kein gültiges YAML ist. Den Schlüssel "icon" gibt es zweimal, das zweite Mal in Zeile 4. Ändern kannst du ihn im Quelltext.',
      'Das Symbol steht im Vorspann als Text über mehrere Zeilen, das ändert nur der Quelltext.',
    ]);
    expect(texte().join(' ')).not.toContain(T.fehler.arten.unbekannt);
    expect(fs.lesen('A.md')).toBe(KAPUTT);
  });

  it('Umbenennen: bleibt der alte Titel im Vorspann, sagt es die Meldung; geht es, kommt keine', async () => {
    const fs = await bereich({ 'A.md': KAPUTT, 'C.md': '---\ntitle: Gamma: drei\n---\nText' });
    expect(await aktionen.umbenennen('A.md', 'Neu')).toBe(true);
    expect(fs.lesen('Neu.md')).toBe(KAPUTT);
    expect(texte()).toEqual([
      'Die Seite heißt jetzt "Neu". Im Vorspann steht noch der alte Titel, weil der Vorspann kein gültiges YAML ist. Den Schlüssel "icon" gibt es zweimal, das zweite Mal in Zeile 4. Ändern kannst du ihn im Quelltext.',
    ]);
    meldungSchliessen(meldungen.liste[0].id);
    // Tolerant gelesen: Der Titel wird mit umbenannt und steht danach gültig da.
    expect(await aktionen.umbenennen('C.md', 'Gamma: vier')).toBe(true);
    const neu = fs.pfade().find((p) => p.startsWith('Gamma'))!;
    expect(fs.lesen(neu)).toBe('---\ntitle: "Gamma: vier"\n---\nText');
    expect(texte()).toEqual([]);
  });
});
