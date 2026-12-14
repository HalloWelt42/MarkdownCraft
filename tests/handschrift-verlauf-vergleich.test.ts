/**
 *, Vergleich mit der alten Fassung: `Verlauf.anpassen` prüft einen Stand von außen am Bestand je Kennung statt
 * am ganzen Blatt. Ergibt das dasselbe wie das alte Zurückrechnen (`handschrift-verlauf-vorher.ts`)?
 *
 * Maßstab ist das alte Zurückrechnen mit den Regeln von (klar-91 2e9c690): Ändern behält die Kennung und gibt
 * einen Stand, Rückgängig nimmt nur zurück, was noch so dasteht. Die Fassung von main 6a79c84 taugt dafür nicht mehr,
 * weil die Regeln selbst ändert: Dort bekam ein geänderter Strich eine neue Kennung, und beim Zusammenführen
 * rückte er ans Ende oder kam trotz Radieren wieder. So vergleicht der Test genau den Schritt von, das
 * Zurückrechnen am Bestand statt am Blatt.
 *
 * Zwei Welten laufen nebeneinander, die alte und die neue Fassung, mit denselben Strichen, Formen und Befehlen:
 * Zeichnen, Formen, Einlesen (InkML), Einfügen, Radieren (auch Striche, die schon weg sind), Lasso verschieben, Färben,
 * Stärke, Griffe und Menü der Formen, Papier, auf endlosen Blättern und festen Seiten eines Hefts, dazu Rückgängig,
 * Wiederholen und Stände von außen (neu gelesen, fremde Striche, fremd radiert, fremd geändert, fremdes Papier, älterer
 * Stand, zusammengeführt). Nach jedem Schritt stehen beide Blätter Zeichen für Zeichen gleich in der Datei, samt
 * `kt:stand`, und Rückgängig und Wiederholen gehen in beiden gleich. Der Zufall hat eine feste Saat, die Uhr steht je
 * Schritt auf einer festen Zeit: Jeder Lauf prüft dieselben Abläufe, und beide Welten geben denselben Stand.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { farbenFuer, formenStaerkePaare, formenUmfaerbenPaare, formenVerschiebenPaare, formKopien, kopien, staerkePaare, umfaerbenPaare, verschiebenPaare } from '../src/handschrift/auswahl';
import { stiftVon } from '../src/handschrift/stifte';
import { ziehen, type GriffArt } from '../src/handschrift/formen/bearbeiten';
import { FORMARTEN, formAus, formGeaendert, istOffen, type Form, type FormUmriss } from '../src/handschrift/formen/modell';
import { inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { seiteNeu } from '../src/handschrift/heft';
import { neuesBlatt, STRICHARTEN, strichGestuft, type Blatt, type Papier, type Punkt, type Strich } from '../src/handschrift/modell';
import { mitNeuemStand } from '../src/handschrift/stand';
import * as neu from '../src/handschrift/verlauf';
import { VORGABEN } from '../src/handschrift/vorgaben';

/** Die vier Papierarten älterer Dateien. */
const PAPIERARTEN = ['blanko', 'liniert', 'kariert', 'punktiert'] as const;
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import * as alt from './handschrift-verlauf-vorher';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const SAAT = 0x4b4c_5a90;
const LAEUFE = 120;
const SCHRITTE = 70;
/** Uhr im ersten Schritt; jeder weitere Schritt eine Sekunde später (der Stand einer Änderung ist ihre Zeit). */
const UHR = 1_764_900_000_000;

/** Gleichverteilte Zufallszahlen aus einer festen Saat (mulberry32). */
function zufallAus(saat: number): () => number {
  let a = saat >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Befehl = alt.Befehl | neu.Befehl;

/** Die Befehle einer Fassung (beide Module haben dieselben Namen). */
interface Fassung {
  Verlauf: new () => { ausfuehren(b: Blatt, x: never): void; rueckgaengig(b: Blatt): boolean; wiederholen(b: Blatt): boolean; anpassen(b: Blatt): void; kannRueckgaengig: boolean; kannWiederholen: boolean };
  befehlHinzu(s: readonly Strich[]): Befehl;
  befehlEntfernen(ids: Iterable<string>): Befehl;
  befehlErsetzen(p: ReadonlyArray<readonly [Strich, Strich]>): Befehl;
  befehlFormenHinzu(f: readonly Form[]): Befehl;
  befehlFormenEntfernen(ids: Iterable<string>): Befehl;
  befehlFormenErsetzen(p: ReadonlyArray<readonly [Form, Form]>): Befehl;
  befehlBuendel(b: readonly never[]): Befehl;
  befehlPapier(p: Papier): Befehl;
}

const FASSUNGEN = { alt: alt as unknown as Fassung, neu: neu as unknown as Fassung };

interface Welt {
  name: 'alt' | 'neu';
  fassung: Fassung;
  blatt: Blatt;
  verlauf: InstanceType<Fassung['Verlauf']>;
}

function gelesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(`unlesbar: ${r.grund}`);
  return r.blatt;
}

/** Ein Ablauf mit seinem Zufall: baut Striche, Formen und Befehle für beide Welten aus denselben Daten. */
class Ablauf {
  private readonly zufall: () => number;
  private zaehler = 0;
  /** Frühere Stände als Text (für "älterer Stand" und als Basis einer Zusammenführung). */
  private readonly staende: string[] = [];
  readonly welten: Welt[];
  readonly protokoll: string[] = [];

  constructor(saat: number) {
    this.zufall = zufallAus(saat);
    const start = this.zufall() < 0.3 ? seiteNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'liniert', zeilenhoehe: 72 }) }) : neuesBlatt(papierAusDatei({ art: this.wahl(PAPIERARTEN) }));
    start.striche = Array.from({ length: this.ganz(0, 12) }, () => this.strich(start));
    start.formen = Array.from({ length: this.ganz(0, 3) }, () => this.form(start));
    const text = blattSchreiben(start);
    this.staende.push(text);
    this.welten = (['alt', 'neu'] as const).map((name) => {
      const fassung = FASSUNGEN[name];
      return { name, fassung, blatt: gelesen(text), verlauf: new fassung.Verlauf() };
    });
  }

  private zahl(von: number, bis: number): number {
    return von + this.zufall() * (bis - von);
  }

  private ganz(von: number, bis: number): number {
    return Math.floor(this.zahl(von, bis + 1));
  }

  private wahl<T>(liste: readonly T[]): T {
    return liste[Math.floor(this.zufall() * liste.length)];
  }

  /** Zufällige Teilmenge (mindestens eins, sofern es etwas gibt). */
  private teil<T>(liste: readonly T[], anteil = 0.4): T[] {
    const t = liste.filter(() => this.zufall() < anteil);
    return t.length || !liste.length ? t : [this.wahl(liste)];
  }

  private strich(b: Blatt): Strich {
    const werkzeug = this.wahl(STRICHARTEN);
    const x0 = this.zahl(-20, b.breite + 120);
    const y0 = this.zahl(0, b.hoehe + 160);
    let t = 0;
    const punkte: Punkt[] = Array.from({ length: this.ganz(2, 9) }, (_, i) => ({
      x: x0 + i * this.zahl(0.3, 7.7), y: y0 + this.zahl(-6.3, 6.3), t: (t += this.zahl(0.4, 9.9)),
      druck: this.zahl(0, 1), azimut: this.zahl(-3.2, 3.2), hoehe: this.zahl(0.2, 1.6),
    }));
    return strichGestuft({
      id: `s-${++this.zaehler}`, werkzeug, farbe: this.wahl(farbenFuer(werkzeug)).id, staerke: this.wahl(stiftVon(werkzeug).breiten),
      beginn: 1_764_700_000_000 + this.zahl(0, 1e6), ohneDruck: this.zufall() < 0.2, punkte,
    });
  }

  private form(b: Blatt): Form {
    const art = this.wahl(FORMARTEN);
    const umriss: FormUmriss = art === 'linie' || art === 'pfeil'
      ? { art, a: { x: this.zahl(0, b.breite), y: this.zahl(0, b.hoehe) }, b: { x: this.zahl(0, b.breite + 80), y: this.zahl(0, b.hoehe + 120) } }
      : { art, kasten: { cx: this.zahl(0, b.breite), cy: this.zahl(0, b.hoehe + 100), breite: this.zahl(4, 300), hoehe: this.zahl(4, 200), drehung: this.zahl(-400, 400) }, fuellung: this.zufall() < 0.3 };
    return formAus(umriss, { farbe: this.wahl(farbenFuer('fueller')).id, staerke: this.wahl(VORGABEN.stift.staerken).wert, fuellung: this.zufall() < 0.3, beginn: 1_764_700_000_000 + this.zahl(0, 1e6) });
  }

  /** Striche einer InkML-Datei mit Pinselbreite in mm (krumme Stärke). */
  private eingelesen(b: Blatt): Strich[] {
    const spuren = Array.from({ length: this.ganz(1, 3) }, () =>
      `<trace contextRef="#c" brushRef="#b">${Array.from({ length: this.ganz(2, 6) }, () => `${this.zahl(0, 150).toFixed(3)} ${this.zahl(0, 90).toFixed(3)}`).join(', ')}</trace>`);
    const inkml = `<ink xmlns="http://www.w3.org/2003/InkML"><definitions><context xml:id="c"><inkSource><traceFormat>
<channel name="X" type="decimal" units="mm"/><channel name="Y" type="decimal" units="mm"/></traceFormat></inkSource></context>
<brush xml:id="b"><brushProperty name="width" value="${this.zahl(0.1, 2).toFixed(3)}" units="mm"/></brush></definitions>${spuren.join('')}</ink>`;
    const r = inkmlLesen(inkml, { breite: b.breite, obenAb: this.zahl(0, b.hoehe), jetzt: 1_764_700_000_000 });
    if (!r.ok) throw new Error('InkML unlesbar');
    return r.striche;
  }

  private get a(): Blatt {
    return this.welten[0].blatt;
  }

  /** Derselbe Befehl in jeder Welt: `bauen` bekommt die Fassung und die Dinge dieser Welt je Kennung. */
  private ausfuehren(name: string, bauen: (f: Fassung, strich: (id: string) => Strich, form: (id: string) => Form) => Befehl | null): void {
    for (const w of this.welten) {
      const striche = new Map(w.blatt.striche.map((s) => [s.id, s]));
      const formen = new Map(w.blatt.formen.map((f) => [f.id, f]));
      const befehl = bauen(w.fassung, (id) => striche.get(id) as Strich, (id) => formen.get(id) as Form);
      if (!befehl) return;
      w.verlauf.ausfuehren(w.blatt, befehl as never);
    }
    this.protokoll.push(name);
  }

  /** Striche und Formen in einem Schritt, wie die Schreibfläche sie bündelt. */
  private zwei(f: Fassung, striche: Befehl | null, formen: Befehl | null): Befehl | null {
    if (striche && formen) return f.befehlBuendel([striche, formen] as never[]);
    return striche ?? formen;
  }

  /** Ein zufälliger Schritt in beiden Welten. */
  schritt(): void {
    const a = this.a;
    const r = this.zufall();
    const gewaehlt = this.teil(a.striche).map((s) => s.id);
    const formenGewaehlt = this.teil(a.formen).map((f) => f.id);
    if (r < 0.2) {
      const s = this.strich(a);
      this.ausfuehren('zeichnen', (f) => f.befehlHinzu([s]));
    } else if (r < 0.26) {
      const form = this.form(a);
      this.ausfuehren('form', (f) => f.befehlFormenHinzu([form]));
    } else if (r < 0.28) {
      const striche = this.eingelesen(a);
      this.ausfuehren('einlesen', (f) => f.befehlHinzu(striche));
    } else if (r < 0.32) {
      const dx = this.zahl(-40, 60);
      const dy = this.zahl(-40, 90);
      const s = kopien(a.striche.filter((x) => gewaehlt.includes(x.id)), dx, dy);
      const fo = formKopien(a.formen.filter((x) => formenGewaehlt.includes(x.id)), dx, dy);
      this.ausfuehren('einfügen', (f) => this.zwei(f, s.length ? f.befehlHinzu(s) : null, fo.length ? f.befehlFormenHinzu(fo) : null));
    } else if (r < 0.4) {
      // Radieren, teils auch Striche, die es nicht mehr gibt (ein anderes Gerät hat sie schon radiert).
      const weg = [...gewaehlt, ...(this.zufall() < 0.3 ? [`s-${this.ganz(1, this.zaehler)}`] : [])];
      const formenWeg = this.zufall() < 0.4 ? formenGewaehlt : [];
      this.ausfuehren('radieren', (f) => this.zwei(f, weg.length ? f.befehlEntfernen(weg) : null, formenWeg.length ? f.befehlFormenEntfernen(formenWeg) : null));
    } else if (r < 0.48) {
      const dx = this.zahl(-30, 50);
      const dy = this.zahl(-30, 80);
      const paare = verschiebenPaare(a.striche.filter((x) => gewaehlt.includes(x.id)), dx, dy);
      const formPaare = formenVerschiebenPaare(a.formen.filter((x) => formenGewaehlt.includes(x.id)), dx, dy);
      this.ausfuehren('lasso', (f, strich, form) => this.zwei(f,
        paare.length ? f.befehlErsetzen(paare.map(([x, n]) => [strich(x.id), n])) : null,
        formPaare.length ? f.befehlFormenErsetzen(formPaare.map(([x, n]) => [form(x.id), n])) : null));
    } else if (r < 0.52) {
      const farbe = this.wahl([...farbenFuer('fueller'), ...farbenFuer('marker')]).id;
      const paare = umfaerbenPaare(a.striche.filter((x) => gewaehlt.includes(x.id)), farbe);
      const formPaare = formenUmfaerbenPaare(a.formen.filter((x) => formenGewaehlt.includes(x.id)), farbe);
      if (!paare.length && !formPaare.length) return;
      this.ausfuehren('färben', (f, strich, form) => this.zwei(f,
        paare.length ? f.befehlErsetzen(paare.map(([x, n]) => [strich(x.id), n])) : null,
        formPaare.length ? f.befehlFormenErsetzen(formPaare.map(([x, n]) => [form(x.id), n])) : null));
    } else if (r < 0.56) {
      const stufe = this.ganz(0, 2);
      const paare = staerkePaare(a.striche.filter((x) => gewaehlt.includes(x.id)), stufe);
      const formPaare = formenStaerkePaare(a.formen.filter((x) => formenGewaehlt.includes(x.id)), stufe);
      if (!paare.length && !formPaare.length) return;
      this.ausfuehren('stärke', (f, strich, form) => this.zwei(f,
        paare.length ? f.befehlErsetzen(paare.map(([x, n]) => [strich(x.id), n])) : null,
        formPaare.length ? f.befehlFormenErsetzen(formPaare.map(([x, n]) => [form(x.id), n])) : null));
    } else if (r < 0.6) {
      if (!a.formen.length) return;
      const basis = this.wahl(a.formen);
      const griffe: GriffArt[] = istOffen(basis) ? ['a', 'b', 'schieben'] : ['ecke0', 'ecke1', 'ecke2', 'ecke3', 'drehen', 'schieben'];
      const start = { x: this.zahl(0, a.breite), y: this.zahl(0, a.hoehe) };
      const geaendert = this.zufall() < 0.7
        ? formGeaendert(ziehen(basis, this.wahl(griffe), start, { x: start.x + this.zahl(-80, 80), y: start.y + this.zahl(-80, 80) }))
        : formGeaendert(basis, { farbe: this.wahl(farbenFuer('fueller')).id, staerke: this.wahl(VORGABEN.stift.staerken).wert, ...(istOffen(basis) ? {} : { fuellung: this.zufall() < 0.5 }) });
      this.ausfuehren('griff', (f, _, form) => f.befehlFormenErsetzen([[form(basis.id), geaendert]]));
    } else if (r < 0.63) {
      const papier: Papier = papierAusDatei({ art: this.wahl(PAPIERARTEN), zeilenhoehe: this.wahl([48, 72, 96]) });
      this.ausfuehren('papier', (f) => f.befehlPapier(papier));
    } else if (r < 0.76) {
      for (const w of this.welten) w.verlauf.rueckgaengig(w.blatt);
      this.protokoll.push('rückgängig');
    } else if (r < 0.86) {
      for (const w of this.welten) w.verlauf.wiederholen(w.blatt);
      this.protokoll.push('wiederholen');
    } else {
      this.vonAussen();
    }
    if (this.zufall() < 0.15) this.staende.push(blattSchreiben(this.a));
  }

  /** Ein Stand von außen, in beiden Welten aus derselben Datei neu gelesen. */
  private vonAussen(): void {
    const jetzt = blattSchreiben(this.a);
    const x = gelesen(jetzt);
    const r = this.zufall();
    let art: string;
    let text: string;
    if (r < 0.17) {
      art = 'neu gelesen';
      text = jetzt;
    } else if (r < 0.34) {
      art = 'fremde Striche';
      const fremd = Array.from({ length: this.ganz(1, 3) }, () => this.strich(x));
      x.striche.splice(this.ganz(0, x.striche.length), 0, ...fremd);
      text = blattSchreiben(x);
    } else if (r < 0.47) {
      art = 'fremd radiert';
      const weg = new Set([...this.teil(x.striche, 0.3).map((s) => s.id), ...this.teil(x.formen, 0.3).map((f) => f.id)]);
      x.striche = x.striche.filter((s) => !weg.has(s.id));
      x.formen = x.formen.filter((f) => !weg.has(f.id));
      text = blattSchreiben(x);
    } else if (r < 0.57) {
      // Ein anderes Gerät verschiebt Striche und Formen: dieselbe Kennung, ein jüngerer Stand.
      art = 'fremd geändert';
      const dx = this.zahl(-30, 50);
      const dy = this.zahl(-30, 80);
      const striche = new Map(verschiebenPaare(this.teil(x.striche, 0.3), dx, dy).map(([s, n]) => [s.id, mitNeuemStand(n, s)]));
      const formen = new Map(formenVerschiebenPaare(this.teil(x.formen, 0.3), dx, dy).map(([f, n]) => [f.id, mitNeuemStand(n, f)]));
      x.striche = x.striche.map((s) => striche.get(s.id) ?? s);
      x.formen = x.formen.map((f) => formen.get(f.id) ?? f);
      text = blattSchreiben(x);
    } else if (r < 0.65) {
      art = 'fremdes Papier';
      x.papier = papierAusDatei({ art: this.wahl(PAPIERARTEN), zeilenhoehe: this.wahl([48, 72, 96]) });
      text = blattSchreiben(x);
    } else if (r < 0.8) {
      art = 'älterer Stand';
      text = this.wahl(this.staende);
    } else {
      // Zusammengeführt: Ein anderes Gerät hat auf einem älteren Stand weitergeschrieben und radiert.
      art = 'zusammengeführt';
      const basis = this.wahl(this.staende);
      const dort = gelesen(basis);
      dort.striche = [...this.teil(dort.striche, 0.8), this.strich(dort)];
      const zusammen = handschriftZusammenfuehren(basis, jetzt, blattSchreiben(dort));
      if (zusammen === null) return;
      text = zusammen;
    }
    for (const w of this.welten) {
      w.blatt = gelesen(text);
      w.verlauf.anpassen(w.blatt);
    }
    this.protokoll.push(`von außen (${art})`);
  }

  /** Beide Welten gleich: dieselbe Datei, dasselbe Rückgängig und Wiederholen. */
  gleich(): { alt: unknown; neu: unknown } {
    const [x, y] = this.welten.map((w) => ({ datei: blattSchreiben(w.blatt), zurueck: w.verlauf.kannRueckgaengig, vor: w.verlauf.kannWiederholen }));
    return { alt: x, neu: y };
  }

  /** Alles zurücknehmen, dann alles wiederholen, in beiden Welten Schritt für Schritt. */
  *ganzZurueckUndVor(): Generator<string> {
    while (this.welten[0].verlauf.kannRueckgaengig || this.welten[1].verlauf.kannRueckgaengig) {
      for (const w of this.welten) w.verlauf.rueckgaengig(w.blatt);
      yield 'rückgängig (am Ende)';
    }
    while (this.welten[0].verlauf.kannWiederholen || this.welten[1].verlauf.kannWiederholen) {
      for (const w of this.welten) w.verlauf.wiederholen(w.blatt);
      yield 'wiederholen (am Ende)';
    }
  }
}

describe('Verlauf: Bestand je Kennung gegen das alte Zurückrechnen am Blatt', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it(`${LAEUFE} zufällige Abläufe mit je ${SCHRITTE} Schritten ergeben in beiden Fassungen dasselbe`, () => {
    const uhr = vi.spyOn(Date, 'now');
    let takt = 0;
    const zaehlung = new Map<string, number>();
    for (let lauf = 0; lauf < LAEUFE; lauf++) {
      // Die nachgestellte Uhr merkt sich jeden Aufruf; über alle Läufe wären das Millionen Einträge im Speicher.
      uhr.mockClear();
      const ablauf = new Ablauf(SAAT + lauf);
      const pruefen = (schritt: string): void => {
        zaehlung.set(schritt, (zaehlung.get(schritt) ?? 0) + 1);
        const { alt: x, neu: y } = ablauf.gleich();
        if (JSON.stringify(x) !== JSON.stringify(y)) {
          expect.soft(y, `Lauf ${lauf} (Saat ${SAAT + lauf}), nach: ${ablauf.protokoll.join(', ')}`).toEqual(x);
          throw new Error(`Lauf ${lauf}: die Fassungen gehen nach "${schritt}" auseinander`);
        }
      };
      for (let i = 0; i < SCHRITTE; i++) {
        uhr.mockReturnValue(UHR + 1000 * takt++);
        const vorher = ablauf.protokoll.length;
        ablauf.schritt();
        if (ablauf.protokoll.length > vorher) pruefen(ablauf.protokoll.at(-1) as string);
      }
      uhr.mockReturnValue(UHR + 1000 * takt++);
      for (const schritt of ablauf.ganzZurueckUndVor()) {
        pruefen(schritt);
        uhr.mockReturnValue(UHR + 1000 * takt++);
      }
    }
    // Jede Art von Schritt kam oft vor (sonst prüfte der Vergleich sie nicht wirklich).
    for (const art of ['zeichnen', 'form', 'einlesen', 'einfügen', 'radieren', 'lasso', 'färben', 'stärke', 'griff', 'papier', 'rückgängig', 'wiederholen']) {
      expect(zaehlung.get(art) ?? 0, art).toBeGreaterThan(50);
    }
    for (const art of ['neu gelesen', 'fremde Striche', 'fremd radiert', 'fremd geändert', 'fremdes Papier', 'älterer Stand', 'zusammengeführt']) {
      expect(zaehlung.get(`von außen (${art})`) ?? 0, art).toBeGreaterThan(50);
    }
  }, 120_000);
});
