/**
 * Rückgängig in Handschrift-Notizen bleibt erhalten, wenn ein anderer Stand von außen kommt (Sync,
 * Zusammenführung, "Nicht speichern"). Der Verlauf wirkt über die Kennungen der Striche und Formen: eigene Schritte
 * bleiben zurücknehmbar, fremde Striche, Formen und Papier bleiben unberührt, Schritte ohne Wirkung entfallen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formenStaerkePaare, formenUmfaerbenPaare, formenVerschiebenPaare, staerkePaare, umfaerbenPaare, verschiebenPaare } from '../src/handschrift/auswahl';
import { formRahmen } from '../src/handschrift/formen/geometrie';
import { formAus, type Form } from '../src/handschrift/formen/modell';
import { inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import {
  befehlBuendel, befehlEntfernen, befehlErsetzen, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, befehlHinzu, befehlPapier, Verlauf,
} from '../src/handschrift/verlauf';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const strich = (id: string, y: number, x = 10): Strich => ({
  id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
  punkte: [{ x, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: x + 50, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }],
});

const rechteck = (cx: number): Form =>
  formAus({ art: 'rechteck', kasten: { cx, cy: 200, breite: 80, hoehe: 40, drehung: 0 }, fuellung: false }, { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: 1 });

const ids = (b: Blatt): string[] => b.striche.map((s) => s.id);

/** Ein Stand von außen: eine Kopie mit eigenen Listen (wie frisch aus der Datei gelesen). */
function vonAussen(b: Blatt, aendern: (x: Blatt) => void): Blatt {
  const x: Blatt = { ...b, striche: [...b.striche], formen: [...b.formen], papier: { ...b.papier } };
  aendern(x);
  return x;
}

describe('Verlauf über Kennungen', () => {
  it('nach einer Zusammenführung nimmt Rückgängig nur den eigenen Strich zurück, der fremde bleibt', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('eigen', 100)]));
    const neu = vonAussen(b, (x) => x.striche.push(strich('fremd', 200)));
    v.anpassen(neu);
    expect(v.kannRueckgaengig).toBe(true);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['fremd']);
    v.wiederholen(neu);
    expect(ids(neu)).toEqual(['fremd', 'eigen']);
  });

  it('ein radierter Strich kommt hinter seinen Vorgänger zurück, auch wenn davor inzwischen Striche dazukamen', () => {
    const b = { ...neuesBlatt(), striche: [strich('a', 100), strich('b', 150), strich('c', 200)] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlEntfernen(['b']));
    const neu = vonAussen(b, (x) => x.striche.unshift(strich('vorn', 50)));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['vorn', 'a', 'b', 'c']);
  });

  it('"Nicht speichern": ungespeicherte Schritte entfallen, gespeicherte bleiben zurücknehmbar', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('gespeichert', 100)]));
    const gespeichert = blattSchreiben(b);
    v.speichermarkeSetzen();
    v.ausfuehren(b, befehlHinzu([strich('neu1', 150)]));
    v.ausfuehren(b, befehlEntfernen(['gespeichert']));
    const r = blattLesen(gespeichert);
    if (!r.ok) throw new Error('unlesbar');
    v.zurSpeichermarke(r.blatt);
    expect(v.kannRueckgaengig).toBe(true);
    v.rueckgaengig(r.blatt);
    expect(ids(r.blatt)).toEqual([]);
    expect(v.kannRueckgaengig).toBe(false);
  });

  it('radiert ein anderes Gerät den eigenen Strich, entfällt dieser Schritt; frühere bleiben', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('eins', 100)]));
    v.ausfuehren(b, befehlHinzu([strich('zwei', 150)]));
    const neu = vonAussen(b, (x) => (x.striche = x.striche.filter((s) => s.id !== 'zwei')));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual([]);
    expect(v.kannRueckgaengig).toBe(false);
  });

  it('Ketten bleiben: Hinzufügen und danach Verschieben desselben Strichs gelten beide', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    const s = strich('s', 100);
    v.ausfuehren(b, befehlHinzu([s]));
    const verschoben = { ...strich('s2', 300), punkte: s.punkte.map((p) => ({ ...p, y: p.y + 200 })) };
    v.ausfuehren(b, befehlErsetzen([[s, verschoben]]));
    const neu = vonAussen(b, (x) => x.striche.push(strich('fremd', 500)));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['s', 'fremd']);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['fremd']);
  });

  it('Formen über Kennungen wie Striche; eine fremde Form bleibt', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    const f = rechteck(300);
    v.ausfuehren(b, befehlFormenHinzu([f]));
    const g = { ...rechteck(500), id: 'f-neu' };
    v.ausfuehren(b, befehlFormenErsetzen([[f, g]]));
    v.ausfuehren(b, befehlFormenEntfernen(['f-neu']));
    const fremd = rechteck(100);
    const neu = vonAussen(b, (x) => x.formen.push(fremd));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    // Ohne Vorgänger von damals kommt die radierte Form an den Anfang.
    expect(neu.formen.map((x) => x.id)).toEqual(['f-neu', fremd.id]);
    v.rueckgaengig(neu);
    expect(neu.formen.map((x) => x.id)).toEqual([f.id, fremd.id]);
    v.rueckgaengig(neu);
    expect(neu.formen.map((x) => x.id)).toEqual([fremd.id]);
  });

  it('ein Radierzug über Striche und Formen bleibt ein Schritt', () => {
    const f = rechteck(300);
    const b = { ...neuesBlatt(), striche: [strich('a', 100)], formen: [f] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlBuendel([befehlEntfernen(['a']), befehlFormenEntfernen([f.id])]));
    const neu = vonAussen(b, (x) => x.striche.push(strich('fremd', 400)));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['a', 'fremd']);
    expect(neu.formen.map((x) => x.id)).toEqual([f.id]);
  });

  it('hat ein anderes Gerät das Papier geändert, nimmt Rückgängig es ihm nicht weg', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('a', 100)]));
    v.ausfuehren(b, befehlPapier(papierAusDatei({ art: 'kariert', zeilenhoehe: 72 })));
    const neu = vonAussen(b, (x) => (x.papier = papierAusDatei({ art: 'punktiert', zeilenhoehe: 88 })));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(neu.papier).toEqual(papierAusDatei({ art: 'punktiert', zeilenhoehe: 88 }));
    expect(ids(neu)).toEqual([]);
  });

  it('das Blatt schrumpft beim Zurücknehmen nie unter fremde Striche', () => {
    // Ein älteres Blatt mit angebrochener zweiter Seite: darauf unten geschrieben, rundet es auf volle Seiten.
    const b = { ...neuesBlatt(), hoehe: 2000 };
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('unten', 2200)]));
    const gewachsen = b.hoehe;
    expect(gewachsen).toBe(2400);
    const neu = vonAussen(b, (x) => x.striche.push(strich('fremd', 2300)));
    v.anpassen(neu);
    v.rueckgaengig(neu);
    expect(ids(neu)).toEqual(['fremd']);
    expect(neu.hoehe).toBe(2400);
  });

  it('mit der Zusammenführung über Kennungen: eigene Schritte zurück, fremde bleiben, Wiederholen bringt sie wieder', () => {
    const basis = neuesBlatt();
    const hier = { ...basis, striche: [...basis.striche] };
    const v = new Verlauf();
    v.ausfuehren(hier, befehlHinzu([strich('hier1', 100)]));
    v.ausfuehren(hier, befehlHinzu([strich('hier2', 160)]));
    const dort = { ...basis, striche: [strich('dort', 220)] };
    const zusammen = handschriftZusammenfuehren(blattSchreiben(basis), blattSchreiben(hier), blattSchreiben(dort));
    const r = blattLesen(zusammen ?? '');
    if (!r.ok) throw new Error('unlesbar');
    v.anpassen(r.blatt);
    v.rueckgaengig(r.blatt);
    v.rueckgaengig(r.blatt);
    expect(ids(r.blatt)).toEqual(['dort']);
    v.wiederholen(r.blatt);
    expect(ids(r.blatt)).toEqual(['dort', 'hier1']);
  });
});

/** Das Blatt, wie es nach Schreiben und Lesen der Datei dasteht (alle Dinge neue Objekte). */
function gelesen(b: Blatt): Blatt {
  const r = blattLesen(blattSchreiben(b));
  if (!r.ok) throw new Error(`unlesbar: ${r.grund}`);
  return r.blatt;
}

/** Was man sieht: Striche und Formen mit Kennung, Farbe, Stärke und Lage. */
const gestalt = (b: Blatt) => ({
  striche: b.striche.map((s) => [s.id, s.werkzeug, s.farbe, s.staerke, s.punkte]),
  formen: b.formen.map((f) => [f.id, f.farbe, f.staerke, formRahmen(f)]),
});

/** Wie oft sich Rückgängig ausführen lässt (nimmt dabei alles zurück). */
function zuruecknehmbar(v: Verlauf, b: Blatt): number {
  let n = 0;
  while (v.rueckgaengig(b)) n++;
  return n;
}

describe('Ändern erkennt sich an der Gestalt, nicht allein an der Kennung', () => {
  // Ein geänderter Strich kann seine Kennung behalten. Dann sagt die Kennung allein nicht mehr, ob der Strich
  // noch so dasteht, wie der Schritt ihn hinterließ: Ein anderes Gerät kann ihn inzwischen anders geändert haben.
  const verschoben = (s: Strich, dy: number): Strich => ({ ...s, punkte: s.punkte.map((p) => ({ ...p, y: p.y + dy })) });

  it('gleiche Kennung, andere Gestalt: hat ein anderes Gerät den Strich anders geändert, entfällt der Schritt', () => {
    const x = strich('x', 100);
    const b = { ...neuesBlatt(), striche: [x] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('eigen', 300)]));
    v.ausfuehren(b, befehlErsetzen([[x, verschoben(x, 40)]]));
    const dort = { ...x, farbe: 'farbe-rot' };
    const neu = vonAussen(b, (y) => (y.striche = [dort, y.striche[1]]));
    v.anpassen(neu);
    // Nur das Hinzufügen bleibt; Rückgängig lässt die Fassung des anderen Geräts stehen.
    expect(v.rueckgaengig(neu)).toBe(true);
    expect(neu.striche).toEqual([dort]);
    expect(v.rueckgaengig(neu)).toBe(false);
  });

  it('gleiche Kennung, andere Gestalt: Formen genauso', () => {
    const f = { ...rechteck(300), id: 'f-x' };
    const b = { ...neuesBlatt(), formen: [f] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlFormenErsetzen([[f, { ...f, staerke: 6 }]]));
    const dort = { ...f, farbe: 'farbe-rot' };
    const neu = vonAussen(b, (y) => (y.formen = [dort]));
    v.anpassen(neu);
    expect(v.kannRueckgaengig).toBe(false);
    expect(neu.formen).toEqual([dort]);
  });

  it('zwei Änderungen am selben Strich: ändert ein anderes Gerät ihn danach, entfallen beide', () => {
    const x = strich('x', 100);
    const b = { ...neuesBlatt(), striche: [x] };
    const v = new Verlauf();
    const x1 = verschoben(x, 10);
    const x2 = { ...x1, staerke: 6 };
    v.ausfuehren(b, befehlErsetzen([[x, x1]]));
    v.ausfuehren(b, befehlErsetzen([[x1, x2]]));
    // Derselbe Stand neu gelesen: Beide Schritte erkennen ihre Fassung wieder.
    const gleich = gelesen(b);
    v.anpassen(gleich);
    expect(v.kannRueckgaengig).toBe(true);
    // Das andere Gerät färbt die zweite Fassung: Keine der beiden steht mehr da.
    const dort = { ...gleich.striche[0], farbe: 'farbe-gruen' };
    const neu = vonAussen(gleich, (y) => (y.striche = [dort]));
    v.anpassen(neu);
    expect(v.kannRueckgaengig).toBe(false);
    expect(neu.striche).toEqual([dort]);
  });

  it('gleiche Kennung, gleiche Gestalt aus der Datei gelesen: der Schritt bleibt und stellt den alten Strich her', () => {
    const x = strichGestuft(strich('x', 100));
    const b = { ...neuesBlatt(), striche: [x] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlErsetzen([[x, verschoben(x, 40)]]));
    const neu = gelesen(b);
    v.anpassen(neu);
    expect(v.rueckgaengig(neu)).toBe(true);
    expect(gestalt(neu)).toEqual(gestalt({ ...neuesBlatt(), striche: [x] }));
  });

  it('Lasso und Menü über die Datei gelesen: jeder Schritt erkennt seine Änderung wieder', () => {
    const a = strichGestuft(strich('a', 100));
    const m = strichGestuft({ ...strich('m', 200), werkzeug: 'marker', farbe: 'mark-gelb', staerke: 14 });
    const f = rechteck(300);
    const start = { ...neuesBlatt(), striche: [a, m], formen: [f] };
    const b = gelesen(start);
    const v = new Verlauf();
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 13.37, -4.21)));
    v.ausfuehren(b, befehlErsetzen(umfaerbenPaare(b.striche, 'farbe-blau')));
    v.ausfuehren(b, befehlErsetzen(staerkePaare(b.striche, 2)));
    v.ausfuehren(b, befehlFormenErsetzen(formenVerschiebenPaare(b.formen, 7.77, 3.33)));
    v.ausfuehren(b, befehlFormenErsetzen(formenUmfaerbenPaare(b.formen, 'farbe-rot')));
    v.ausfuehren(b, befehlFormenErsetzen(formenStaerkePaare(b.formen, 2)));
    const neu = gelesen(b);
    v.anpassen(neu);
    expect(zuruecknehmbar(v, neu)).toBe(6);
    expect(gestalt(neu)).toEqual(gestalt(start));
  });

  it('eingelesene Striche (InkML, Pinsel in mm): Einlesen, Verschieben und Färben bleiben nach dem Neulesen zurücknehmbar', () => {
    // Die Pinselbreite von 0,5 mm ergibt eine krumme Stärke; die Datei schreibt sie mit zwei Nachkommastellen.
    const inkml = `<?xml version="1.0"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <definitions><context xml:id="c"><inkSource><traceFormat>
    <channel name="X" type="decimal" units="mm"/><channel name="Y" type="decimal" units="mm"/>
  </traceFormat></inkSource></context><brush xml:id="b"><brushProperty name="width" value="0.5" units="mm"/></brush></definitions>
  <trace contextRef="#c" brushRef="#b">10 10, 20 12, 30 15</trace>
  <trace contextRef="#c" brushRef="#b">10 20, 20 22, 30 25</trace>
</ink>`;
    const r = inkmlLesen(inkml, { breite: 800, obenAb: 96, jetzt: 1 });
    if (!r.ok) throw new Error('InkML unlesbar');
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu(r.striche));
    v.ausfuehren(b, befehlErsetzen(verschiebenPaare(b.striche, 12.5, 3)));
    v.ausfuehren(b, befehlErsetzen(umfaerbenPaare(b.striche, 'farbe-blau')));
    // Ein Stand von außen (Sync, "Nicht speichern"): Das Blatt kommt neu gelesen aus der Datei.
    const neu = gelesen(b);
    v.anpassen(neu);
    expect(zuruecknehmbar(v, neu)).toBe(3);
    expect(neu.striche).toEqual([]);
  });
});

describe('Schreibfläche: ein Stand von außen leert den Verlauf nicht', () => {
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    el = document.createElement('div');
    document.body.append(el);
    flaeche = new Schreibflaeche(el, neuesBlatt(), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert: () => {}, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
  });

  afterEach(() => {
    flaeche.zerstoeren();
    el.remove();
    vi.unstubAllGlobals();
  });

  function zeichnen(id: number, y: number): void {
    const z = (typ: string, x: number) =>
      new PointerEvent(typ, { pointerType: 'pen', pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
    el.dispatchEvent(z('pointerdown', 10));
    for (let i = 1; i <= 6; i++) el.dispatchEvent(z('pointermove', 10 + i * 8));
    el.dispatchEvent(z('pointerup', 60));
  }

  it('nach dem Stand eines anderen Geräts nimmt Rückgängig den eigenen Strich zurück, der fremde bleibt', () => {
    zeichnen(1, 40);
    const eigen = flaeche.blatt.striche[0].id;
    const r = blattLesen(blattSchreiben({ ...flaeche.blatt, striche: [...flaeche.blatt.striche, strich('fremd', 300)] }));
    if (!r.ok) throw new Error('unlesbar');
    flaeche.blattSetzen(r.blatt);
    expect(flaeche.verlauf.kannRueckgaengig).toBe(true);
    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual(['fremd']);
    flaeche.wiederholen();
    expect(ids(flaeche.blatt)).toEqual(['fremd', eigen]);
  });

  it('gewählt bleibt, was es im neuen Stand noch gibt', () => {
    zeichnen(2, 40);
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'lasso' };
    flaeche.werkzeugGesetzt();
    flaeche.allesWaehlen();
    expect(flaeche.gewaehlt).toHaveLength(1);
    flaeche.blattSetzen({ ...flaeche.blatt, striche: [...flaeche.blatt.striche, strich('fremd', 300)] });
    expect(flaeche.gewaehlt).toHaveLength(1);
    flaeche.blattSetzen({ ...flaeche.blatt, striche: [strich('fremd', 300)] });
    expect(flaeche.gewaehlt).toHaveLength(0);
  });

  it('verschwindet die Auswahl beim Ziehen mit einem Stand von außen, endet das Ziehen ohne Fehler', async () => {
    const fehler: unknown[] = [];
    const merken = (e: ErrorEvent) => {
      fehler.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', merken);
    const stift = (typ: string, x: number, y: number) =>
      new PointerEvent(typ, { pointerType: 'pen', pointerId: 4, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
    const ruhe = () => new Promise((r) => setTimeout(r, 20));
    try {
      zeichnen(3, 40);
      flaeche.wahl = { ...flaeche.wahl, werkzeug: 'lasso' };
      flaeche.werkzeugGesetzt();
      flaeche.allesWaehlen();
      el.dispatchEvent(stift('pointerdown', 30, 40));
      el.dispatchEvent(stift('pointermove', 35, 45));
      await ruhe();
      // Ein anderes Gerät hat den gewählten Strich inzwischen radiert.
      flaeche.blattSetzen({ ...flaeche.blatt, striche: [strich('fremd', 300)] });
      el.dispatchEvent(stift('pointermove', 45, 55));
      await ruhe();
      el.dispatchEvent(stift('pointerup', 45, 55));
      await ruhe();
      expect(fehler).toEqual([]);
      expect(ids(flaeche.blatt)).toEqual(['fremd']);
      expect(flaeche.verlauf.kannRueckgaengig).toBe(false);
    } finally {
      window.removeEventListener('error', merken);
    }
  });
});
