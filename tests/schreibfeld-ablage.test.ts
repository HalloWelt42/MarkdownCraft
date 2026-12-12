/**
 * Ablage des Schreibfelds je Seite: Was im Feld steht, überlebt Neuladen (neue Ablage auf derselben
 * Datenbank), bleibt bei seiner Seite, zieht beim Umbenennen mit und verschwindet, sobald das Feld leer ist.
 */
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { FeldAblage } from '../src/handschrift/schreiben/ablage';
import type { Abschnitt } from '../src/handschrift/schreiben/feld.svelte';

function abschnitt(id: string, stand: Abschnitt['stand'] = 'offen'): Abschnitt {
  return {
    id,
    art: 'schrift',
    striche: [{ id: `s-${id}`, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false, punkte: [{ x: 1, y: 2, t: 0, druck: 0.5, azimut: 0, hoehe: 1.5 }] }],
    stand,
    woerter: [],
    meldung: null,
    ziel: null,
    uebernehmen: true,
    fassung: 1,
  };
}

describe('Ablage des Schreibfelds', () => {
  it('überlebt Neuladen und bleibt bei ihrer Seite', async () => {
    const fabrik = new IDBFactory();
    const vorher = new FeldAblage(() => fabrik);
    vorher.sichern('b1', 'Notiz.md', [abschnitt('a1')]);
    vorher.sichern('b1', 'Notiz.md', [abschnitt('a1'), abschnitt('a2', 'erkennt')]);
    vorher.sichern('b1', 'Andere.md', [abschnitt('x')]);
    await vorher.fertig();

    const nachher = new FeldAblage(() => fabrik);
    expect((await nachher.lesen('b1', 'Notiz.md')).map((a) => a.id)).toEqual(['a1', 'a2']);
    expect((await nachher.lesen('b1', 'Andere.md')).map((a) => a.id)).toEqual(['x']);
    expect(await nachher.lesen('b2', 'Notiz.md')).toEqual([]);
  });

  it('leeres Feld entfernt den Eintrag; der jüngste Stand gewinnt', async () => {
    const fabrik = new IDBFactory();
    const ablage = new FeldAblage(() => fabrik);
    ablage.sichern('b1', 'Notiz.md', [abschnitt('a1')]);
    ablage.sichern('b1', 'Notiz.md', []);
    await ablage.fertig();
    expect(await new FeldAblage(() => fabrik).lesen('b1', 'Notiz.md')).toEqual([]);
  });

  it('der gesicherte Stand ist eine Kopie', async () => {
    const ablage = new FeldAblage(() => new IDBFactory());
    const liste = [abschnitt('a1')];
    ablage.sichern('b1', 'Notiz.md', liste);
    (liste[0] as { stand: string }).stand = 'erkannt';
    expect((await ablage.lesen('b1', 'Notiz.md'))[0].stand).toBe('offen');
  });

  it('Umbenennen und Verschieben nehmen den Stand mit, auch für nicht offene Seiten', async () => {
    const fabrik = new IDBFactory();
    const ablage = new FeldAblage(() => fabrik);
    ablage.sichern('b1', 'Ordner/Notiz.md', [abschnitt('a1')]);
    await ablage.fertig();
    await ablage.umziehen('b1', [{ alt: 'Ordner', neu: 'Neu' }]);
    await ablage.fertig();
    const nachher = new FeldAblage(() => fabrik);
    expect((await nachher.lesen('b1', 'Neu/Notiz.md')).map((a) => a.id)).toEqual(['a1']);
    expect(await nachher.lesen('b1', 'Ordner/Notiz.md')).toEqual([]);
  });

  it('ohne IndexedDB gilt der Stand in der Sitzung', async () => {
    const ablage = new FeldAblage(() => {
      throw new Error('gesperrt');
    });
    ablage.sichern('b1', 'Notiz.md', [abschnitt('a1')]);
    await ablage.fertig();
    expect((await ablage.lesen('b1', 'Notiz.md')).map((a) => a.id)).toEqual(['a1']);
  });

  it('unlesbare Einträge gelten als leer', async () => {
    const fabrik = new IDBFactory();
    const ablage = new FeldAblage(() => fabrik);
    ablage.sichern('b1', 'Notiz.md', [{ kaputt: true } as unknown as Abschnitt, abschnitt('a1')]);
    await ablage.fertig();
    expect((await new FeldAblage(() => fabrik).lesen('b1', 'Notiz.md')).map((a) => a.id)).toEqual(['a1']);
  });
});
