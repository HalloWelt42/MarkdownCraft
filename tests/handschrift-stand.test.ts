/**
 * Ein geänderter Strich (verschoben, umgefärbt, andere Stärke) behält seine Kennung und trägt einen Stand
 * (`kt:stand`). Beim Zusammenführen zweier Geräte steht er danach genau einmal da, mit der jüngeren Änderung als
 * Ganzes; Radieren gewinnt immer gegen Ändern (Entscheidung des Nutzers vom 04.12.2026). Formen genauso. Kopien
 * (Einfügen, Duplizieren) bekommen bei ihrer Entstehung einen Stand und bleiben so beide stehen, wenn zwei Geräte
 * denselben Strich ausschneiden und einfügen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formenUmfaerbenPaare, formKopien, kopien, staerkePaare, umfaerbenPaare, verschiebenPaare } from '../src/handschrift/auswahl';
import { formAus, formGeaendert, formNeu, istOffen, type Form } from '../src/handschrift/formen/modell';
import { inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben, strichInhalt } from '../src/handschrift/format/svg';
import { heftLesen, heftNeu, heftSchreiben } from '../src/handschrift/heft';
import { neuesBlatt, neueKennung, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import { juengere, mitNeuemStand, naechsterStand, standAus } from '../src/handschrift/stand';
import { befehlBuendel, befehlEntfernen, befehlErsetzen, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, befehlHinzu, Verlauf } from '../src/handschrift/verlauf';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { strichDaten } from '../src/handschrift/zeichnen/daten';
import { Maler } from '../src/handschrift/zeichnen/maler';
import { ablageInhalt, ablageText } from '../src/handschrift/zwischenablage';
import { zusammenfuehrerFuer } from '../src/kern/zusammenfuehren';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';
import { KachelTinte } from '../src/oberflaeche/schreibseite/kacheln';
import { SvgTinte } from '../src/oberflaeche/schreibseite/tinte';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const BEGINN = 1_764_800_000_000;
/** Zeitpunkte der Änderungen in den Proben (ms seit 1970). */
const T = 1_764_900_000_000;

function strich(id: string, y = 200, extra: Partial<Strich> = {}): Strich {
  return strichGestuft({
    id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: BEGINN, ohneDruck: false,
    punkte: [{ x: 100, y, t: 0, druck: 0.4, azimut: 0.5, hoehe: 1.2 }, { x: 160, y: y + 5, t: 8.3, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
    ...extra,
  });
}

function rechteck(id: string, cx = 300, extra: Partial<Form> = {}): Form {
  const f = formAus({ art: 'rechteck', kasten: { cx, cy: 400, breite: 80, hoehe: 40, drehung: 0 }, fuellung: false }, { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: BEGINN });
  return { ...f, id, ...extra } as Form;
}

function blatt(striche: Strich[], formen: Form[] = []): Blatt {
  return { ...neuesBlatt(), striche, formen };
}

function gelesen(text: string | null): Blatt {
  const r = blattLesen(text ?? '');
  if (!r.ok) throw new Error(`unlesbar: ${r.grund}`);
  return r.blatt;
}

describe('Stand im Dateiformat', () => {
  it('ein geänderter Strich und eine geänderte Form tragen kt:stand; Lesen und Schreiben ergibt denselben Text', () => {
    const b = blatt([strich('s-a', 200, { stand: T }), strich('s-b', 300)], [rechteck('f-a', 300, { stand: T + 5 }), rechteck('f-b', 500)]);
    const text = blattSchreiben(b);
    expect(text).toContain(`id="s-a"`);
    expect(text.match(/kt:stand="\d+"/g)).toEqual([`kt:stand="${T + 5}"`, `kt:stand="${T}"`]);
    const zurueck = gelesen(text);
    expect(zurueck.striche.map((s) => s.stand)).toEqual([T, undefined]);
    expect(zurueck.formen.map((f) => f.stand)).toEqual([T + 5, undefined]);
    expect(blattSchreiben(zurueck)).toBe(text);
  });

  it('auch über den DOM gelesen (eine Zeile in anderer Form) gilt der Stand', () => {
    // Einfache Anführungszeichen schreibt MarkdownCraft nie, die Zeile geht darum über den DOM.
    const text = blattSchreiben(blatt([strich('s-a', 200, { stand: T })])).replace('<path id="s-a"', "<path id='s-a'");
    expect(text).toContain("id='s-a'");
    expect(gelesen(text).striche.map((s) => [s.id, s.stand])).toEqual([['s-a', T]]);
  });

  it('ein Stand, der keine ganze Zahl über 0 ist, gilt als keiner', () => {
    for (const roh of ['', '0', '-5', '1.5', 'abc', '1e12', '99999999999999999']) expect(standAus(roh)).toBeUndefined();
    expect(standAus(String(T))).toBe(T);
    const text = blattSchreiben(blatt([strich('s-a', 200, { stand: T })])).replace(`kt:stand="${T}"`, 'kt:stand="gestern"');
    expect(gelesen(text).striche[0].stand).toBeUndefined();
  });

  it('eine Datei ohne Stand (vor) bleibt beim Lesen und Schreiben Zeichen für Zeichen', () => {
    const text = blattSchreiben(blatt([strich('s-1'), strich('s-2', 300)], [rechteck('f-1')]));
    expect(text).not.toContain('kt:stand');
    expect(blattSchreiben(gelesen(text))).toBe(text);
  });

  it('schreibt eine ältere Fassung nach dem Weg über den DOM die Striche ohne Stand neu, gilt der Strich als nie geändert: Eine Änderung des anderen Geräts gewinnt, nichts geht verloren', () => {
    const vorn = strich('s-vorn', 100);
    const x = gefaerbt(strich('s-x', 200), 'farbe-rot', T);
    const basis = blatt([vorn, x]);
    // So speichert eine ältere Fassung, die die Datei über den DOM gelesen hat: jede Strichzeile neu, ohne kt:stand.
    const umgeschrieben = gelesen(blattSchreiben(basis).replace(/ kt:stand="\d+"/g, ''));
    expect(umgeschrieben.striche.map((s) => [s.id, s.farbe, s.stand])).toEqual([['s-vorn', 'text', undefined], ['s-x', 'farbe-rot', undefined]]);
    const geaendert = blatt([vorn, verschoben(x, 0, 40, T + 5)]);
    for (const [andere, y] of [[geaendert, 240], [basis, 200]] as const) {
      for (const ergebnis of [zusammen(basis, umgeschrieben, andere), zusammen(basis, andere, umgeschrieben)]) {
        expect(ergebnis.striche.map((s) => [s.id, s.farbe, s.punkte[0].y])).toEqual([['s-vorn', 'text', 100], ['s-x', 'farbe-rot', y]]);
      }
    }
  });

  it('abgeleitete Kennungen hängen nicht am Stand: Dateien ohne Kennung ergeben dieselben wie vorher', () => {
    const ohne = (b: Blatt) => blattSchreiben(b).replace(/ id="[sf]-[^"]*"/g, '');
    const alt = gelesen(ohne(blatt([strich('s-1')], [rechteck('f-1')])));
    const geaendert = gelesen(ohne(blatt([strich('s-1', 200, { stand: T })], [rechteck('f-1', 300, { stand: T })])));
    expect(geaendert.striche[0].id).toBe(alt.striche[0].id);
    expect(geaendert.formen[0].id).toBe(alt.formen[0].id);
  });
});

describe('Stand einer Änderung', () => {
  it('ist die Zeit der Änderung, aber immer größer als der vorige, auch in derselben Millisekunde oder bei zurückgestellter Uhr', () => {
    expect(naechsterStand(0, T)).toBe(T);
    expect(naechsterStand(T, T)).toBe(T + 1);
    expect(naechsterStand(T + 1, T)).toBe(T + 2);
    expect(naechsterStand(T, T - 60_000)).toBe(T + 1);
    const s = strich('s-a');
    const eins = mitNeuemStand(s, s, T);
    const zwei = mitNeuemStand(eins, eins, T);
    const drei = mitNeuemStand(zwei, zwei, T - 1000);
    expect([eins.stand, zwei.stand, drei.stand]).toEqual([T, T + 1, T + 2]);
  });

  it('die jüngere Fassung hat den höheren Stand; bei Gleichstand entscheidet der Inhalt, gleich in beide Richtungen', () => {
    const rot = strich('s-a', 200, { farbe: 'farbe-rot', stand: T });
    const blau = strich('s-a', 200, { farbe: 'farbe-blau', stand: T });
    const spaeter = strich('s-a', 260, { stand: T + 1 });
    expect(juengere(rot, spaeter, (x) => x.farbe)).toBe(spaeter);
    expect(juengere(spaeter, rot, (x) => x.farbe)).toBe(spaeter);
    expect(juengere(rot, blau, (x) => x.farbe)).toBe(rot);
    expect(juengere(blau, rot, (x) => x.farbe)).toBe(rot);
    // Ohne Stand (nie geändert) ist jede Änderung jünger.
    expect(juengere(strich('s-a'), rot, (x) => x.farbe)).toBe(rot);
  });
});

// ---------- Zusammenführen ----------

/** Derselbe Strich verschoben, mit Stand (wie nach dem Lasso). */
function verschoben(s: Strich, dx: number, dy: number, stand: number): Strich {
  return strichGestuft({ ...s, punkte: s.punkte.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })), stand });
}

function gefaerbt(s: Strich, farbe: string, stand: number): Strich {
  return { ...s, farbe, stand };
}

/** Zusammengeführter Stand als Blatt; `eigen` und `fremd` als Blätter, die Basis ebenso. */
function zusammen(basis: Blatt, eigen: Blatt, fremd: Blatt): Blatt {
  return gelesen(handschriftZusammenfuehren(blattSchreiben(basis), blattSchreiben(eigen), blattSchreiben(fremd)));
}

/** Beide Richtungen (dieses Gerät führt die Datei des anderen zu sich und umgekehrt) ergeben dieselben Striche. */
function inBeideRichtungen(basis: Blatt, a: Blatt, b: Blatt): Blatt {
  const ab = zusammen(basis, a, b);
  const ba = zusammen(basis, b, a);
  expect(ab.striche.map(strichInhalt).sort()).toEqual(ba.striche.map(strichInhalt).sort());
  expect(ab.formen.map((f) => [f.id, f.stand])).toEqual(expect.arrayContaining(ba.formen.map((f) => [f.id, f.stand])));
  return ab;
}

const ersterPunkt = (s: Strich) => [s.punkte[0].x, s.punkte[0].y];

describe('Zusammenführen geänderter Striche', () => {
  const vorn = strich('s-vorn', 100);
  const x = strich('s-x', 200);
  const hinten = strich('s-hinten', 300);
  const basis = blatt([vorn, x, hinten]);

  it('beide verschieben: der Strich steht einmal da, an seiner Stelle, mit der jüngeren Änderung', () => {
    const hier = blatt([vorn, verschoben(x, 0, 50, T + 10), hinten]);
    const dort = blatt([vorn, verschoben(x, 30, 0, T + 20), hinten]);
    const ergebnis = inBeideRichtungen(basis, hier, dort);
    expect(ergebnis.striche.map((s) => s.id)).toEqual(['s-vorn', 's-x', 's-hinten']);
    expect(ersterPunkt(ergebnis.striche[1])).toEqual([130, 200]);
    expect(ergebnis.striche[1].stand).toBe(T + 20);
    // Ist die eigene Änderung jünger, gilt sie.
    const spaeter = blatt([vorn, verschoben(x, 0, 50, T + 30), hinten]);
    expect(ersterPunkt(inBeideRichtungen(basis, spaeter, dort).striche[1])).toEqual([100, 250]);
  });

  it('eins verschiebt, eins färbt: die jüngere Änderung gilt als Ganzes, nichts wird gemischt', () => {
    const hier = blatt([vorn, verschoben(x, 0, 50, T + 10), hinten]);
    const dort = blatt([vorn, gefaerbt(x, 'farbe-rot', T + 20), hinten]);
    const ergebnis = inBeideRichtungen(basis, hier, dort).striche[1];
    expect([ergebnis.farbe, ersterPunkt(ergebnis)]).toEqual(['farbe-rot', [100, 200]]);
    const umgekehrt = inBeideRichtungen(basis, blatt([vorn, verschoben(x, 0, 50, T + 30), hinten]), dort).striche[1];
    expect([umgekehrt.farbe, ersterPunkt(umgekehrt)]).toEqual(['text', [100, 250]]);
  });

  it('ändert nur eine Seite, gilt ihre Änderung, auch ohne dass die andere schreibt', () => {
    const hier = blatt([vorn, gefaerbt(x, 'farbe-blau', T), hinten]);
    expect(zusammen(basis, hier, basis).striche[1].farbe).toBe('farbe-blau');
    expect(zusammen(basis, basis, hier).striche[1].farbe).toBe('farbe-blau');
    // Die andere Seite schreibt nur einen neuen Strich: die Änderung bleibt, der neue kommt dazu.
    const neu = strich('s-neu', 400);
    const ergebnis = zusammen(basis, hier, blatt([vorn, x, hinten, neu]));
    expect(ergebnis.striche.map((s) => [s.id, s.farbe])).toEqual([['s-vorn', 'text'], ['s-x', 'farbe-blau'], ['s-hinten', 'text'], ['s-neu', 'text']]);
  });

  it('eins radiert, eins ändert: der Strich bleibt weg, in beiden Reihenfolgen und egal, was jünger ist', () => {
    const radiert = blatt([vorn, hinten]);
    for (const stand of [T - 1_000_000, T + 1_000_000]) {
      const geaendert = blatt([vorn, verschoben(x, 0, 50, stand), hinten]);
      expect(zusammen(basis, radiert, geaendert).striche.map((s) => s.id)).toEqual(['s-vorn', 's-hinten']);
      expect(zusammen(basis, geaendert, radiert).striche.map((s) => s.id)).toEqual(['s-vorn', 's-hinten']);
    }
  });

  it('Gleichstand: beide ändern in derselben Millisekunde, jedes Gerät entscheidet gleich, der Strich steht einmal da', () => {
    const rot = blatt([vorn, gefaerbt(x, 'farbe-rot', T), hinten]);
    const blau = blatt([vorn, gefaerbt(x, 'farbe-blau', T), hinten]);
    const aufA = zusammen(basis, rot, blau);
    const aufB = zusammen(basis, blau, rot);
    expect(blattSchreiben(aufA)).toBe(blattSchreiben(aufB));
    expect(aufA.striche.filter((s) => s.id === 's-x')).toHaveLength(1);
    // Es gilt der größere Text der Fassung in der Datei, hier die rote (farbe-r... nach farbe-b...).
    expect(aufA.striche[1].farbe).toBe('farbe-rot');
  });

  it('beide bekamen denselben neuen Strich (ohne gemeinsame Basis): er steht einmal da, in der jüngeren Fassung', () => {
    const neu = strich('s-neu', 400);
    const hier = blatt([vorn, x, hinten, gefaerbt(neu, 'farbe-gruen', T + 5)]);
    const dort = blatt([vorn, x, hinten, gefaerbt(neu, 'farbe-lila', T + 9)]);
    const ergebnis = inBeideRichtungen(basis, hier, dort);
    expect(ergebnis.striche.filter((s) => s.id === 's-neu').map((s) => s.farbe)).toEqual(['farbe-lila']);
  });

  it('Formen genauso: beide ziehen dieselbe Form, sie steht einmal da; radiert bleibt sie weg', () => {
    const f = rechteck('f-x', 300);
    const formBasis = blatt([vorn], [f]);
    const breiter = (g: Form, breite: number, stand: number): Form => (istOffen(g) ? g : { ...g, kasten: { ...g.kasten, breite }, stand });
    const hier = blatt([vorn], [breiter(f, 120, T + 10)]);
    const dort = blatt([vorn], [{ ...f, farbe: 'farbe-rot', stand: T + 5 }]);
    const ergebnis = inBeideRichtungen(formBasis, hier, dort).formen;
    expect(ergebnis).toHaveLength(1);
    expect(ergebnis[0].farbe).toBe('farbe-blau');
    expect(!istOffen(ergebnis[0]) && ergebnis[0].kasten.breite).toBe(120);
    expect(zusammen(formBasis, blatt([vorn]), hier).formen).toEqual([]);
    expect(zusammen(formBasis, hier, blatt([vorn])).formen).toEqual([]);
  });
});

describe('Hefte mit mehreren Seiten', () => {
  it('jede Seite für sich: geänderte Striche einmal und jünger, Radiertes weg, neue Seiten beider Geräte im Heft', () => {
    const pfad = (n: string) => `Handschrift/Reise/seite-${n}.handschrift.svg`;
    const fuehre = (datei: string) => {
      const z = zusammenfuehrerFuer(datei);
      if (!z) throw new Error(`kein Zusammenführer für ${datei}`);
      return z;
    };
    const a = strich('s-a', 200);
    const b = strich('s-b', 300);
    const eins = blattSchreiben({ ...blatt([a]), fest: true, breite: 800, hoehe: 1135 });
    const zwei = blattSchreiben({ ...blatt([b]), fest: true, breite: 800, hoehe: 1135 });
    const seite = (striche: Strich[]) => blattSchreiben({ ...blatt(striche), fest: true, breite: 800, hoehe: 1135 });
    // Seite 1: hier verschoben (älter), dort gefärbt (jünger). Seite 2: hier radiert, dort verschoben.
    const einsZusammen = gelesen(fuehre(pfad('1'))(eins, seite([verschoben(a, 0, 40, T + 1)]), seite([gefaerbt(a, 'farbe-rot', T + 2)])));
    expect(einsZusammen.striche.map((s) => [s.id, s.farbe, s.punkte[0].y])).toEqual([['s-a', 'farbe-rot', 200]]);
    expect(einsZusammen.fest).toBe(true);
    const zweiZusammen = gelesen(fuehre(pfad('2'))(zwei, seite([]), seite([verschoben(b, 10, 0, T + 3)])));
    expect(zweiZusammen.striche).toEqual([]);
    // heft.json führt je Angabe zusammen: neue Seiten beider Geräte bleiben.
    const wahl = { format: 'a5' as const, lage: 'hoch' as const, papier: papierAusDatei({ art: 'liniert' }) };
    const heft = (namen: string[]) => heftSchreiben(heftNeu(wahl, namen.map((n) => `seite-${n}.handschrift.svg`)));
    const heftZusammen = fuehre('Handschrift/Reise/heft.json')(heft(['1', '2']), heft(['1', '2', 'hier']), heft(['1', 'dort', '2']));
    const r = heftLesen(heftZusammen ?? '');
    expect(r.ok && r.heft.seiten).toEqual(['1', 'dort', '2', 'hier'].map((n) => `seite-${n}.handschrift.svg`));
  });
});

describe('Alte Dateien: geänderte Striche mit neuer Kennung (vor)', () => {
  const vorn = strich('s-vorn', 100);
  const x = strich('s-x', 200);
  const basis = blatt([vorn, x]);
  /** So änderten ältere Fassungen: neue Kennung, kein Stand. */
  const altVerschoben = (s: Strich, dy: number): Strich => ({ ...verschoben(s, 0, dy, 0), id: neueKennung(), stand: undefined });

  it('eine solche Datei öffnet mit jedem Strich genau einmal und bleibt Zeichen für Zeichen', () => {
    const text = blattSchreiben(blatt([vorn, altVerschoben(x, 40)]));
    const b = gelesen(text);
    expect(b.striche).toHaveLength(2);
    expect(new Set(b.striche.map((s) => s.id)).size).toBe(2);
    expect(blattSchreiben(b)).toBe(text);
  });

  it('beide Geräte änderten mit einer älteren Fassung: der Strich steht einmal da, nicht doppelt', () => {
    const hier = blatt([vorn, altVerschoben(x, 40)]);
    const dort = blatt([vorn, altVerschoben(x, 80)]);
    const ergebnis = inBeideRichtungen(basis, hier, dort);
    expect(ergebnis.striche).toHaveLength(2);
    expect(ergebnis.striche[0].id).toBe('s-vorn');
  });

  it('eine ältere Änderung gegen eine neue oder gegen Radieren: der Strich steht einmal da, nichts geht verloren', () => {
    const geaendert = altVerschoben(x, 40);
    const alt = blatt([vorn, geaendert]);
    // Eine Änderung einer älteren Fassung lässt sich von neu Gezeichnetem nicht sicher unterscheiden: Sie bleibt als
    // neuer Strich, ihr Vorgänger gilt auf ihrer Seite als radiert.
    for (const andere of [blatt([vorn, gefaerbt(x, 'farbe-rot', T)]), blatt([vorn])]) {
      for (const ergebnis of [zusammen(basis, alt, andere), zusammen(basis, andere, alt)]) {
        expect(ergebnis.striche.map((s) => [s.id, s.farbe, s.punkte[0].y])).toEqual([['s-vorn', 'text', 100], [geaendert.id, 'text', 240]]);
      }
    }
    expect(zusammen(basis, alt, basis).striche.map((s) => s.id)).toEqual(['s-vorn', geaendert.id]);
  });

  it('eine Kopie, deren Vorlage noch da ist, bleibt ein eigener Strich', () => {
    const kopie = { ...verschoben(x, 0, 40, 0), id: neueKennung(), stand: undefined };
    const hier = blatt([vorn, x, kopie]);
    const dort = blatt([vorn, gefaerbt(x, 'farbe-rot', T)]);
    const ergebnis = zusammen(basis, hier, dort);
    expect(ergebnis.striche.map((s) => [s.id, s.farbe])).toEqual([['s-vorn', 'text'], ['s-x', 'farbe-rot'], [kopie.id, 'text']]);
  });

  it('Striche, die schon doppelt in der Datei stehen, bleiben beide (nichts geht verloren)', () => {
    const doppelt = blatt([vorn, altVerschoben(x, 40), altVerschoben(x, 80)]);
    const text = blattSchreiben(doppelt);
    expect(gelesen(text).striche).toHaveLength(3);
    expect(gelesen(handschriftZusammenfuehren(text, text, text)).striche).toHaveLength(3);
  });
});

// ---------- Kopien ----------

describe('Kopien bekommen bei ihrer Entstehung einen Stand', () => {
  const vorn = strich('s-vorn', 100);
  const x = strich('s-x', 200, { stand: T - 60_000 });
  const fx = rechteck('f-x', 300, { stand: T - 60_000 });
  const basis = blatt([vorn, x], [fx]);
  const DATEI = 'notiz.handschrift.svg';

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const hoeheVon = (f: Form): number => (istOffen(f) ? Number.NaN : f.kasten.cy);
  const aufsteigend = (werte: number[]): number[] => [...werte].sort((a, b) => a - b);

  /** Ausschneiden und um `dy` versetzt einfügen, wie die Fläche es tut: in die Ablage, löschen, aus der Ablage einfügen. */
  function ausgeschnittenUndEingefuegt(dy: number, jetzt: number): Blatt {
    vi.spyOn(Date, 'now').mockReturnValue(jetzt);
    const b = gelesen(blattSchreiben(basis));
    const v = new Verlauf();
    const ablage = ablageText(b.striche.filter((s) => s.id === x.id), b.formen);
    v.ausfuehren(b, befehlBuendel([befehlEntfernen([x.id]), befehlFormenEntfernen([fx.id])]));
    const inhalt = ablageInhalt(ablage);
    v.ausfuehren(b, befehlBuendel([befehlHinzu(kopien(inhalt.striche, 0, dy)), befehlFormenHinzu(formKopien(inhalt.formen, 0, dy))]));
    vi.restoreAllMocks();
    return b;
  }

  it('beide schneiden denselben Strich und dieselbe Form aus und fügen sie an verschiedenen Stellen ein: beide Kopien bleiben stehen', () => {
    const hier = ausgeschnittenUndEingefuegt(40, T);
    const dort = ausgeschnittenUndEingefuegt(80, T + 7);
    for (const ergebnis of [zusammen(basis, hier, dort), zusammen(basis, dort, hier)]) {
      expect(aufsteigend(ergebnis.striche.map((s) => s.punkte[0].y))).toEqual([100, 240, 280]);
      expect(aufsteigend(ergebnis.formen.map(hoeheVon))).toEqual([440, 480]);
      expect(ergebnis.striche.map((s) => s.id)).not.toContain(x.id);
    }
  });

  it('eingefügt aus der Zwischenablage: neue Kennung und der Stand des Einfügens, nicht der Vorlage, auch in der Datei', () => {
    const b = gelesen(blattSchreiben(ausgeschnittenUndEingefuegt(40, T)));
    const [kopie] = b.striche.filter((s) => s.id !== vorn.id);
    const [formKopie] = b.formen;
    expect([kopie.id === x.id, kopie.stand, formKopie.id === fx.id, formKopie.stand]).toEqual([false, T, false, T]);
    // Auch eine Uhr, die auf 0 steht, gibt der Kopie einen Stand (eine Kopie ist ein neues Ding).
    vi.spyOn(Date, 'now').mockReturnValue(0);
    expect([kopien([x])[0].stand, formKopien([fx])[0].stand]).toEqual([1, 1]);
  });

  it('auf der Schreibfläche: Ausschneiden und Einfügen, Duplizieren mit dem Lasso und im Menü der Form, je auf beiden Geräten mit gelöschter Vorlage: alle Kopien bleiben', () => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    const el = document.createElement('div');
    document.body.append(el);
    function geraet(jetzt: number, tun: (f: Schreibflaeche) => void): Blatt {
      vi.spyOn(Date, 'now').mockReturnValue(jetzt);
      const f = new Schreibflaeche(el, gelesen(blattSchreiben(basis)), { werkzeug: 'lasso', farbe: 'text', staerke: 3.5, radierer: 24, formArt: 'rechteck', fuellung: false },
        { geaendert: () => {}, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
      try {
        tun(f);
        return f.blatt;
      } finally {
        f.zerstoeren();
        vi.mocked(Date.now).mockRestore();
      }
    }
    const ausschneidenUndEinfuegen = (f: Schreibflaeche): void => {
      f.auswahlSetzen([x.id, fx.id]);
      f.auswahlAusschneiden(DATEI);
      expect(f.einfuegen(DATEI)).toBe(true);
    };
    const duplizierenUndLoeschen = (f: Schreibflaeche): void => {
      f.auswahlSetzen([x.id]);
      f.auswahlDuplizieren();
      f.auswahlSetzen([x.id]);
      f.auswahlLoeschen();
      f.formen.waehlen(fx.id);
      f.formen.duplizieren();
      f.formen.waehlen(fx.id);
      f.formen.loeschen();
    };
    try {
      for (const tun of [ausschneidenUndEinfuegen, duplizierenUndLoeschen]) {
        const hier = geraet(T, tun);
        const dort = geraet(T + 7, tun);
        expect([...hier.striche, ...hier.formen].filter((d) => d.id !== vorn.id).map((d) => d.stand)).toEqual([T, T]);
        for (const ergebnis of [zusammen(basis, hier, dort), zusammen(basis, dort, hier)]) {
          expect(ergebnis.striche).toHaveLength(3);
          expect(ergebnis.formen).toHaveLength(2);
        }
      }
    } finally {
      el.remove();
    }
  });
});

// ---------- Ändern auf einem Gerät, Rückgängig, Zeichnen ----------

describe('Ändern behält die Kennung, der Befehl gibt den Stand', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Uhr des Geräts für die folgenden Schritte. */
  const uhr = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(ms);

  it('Verschieben, Färben und Stärke behalten die Kennung; Kopien sind neue Dinge mit dem Stand ihrer Entstehung', () => {
    const b = blatt([strich('s-x')]);
    const v = new Verlauf();
    uhr(T);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 10, 0)));
    uhr(T + 5);
    v.ausfuehren(b, befehlErsetzen(umfaerbenPaare(b.striche, 'farbe-rot')));
    uhr(T + 9);
    v.ausfuehren(b, befehlErsetzen(staerkePaare(b.striche, 2)));
    expect(b.striche.map((s) => [s.id, s.farbe, s.staerke, s.stand, s.punkte[0].x])).toEqual([['s-x', 'farbe-rot', 6, T + 9, 110]]);
    uhr(T + 12);
    const [kopie] = kopien(b.striche, 20, 20);
    expect(kopie.id).not.toBe('s-x');
    expect(kopie.stand).toBe(T + 12);
    const f = { ...rechteck('f-x'), stand: T + 20 };
    expect(formGeaendert(f, { farbe: 'farbe-rot' }).id).toBe('f-x');
    const [formKopie] = formKopien([f]);
    expect([formKopie.id === 'f-x', formKopie.stand]).toEqual([false, T + 12]);
    expect(formNeu(f).id).not.toBe('f-x');
    expect(formNeu(f).stand).toBeUndefined();
  });

  it('dreimal hintereinander auf einem Gerät: jeder Stand größer als der vorige, beim Abgleich gilt die letzte Änderung', () => {
    const x = strich('s-x');
    const basis = blatt([x]);
    const b = blatt([x]);
    const v = new Verlauf();
    // In derselben Millisekunde und nach einer zurückgestellten Uhr bleibt die Reihenfolge.
    uhr(T);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 0, 10)));
    v.ausfuehren(b, befehlErsetzen(umfaerbenPaare(b.striche, 'farbe-gruen')));
    uhr(T - 60_000);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 0, 10)));
    expect(b.striche[0].stand).toBe(T + 2);
    // Mit laufender Uhr: Die dritte Änderung um T + 200 ist jünger als die des anderen Geräts um T + 150.
    const c = blatt([x]);
    const w = new Verlauf();
    for (const [ms, paare] of [[T, () => verschiebenPaare(c.striche, 0, 10)], [T + 100, () => umfaerbenPaare(c.striche, 'farbe-gruen')], [T + 200, () => verschiebenPaare(c.striche, 0, 10)]] as const) {
      uhr(ms);
      w.ausfuehren(c, befehlErsetzen(paare()));
    }
    const dort = (stand: number) => blatt([gefaerbt(x, 'farbe-lila', stand)]);
    const frueher = zusammen(basis, c, dort(T + 150)).striche;
    expect(frueher.map((s) => [s.id, s.farbe, s.punkte[0].y, s.stand])).toEqual([['s-x', 'farbe-gruen', 220, T + 200]]);
    const spaeter = zusammen(basis, c, dort(T + 250)).striche;
    expect(spaeter.map((s) => [s.id, s.farbe, s.punkte[0].y])).toEqual([['s-x', 'farbe-lila', 200]]);
  });

  it('Rückgängig und Wiederholen sind Änderungen mit eigenem, jüngerem Stand', () => {
    const x = strich('s-x');
    const b = blatt([x]);
    const v = new Verlauf();
    uhr(T);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 0, 30)));
    uhr(T + 10);
    v.rueckgaengig(b);
    expect([b.striche[0].punkte[0].y, b.striche[0].stand]).toEqual([200, T + 10]);
    uhr(T + 20);
    v.wiederholen(b);
    expect([b.striche[0].punkte[0].y, b.striche[0].stand]).toEqual([230, T + 20]);
    // Formen ebenso.
    const f = rechteck('f-x');
    const mitForm = blatt([], [f]);
    uhr(T + 30);
    v.ausfuehren(mitForm, befehlFormenErsetzen([[f, formGeaendert(f, { farbe: 'farbe-rot' })]]));
    uhr(T + 40);
    v.rueckgaengig(mitForm);
    expect(mitForm.formen.map((g) => [g.id, g.farbe, g.stand])).toEqual([['f-x', 'farbe-blau', T + 40]]);
  });

  it('Wiederholen bleibt nach einem Stand von außen erhalten, wenn der Strich unverändert ist', () => {
    const basis = blattSchreiben(blatt([strich('s-x', 200)], [rechteck('f-x')]));
    const hier = gelesen(basis);
    const v = new Verlauf();
    uhr(T);
    v.ausfuehren(hier, befehlErsetzen(verschiebenPaare(hier.striche, 0, 30)));
    v.ausfuehren(hier, befehlFormenErsetzen(formenUmfaerbenPaare(hier.formen, 'farbe-rot')));
    uhr(T + 10);
    v.rueckgaengig(hier);
    v.rueckgaengig(hier);
    // Gespeichert, und ein anderes Gerät schreibt einen Strich dazu: Strich und Form kommen neu gelesen, aber
    // unverändert zurück, mit derselben Kennung wie die zurückgenommenen Änderungen.
    const gespeichert = blattSchreiben(hier);
    const dort = gelesen(gespeichert);
    dort.striche.push(strich('s-dort', 600));
    const neu = gelesen(handschriftZusammenfuehren(gespeichert, gespeichert, blattSchreiben(dort)));
    v.anpassen(neu);
    expect([v.kannRueckgaengig, v.kannWiederholen]).toEqual([false, true]);
    uhr(T + 20);
    expect(v.wiederholen(neu) && v.wiederholen(neu)).toBe(true);
    expect(neu.striche.map((s) => [s.id, s.punkte[0].y, s.stand])).toEqual([['s-x', 230, T + 20], ['s-dort', 600, undefined]]);
    expect(neu.formen.map((g) => [g.id, g.farbe, g.stand])).toEqual([['f-x', 'farbe-rot', T + 20]]);
    expect([v.kannRueckgaengig, v.kannWiederholen]).toEqual([true, false]);
  });

  it('Rückgängig nach dem Abgleich: Hat die Änderung des anderen Geräts gewonnen, nimmt Rückgängig sie nicht zurück', () => {
    const vorn = strich('s-vorn', 100);
    const x = strich('s-x', 200);
    const basis = blattSchreiben(blatt([vorn, x]));
    const hier = gelesen(basis);
    const v = new Verlauf();
    uhr(T + 10);
    v.ausfuehren(hier, befehlErsetzen(verschiebenPaare([hier.striche[1]], 0, 50)));
    const dort = blattSchreiben(blatt([vorn, gefaerbt(x, 'farbe-rot', T + 20)]));
    const neu = gelesen(handschriftZusammenfuehren(basis, blattSchreiben(hier), dort));
    expect(neu.striche[1].farbe).toBe('farbe-rot');
    v.anpassen(neu);
    expect(v.kannRueckgaengig).toBe(false);
    expect(v.rueckgaengig(neu)).toBe(false);
    expect(neu.striche.map((s) => [s.id, s.farbe, s.punkte[0].y])).toEqual([['s-vorn', 'text', 100], ['s-x', 'farbe-rot', 200]]);
  });

  it('Rückgängig nach dem Abgleich: Hat die eigene Änderung gewonnen, stellt Rückgängig zurück, und das zählt als jüngste Änderung', () => {
    const x = strich('s-x', 200);
    const basis = blattSchreiben(blatt([x]));
    const hier = gelesen(basis);
    const v = new Verlauf();
    uhr(T + 20);
    v.ausfuehren(hier, befehlErsetzen(verschiebenPaare([hier.striche[0]], 0, 50)));
    const gemeinsam = handschriftZusammenfuehren(basis, blattSchreiben(hier), blattSchreiben(blatt([gefaerbt(x, 'farbe-rot', T + 10)]))) ?? '';
    const neu = gelesen(gemeinsam);
    expect(neu.striche.map((s) => [s.farbe, s.punkte[0].y])).toEqual([['text', 250]]);
    v.anpassen(neu);
    uhr(T + 40);
    expect(v.rueckgaengig(neu)).toBe(true);
    expect(neu.striche.map((s) => [s.farbe, s.punkte[0].y, s.stand])).toEqual([['text', 200, T + 40]]);
    // Das andere Gerät ändert inzwischen den verschobenen Strich: Was früher geschah, verliert gegen das Rückgängig.
    const verschobenDort = gelesen(gemeinsam).striche[0];
    const dortFrueher = blattSchreiben(blatt([{ ...verschobenDort, staerke: 6, stand: T + 30 }]));
    expect(gelesen(handschriftZusammenfuehren(gemeinsam, blattSchreiben(neu), dortFrueher)).striche.map((s) => [s.staerke, s.punkte[0].y])).toEqual([[3.5, 200]]);
    const dortSpaeter = blattSchreiben(blatt([{ ...verschobenDort, staerke: 6, stand: T + 50 }]));
    expect(gelesen(handschriftZusammenfuehren(gemeinsam, blattSchreiben(neu), dortSpaeter)).striche.map((s) => [s.staerke, s.punkte[0].y])).toEqual([[6, 250]]);
  });

  it('Rückgängig nach dem Abgleich: Einen eigenen neuen Strich, den das andere Gerät danach geändert hat, lässt Rückgängig stehen', () => {
    const vorn = strich('s-vorn', 100);
    const basis = blattSchreiben(blatt([vorn]));
    const hier = gelesen(basis);
    const v = new Verlauf();
    uhr(T);
    const neu = strich('s-neu', 300);
    const f = rechteck('f-neu', 500);
    v.ausfuehren(hier, befehlHinzu([neu]));
    v.ausfuehren(hier, befehlFormenHinzu([f]));
    const gemeinsam = blattSchreiben(hier);
    // Das andere Gerät verschiebt den neuen Strich und färbt die neue Form.
    const dort = gelesen(gemeinsam);
    dort.striche = dort.striche.map((s) => (s.id === 's-neu' ? verschoben(s, 0, 50, T + 10) : s));
    dort.formen = dort.formen.map((g) => ({ ...g, farbe: 'farbe-rot', stand: T + 10 }));
    const zurueck = gelesen(handschriftZusammenfuehren(gemeinsam, gemeinsam, blattSchreiben(dort)));
    v.anpassen(zurueck);
    expect(v.kannRueckgaengig).toBe(false);
    v.rueckgaengig(zurueck);
    v.rueckgaengig(zurueck);
    expect(zurueck.striche.map((s) => [s.id, s.punkte[0].y])).toEqual([['s-vorn', 100], ['s-neu', 350]]);
    expect(zurueck.formen.map((g) => [g.id, g.farbe])).toEqual([['f-neu', 'farbe-rot']]);
    // Ohne Änderung des anderen Geräts nimmt Rückgängig den eigenen Strich weiter zurück, auch nach einer eigenen
    // Änderung, die zuerst zurückgenommen wird.
    const eigen = gelesen(basis);
    const w = new Verlauf();
    w.ausfuehren(eigen, befehlHinzu([neu]));
    uhr(T + 20);
    w.ausfuehren(eigen, befehlErsetzen(verschiebenPaare(eigen.striche.filter((s) => s.id === 's-neu'), 0, 30)));
    const wieder = gelesen(blattSchreiben(eigen));
    w.anpassen(wieder);
    expect(w.rueckgaengig(wieder) && w.rueckgaengig(wieder)).toBe(true);
    expect(wieder.striche.map((s) => s.id)).toEqual(['s-vorn']);
  });

  it('eingelesene Striche (InkML, Pinsel in mm): Rückgängig erkennt Einlesen und Verschieben nach dem Neulesen wieder', () => {
    const inkml = `<?xml version="1.0"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <definitions><context xml:id="c"><inkSource><traceFormat>
    <channel name="X" type="decimal" units="mm"/><channel name="Y" type="decimal" units="mm"/>
  </traceFormat></inkSource></context><brush xml:id="b"><brushProperty name="width" value="0.5" units="mm"/></brush></definitions>
  <trace contextRef="#c" brushRef="#b">10 10, 20 12, 30 15</trace>
</ink>`;
    const r = inkmlLesen(inkml, { breite: 800, obenAb: 0, jetzt: T });
    if (!r.ok) throw new Error('InkML unlesbar');
    const b = blatt([strich('s-vorn', 100)]);
    const v = new Verlauf();
    uhr(T);
    v.ausfuehren(b, befehlHinzu(r.striche));
    uhr(T + 10);
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche.filter((s) => s.id === r.striche[0].id), 0, 40)));
    // Ein Stand von außen (etwa ein neuer Strich eines anderen Geräts): Das Blatt wird aus der Datei neu gelesen.
    const neu = gelesen(blattSchreiben({ ...b, striche: [...b.striche, strich('s-dort', 600)] }));
    v.anpassen(neu);
    expect(v.rueckgaengig(neu)).toBe(true);
    expect(neu.striche.find((s) => s.id === r.striche[0].id)?.punkte[0].y).toBe(r.striche[0].punkte[0].y);
    expect(v.rueckgaengig(neu)).toBe(true);
    expect(neu.striche.map((s) => s.id)).toEqual(['s-vorn', 's-dort']);
  });
});

describe('Zeichnen eines geänderten Strichs mit derselben Kennung', () => {
  it('die SVG-Tinte zeichnet ihn neu', () => {
    const ns = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(ns, 'g');
    const tinte = new SvgTinte(g, document.createElementNS(ns, 'path'));
    const x = strich('s-x');
    tinte.setzen([x], []);
    const vorher = g.querySelector('path:not(.sf-marker path)')?.getAttribute('d');
    tinte.setzen([verschoben(x, 0, 100, T)], []);
    const pfade = [...g.children].filter((e) => e.localName === 'path');
    expect(pfade).toHaveLength(1);
    expect(pfade[0].getAttribute('d')).not.toBe(vorher);
    tinte.zerstoeren();
  });

  it('der Maler merkt sich den Umriss je Kennung nur für dieselben Daten', () => {
    class Pfad {
      constructor(readonly d = '') {}
    }
    vi.stubGlobal('Path2D', Pfad);
    try {
      const maler = new Maler(() => ({ getContext: () => null }) as unknown as HTMLCanvasElement);
      const gemalt: string[] = [];
      const ctx = { globalAlpha: 1, fillStyle: '', fill: (p: Pfad) => gemalt.push(p.d) };
      const x = strich('s-x');
      const neu = verschoben(x, 0, 100, T);
      const alt = strichDaten(x);
      maler.malen(ctx as unknown as CanvasRenderingContext2D, [alt], 1);
      maler.malen(ctx as unknown as CanvasRenderingContext2D, [alt], 1);
      maler.malen(ctx as unknown as CanvasRenderingContext2D, [strichDaten(neu)], 1);
      expect(gemalt[0]).toBe(gemalt[1]);
      expect(gemalt[2]).not.toBe(gemalt[0]);
      expect(gemalt[2]).toBe(strichDaten(neu).d);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('die Kacheln zeigen im Vordergrund nur den neuen Stand, nicht noch den alten daneben', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      const t = new KachelTinte(document.createElement('div'), document.createElement('canvas'), () => {});
      // Was im Vordergrund liegt, bis die Kacheln es zeigen.
      const vordergrund = () => (t as unknown as { frischListe: { daten: { d: string } }[] }).frischListe.map((f) => f.daten.d);
      const x = strich('s-x');
      const neu = verschoben(x, 0, 100, T);
      t.setzen([x], []);
      t.frisch([x]);
      t.setzen([neu], []);
      expect(vordergrund()).toEqual([]);
      t.frisch([neu]);
      expect(vordergrund()).toEqual([strichDaten(neu).d]);
      t.zerstoeren();
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});
