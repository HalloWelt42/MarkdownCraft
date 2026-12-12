/**
 * "Ausprobieren" an jedem Beispiel der Hilfe öffnet genau sein Markdown als Dokument ohne Ort (als
 * Sicherung im Browser, die erst mit der ersten Änderung entsteht; ohne Speicher im Browser als Entwurf). Eine
 * Anleitung neben der Hilfe gibt es nicht, weder als eigene Seiten noch als eigener Bereich: Die Hilfe ist
 * die Anleitung. Dazu die Regeln für alle Texte der Hülle und der Hilfe (früher bei der Anleitung geprüft).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs des Editors brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { EntwurfBereich } from '../src/ablage/gemeinsam';
import { SicherungsBereich } from '../src/ablage/sicherung';
import { ohneOrt } from '../src/kern/ohne-ort.svelte';
import { gut } from '../src/ablage/schnittstelle';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { HILFE_START, hilfeQuellen } from '../src/inhalte/hilfe/index';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { bereichSchliessen } from '../src/oberflaeche/dienste/aktionen';
import { ausprobierenMoeglich, beispielAusprobieren, beispielVorlage } from '../src/oberflaeche/hilfe/ausprobieren';
import { beispielPlugin, KLASSE_LEISTE } from '../src/oberflaeche/hilfe/beispiele';
import { BEISPIEL_ANFANG, BEISPIEL_ENDE, beispieleLesen, hilfeSeitenBauen } from '../src/oberflaeche/hilfe/logik';
import { hilfe, hilfeOeffnen, hilfeSchliessen } from '../src/oberflaeche/hilfe/zustand.svelte';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { einzeldateiZiele, einzeldateiZieleSetzen } from '../src/oberflaeche/start/oeffnen';
import { T } from '../src/texte/huelle';

const seiten = hilfeSeitenBauen(hilfeQuellen());

function alleTexte(wert: unknown): string[] {
  if (typeof wert === 'string') return [wert];
  if (typeof wert === 'function') return [];
  if (wert && typeof wert === 'object') return Object.values(wert).flatMap(alleTexte);
  return [];
}

describe('Beispiele der Hilfe lesen', () => {
  it('liefert genau das Markdown aus dem Zaun mit dem Abschnitt, in dem es steht', () => {
    const rumpf = [
      'Einleitung', '', '```beispiel', 'Vor der ersten Überschrift', '```', '',
      '## Fett und *kursiv*', '', '```beispiel', '', '**fett**', '', '- [ ] Liste', '', '```', '',
      '```js', '```beispiel', '```', '',
      '## Code', '', '````beispiel', '```js', 'let a = 1;', '```', '````',
    ].join('\n');
    expect(beispieleLesen(rumpf, 'Seite')).toEqual([
      { markdown: 'Vor der ersten Überschrift\n', abschnitt: 'Seite' },
      { markdown: '**fett**\n\n- [ ] Liste\n', abschnitt: 'Fett und kursiv' },
      { markdown: '```js\nlet a = 1;\n```\n', abschnitt: 'Code' },
    ]);
  });

  it('nennt für jede Hilfe-Seite die Beispiele in der Reihenfolge ihrer Kästen', () => {
    let gesamt = 0;
    for (const seite of seiten) {
      // Kasten: von der Kopfmarke bis zum letzten Aufklapper vor der Fußmarke, der "Schreibweise".
      const kaesten = seite.inhalt.split(BEISPIEL_ANFANG).slice(1).map((teil) => {
        const kasten = teil.slice(0, teil.indexOf(BEISPIEL_ENDE));
        const schreibweise = [...kasten.matchAll(new RegExp(`^:{3,}details ${T.hilfe.schreibweise}$`, 'gm'))].pop();
        return kasten.slice(0, schreibweise?.index ?? kasten.length).trim();
      });
      expect(seite.beispiele.map((b) => b.markdown.trim()), seite.datei).toEqual(kaesten);
      gesamt += kaesten.length;
    }
    expect(gesamt).toBeGreaterThan(20);
  });
});

describe('Taste "Ausprobieren" im Beispielkasten', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));
  const kontext: EditorKontext = {
    seitenPfad: () => 'hilfe.md', anhangSpeichern: async () => '', anhangSchreiben: async () => {}, anhangLesen: async () => null,
    anzeigeUrl: async () => null, seitenSuchen: () => [], linkAufSeite: (p) => p, linkOeffnen: () => {}, seiteAnlegen: async () => null,
    unterseiten: () => [], melden: () => {}, dunkel: () => false, zeichnungQuelle: () => '',
  };
  const seite = seiten.find((s) => s.datei === HILFE_START)!;

  function anzeigen(aktion: ((index: number) => void) | null): HTMLElement {
    const ziel = document.createElement('div');
    const editor = erstelleEditor(ziel, seite.inhalt, kontext, { modus: 'lesen' });
    offen.push(editor);
    editor.tiptap.registerPlugin(beispielPlugin(aktion));
    return ziel;
  }

  it('steht in der Kopfzeile jedes Kastens und meldet die Nummer des Beispiels', () => {
    const aktion = vi.fn();
    const ziel = anzeigen(aktion);
    const tasten = [...ziel.querySelectorAll<HTMLButtonElement>(`.${KLASSE_LEISTE} button`)];
    expect(seite.beispiele.length).toBeGreaterThan(1);
    expect(tasten).toHaveLength(seite.beispiele.length);
    expect(tasten[0].textContent).toBe(T.hilfe.ausprobieren);
    expect(tasten[0].type).toBe('button');
    expect(tasten[0].querySelector('i')?.className).toContain('fa-');
    tasten[1].click();
    expect(aktion).toHaveBeenCalledWith(1);
  });

  it('fehlt, wo sich kein Entwurf speichern lässt; die Überschrift "Beispiel" bleibt', () => {
    const ziel = anzeigen(null);
    const leisten = [...ziel.querySelectorAll(`.${KLASSE_LEISTE}`)];
    expect(leisten).toHaveLength(seite.beispiele.length);
    expect(leisten[0].textContent).toBe(T.hilfe.beispiel);
    expect(ziel.querySelector(`.${KLASSE_LEISTE} button`)).toBeNull();
  });
});

describe('Beispiel ausprobieren', () => {
  const vorher = einzeldateiZiele();
  afterEach(async () => {
    einzeldateiZieleSetzen(vorher);
    hilfeSchliessen();
    if (arbeitsbereich.zustand.bereich) await bereichSchliessen();
  });

  it('wird nur angeboten, wo ein Entwurf einen Ort bekommen kann', () => {
    einzeldateiZieleSetzen({});
    expect(ausprobierenMoeglich()).toBe(false);
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async () => gut(new EntwurfBereich('x', 'x')) });
    expect(ausprobierenMoeglich()).toBe(true);
  });

  it('öffnet genau das Markdown des Beispiels als Dokument ohne Ort, die Hilfe tritt zurück', async () => {
    const angelegt: string[] = [];
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async (name) => (angelegt.push(name), gut(new EntwurfBereich('x', 'x'))) });
    const beispiel = seiten.find((s) => s.datei === HILFE_START)!.beispiele[0];
    hilfeOeffnen(HILFE_START);
    expect(await beispielAusprobieren(beispiel)).toBe(true);
    const bereich = arbeitsbereich.zustand.bereich;
    expect(bereich).toBeInstanceOf(SicherungsBereich);
    expect(dokumente.zustand.aktuell).toMatchObject({
      pfad: (bereich as SicherungsBereich).einzeldatei, art: 'markdown', text: beispiel.markdown, titel: `Beispiel: ${beispiel.abschnitt}`,
    });
    // Unverändert liegt noch nichts im Speicher.
    expect(angelegt).toEqual([]);
    expect(dokumente.hatUngespeichertes()).toBe(false);
    expect(hilfe.offen).toBeNull();
    expect(beispielVorlage(beispiel)).toEqual({ titel: T.hilfe.beispielTitel(beispiel.abschnitt), text: beispiel.markdown });
  });

  it('sichert eine Änderung sofort im Browser; Schließen fragt nichts, die Sicherung bleibt ohne Ort', async () => {
    let gesichert: Uint8Array | undefined;
    const ziel = new EntwurfBereich('sicherung', 'Sicherung');
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async (_name, daten) => ((gesichert = daten), gut(ziel)) });
    const beispiel = seiten.find((s) => s.datei === HILFE_START)!.beispiele[0];
    expect(await beispielAusprobieren(beispiel)).toBe(true);
    const id = arbeitsbereich.zustand.bereich!.id;
    dokumente.geaendert(() => `${beispiel.markdown}\nGeändert\n`);
    await dokumente.jetztSpeichern();
    expect(new TextDecoder().decode(gesichert)).toBe(`${beispiel.markdown}\nGeändert\n`);
    expect(ohneOrt.ist(id)).toBe(true);
    expect(dokumente.hatUngespeichertes()).toBe(false);
    expect(await bereichSchliessen()).toBe(true);
    ohneOrt.vergessen(id);
  });

  it('fragt beim Schließen nach einer Änderung nach dem Entwurf, nicht nach einem Speicherfehler', async () => {
    // Ohne Speicher im Browser bleibt ein neues Dokument ein Entwurf ohne Ort.
    einzeldateiZieleSetzen({ neueDateiWaehlen: async () => gut(new EntwurfBereich('x', 'x')) });
    const beispiel = seiten.find((s) => s.datei === HILFE_START)!.beispiele[0];
    expect(await beispielAusprobieren(beispiel)).toBe(true);
    dokumente.geaendert(() => `${beispiel.markdown}\nGeändert\n`);
    const gesehen: { titel: string; text: string }[] = [];
    const weiter = (): void => {
      const offen = dialoge.offen;
      if (offen?.art !== 'bestaetigen') return void queueMicrotask(weiter);
      gesehen.push(offen.anfrage);
      offen.antwort(false);
    };
    queueMicrotask(weiter);
    expect(await bereichSchliessen()).toBe(false);
    expect(gesehen).toEqual([expect.objectContaining({ titel: T.schliessen.entwurfFrage, text: T.schliessen.entwurfText })]);
    expect(arbeitsbereich.zustand.bereich).toBeInstanceOf(EntwurfBereich);
    dokumente.verwerfen();
  });
});

describe('Keine Anleitung neben der Hilfe', () => {
  it('kein Befehl, keine eigenen mitgelieferten Seiten und kein eingebauter Bereich für eine Anleitung', () => {
    expect(huellenBefehle().map((b) => b.id)).not.toContain('hilfe.anleitung');
    const seitenDerAnleitung = import.meta.glob('../src/inhalte/anleitung/**/*', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(seitenDerAnleitung)).toEqual([]);
    const bereichDerAnleitung = import.meta.glob(['../src/oberflaeche/anleitung/**/*', '../src/ablage/eingebaut.ts', '../src/oberflaeche/dienste/eingebaut.ts']);
    expect(Object.keys(bereichDerAnleitung)).toEqual([]);
    expect(Object.keys(T)).not.toContain('anleitung');
    expect(Object.keys(T)).not.toContain('eingebaut');
  });

  it('die Hilfe erklärt "Ausprobieren" und verweist auf keine Anleitung als eigenen Bereich', () => {
    const start = seiten.find((s) => s.datei === HILFE_START)!;
    expect(start.abschnitte.map((a) => a.titel)).toContain(T.hilfe.ausprobieren);
    for (const q of hilfeQuellen()) expect(q.text, q.datei).not.toMatch(/eingebaute[nr]? Anleitung|"Anleitung"|Hilfe#anleitung/);
  });
});

describe('Texte der Hülle und der Hilfe', () => {
  const texte = [...alleTexte(T), ...hilfeQuellen().map((q) => q.text)];

  it('nutzen keine typografischen Sonderzeichen', () => {
    for (const t of texte) expect(t, t).not.toMatch(/[–—“”„‘’‚]/);
  });

  it('ersetzen keine Umlaute durch ae, oe, ue in typischen Wörtern', () => {
    for (const t of alleTexte(T)) expect(t, t).not.toMatch(/\b(fuer|ueber|koennen|moechten|oeffnen|schliessen|groesse|waehlen|loeschen)\b/i);
  });
});
