/**
 * Vollständigkeit der Hilfe (PLAN.md): Jeder Slash-Eintrag, jeder Befehl im Befehlsregister der Hülle
 * und jede Zeile der Tabellen in docs/FORMAT.md steht in einem deckt-Kommentar einer Hilfe-Datei
 * (`<!-- deckt: slash:<id>, befehl:<id>, format:<Zeile> -->`). Fehlendes erscheint als lesbare Liste.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EditorKontext } from '../src/editor/vertrag';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { hilfeQuellen } from '../src/inhalte/hilfe/index';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { ZWEIT_KUERZEL } from '../src/oberflaeche/logik/zweitKuerzel';
import { abdeckungDerDatei } from '../src/oberflaeche/hilfe/logik';

/** Kennungen, die bewusst ohne eigenen Hilfe-Abschnitt bleiben, je mit Begründung. */
const AUSNAHMEN: { id: string; grund: string }[] = [];

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => '',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async () => null,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
  // Mit Anbindung der Handschrift, damit auch ihre Slash-Einträge eine Hilfe brauchen.
  handschrift: { anlegenMoeglich: () => true, nurLesen: () => false, anlegen: async () => null, waehlen: async () => null, oeffnen: () => {} },
  // Ebenso mit Tonnotizen.
  tonnotizen: {
    bereit: () => true, aufnehmenMoeglich: () => true, holen: async () => null, beiAenderung: () => () => {}, aufnehmen: async () => null,
    weiterAufnehmen: () => {}, waehlen: async () => null, oeffnen: () => {}, umbenennen: async () => null,
  },
  // Ebenso mit Karten aus eigenen Diensten.
  dienstkarten: { bereit: () => true, erkennen: () => null, waehlen: async () => null },
  // Ebenso mit Textstellen aus BücherFreunde.
  textstellen: { bereit: () => true, waehlen: async () => null },
};

function slashIds(): string[] {
  return [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)].flatMap((p) => p.slash.map((e) => `slash:${e.id}`));
}

function befehlsIds(): string[] {
  return huellenBefehle().map((b) => `befehl:${b.id}`);
}

/** Erste Spalte jeder Tabelle "| Funktion | Schreibweise |" außerhalb von Code-Zäunen. */
function formatZeilen(): string[] {
  const zeilen = readFileSync('docs/FORMAT.md', 'utf-8').split('\n');
  const namen: string[] = [];
  let zaun = false;
  let inTabelle = false;
  for (const zeile of zeilen) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(zeile)) zaun = !zaun;
    if (zaun) continue;
    if (/^\|\s*Funktion\s*\|\s*Schreibweise\s*\|/.test(zeile)) {
      inTabelle = true;
      continue;
    }
    if (!inTabelle) continue;
    if (!zeile.startsWith('|')) {
      inTabelle = false;
      continue;
    }
    if (/^\|[\s:|-]+\|?\s*$/.test(zeile)) continue;
    const name = /^\|\s*([^|]+?)\s*\|/.exec(zeile)?.[1];
    if (name) namen.push(`format:${name}`);
  }
  return namen;
}

function gedeckt(): Map<string, string[]> {
  const orte = new Map<string, string[]>();
  for (const q of hilfeQuellen()) {
    for (const id of abdeckungDerDatei(q.text)) orte.set(id, [...(orte.get(id) ?? []), q.datei]);
  }
  return orte;
}

describe('Vollständigkeit der Hilfe', () => {
  const ausnahmen = new Set(AUSNAHMEN.map((a) => a.id));
  const soll = [...new Set([...slashIds(), ...befehlsIds(), ...formatZeilen()])];

  it('findet die Quellen (sonst prüft der Test nichts)', () => {
    expect(slashIds().length).toBeGreaterThan(20);
    expect(befehlsIds()).toContain('befehl:hilfe.oeffnen');
    expect(formatZeilen()).toContain('format:fett, kursiv, durchgestrichen, Code');
    expect(formatZeilen()).toContain('format:Zeichnung');
  });

  it('jede Kennung steht in einem deckt-Kommentar einer Hilfe-Datei', () => {
    const orte = gedeckt();
    const fehlend = soll.filter((id) => !orte.has(id) && !ausnahmen.has(id));
    expect(fehlend, `Ohne Hilfe-Abschnitt (${fehlend.length}):\n${fehlend.join('\n')}`).toEqual([]);
  });

  it('deckt-Kommentare nennen nur Kennungen, die es gibt', () => {
    const bekannt = new Set(soll);
    const unbekannt = [...gedeckt()].filter(([id]) => !bekannt.has(id)).map(([id, dateien]) => `${id} (in ${dateien.join(', ')})`);
    expect(unbekannt, `Unbekannte Kennungen:\n${unbekannt.join('\n')}`).toEqual([]);
  });

  it('Ausnahmen sind begründet und noch nötig', () => {
    const orte = gedeckt();
    for (const a of AUSNAHMEN) {
      expect(a.grund.trim(), a.id).not.toBe('');
      expect(soll, a.id).toContain(a.id);
      expect(orte.has(a.id), `${a.id} ist inzwischen gedeckt, Ausnahme entfernen`).toBe(false);
    }
  });
});

/**
 * Kürzel in der Hilfe: Jedes Kürzel, das die Hilfe in `...` nennt, gibt es im Befehlsregister, bei den
 * Zweitkürzeln (der Editor nimmt seine aus dem Register) oder in dieser Liste (Belegungen einzelner Bausteine, je mit Ort).
 * Die Seite Tastenkürzel nennt jedes Kürzel aus Register und Editor.
 */
const WEITERE_KUERZEL: Record<string, string> = {
  'Mod+Z': 'Rückgängig, Verlauf des Editors',
  'Mod+Shift+Z': 'Wiederholen, Verlauf des Editors',
  'Mod+Y': 'Wiederholen, Verlauf des Editors',
  'Mod+V': 'Einfügen über den Browser, Anhänge in medien',
  'Mod+C': 'Kopieren über den Browser, Lasso der Handschrift',
  'Mod+X': 'Ausschneiden über den Browser, Lasso der Handschrift',
  'Mod+A': 'erst die Zelle markieren, Tabellen',
  'Mod+Enter': 'Formel-Werkstatt, Diagramm, Alt-Text, Code ausführen, Feld Ersetzen, Kommentar speichern',
  'Shift+Enter': 'harter Umbruch, Formelfeld, voriger Treffer',
  'Shift+Tab': 'ausrücken, vorige Zelle, Platzhalter, Seitenbaum',
};

function kuerzelDerBefehle(): string[] {
  return huellenBefehle().flatMap((b) => [b.kuerzel?.alle, b.kuerzel?.mac, b.kuerzel?.andere, b.kuerzel?.web])
    .filter((k): k is string => !!k);
}

function genannteKuerzel(text: string): string[] {
  return [...text.matchAll(/`((?:Mod|Shift|Alt)\+[^`\s]+|F\d{1,2})`/g)].map((m) => m[1]);
}

describe('Kürzel in der Hilfe', () => {
  const bekannt = new Set([
    ...kuerzelDerBefehle(), ...ZWEIT_KUERZEL.map((z) => z.anzeige), ...Object.keys(WEITERE_KUERZEL),
  ]);

  it('jedes genannte Kürzel gibt es in MarkdownCraft', () => {
    const fremd = hilfeQuellen().flatMap((q) => genannteKuerzel(q.text).filter((k) => !bekannt.has(k)).map((k) => `${q.datei}: ${k}`));
    expect(fremd.length === 0 ? [] : [...new Set(fremd)], `Unbekannte Kürzel:\n${fremd.join('\n')}`).toEqual([]);
  });

  it('die Liste der weiteren Kürzel nennt nur, was nicht schon im Register steht und die Hilfe nutzt', () => {
    const register = new Set([...kuerzelDerBefehle(), ...ZWEIT_KUERZEL.map((z) => z.anzeige)]);
    const genutzt = new Set(hilfeQuellen().flatMap((q) => genannteKuerzel(q.text)));
    for (const k of Object.keys(WEITERE_KUERZEL)) {
      expect(register.has(k), `${k} steht schon im Register`).toBe(false);
      expect(genutzt.has(k), `${k} nennt die Hilfe nicht mehr`).toBe(true);
    }
  });

  it('die Seite Tastenkürzel nennt jedes Kürzel aus dem Befehlsregister, auch die des Editors', () => {
    const seite = hilfeQuellen().find((q) => q.datei === 'tastenkuerzel')!.text;
    const genannt = new Set(genannteKuerzel(seite));
    const soll = [...kuerzelDerBefehle(), ...ZWEIT_KUERZEL.map((z) => z.anzeige).filter((k) => k.startsWith('Mod'))];
    expect(soll.filter((k) => !genannt.has(k))).toEqual([]);
  });
});
