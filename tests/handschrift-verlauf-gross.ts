/**
 * Große Handschrift-Notiz mit vollem Verlauf für Messungen: 4900 Striche im Blatt und 500 Schritte im
 * Verlauf, gemischt wie beim Schreiben (meist neue Striche, dazu Radieren, Lasso und Papier), die letzten zurückgenommen.
 * Kein Zufall: Jeder Aufbau ergibt dieselbe Notiz.
 */
import { neuesBlatt, type Blatt, type Punkt, type Strich } from '../src/handschrift/modell';
import { befehlEntfernen, befehlErsetzen, befehlHinzu, befehlPapier, Verlauf, type Befehl } from '../src/handschrift/verlauf';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { papierAusDatei } from '../src/handschrift/papier/papier';

/** Die vier Papierarten älterer Dateien. */
const PAPIERARTEN = ['blanko', 'liniert', 'kariert', 'punktiert'] as const;

export const GROSS = {
  /** Striche im Blatt nach allen Schritten. */
  striche: 4900,
  /** Schritte im Verlauf (Rückgängig und Wiederholen zusammen), so viele, wie ein Blatt höchstens hält. */
  schritte: VORGABEN.verlauf.hoechstens,
  /** Davon zuletzt zurückgenommen (für Wiederholen). */
  zurueckgenommen: 20,
  /** Punkte je Strich (ein kurzes Wort mit dem Stift). */
  punkte: 40,
} as const;

/** Auf je so viele Schritte kommt einmal Radieren (zwei Striche), Lasso (drei Striche) und Papier. */
const RADIEREN_JE = 17;
const LASSO_JE = 25;
const PAPIER_JE = 50;

function punkte(x: number, y: number): Punkt[] {
  return Array.from({ length: GROSS.punkte }, (_, i) => ({ x: x + i * 3, y: y + Math.sin(i / 4) * 12, t: i * 4, druck: 0.5, azimut: 0.4, hoehe: 1.1 }));
}

function strich(id: string, i: number): Strich {
  return { id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_700_000_000_000 + i, ohneDruck: false, punkte: punkte(20 + (i % 6) * 120, 100 + Math.floor(i / 6) * 24) };
}

/** Art jedes Schritts, damit Aufbau und Zählung der Striche zusammenpassen. */
type Art = 'hinzu' | 'radieren' | 'lasso' | 'papier';

function art(i: number): Art {
  if (i % PAPIER_JE === PAPIER_JE - 1) return 'papier';
  if (i % LASSO_JE === LASSO_JE - 1) return 'lasso';
  if (i % RADIEREN_JE === RADIEREN_JE - 1) return 'radieren';
  return 'hinzu';
}

/** Ausgeführte Schritte: so viele, dass nach dem Zurücknehmen `GROSS.schritte` im Verlauf stehen. */
const AUSGEFUEHRT = GROSS.schritte;

/** Striche, die vor dem ersten Schritt im Blatt stehen, damit am Ende `GROSS.striche` dastehen. */
function geladen(): number {
  let netto = 0;
  for (let i = 0; i < AUSGEFUEHRT - GROSS.zurueckgenommen; i++) {
    const a = art(i);
    if (a === 'hinzu') netto += 1;
    else if (a === 'radieren') netto -= 2;
  }
  return GROSS.striche - netto;
}

export interface GrosseNotiz {
  blatt: Blatt;
  verlauf: Verlauf;
}

/** Baut Blatt und Verlauf: geladene Striche, dann die Schritte, die letzten zurückgenommen. */
export function grosseNotiz(): GrosseNotiz {
  const blatt = neuesBlatt();
  let n = 0;
  blatt.striche = Array.from({ length: geladen() }, () => strich(`s-geladen-${n}`, n++));
  const verlauf = new Verlauf();
  let geladenRadiert = 0;
  for (let i = 0; i < AUSGEFUEHRT; i++) {
    const a = art(i);
    let befehl: Befehl;
    if (a === 'radieren') {
      befehl = befehlEntfernen([`s-geladen-${geladenRadiert++}`, `s-geladen-${geladenRadiert++}`]);
    } else if (a === 'lasso') {
      const alt = blatt.striche.slice(-3);
      befehl = befehlErsetzen(alt.map((s, k) => [s, { ...strich(`s-lasso-${i}-${k}`, n++), punkte: s.punkte.map((p) => ({ ...p, x: p.x + 8 })) }] as const));
    } else if (a === 'papier') {
      befehl = befehlPapier(papierAusDatei({ art: PAPIERARTEN[i % PAPIERARTEN.length], zeilenhoehe: VORGABEN.blatt.zeilenhoehe }));
    } else {
      befehl = befehlHinzu([strich(`s-eigen-${i}`, n++)]);
    }
    verlauf.ausfuehren(blatt, befehl);
  }
  for (let i = 0; i < GROSS.zurueckgenommen; i++) verlauf.rueckgaengig(blatt);
  return { blatt, verlauf };
}

/**
 * Derselbe Stand, wie er von außen kommt (Sync): frisch gelesene Striche, Formen und Papier als neue Gegenstände,
 * dazu ein Strich eines anderen Geräts mitten im Blatt.
 */
export function vonAussen(b: Blatt): Blatt {
  return {
    ...b,
    striche: [...b.striche.map((s) => ({ ...s, punkte: s.punkte.map((p) => ({ ...p })) })), strich('s-fremd', GROSS.striche / 2)],
    formen: b.formen.map((f) => ({ ...f })),
    papier: { ...b.papier },
  };
}
