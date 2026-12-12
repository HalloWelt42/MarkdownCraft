/** Zustand des Schreibfelds: Pause, Vorschau, Übernehmen in Reihenfolge, Gesten, ohne Netz, Rückgängig. */
import { describe, expect, it } from 'vitest';
import { ErkennenFehler, Schreibfeld, type Abschnitt, type FeldDienste, type FeldStrich } from '../src/handschrift/schreiben/feld.svelte';
import { neueKennung, type Strich } from '../src/handschrift/modell';
import type { Erkannt } from '../src/handschrift/schreiben/woerter';

function strich(punkte: [number, number][], beginn = 0, dauer = 300): Strich {
  const n = Math.max(1, punkte.length - 1);
  return {
    id: neueKennung(),
    werkzeug: 'fueller',
    farbe: 'text',
    staerke: 4,
    beginn,
    ohneDruck: false,
    punkte: punkte.map(([x, y], i) => ({ x, y, t: (dauer * i) / n, druck: 0.5, azimut: 0, hoehe: Math.PI / 2 })),
  };
}

/** Ein "Buchstabe" in einem Kasten: ein Haken von links unten über die Mitte nach rechts unten. */
function buchstabe(x: number, y = 100): Strich {
  return strich([[x, y + 60], [x + 15, y], [x + 30, y + 60]]);
}

/** Antwort: je Strich ein Wort mit dem Text aus `texte`, Rahmen um den Strich. */
function antwort(striche: readonly FeldStrich[], texte: string[], zuverlaessigkeit: number | null = 1): Erkannt {
  const woerter = striche.map((s, i) => {
    const xs = s.punkte.map((p) => p.x);
    const ys = s.punkte.map((p) => p.y);
    return {
      text: texte[i] ?? '?',
      rahmen: { x: Math.min(...xs), y: Math.min(...ys), breite: Math.max(...xs) - Math.min(...xs), hoehe: Math.max(...ys) - Math.min(...ys) },
      striche: [s.id],
      zuverlaessigkeit,
      lesarten: { system: texte[i], bildmodell: `${texte[i]}x` },
    };
  });
  return { text: texte.join(' '), zeilen: [{ text: texte.join(' '), rahmen: woerter[0].rahmen, striche: [], woerter, woerter_zugeordnet: true }] };
}

interface Aufbau {
  feld: Schreibfeld;
  text: string[];
  /** Zu jedem Text: Begann er im Feld in einer neuen Zeile? */
  neueZeile: boolean[];
  auftraege: { striche: readonly FeldStrich[]; signal: AbortSignal; erledigen: (e: Erkannt) => void; ablehnen: (f: Error) => void }[];
  uhren: { f: () => void; ms: number; aus: boolean }[];
  editorDa: { wert: boolean };
  gesichert: (readonly Abschnitt[])[];
}

function aufbau(): Aufbau {
  const text: string[] = [];
  const neueZeile: boolean[] = [];
  const auftraege: Aufbau['auftraege'] = [];
  const uhren: Aufbau['uhren'] = [];
  const editorDa = { wert: true };
  const gesichert: (readonly Abschnitt[])[] = [];
  const d: FeldDienste = {
    erkennen: (striche, _erkenner, signal) => new Promise<Erkannt>((erledigen, ablehnen) => auftraege.push({ striche, signal, erledigen, ablehnen })),
    sichern: (abschnitte) => gesichert.push(abschnitte),
    einfuegen: (t, zeile) => editorDa.wert && (text.push(t), neueZeile.push(zeile), true),
    absatz: () => editorDa.wert && (text.push('ABSATZ'), true),
    pauseMs: () => 1500,
    erkenner: () => 'beide',
    planen: (f, ms) => {
      const u = { f, ms, aus: false };
      uhren.push(u);
      return () => (u.aus = true);
    },
  };
  return { feld: new Schreibfeld(d), text, neueZeile, auftraege, uhren, editorDa, gesichert };
}

/** Lässt die zuletzt gestellte, noch laufende Uhr mit dieser Dauer ablaufen. */
function ablaufen(a: Aufbau, ms: number): void {
  const u = [...a.uhren].reverse().find((x) => !x.aus && x.ms === ms);
  if (!u) throw new Error(`keine Uhr mit ${ms} ms`);
  u.aus = true;
  u.f();
}

const warten = () => new Promise((r) => setTimeout(r, 0));

describe('Schreibfeld', () => {
  it('nach der Pause erkannt, als Vorschau, und beim Weiterschreiben in den Text', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.strich(buchstabe(200));
    expect(a.feld.lage).toBe('schreibt');
    expect(a.auftraege).toHaveLength(0);
    ablaufen(a, 1500);
    expect(a.feld.lage).toBe('erkennt');
    expect(a.auftraege[0].striche).toHaveLength(2);
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Hallo', 'Welt'], 0.5));
    await warten();
    expect(a.feld.lage).toBe('vorschau');
    expect(a.feld.sichtbareWoerter().map((w) => w.id)).toHaveLength(2);
    expect(a.text).toEqual([]);
    // Weiter schreiben, weiter rechts: das Erkannte geht in den Text, das Neue ist offen.
    a.feld.strich(buchstabe(500));
    expect(a.text).toEqual(['Hallo Welt']);
    expect(a.feld.abschnitte).toHaveLength(1);
    expect(a.feld.abschnitte[0].stand).toBe('offen');
  });

  it('Übernehmen setzt um und übernimmt alles in der Reihenfolge des Schreibens', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(400));
    a.feld.uebernehmen();
    // Der zweite Abschnitt wartet, bis der erste erkannt ist.
    expect(a.auftraege).toHaveLength(1);
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Eins']));
    await warten();
    expect(a.text).toEqual(['Eins']);
    expect(a.auftraege).toHaveLength(2);
    a.auftraege[1].erledigen(antwort(a.auftraege[1].striche, ['zwei']));
    await warten();
    expect(a.text).toEqual(['Eins', 'zwei']);
    expect(a.feld.leer).toBe(true);
  });

  it('ohne Netz bleibt alles im Feld und geht später raus', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.uebernehmen();
    a.auftraege[0].ablehnen(new ErkennenFehler('Keine Verbindung', true));
    await warten();
    expect(a.feld.abschnitte[0].stand).toBe('wartet');
    expect(a.feld.abschnitte[0].striche).toHaveLength(1);
    expect(a.feld.meldung).toBe('Keine Verbindung');
    expect(a.feld.lage).toBe('wartet');
    ablaufen(a, 10_000);
    expect(a.auftraege).toHaveLength(2);
    a.auftraege[1].erledigen(antwort(a.auftraege[1].striche, ['Später']));
    await warten();
    expect(a.text).toEqual(['Später']);
  });

  it('nicht lesbare Striche halten nichts auf', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(400));
    a.feld.uebernehmen();
    a.auftraege[0].ablehnen(new ErkennenFehler('Nimmt diese Striche nicht an', false));
    await warten();
    a.auftraege[1].erledigen(antwort(a.auftraege[1].striche, ['zwei']));
    await warten();
    expect(a.text).toEqual(['zwei']);
    expect(a.feld.abschnitte.map((x) => x.stand)).toEqual(['fehler']);
  });

  it('ohne Editor wartet der Text', async () => {
    const a = aufbau();
    a.editorDa.wert = false;
    a.feld.strich(buchstabe(100));
    a.feld.uebernehmen();
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Hallo']));
    await warten();
    expect(a.text).toEqual([]);
    a.editorDa.wert = true;
    a.feld.uebertragen();
    expect(a.text).toEqual(['Hallo']);
  });

  async function mitVorschau(texte: string[]): Promise<Aufbau> {
    const a = aufbau();
    texte.forEach((_, i) => a.feld.strich(buchstabe(100 + i * 100)));
    ablaufen(a, 1500);
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, texte, 0.5));
    await warten();
    return a;
  }

  it('Durchkritzeln löscht ein Wort', async () => {
    const a = await mitVorschau(['Hallo', 'Welt']);
    const zickzack: [number, number][] = [[200, 110], [230, 115], [200, 125], [230, 130], [200, 140], [230, 150]];
    expect(a.feld.strich(strich(zickzack)).art).toBe('loeschen');
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo']);
  });

  it('Antippen zeigt Kandidaten, Wählen tauscht', async () => {
    const a = await mitVorschau(['Hallo', 'Welt']);
    expect(a.feld.strich(strich([[215, 130], [216, 131]], 0, 60)).art).toBe('tippen');
    const auswahl = a.feld.auswahl;
    expect(auswahl?.woerter).toHaveLength(1);
    const wort = a.feld.wort(auswahl!.abschnitt, auswahl!.woerter[0])!;
    expect(wort.kandidaten).toEqual(['Weltx']);
    a.feld.kandidatWaehlen(auswahl!.abschnitt, wort.id, 'Weltx');
    expect(a.feld.auswahl).toBeNull();
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo Weltx']);
  });

  it('Neu darüberschreiben ersetzt das Wort', async () => {
    const a = await mitVorschau(['Hallo', 'Welf']);
    expect(a.feld.strich(buchstabe(200)).art).toBe('ueberschreiben');
    // Ein weiterer Strich daneben gehört noch zur Korrektur.
    expect(a.feld.strich(buchstabe(215)).art).toBe('ueberschreiben');
    expect(a.feld.sichtbareWoerter()).toHaveLength(1);
    ablaufen(a, 1500);
    const auftrag = a.auftraege[1];
    expect(auftrag.striche).toHaveLength(2);
    auftrag.erledigen(antwort(auftrag.striche.slice(0, 1), ['Welt']));
    await warten();
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo Welt']);
  });

  it('Absatz nach dem Geschriebenen, Rückgängig und Verwerfen', async () => {
    const a = await mitVorschau(['Hallo']);
    a.feld.absatz();
    expect(a.text).toEqual(['Hallo', 'ABSATZ']);
    a.feld.strich(buchstabe(100));
    a.feld.verwerfen();
    expect(a.feld.leer).toBe(true);
    a.feld.rueckgaengig();
    expect(a.feld.abschnitte).toHaveLength(1);
    a.feld.rueckgaengig();
    expect(a.feld.leer).toBe(true);
  });

  it('Rückgängig im Feld holt nie zurück, was schon im Text steht', async () => {
    const a = await mitVorschau(['Hallo']);
    // Weiterschreiben übernimmt "Hallo"; Rückgängig nimmt den neuen Strich zurück, nicht "Hallo" ein zweites Mal.
    a.feld.strich(buchstabe(500));
    expect(a.text).toEqual(['Hallo']);
    a.feld.rueckgaengig();
    a.feld.rueckgaengig();
    a.feld.rueckgaengig();
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo']);
    expect(a.feld.abschnitte.every((x) => x.woerter.every((w) => w.text !== 'Hallo'))).toBe(true);
  });

  it('Seitenwechsel während der Erkennung: Auftrag abgebrochen, die späte Antwort landet nirgends', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.uebernehmen();
    const alt = a.auftraege[0];
    a.feld.leeren();
    expect(alt.signal.aborted).toBe(true);
    expect(a.feld.leer).toBe(true);
    // Auf der neuen Seite wird geschrieben und gesendet, während die alte Antwort noch kommt.
    a.feld.strich(buchstabe(300));
    a.feld.uebernehmen();
    expect(a.auftraege).toHaveLength(2);
    alt.erledigen(antwort(alt.striche, ['Alt']));
    await warten();
    expect(a.text).toEqual([]);
    expect(a.feld.abschnitte[0].stand).toBe('erkennt');
    a.auftraege[1].erledigen(antwort(a.auftraege[1].striche, ['Neu']));
    await warten();
    expect(a.text).toEqual(['Neu']);
  });

  it('Wiederhergestelltes steht als Vorschau da, Gesendetes geht erneut raus, nichts von selbst in den Text', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.uebernehmen();
    a.feld.strich(buchstabe(400));
    const stand = a.gesichert.at(-1)!;
    expect(stand.map((x) => x.stand)).toEqual(['erkennt', 'offen']);

    const b = aufbau();
    b.feld.wiederherstellen(stand);
    expect(b.feld.abschnitte.map((x) => x.stand)).toEqual(['erkennt', 'wartet']);
    expect(b.feld.abschnitte.every((x) => !x.uebernehmen)).toBe(true);
    b.auftraege[0].erledigen(antwort(b.auftraege[0].striche, ['Eins']));
    await warten();
    b.auftraege[1].erledigen(antwort(b.auftraege[1].striche, ['zwei']));
    await warten();
    expect(b.text).toEqual([]);
    expect(b.feld.lage).toBe('vorschau');
    b.feld.uebernehmen();
    expect(b.text).toEqual(['Eins', 'zwei']);
    expect(b.gesichert.at(-1)).toEqual([]);
  });

  it('Seite von außen neu: Wartendes geht nicht mehr von selbst in den Text', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.uebernehmen();
    a.feld.zurueckhalten('von außen');
    expect(a.feld.meldung).toBe('von außen');
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Hallo']));
    await warten();
    expect(a.text).toEqual([]);
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo']);
  });

  it('jede Änderung geht an sichern, Leeren nicht', () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    const n = a.gesichert.length;
    expect(n).toBeGreaterThan(0);
    expect(a.gesichert.at(-1)?.[0].striche).toHaveLength(1);
    a.feld.leeren();
    expect(a.gesichert).toHaveLength(n);
  });
});


describe('Schreibfeld: neue Zeile nach der Lage der Striche', () => {
  it('dahinter in derselben Zeile nein, in der nächsten Zeile und nach einem Rücksprung ja', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(400));
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Eins']));
    await warten();
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(100, ZWEITE));
    a.auftraege[1].erledigen(antwort(a.auftraege[1].striche, ['zwei']));
    await warten();
    ablaufen(a, 1500);
    // Zurück an den Anfang derselben Zeile (Rücksprung nach einer Pause).
    a.feld.strich(buchstabe(600, ZWEITE));
    a.auftraege[2].erledigen(antwort(a.auftraege[2].striche, ['drei']));
    await warten();
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(60, ZWEITE));
    a.feld.uebernehmen();
    a.auftraege[3].erledigen(antwort(a.auftraege[3].striche, ['vier']));
    await warten();
    a.auftraege[4].erledigen(antwort(a.auftraege[4].striche, ['fünf']));
    await warten();
    expect(a.text).toEqual(['Eins', 'zwei', 'drei', 'vier', 'fünf']);
    expect(a.neueZeile).toEqual([false, false, true, false, true]);
  });

  it('Übernehmen schließt ab: Was danach kommt, beginnt nie in einer neuen Zeile; nach einem Seitenwechsel nichts', async () => {
    // "Deutsch-" mitten in der Zeile, "Übernehmen", im leeren Feld links neu angesetzt: Der Strich bleibt stehen.
    const a = aufbau();
    a.feld.strich(buchstabe(600));
    a.feld.uebernehmen();
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Deutsch-']));
    await warten();
    expect(a.feld.leer).toBe(true);
    a.feld.strich(buchstabe(60));
    expect(a.feld.abschnitte[0].neueZeile).toBe(false);
    // Ebenso, wenn nach "Übernehmen" weiter geschrieben wird, bevor das Übernommene erkannt ist.
    const b = aufbau();
    b.feld.strich(buchstabe(600));
    b.feld.uebernehmen();
    b.feld.strich(buchstabe(60, ZWEITE));
    expect(b.feld.abschnitte.map((x) => !!x.neueZeile)).toEqual([false, false]);
    a.feld.leeren();
    a.feld.strich(buchstabe(60, ZWEITE));
    expect(a.feld.abschnitte[0].neueZeile).toBe(false);
  });

  it('volles Feld: Teile zweier Abschnitte mitten in der obersten Zeile schließen ohne Wegfall des Strichs an', async () => {
    const a = aufbau();
    // Zwei Zeilen, deren Erkennung noch läuft; in der letzten Zeile dahinter "Deutsch-", nach einer Pause "französische".
    a.feld.strich(buchstabe(100));
    a.feld.strich(buchstabe(100, ZWEITE));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(300, ZWEITE));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(500, ZWEITE));
    ablaufen(a, 1500);
    expect(a.feld.abschnitte.map((x) => [!!x.nachruecken, !!x.neueZeile])).toEqual([[false, false], [true, false], [false, false]]);
    a.auftraege[0].erledigen(antwortInZeilen(a.auftraege[0].striche, ['Hallo', 'Welt']));
    await warten();
    expect(a.text).toEqual(['Hallo']);
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['Deutsch-']));
    await warten();
    a.auftraege[2].erledigen(antwortInZeilen(a.auftraege[2].striche, ['französische']));
    await warten();
    // Zurück an den Anfang der letzten Zeile: "Welt" geht, dann rücken beide Teile in die oberste Zeile.
    a.feld.strich(buchstabe(60, ZWEITE));
    expect(a.text).toEqual(['Hallo', 'Welt']);
    expect(a.neueZeile).toEqual([false, true]);
    ablaufen(a, 1500);
    a.auftraege[3].erledigen(antwortInZeilen(a.auftraege[3].striche, ['und']));
    await warten();
    a.feld.strich(buchstabe(600, ZWEITE));
    expect(a.text).toEqual(['Hallo', 'Welt', 'Deutsch-französische']);
    expect(a.neueZeile).toEqual([false, true, false]);
  });
});

/** Antwort wie der Dienst mit Zeilen: je Strich ein Wort, Zeilen nach der Höhe (264 wie das Feld). */
function antwortInZeilen(striche: readonly FeldStrich[], texte: string[]): Erkannt {
  const zeilen = new Map<number, Erkannt['zeilen'][number]['woerter']>();
  for (const w of antwort(striche, texte).zeilen[0].woerter) {
    const nummer = Math.floor((w.rahmen.y + w.rahmen.hoehe / 2) / 264);
    zeilen.set(nummer, [...(zeilen.get(nummer) ?? []), w]);
  }
  return {
    text: texte.join(' '),
    zeilen: [...zeilen.entries()].sort(([x], [y]) => x - y).map(([, woerter]) => ({ text: woerter.map((w) => w.text).join(' '), rahmen: woerter[0].rahmen, striche: [], woerter, woerter_zugeordnet: true })),
  };
}

/** Grundlinie des Buchstabens in der zweiten Zeile (eine Zeilenhöhe unter der ersten). */
const ZWEITE = 100 + 264;
const oberkante = (x: Abschnitt) => Math.min(...x.striche.flatMap((s) => s.punkte.map((p) => p.y)));

describe('Schreibfeld voll', () => {
  /** Zwei Zeilen in einem Zug geschrieben und erkannt: Beide Zeilen tragen Vorschau. */
  async function vollesFeld(oben = 'Hallo', unten = 'Welt'): Promise<Aufbau> {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.strich(buchstabe(100, ZWEITE));
    ablaufen(a, 1500);
    a.auftraege[0].erledigen(antwortInZeilen(a.auftraege[0].striche, [oben, unten]));
    await warten();
    return a;
  }

  it('in der letzten Zeile hinter dem Text: oberste Zeile in den Text, der Rest rückt hoch, das Neue bleibt stehen', async () => {
    const a = await vollesFeld();
    const neu = buchstabe(400, ZWEITE);
    expect(a.feld.strich(neu).art).toBe('schreiben');
    expect(a.text).toEqual(['Hallo']);
    const [alt, offen] = a.feld.abschnitte;
    expect(alt.woerter.map((w) => w.text)).toEqual(['Welt']);
    expect(alt.woerter[0].rahmen.y).toBe(100);
    expect(alt.striche).toHaveLength(1);
    expect(oberkante(alt)).toBe(100);
    expect(offen.striche[0].punkte).toEqual(neu.punkte);
    expect(offen.nachruecken).toBe(false);
    // Gesichert wird der neue Stand.
    expect(a.gesichert.at(-1)).toBe(a.feld.abschnitte);
    // Rückgängig nimmt den neuen Strich zurück, "Hallo" kommt nie ein zweites Mal.
    a.feld.rueckgaengig();
    expect(a.feld.abschnitte.map((x) => x.woerter.map((w) => w.text))).toEqual([['Welt']]);
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Hallo', 'Welt']);
  });

  it('unterhalb der letzten Vorschau rückt ebenso nach', async () => {
    const a = await vollesFeld();
    expect(a.feld.strich(buchstabe(100, ZWEITE + 80)).art).toBe('schreiben');
    expect(a.text).toEqual(['Hallo']);
    expect(a.feld.abschnitte[0].woerter[0].rahmen.y).toBe(100);
  });

  it('über einem Vorschauwort bleibt es Neu darüberschreiben', async () => {
    const a = await vollesFeld();
    expect(a.feld.strich(buchstabe(100, ZWEITE)).art).toBe('ueberschreiben');
    expect(a.text).toEqual([]);
    expect(a.feld.abschnitte[0].woerter.map((w) => w.text)).toEqual(['Hallo', 'Welt']);
  });

  it('läuft für die oberste Zeile noch die Erkennung, wartet das Nachrücken, ohne Striche zu verlieren', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(100, ZWEITE));
    ablaufen(a, 1500);
    const neu = buchstabe(400, ZWEITE);
    a.feld.strich(neu);
    expect(a.text).toEqual([]);
    expect(a.feld.abschnitte.map((x) => x.stand)).toEqual(['erkennt', 'wartet', 'offen']);
    expect(oberkante(a.feld.abschnitte[1])).toBe(ZWEITE);
    a.auftraege[0].erledigen(antwortInZeilen(a.auftraege[0].striche, ['Hallo']));
    await warten();
    expect(a.text).toEqual(['Hallo']);
    const [zweite, offen] = a.feld.abschnitte;
    expect(oberkante(zweite)).toBe(100);
    expect(offen.striche[0].punkte).toEqual(neu.punkte);
    // Die zweite Zeile geht erst jetzt raus, mit den hochgerückten Strichen.
    expect(oberkante({ ...zweite, striche: a.auftraege[1].striche })).toBe(100);
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['Welt']));
    await warten();
    expect(a.feld.abschnitte[0].woerter[0].rahmen.y).toBe(100);
    expect(a.text).toEqual(['Hallo']);
  });

  it('nicht lesbare Striche oben: alles Erkannte davor geht wie bisher in den Text', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(100, ZWEITE));
    ablaufen(a, 1500);
    a.auftraege[0].ablehnen(new ErkennenFehler('Nimmt diese Striche nicht an', false));
    await warten();
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['Welt']));
    await warten();
    a.feld.strich(buchstabe(400, ZWEITE));
    expect(a.text).toEqual(['Welt']);
    expect(a.feld.abschnitte.map((x) => x.stand)).toEqual(['fehler', 'offen']);
  });

  it('ein getrenntes Wort am Ende der obersten Zeile geht ganz mit der nächsten', async () => {
    const a = await vollesFeld('Schreib-', 'feld');
    a.feld.strich(buchstabe(400, ZWEITE));
    expect(a.text).toEqual([]);
    expect(a.feld.abschnitte[0].woerter.map((w) => w.text)).toEqual(['Schreibfeld']);
    a.feld.uebernehmen();
    expect(a.text).toEqual(['Schreibfeld']);
  });

  it('quer mit einer Zeile: die Zeile geht in den Text, das Neue bleibt stehen', async () => {
    const a = aufbau();
    a.feld.zeilen = 1;
    a.feld.strich(buchstabe(100));
    ablaufen(a, 1500);
    a.auftraege[0].erledigen(antwortInZeilen(a.auftraege[0].striche, ['Hallo']));
    await warten();
    const neu = buchstabe(100, 180);
    expect(a.feld.strich(neu).art).toBe('schreiben');
    expect(a.text).toEqual(['Hallo']);
    expect(a.feld.abschnitte).toHaveLength(1);
    expect(a.feld.abschnitte[0].striche[0].punkte).toEqual(neu.punkte);
  });

  it('ein Wort mit Bindestrich über das Zeilenende bleibt ganz und behält den Strich', async () => {
    const a = await vollesFeld('E-', 'Mail');
    a.feld.strich(buchstabe(400, ZWEITE));
    expect(a.text).toEqual([]);
    expect(a.feld.abschnitte[0].woerter.map((w) => w.text)).toEqual(['E-Mail']);
    a.feld.uebernehmen();
    expect(a.text).toEqual(['E-Mail']);
  });

  it('Rücksprung nach links in der letzten Zeile ohne Pause: neuer Abschnitt, Text in der Reihenfolge des Schreibens', async () => {
    const a = await vollesFeld();
    a.feld.strich(buchstabe(400, ZWEITE));
    // Weiter im Wort und ein i-Punkt weit links: am offenen Abschnitt.
    a.feld.strich(buchstabe(450, ZWEITE));
    a.feld.strich(strich([[30, ZWEITE + 10], [32, ZWEITE + 12]]));
    expect(a.feld.abschnitte).toHaveLength(2);
    expect(a.feld.abschnitte[1].striche).toHaveLength(3);
    // Zurück an den Zeilenanfang: Das Bisherige geht an die Erkennung, das Feld rückt nach, das Neue bleibt stehen.
    const neu = buchstabe(20, ZWEITE);
    a.feld.strich(neu);
    expect(a.text).toEqual(['Hallo', 'Welt']);
    const [frueher, jetzt] = a.feld.abschnitte;
    expect(frueher.stand).toBe('erkennt');
    expect(oberkante(frueher)).toBe(100);
    expect(a.auftraege[1].striche).toEqual(frueher.striche);
    expect(jetzt.stand).toBe('offen');
    expect(jetzt.striche[0].punkte).toEqual(neu.punkte);
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['drei', 'vier', 'i']));
    await warten();
    a.feld.uebernehmen();
    a.auftraege[2].erledigen(antwortInZeilen(a.auftraege[2].striche, ['fünf']));
    await warten();
    expect(a.text).toEqual(['Hallo', 'Welt', 'drei vier i', 'fünf']);
  });

  it('Rücksprung in einer Zeile mit Platz: das Bisherige geht zuerst in den Text', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(500));
    a.feld.strich(buchstabe(100));
    expect(a.feld.abschnitte.map((x) => [x.stand, x.uebernehmen])).toEqual([['erkennt', true], ['offen', false]]);
    a.auftraege[0].erledigen(antwort(a.auftraege[0].striche, ['Eins']));
    await warten();
    expect(a.text).toEqual(['Eins']);
  });

  it('wird ein Wort, das mitrückt, gerade neu geschrieben, wartet das Nachrücken', async () => {
    const a = await vollesFeld();
    // Oben neu darüber, dann in der letzten Zeile weiter: Das Nachrücken wartet auf die Korrektur oben.
    expect(a.feld.strich(buchstabe(100)).art).toBe('ueberschreiben');
    a.feld.strich(buchstabe(400, ZWEITE));
    ablaufen(a, 1500);
    // Während die Korrektur oben erkannt wird, beginnt eine Korrektur unten; ihre Striche springen nicht weg.
    expect(a.feld.strich(buchstabe(100, ZWEITE)).art).toBe('ueberschreiben');
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['Hello']));
    await warten();
    expect(a.text).toEqual([]);
    const korrektur = a.feld.abschnitte.find((x) => x.ziel && x.stand === 'offen');
    expect(korrektur && oberkante(korrektur)).toBe(ZWEITE);
    ablaufen(a, 1500);
    a.auftraege[2].erledigen(antwortInZeilen(a.auftraege[2].striche, ['neu']));
    await warten();
    a.auftraege[3].erledigen(antwortInZeilen(a.auftraege[3].striche, ['Wald']));
    await warten();
    expect(a.text).toEqual(['Hello']);
    expect(a.feld.abschnitte[0].woerter.map((w) => [w.text, w.rahmen.y])).toEqual([['Wald', 100]]);
  });

  it('späte Antwort zu einem Abschnitt, der mitgerückt ist, gilt nicht; er geht mit der neuen Lage erneut raus', async () => {
    const a = await vollesFeld();
    a.feld.strich(buchstabe(400, ZWEITE));
    ablaufen(a, 1500);
    expect(a.feld.abschnitte.map((x) => x.stand)).toEqual(['erkannt', 'erkennt']);
    a.feld.strich(buchstabe(600, ZWEITE));
    expect(a.text).toEqual(['Hallo', 'Welt']);
    a.auftraege[1].erledigen(antwortInZeilen(a.auftraege[1].striche, ['alt']));
    await warten();
    expect(a.feld.abschnitte[0].woerter).toEqual([]);
    expect(oberkante({ ...a.feld.abschnitte[0], striche: a.auftraege[2].striche })).toBe(100);
    a.auftraege[2].erledigen(antwortInZeilen(a.auftraege[2].striche, ['drei']));
    await warten();
    expect(a.feld.abschnitte[0].woerter.map((w) => [w.text, w.rahmen.y])).toEqual([['drei', 100]]);
    a.feld.uebernehmen();
    a.auftraege[3].erledigen(antwortInZeilen(a.auftraege[3].striche, ['vier']));
    await warten();
    expect(a.text).toEqual(['Hallo', 'Welt', 'drei', 'vier']);
  });

  it('Neuladen, während das Nachrücken wartet: nichts doppelt, nichts von selbst, beim Weiterschreiben die oberste Zeile', async () => {
    const a = aufbau();
    a.feld.strich(buchstabe(100));
    a.feld.strich(buchstabe(100, ZWEITE));
    ablaufen(a, 1500);
    a.feld.strich(buchstabe(400, ZWEITE));
    expect(a.feld.abschnitte.map((x) => [x.stand, !!x.nachruecken])).toEqual([['erkennt', false], ['offen', true]]);
    const abgelegt = JSON.parse(JSON.stringify(a.gesichert.at(-1))) as Abschnitt[];
    const b = aufbau();
    b.feld.wiederherstellen(abgelegt);
    expect(b.feld.abschnitte.map((x) => [x.stand, !!x.nachruecken])).toEqual([['erkennt', false], ['wartet', false]]);
    b.auftraege[0].erledigen(antwortInZeilen(b.auftraege[0].striche, ['Hallo', 'Welt']));
    await warten();
    expect(b.text).toEqual([]);
    b.feld.strich(buchstabe(600, ZWEITE));
    expect(b.text).toEqual(['Hallo']);
    expect(b.feld.abschnitte.map((x) => x.woerter.map((w) => w.text))).toEqual([['Welt'], [], []]);
    // Die Antwort zur alten Lage gilt nicht, der Abschnitt geht hochgerückt erneut raus.
    b.auftraege[1].erledigen(antwortInZeilen(b.auftraege[1].striche, ['alt']));
    await warten();
    b.feld.uebernehmen();
    b.auftraege[2].erledigen(antwortInZeilen(b.auftraege[2].striche, ['drei']));
    await warten();
    b.auftraege[3].erledigen(antwortInZeilen(b.auftraege[3].striche, ['vier']));
    await warten();
    expect(b.text).toEqual(['Hallo', 'Welt', 'drei', 'vier']);
  });
});
