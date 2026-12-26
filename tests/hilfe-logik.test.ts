/**
 * Hilfe: Aufbereitung der Beispiele, Vermerke, Abdeckung, Abschnitte und Anker, Suche, Ziele von
 * Links, Adresse `/~hilfe/<datei>#<anker>`, und für alle mitgelieferten Seiten: Anker wie im Editor,
 * Links innerhalb der Hilfe treffen eine Seite.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs des Editors brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import { ZUGANG_HILFE } from '../src/kern/zugaenge.svelte';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { HILFE_KUERZEL, HILFE_START, hilfeQuellen } from '../src/inhalte/hilfe/index';
import { adresseBilden, adresseLesen, ortAusZustand } from '../src/oberflaeche/logik/adresse';
import {
  abdeckungDerDatei, abdeckungLesen, abschnitteLesen, BEISPIEL_ANFANG, BEISPIEL_ENDE, beispieleUmwandeln, hilfeAufbereiten,
  hilfeFuerAusgabe, hilfeKapitel, hilfeSeitenBauen, hilfeSuchen, hilfeZielAufloesen, kapitelVon, vermerkeEntfernen,
} from '../src/oberflaeche/hilfe/logik';

const SEITE = [
  '---', 'title: Text gestalten', 'icon: ✍️', 'reihenfolge: 20', '---', '',
  '## Fett und kursiv', '', '<!-- deckt: slash:fett, format:fett, kursiv, durchgestrichen, Code -->', '',
  'Hebt Wörter hervor.', '', 'Aufruf: Mod+B', '',
  '```beispiel', '## Fett und kursiv', '', '**fett** und `code`', '```', '',
  '## Überschriften', '<!-- bild: Blockmenü -->', 'Text mit Überschrift.', '',
  '````beispiel', '```js', 'let a = 1;', '```', '````', '',
].join('\n');

describe('Aufbereitung', () => {
  it('macht aus einem Beispiel echtes Markdown, darunter die Schreibweise als Code', () => {
    const aus = beispieleUmwandeln('Vorher\n\n```beispiel\n**fett**\n```\n\nNachher');
    expect(aus).toContain(`${BEISPIEL_ANFANG}\n\n**fett**\n\n:::details Schreibweise\n\n~~~markdown\n**fett**\n~~~\n\n:::\n\n${BEISPIEL_ENDE}`);
    expect(aus.startsWith('Vorher')).toBe(true);
    expect(aus.trimEnd().endsWith('Nachher')).toBe(true);
    expect(aus).not.toContain('```beispiel');
  });

  it('nimmt für die Schreibweise einen Zaun, den der Inhalt nicht schließt', () => {
    const aus = beispieleUmwandeln('~~~~beispiel\n~~~\ncode\n~~~\n~~~~');
    expect(aus).toContain('~~~~markdown\n~~~\ncode\n~~~\n~~~~');
  });

  it('lässt andere Code-Zäune und Beispiele in Code stehen', () => {
    const text = '````markdown\n```beispiel\nx\n```\n````';
    expect(beispieleUmwandeln(text)).toBe(text);
  });

  it('entfernt deckt- und Bildvermerke, aber nicht in Code', () => {
    const aus = vermerkeEntfernen('a\n<!-- deckt: slash:x -->\n<!-- bild:\n  zwei Zeilen -->\nb\n```\n<!-- deckt: bleibt -->\n```');
    expect(aus).toBe('a\nb\n```\n<!-- deckt: bleibt -->\n```');
  });

  it('entfernt den Vorspann für die Anzeige', () => {
    const aus = hilfeAufbereiten(SEITE);
    expect(aus).not.toContain('title:');
    expect(aus).not.toContain('deckt');
    expect(aus).not.toContain('bild:');
  });
});

describe('Abdeckung', () => {
  it('trennt nur vor einer Art, Zeilennamen behalten ihre Kommas', () => {
    expect(abdeckungLesen(' slash:fett, format:fett, kursiv, durchgestrichen, Code, befehl:datei.speichern '))
      .toEqual(['slash:fett', 'format:fett, kursiv, durchgestrichen, Code', 'befehl:datei.speichern']);
  });

  it('sammelt alle deckt-Kommentare einer Datei, auch über mehrere Zeilen', () => {
    expect(abdeckungDerDatei('<!-- deckt: slash:a -->\n<!-- deckt:\n  slash:b,\n  format:Bild -->')).toEqual(['slash:a', 'slash:b', 'format:Bild']);
  });
});

describe('Abschnitte und Seiten', () => {
  it('liest Titel, Symbol, Reihenfolge und Abschnitte; Überschriften in Beispielen zählen nur für die Anker', () => {
    const [seite] = hilfeSeitenBauen([{ datei: 'text', text: SEITE }]).filter((s) => s.datei === 'text');
    expect(seite).toMatchObject({ titel: 'Text gestalten', icon: '✍️', reihenfolge: 20 });
    expect(seite.abschnitte.map((a) => [a.titel, a.anker])).toEqual([['Fett und kursiv', 'fett-und-kursiv'], ['Überschriften', 'überschriften']]);
    expect(seite.abschnitte[0].deckt).toEqual(['slash:fett', 'format:fett, kursiv, durchgestrichen, Code']);
    expect(seite.abschnitte[0].text).toContain('Hebt Wörter hervor.');
    expect(seite.abschnitte[0].text).not.toContain('Schreibweise');
  });

  it('vergibt Anker wie der Editor, auch bei doppelten Überschriften durch Beispiele', () => {
    const liste = abschnitteLesen(beispieleUmwandeln('```beispiel\n## Ziel\n```\n\n## Ziel'));
    expect(liste.map((a) => a.anker)).toEqual(['ziel-1']);
  });

  it('ordnet nach Reihenfolge, die Startseite zuerst, und hat immer eine Seite der Tastenkürzel', () => {
    const seiten = hilfeSeitenBauen([{ datei: 'b', text: '---\ntitle: B\nreihenfolge: 5\n---\n' }, { datei: HILFE_START, text: 'Hallo' }]);
    expect(seiten.map((s) => s.datei)).toEqual([HILFE_START, 'b', HILFE_KUERZEL]);
  });
});

describe('Suche und Ziele', () => {
  const seiten = hilfeSeitenBauen([{ datei: 'text', text: SEITE }, { datei: HILFE_START, text: '---\ntitle: Hilfe\n---\n## Willkommen\nHallo' }]);

  it('findet Abschnitte über Titel und Text, Umlaute ohne Punkte', () => {
    const treffer = hilfeSuchen(seiten, 'uberschrift');
    expect(treffer[0].abschnitt?.anker).toBe('überschriften');
    expect(hilfeSuchen(seiten, 'hebt hervor')[0].abschnitt?.titel).toBe('Fett und kursiv');
    expect(hilfeSuchen(seiten, 'gibtesnicht')).toEqual([]);
    expect(hilfeSuchen(seiten, '  ')).toEqual([]);
  });

  it('löst Anker, Dateien, Titel, Adressen der Hilfe und Wiki-Ziele auf', () => {
    expect(hilfeZielAufloesen(seiten, '#überschriften', 'text')).toEqual({ datei: 'text', anker: 'überschriften' });
    expect(hilfeZielAufloesen(seiten, 'text.md#fett-und-kursiv', HILFE_START)).toEqual({ datei: 'text', anker: 'fett-und-kursiv' });
    expect(hilfeZielAufloesen(seiten, 'Text gestalten#Fett und kursiv', HILFE_START)).toEqual({ datei: 'text', anker: 'fett-und-kursiv' });
    expect(hilfeZielAufloesen(seiten, '/~hilfe/text#%C3%BCberschriften', HILFE_START)).toEqual({ datei: 'text', anker: 'überschriften' });
    expect(hilfeZielAufloesen(seiten, '/~hilfe', 'text')).toEqual({ datei: HILFE_START });
    const buch = hilfeSeitenBauen([{ datei: 'malbuch', text: '# Buch' }, { datei: 'malbuch-ebenen', text: '# Ebenen\n\n## Masken' }]);
    expect(hilfeZielAufloesen(buch, '/~malbuch', 'text')).toEqual({ datei: 'malbuch' });
    expect(hilfeZielAufloesen(buch, '/~malbuch/ebenen#masken', 'text')).toEqual({ datei: 'malbuch-ebenen', anker: 'masken' });
    expect(hilfeZielAufloesen(seiten, 'Projekte/Alpha', 'text')).toBeNull();
  });
});

describe('Adresse der Hilfe', () => {
  it('liest und bildet /~hilfe/<datei>#<anker>', () => {
    expect(adresseLesen('/~hilfe/links-und-begriffe', '', '#wiki-links')).toEqual({ art: 'hilfe', datei: 'links-und-begriffe', anker: 'wiki-links' });
    expect(adresseLesen('/~hilfe')).toEqual({ art: 'hilfe' });
  });

  it('gibt dem Malbuch eine eigene Adresse, die alte führt weiter hin', () => {
    const kapitel = { art: 'hilfe', datei: 'malbuch-ebenen', anker: 'masken' } as const;
    expect(adresseBilden(kapitel)).toBe('/~malbuch/ebenen#masken');
    expect(adresseLesen('/~malbuch/ebenen', '', '#masken')).toEqual(kapitel);
    expect(adresseLesen('/~hilfe/malbuch-ebenen', '', '#masken')).toEqual(kapitel);
    expect(adresseBilden({ art: 'hilfe', datei: 'malbuch' })).toBe('/~malbuch');
    expect(adresseLesen('/~malbuch')).toEqual({ art: 'hilfe', datei: 'malbuch' });
  });

  it('liest weitere Adressen der Hilfe', () => {
    expect(adresseBilden({ art: 'hilfe', datei: 'tablet-und-telefon', anker: 'gesten' })).toBe('/~hilfe/tablet-und-telefon#gesten');
    expect(adresseBilden({ art: 'hilfe', datei: 'start' })).toBe('/~hilfe/start');
  });

  it('liegt über dem Bereich, Einstellungen liegen darüber', () => {
    const bereich = { speicher: 'lokal', bereich: 'b1', seite: 'A.md', ansicht: 'bearbeiten' as const };
    expect(ortAusZustand({ ...bereich, hilfe: { datei: 'seiten' } })).toEqual({ art: 'hilfe', datei: 'seiten' });
    expect(ortAusZustand({ ...bereich, hilfe: { datei: 'seiten' }, einstellungen: 'info' })).toEqual({ art: 'einstellungen', tab: 'info' });
  });
});

describe('Mitgelieferte Hilfe-Seiten', () => {
  const seiten = hilfeSeitenBauen(hilfeQuellen());
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

  const kontext: EditorKontext = {
    seitenPfad: () => 'hilfe.md', anhangSpeichern: async () => '', anhangSchreiben: async () => {}, anhangLesen: async () => null,
    anzeigeUrl: async () => null, seitenSuchen: () => [], linkAufSeite: (p) => p, linkOeffnen: () => {}, seiteAnlegen: async () => null,
    unterseiten: () => [], melden: () => {}, dunkel: () => false, zeichnungQuelle: () => '',
  };

  it('Hilfe-Knöpfe der Oberfläche treffen einen Abschnitt über seinen festen Anker', () => {
    for (const ziel of [ZUGANG_HILFE]) {
      const seite = seiten.find((s) => s.datei === ziel.datei);
      expect(seite?.abschnitte.map((a) => a.fest), `${ziel.datei}#${ziel.anker}`).toContain(ziel.anker);
    }
  });

  it('hat eine Startseite und Titel für jede Seite', () => {
    expect(seiten[0].datei).toBe(HILFE_START);
    for (const s of seiten) expect(s.titel, s.datei).not.toBe(s.datei);
  });

  // Je Seite ein Test: Alle Seiten in einem Test liefen unter Last über die Frist.
  it.each(seiten.filter((s) => s.inhalt.trim()).map((s) => [s.datei, s] as const))('%s: jeder Abschnitt hat im Editor denselben Anker', (_, seite) => {
    const editor = erstelleEditor(document.createElement('div'), seite.inhalt, kontext, { modus: 'lesen' });
    offen.push(editor);
    const imEditor = new Set(editor.gliederung().map((u) => u.anker));
    const abweichend = seite.abschnitte.map((a) => a.anker).filter((anker) => !imEditor.has(anker));
    expect(abweichend, `Anker fehlen im Editor: ${seite.datei}#${abweichend.join(', #')}`).toEqual([]);
  });

  // Auch in der Hilfe von MarkdownCraft Basic ohne die Pro-Abschnitte (src/ausgabe) zeigt kein Link ins Leere.
  it.each([['Pro', true], ['Basic', false]] as const)('Links außerhalb der Beispiele treffen eine Hilfe-Seite und ihren Abschnitt (%s)', (_, pro) => {
    const seiten = hilfeSeitenBauen(hilfeFuerAusgabe(hilfeQuellen(), pro));
    const kaputt: string[] = [];
    for (const seite of seiten) {
      const ausserhalb = seite.inhalt
        .split(BEISPIEL_ANFANG).map((teil, i) => (i === 0 ? teil : teil.split(BEISPIEL_ENDE).slice(1).join('')))
        .join('\n')
        .replace(/^(\s{0,3})(`{3,}|~{3,})[\s\S]*?^\1\2/gm, '')
        .replace(/`[^`\n]*`/g, '');
      const ziele = [
        ...[...ausserhalb.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]),
        ...[...ausserhalb.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]).filter((z) => !/^[a-z][a-z0-9+.-]*:/i.test(z) && !z.startsWith('assets/')),
      ];
      for (const z of ziele) {
        const treffer = hilfeZielAufloesen(seiten, z, seite.datei);
        const zielSeite = treffer && seiten.find((s) => s.datei === treffer.datei);
        const ankerOk = !treffer?.anker || !!zielSeite?.abschnitte.some((a) => a.anker === treffer.anker);
        if (!treffer || !ankerOk) kaputt.push(`${seite.datei}: ${z}`);
      }
    }
    expect(kaputt, `Links ohne Ziel:\n${kaputt.join('\n')}`).toEqual([]);
  });
});

describe('Kapitel der Hilfe', () => {
  const quelle = (datei: string, reihenfolge: number, kapitel?: string) => ({
    datei, text: `---\ntitle: ${datei.toUpperCase()}\nreihenfolge: ${reihenfolge}\n${kapitel ? `kapitel: ${kapitel}\n` : ''}---\nText`,
  });

  it('stellt Seiten eine Ebene tief unter ihr Kapitel, in ihrer Reihenfolge', () => {
    const seiten = hilfeSeitenBauen([
      { datei: HILFE_START, text: 'Hallo' }, quelle('schreiben', 10), quelle('tabellen', 2, 'schreiben'), quelle('listen', 1, 'schreiben'),
      quelle('seiten', 20), quelle('waise', 30, 'gibtesnicht'), quelle('enkel', 3, 'tabellen'),
    ]);
    const kapitel = hilfeKapitel(seiten);
    expect(kapitel.map((k) => [k.seite.datei, k.unterseiten.map((u) => u.datei)])).toEqual([
      [HILFE_START, []], ['enkel', []], ['schreiben', ['listen', 'tabellen']], ['seiten', []], ['waise', []], [HILFE_KUERZEL, []],
    ]);
    expect(kapitelVon(kapitel, 'tabellen')?.seite.datei).toBe('schreiben');
    expect(kapitelVon(kapitel, 'schreiben')?.seite.datei).toBe('schreiben');
  });

  it('mitgelieferte Seiten: jedes Kapitel gibt es oben, und jede Kapitelseite zeigt ihre Unterseiten', () => {
    const seiten = hilfeSeitenBauen(hilfeQuellen());
    const kapitel = hilfeKapitel(seiten);
    const oben = new Set(kapitel.map((k) => k.seite.datei));
    for (const s of seiten.filter((x) => x.kapitel)) expect(oben.has(s.kapitel!), `${s.datei}: kapitel ${s.kapitel}`).toBe(true);
    const mitUnterseiten = kapitel.filter((k) => k.unterseiten.length > 0);
    expect(mitUnterseiten.length).toBeGreaterThan(2);
    for (const k of mitUnterseiten) expect(k.seite.inhalt, k.seite.datei).toContain('<!-- kt:unterseiten -->');
    expect(kapitel.reduce((n, k) => n + 1 + k.unterseiten.length, 0)).toBe(seiten.length);
  });
});
