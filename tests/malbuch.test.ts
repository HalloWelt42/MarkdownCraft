/**
 * Malbuch: Das Verzeichnis passt zu den Kapiteln, jedes Bild ist da, Links treffen ein Kapitel, und die
 * Kapitel stehen als feste Seiten in der Hilfe, erst mit Titeln und nach dem Laden mit Text.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { MALBUCH_KAPITEL, malbuchInhalt } from '../src/inhalte/malbuch/index';
import teile from '../src/inhalte/malbuch/teile.json';
import { bildVermerkeDerDatei } from '../src/oberflaeche/hilfe/bilder';
import { hilfeKapitel, hilfeSuchen, hilfeZielAufloesen } from '../src/oberflaeche/hilfe/logik';
import { malbuchBilder, malbuchSeiten, malbuchVerzeichnis } from '../src/oberflaeche/hilfe/malbuch';
import { kopieBauen } from '../src/oberflaeche/hilfe/kopie';
import { hilfeSeite, hilfeSeiten, malbuchLaden } from '../src/oberflaeche/hilfe/zustand.svelte';

const inhalt = await malbuchInhalt();
const seiten = malbuchSeiten(inhalt);

describe('Verzeichnis', () => {
  it('nennt jedes Kapitel einmal, in der Reihenfolge der Teile', () => {
    expect(MALBUCH_KAPITEL.map((k) => k.datei).sort()).toEqual(Object.keys(inhalt.texte).sort());
    const folge = MALBUCH_KAPITEL.map((k) => Object.keys(teile).indexOf(k.teil));
    expect(folge).not.toContain(-1);
    expect(folge).toEqual([...folge].sort((a, b) => a - b));
  });

  it.each(MALBUCH_KAPITEL.map((k, i) => [k.datei, i] as const))('%s: Titel, Überschriften und Bilder stimmen (sonst tools/malbuch/verzeichnis.py laufen lassen)', (datei, i) => {
    const vorab = malbuchSeiten(null)[i];
    const zeilen = (s: typeof vorab) => s.abschnitte.map((a) => [a.ebene, a.titel, a.anker]);
    expect(vorab.ausstehend).toBe(true);
    expect(seiten[i].ausstehend).toBeUndefined();
    expect(zeilen(vorab)).toEqual(zeilen(seiten[i]));
    expect(inhalt.texte[datei]).toContain(`\ntitel: ${vorab.titel}\n`);
    for (const { kennung } of bildVermerkeDerDatei(inhalt.texte[datei])) {
      expect(inhalt.bilder[kennung], kennung).toHaveLength(2);
      expect(existsSync(`public/malbuch/${kennung}.webp`), kennung).toBe(true);
    }
  });

  it('Links zwischen den Kapiteln und in die Hilfe treffen eine Seite', () => {
    const tot = seiten.flatMap((s) => [...s.inhalt.matchAll(/\]\((\/~hilfe\/[^)]+|#[^)]+)\)/g)]
      .filter((m) => {
        const ziel = hilfeZielAufloesen([...hilfeSeiten().filter((h) => !h.teil), ...seiten], m[1], s.datei);
        const seite = ziel && [...hilfeSeiten().filter((h) => !h.teil), ...seiten].find((x) => x.datei === ziel.datei);
        return !seite || (!!ziel.anker && !seite.abschnitte.some((a) => a.anker === ziel.anker));
      })
      .map((m) => `${s.datei}: ${m[1]}`));
    expect(tot).toEqual([]);
  });

  it('hält sich an gerade Zeichen und nennt nichts doppelt', () => {
    for (const [datei, text] of Object.entries(inhalt.texte)) {
      expect(text.match(/[\u2013\u2014\u201c\u201d\u201e\u2018\u2019\u2026]/g), datei).toBeNull();
    }
  });
});

describe('Kopie zum Bearbeiten', () => {
  const kapitel = MALBUCH_KAPITEL.slice(0, 2);

  it('bringt Seiten und Bilder mit und lässt keinen Verweis ins Buch zurück', () => {
    const { seiten: kopien, bilder } = kopieBauen(kapitel, inhalt, { ordner: 'Malbuch (Kopie)', verzeichnis: { titel: 'Malbuch', text: malbuchVerzeichnis() } });
    expect(kopien.size).toBe(3);
    expect([...kopien.keys()][0]).toBe('Malbuch (Kopie)/00 Malbuch.md');
    for (const [pfad, text] of kopien) {
      expect(text, pfad).not.toMatch(/~hilfe|~malbuch|<!--\s*bild\s*:/);
      for (const [, ziel] of text.matchAll(/\]\(([^)#" ]+\.md)/g)) expect(kopien.has(`Malbuch (Kopie)/${decodeURIComponent(ziel)}`), ziel).toBe(true);
      for (const [, bild] of text.matchAll(/\((assets\/[^" )]+)/g)) expect([...bilder.values()]).toContain(`Malbuch (Kopie)/${bild}`);
    }
    expect(bilder.size).toBeGreaterThan(5);
  });

  it('nimmt für ein Kapitel nur seine Seite, ohne Nummer und ohne die Angaben fürs Buch', () => {
    const [[pfad, text], ...rest] = kopieBauen(kapitel.slice(0, 1), inhalt, { ordner: 'Kopie' }).seiten;
    expect(rest).toEqual([]);
    expect(pfad).toBe(`Kopie/${kapitel[0].titel}.md`);
    expect(text.split('---')[1].trim()).toMatch(/^icon: /);
  });
});

describe('In der App', () => {
  it('hat jedes Kapitel seine Seite unter dem Malbuch, die Texte kommen nach', async () => {
    const malbuch = hilfeKapitel(hilfeSeiten()).find((k) => k.seite.datei === 'malbuch');
    expect(malbuch?.unterseiten).toHaveLength(MALBUCH_KAPITEL.length);
    expect(malbuch?.seite.inhalt).toContain('(/~hilfe/malbuch-erstes-bild)');
    expect(hilfeSeite('malbuch-erstes-bild')?.inhalt).toBe('');
    expect(hilfeSuchen(hilfeSeiten(), 'Schilf')).toHaveLength(1);
    await malbuchLaden();
    expect(hilfeSeite('malbuch-erstes-bild')?.inhalt).toContain('Schilf');
    expect(hilfeSuchen(hilfeSeiten(), 'Spiegelung').some((t) => t.seite.datei === 'malbuch-erstes-bild')).toBe(true);
  });

  it('nennt je Teil seine Kapitel und kennt die Bildmaße', async () => {
    const zwei = [{ ...MALBUCH_KAPITEL[0], teil: 'A' }, { ...MALBUCH_KAPITEL[0], teil: 'B', titel: 'Zwei' }];
    expect(malbuchVerzeichnis(zwei).match(/^## .*/gm)).toEqual(['## A', '## B']);
    const bild = (await malbuchBilder()).get('erstes-bild-rechner-fertig');
    expect(bild?.hell).toEqual(bild?.dunkel);
    expect(bild?.hell?.datei).toBe('erstes-bild-rechner-fertig.webp');
  });
});
