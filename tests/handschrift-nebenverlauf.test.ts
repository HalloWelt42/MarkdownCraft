/**
 * Lineal, Geodreieck und Kalendereinträge lassen sich zurücknehmen, in der richtigen Reihenfolge mit den Strichen des Blatts.
 */
import { describe, expect, it } from 'vitest';
import { Nebenverlauf } from '../src/handschrift/nebenverlauf';

/** Ein Blatt-Stapel als Zähler: so viel braucht der Nebenverlauf vom Verlauf des Blatts. */
function aufbau() {
  let lage = 'A';
  const blatt = { zurueck: [] as string[], vor: [] as string[] };
  const neben = new Nebenverlauf(100, 800);
  const strich = (name: string) => {
    blatt.zurueck.push(name);
    blatt.vor = [];
    neben.vorVerwerfen();
  };
  const schieben = (nach: string, buendel?: string, zeit = 0) => {
    const vorher = lage;
    lage = nach;
    neben.merken({ zurueck: () => (lage = vorher), tun: () => (lage = nach), buendel }, blatt.zurueck.length, zeit);
  };
  const zurueck = (): string => {
    if (neben.zuerstZurueck(blatt.zurueck.length)) {
      neben.rueckgaengig(blatt.vor.length);
      return `lage ${lage}`;
    }
    const s = blatt.zurueck.pop()!;
    blatt.vor.push(s);
    return `strich ${s} weg`;
  };
  const vor = (): string => {
    if (neben.zuerstVor(blatt.vor.length)) {
      neben.wiederholen(blatt.zurueck.length);
      return `lage ${lage}`;
    }
    const s = blatt.vor.pop()!;
    blatt.zurueck.push(s);
    return `strich ${s} da`;
  };
  return { neben, strich, schieben, zurueck, vor, lage: () => lage };
}

describe('Nebenverlauf', () => {
  it('nimmt Striche und Verschieben in umgekehrter Reihenfolge zurück und wiederholt sie wieder', () => {
    const v = aufbau();
    v.strich('1');
    v.schieben('B');
    v.strich('2');
    v.schieben('C');
    expect([v.zurueck(), v.zurueck(), v.zurueck(), v.zurueck()]).toEqual(['lage B', 'strich 2 weg', 'lage A', 'strich 1 weg']);
    expect(v.neben.kannRueckgaengig).toBe(false);
    expect([v.vor(), v.vor(), v.vor(), v.vor()]).toEqual(['strich 1 da', 'lage B', 'strich 2 da', 'lage C']);
  });

  it('hält mindestens 20 Schritte', () => {
    const v = aufbau();
    for (let i = 0; i < 25; i++) v.schieben(`L${i}`);
    for (let i = 0; i < 25; i++) v.zurueck();
    expect(v.lage()).toBe('A');
  });

  it('fasst Drehen mit dem Mausrad kurz hintereinander zu einem Schritt zusammen', () => {
    const v = aufbau();
    v.schieben('B', 'rad', 0);
    v.schieben('C', 'rad', 300);
    v.schieben('D', 'rad', 600);
    v.schieben('E', 'rad', 2000);
    expect(v.zurueck()).toBe('lage D');
    expect(v.zurueck()).toBe('lage A');
    expect(v.vor()).toBe('lage D');
  });

  it('ein neuer Strich nach dem Zurücknehmen verwirft das Wiederholen', () => {
    const v = aufbau();
    v.schieben('B');
    v.zurueck();
    v.strich('1');
    expect(v.neben.kannWiederholen).toBe(false);
  });

  it('ein neues Verschieben verwirft das eigene Wiederholen', () => {
    const v = aufbau();
    v.schieben('B');
    v.zurueck();
    v.schieben('C');
    expect(v.neben.kannWiederholen).toBe(false);
  });
});
