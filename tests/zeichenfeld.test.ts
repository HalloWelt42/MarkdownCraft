/**
 * Schreibfläche für Eingabefelder, die Logik ohne DOM: Pause, Verlassen, Einsetzen an der gemerkten Stelle,
 * Kandidaten, Fehler und Stellen, die nicht mehr gelten. Dazu die Regeln über der Antwort des Dienstes und das
 * Verschieben einer Auswahl im Strukturfeld.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Strich } from '../src/handschrift/modell';
import { andereKandidaten, lesungAus, unsicherGelesen, zeichenTauglich, type ZeichenLesung, type Zeichenvorrat } from '../src/handschrift/schreiben/zeichen';
import { Zeichenfeld, ZeichenFehler, type ZeichenGrund } from '../src/handschrift/schreiben/zeichenfeld';
import { bereichVerschieben } from '../src/integration/formel/werkstatt/stelle';

interface Stelle {
  von: number;
  bis: number;
  stand: string;
}

function strich(id: string): Strich {
  return { id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false, punkte: [{ x: 1, y: 2, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }] };
}

/** Feld wie ein Strukturfeld mit Text: Stellen zählen Zeichen, `stand` ist der Text. */
function aufbau(antworten: (striche: readonly Strich[], vorrat: Zeichenvorrat) => Promise<ZeichenLesung>) {
  const welt = {
    text: 'x+?',
    auswahl: [2, 3] as [number, number],
    vorrat: 'ziffern' as Zeichenvorrat,
    gruende: [] as ZeichenGrund[],
    auftraege: [] as { striche: string[]; vorrat: Zeichenvorrat; signal: AbortSignal }[],
    eingesetzt: [] as string[],
    /** Nimmt das Feld gerade etwas an (sonst gibt es keine Stelle)? */
    nimmtAn: true,
  };
  const feld = new Zeichenfeld<Stelle>({
    erkennen: (striche, vorrat, signal) => {
      welt.auftraege.push({ striche: striche.map((s) => s.id), vorrat, signal });
      return antworten(striche, vorrat);
    },
    ziel: () => (welt.nimmtAn ? { von: welt.auswahl[0], bis: welt.auswahl[1], stand: welt.text } : null),
    gilt: (s) => s.stand === welt.text,
    einsetzen: (s, latex) => {
      welt.text = welt.text.slice(0, s.von) + latex + welt.text.slice(s.bis);
      welt.eingesetzt.push(latex);
      return { von: s.von, bis: s.von + latex.length, stand: welt.text };
    },
    melden: (g) => void welt.gruende.push(g),
    geaendert: () => undefined,
    vorrat: () => welt.vorrat,
    pauseMs: () => 1000,
    unsicherUnter: () => 0.8,
  });
  return { feld, welt };
}

const sicher = (text: string): ZeichenLesung => ({ text, kandidaten: [{ text, zuverlaessigkeit: 1 }] });
const unsicher = (text: string, ...andere: string[]): ZeichenLesung => ({
  text,
  kandidaten: [{ text, zuverlaessigkeit: 0.6 }, ...andere.map((t) => ({ text: t, zuverlaessigkeit: 0.4 }))],
});

function schreiben(feld: Zeichenfeld<Stelle>, ...ids: string[]): void {
  for (const id of ids) {
    feld.strichBeginnt();
    feld.strich(strich(id));
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Zeichenfeld', () => {
  test('nach der Pause genau ein Auftrag, das Ergebnis ersetzt die beim ersten Strich gewählte Stelle', async () => {
    const { feld, welt } = aufbau(async () => sicher('7'));
    schreiben(feld, 'a', 'b');
    expect(feld.stand).toBe('schreibt');
    await vi.advanceTimersByTimeAsync(999);
    expect(welt.auftraege).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(welt.auftraege).toEqual([expect.objectContaining({ striche: ['a', 'b'], vorrat: 'ziffern' })]);
    expect(welt.text).toBe('x+7');
    expect(feld.stand).toBe('leer');
    expect(feld.striche).toHaveLength(0);
    expect(feld.eingesetzt?.kandidaten).toEqual([]);
  });

  test('Verlassen wandelt sofort um, ein neuer Strich bricht einen laufenden Auftrag ab', async () => {
    let antworten: ((l: ZeichenLesung) => void)[] = [];
    const { feld, welt } = aufbau(() => new Promise((ok) => antworten.push(ok)));
    schreiben(feld, 'a');
    feld.verlassen();
    expect(feld.stand).toBe('erkennt');
    expect(welt.auftraege).toHaveLength(1);
    schreiben(feld, 'b');
    expect(welt.auftraege[0].signal.aborted).toBe(true);
    antworten[0](sicher('1'));
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.eingesetzt).toEqual([]);
    feld.verlassen();
    expect(welt.auftraege[1].striche).toEqual(['a', 'b']);
    antworten[1](sicher('4'));
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.text).toBe('x+4');
    antworten = [];
  });

  test('unsicher gelesen: andere Kandidaten zum Tauschen, Tausch ersetzt das Eingesetzte', async () => {
    const { feld, welt } = aufbau(async () => unsicher('7', '1', '2'));
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.text).toBe('x+7');
    expect(feld.eingesetzt?.kandidaten).toEqual(['1', '2']);
    feld.tauschen('1');
    expect(welt.text).toBe('x+1');
    expect(feld.eingesetzt?.kandidaten).toEqual(['7', '2']);
    feld.tauschen('9');
    expect(welt.text).toBe('x+1');
  });

  test('Kandidaten entfallen, wenn sich die Formel ändert oder neu geschrieben wird', async () => {
    const { feld, welt } = aufbau(async () => unsicher('7', '1'));
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    welt.text = 'y';
    feld.pruefen();
    expect(feld.eingesetzt).toBeNull();
    welt.text = 'x+?';
    schreiben(feld, 'b');
    await vi.advanceTimersByTimeAsync(1000);
    expect(feld.eingesetzt?.kandidaten).toEqual(['1']);
    feld.strichBeginnt();
    expect(feld.eingesetzt).toBeNull();
  });

  test('nichts erkannt: Striche bleiben, Meldung mit Vorrat; Wechsel des Vorrats liest sie noch einmal', async () => {
    const { feld, welt } = aufbau(async (_s, vorrat) => (vorrat === 'ziffern' ? { text: '', kandidaten: [] } : sicher('\\alpha')));
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.gruende).toEqual([{ art: 'nicht-erkannt', vorrat: 'ziffern' }]);
    expect(feld.stand).toBe('steht');
    expect(feld.striche).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(welt.auftraege).toHaveLength(1);
    welt.vorrat = 'formelzeichen';
    feld.neuLesen();
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.auftraege[1].vorrat).toBe('formelzeichen');
    expect(welt.text).toBe('x+\\alpha');
  });

  test('Fehler: Striche bleiben, Meldung mit dem Satz, kein neuer Versuch von selbst; Umwandeln sendet sie wieder', async () => {
    let fehler = true;
    const { feld, welt } = aufbau(async () => {
      if (fehler) throw new ZeichenFehler('Der Sync-Dienst ist nicht erreichbar. Die Striche bleiben im Feld.');
      return sicher('3');
    });
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.gruende).toEqual([{ art: 'fehler', text: 'Der Sync-Dienst ist nicht erreichbar. Die Striche bleiben im Feld.' }]);
    expect(feld.striche).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(welt.auftraege).toHaveLength(1);
    fehler = false;
    await feld.umwandeln();
    expect(welt.text).toBe('x+3');
  });

  test('ein abgebrochener Strich hält die Pause nicht an: was schon steht, wird danach umgewandelt', async () => {
    const { feld, welt } = aufbau(async () => sicher('7'));
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(500);
    feld.strichBeginnt();
    feld.strichVerworfen();
    expect(feld.stand).toBe('schreibt');
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.auftraege).toEqual([expect.objectContaining({ striche: ['a'] })]);
    expect(welt.text).toBe('x+7');
  });

  test('ein abgebrochener Strich während der Erkennung: der abgebrochene Auftrag geht nach der Pause neu raus', async () => {
    let antworten: ((l: ZeichenLesung) => void)[] = [];
    const { feld, welt } = aufbau(() => new Promise((ok) => antworten.push(ok)));
    schreiben(feld, 'a');
    feld.verlassen();
    feld.strichBeginnt();
    feld.strichVerworfen();
    expect(welt.auftraege[0].signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.auftraege.map((a) => a.striche)).toEqual([['a'], ['a']]);
    antworten[1](sicher('4'));
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.text).toBe('x+4');
    antworten = [];
  });

  test('ein abgebrochener Strich nach einem Fehler: die Striche bleiben stehen, nichts geht von selbst raus', async () => {
    const { feld, welt } = aufbau(async () => {
      throw new ZeichenFehler('Fehler');
    });
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(feld.stand).toBe('steht');
    feld.strichBeginnt();
    feld.strichVerworfen();
    expect(feld.stand).toBe('steht');
    await vi.advanceTimersByTimeAsync(5000);
    expect(welt.auftraege).toHaveLength(1);
  });

  test('Formel geändert, bevor das Ergebnis kam: nichts an falscher Stelle, Umwandeln nimmt die jetzt gewählte', async () => {
    let antwort: (l: ZeichenLesung) => void = () => undefined;
    const { feld, welt } = aufbau(() => new Promise((ok) => (antwort = ok)));
    schreiben(feld, 'a');
    feld.verlassen();
    welt.text = 'z=?';
    antwort(sicher('5'));
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.text).toBe('z=?');
    expect(welt.gruende).toEqual([{ art: 'ziel-weg' }]);
    expect(feld.striche).toHaveLength(1);
    const fertig = feld.umwandeln();
    antwort(sicher('5'));
    await fertig;
    expect(welt.text).toBe('z=5');
  });

  test('Stelle weg und das Feld nimmt gerade nichts an: der Grund heißt keine-stelle, nicht ziel-weg', async () => {
    let antwort: (l: ZeichenLesung) => void = () => undefined;
    const { feld, welt } = aufbau(() => new Promise((ok) => (antwort = ok)));
    schreiben(feld, 'a');
    feld.verlassen();
    welt.text = 'z=?';
    welt.nimmtAn = false;
    antwort(sicher('5'));
    await vi.advanceTimersByTimeAsync(0);
    expect(welt.gruende).toEqual([{ art: 'keine-stelle' }]);
    expect(feld.striche).toHaveLength(1);
  });

  test('keine Stelle (das Feld nimmt nichts an): kein Auftrag, Striche bleiben; Umwandeln nimmt später die gewählte', async () => {
    const { feld, welt } = aufbau(async () => sicher('4'));
    welt.nimmtAn = false;
    schreiben(feld, 'a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(welt.auftraege).toHaveLength(0);
    expect(welt.gruende).toEqual([{ art: 'keine-stelle' }]);
    expect(feld.stand).toBe('steht');
    expect(feld.striche).toHaveLength(1);
    expect(await feld.abschliessen()).toBe(false);
    welt.nimmtAn = true;
    await feld.umwandeln();
    expect(welt.text).toBe('x+4');
    expect(feld.striche).toHaveLength(0);
  });

  test('Fertig wandelt um und wartet; bleiben Striche stehen, liefert es false', async () => {
    const { feld, welt } = aufbau(async () => sicher('8'));
    expect(await feld.abschliessen()).toBe(true);
    schreiben(feld, 'a');
    expect(await feld.abschliessen()).toBe(true);
    expect(welt.text).toBe('x+8');
    const leer = aufbau(async () => ({ text: '', kandidaten: [] }));
    schreiben(leer.feld, 'a');
    expect(await leer.feld.abschliessen()).toBe(false);
    expect(await leer.feld.abschliessen()).toBe(false);
    leer.feld.leeren();
    expect(await leer.feld.abschliessen()).toBe(true);
  });

  test('beendet: kein Auftrag, nichts wird eingesetzt', async () => {
    let antwort: (l: ZeichenLesung) => void = () => undefined;
    const { feld, welt } = aufbau(() => new Promise((ok) => (antwort = ok)));
    schreiben(feld, 'a');
    feld.verlassen();
    feld.beenden();
    antwort(sicher('2'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(welt.text).toBe('x+?');
    schreiben(feld, 'b');
    await vi.advanceTimersByTimeAsync(2000);
    expect(welt.auftraege).toHaveLength(1);
  });
});

describe('Antwort des Dienstes je Eingabefeld', () => {
  test('Lesung des Felds: Kandidaten ohne Leere, Doppelte und Zeichen, die die Formel zerbrächen', () => {
    const lesung = lesungAus([
      { id: 'anderes', text: '1', kandidaten: [] },
      { id: 'feld', text: '7', kandidaten: [{ text: '7', zuverlaessigkeit: 0.6 }, { text: '', zuverlaessigkeit: 0.3 }, { text: '7', zuverlaessigkeit: 0.2 }, { text: '{', zuverlaessigkeit: 0.2 }, { text: '1', zuverlaessigkeit: 0.4 }] },
    ], 'feld');
    expect(lesung).toEqual({ text: '7', kandidaten: [{ text: '7', zuverlaessigkeit: 0.6 }, { text: '1', zuverlaessigkeit: 0.4 }] });
    expect(unsicherGelesen(lesung, 0.8)).toBe(true);
    expect(unsicherGelesen(lesung, 0.5)).toBe(false);
    expect(andereKandidaten(lesung)).toEqual(['1']);
    expect(lesungAus(undefined, 'feld')).toEqual({ text: '', kandidaten: [] });
    expect(lesungAus([{ id: 'feld', text: 'x^2', kandidaten: [] }], 'feld').text).toBe('');
  });

  test('was als Zeichen in eine Formel darf', () => {
    for (const gut of ['7', '12', '\\alpha', '\\alpha b', 'x\\le 3', '(', '|', ',', "f'"]) expect(zeichenTauglich(gut), gut).toBe(true);
    for (const schlecht of ['', '{', 'a}', 'x^2', 'a_1', '50%', '#', '&', '$', '~', '\\', 'a b']) expect(zeichenTauglich(schlecht), schlecht).toBe(false);
  });
});

describe('Auswahl im Strukturfeld nach dem Ersetzen', () => {
  test('davor bleibt, dahinter rückt, darin kommt ans Ende des Eingesetzten', () => {
    // [3, 4] (ein Platzhalter) wird durch drei Stellen ersetzt, Ende bei 6.
    expect(bereichVerschieben([1, 1], [3, 4], 2, 6)).toEqual([1, 1]);
    expect(bereichVerschieben([3, 3], [3, 4], 2, 6)).toEqual([3, 3]);
    expect(bereichVerschieben([5, 7], [3, 4], 2, 6)).toEqual([7, 9]);
    expect(bereichVerschieben([1, 8], [3, 4], 2, 6)).toEqual([1, 10]);
  });
});
