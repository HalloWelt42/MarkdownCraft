/**
 * Reine Logik der Schnellsuche: Eingabe zerlegen, Befehle filtern und ordnen, Trefferausschnitte zerlegen.
 */
import type { Befehl } from '../../kern/befehle';
import { sprache } from '../../sprachen/sprachen';

export type PaletteModus = 'alles' | 'seiten' | 'inhalte' | 'befehle';

export interface Anfrage {
  modus: PaletteModus;
  text: string;
}

/** ">" am Anfang heißt: nur Befehle. */
export function anfrageZerlegen(roh: string, modus: PaletteModus): Anfrage {
  const getrimmt = roh.trimStart();
  if (getrimmt.startsWith('>')) return { modus: 'befehle', text: getrimmt.slice(1).trim() };
  return { modus, text: roh.trim() };
}

function normal(text: string): string {
  return text.toLocaleLowerCase(sprache()).normalize('NFC');
}

/**
 * Bewertung eines Titels samt Suchwörtern gegen die Anfrage; 0 heißt kein Treffer.
 * Jedes Wort der Anfrage muss vorkommen. Wortanfänge zählen mehr als Treffer mitten im Wort.
 */
export function bewertung(titel: string, suchwoerter: string[], anfrage: string): number {
  const woerter = normal(anfrage).split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return 1;
  const t = normal(titel);
  const extra = suchwoerter.map(normal);
  let summe = 0;
  for (const wort of woerter) {
    let punkte = 0;
    if (t.startsWith(wort)) punkte = 40;
    else if (new RegExp(`(^|[\\s:/\\-(])${escape(wort)}`).test(t)) punkte = 25;
    else if (t.includes(wort)) punkte = 12;
    else if (extra.some((s) => s.startsWith(wort))) punkte = 8;
    else if (extra.some((s) => s.includes(wort))) punkte = 4;
    if (punkte === 0) return 0;
    summe += punkte;
  }
  return summe - t.length / 100;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function befehleFiltern(befehle: Befehl[], anfrage: string, grenze = 50): Befehl[] {
  return befehle
    .filter((b) => !b.verfuegbar || b.verfuegbar())
    .map((b) => ({ b, punkte: bewertung(b.titel, b.suchwoerter ?? [], anfrage) }))
    .filter((x) => x.punkte > 0)
    .sort((a, b) => b.punkte - a.punkte || a.b.titel.localeCompare(b.b.titel, sprache()))
    .slice(0, grenze)
    .map((x) => x.b);
}

export interface AusschnittTeil {
  text: string;
  treffer: boolean;
}

/** Zerlegt einen Ausschnitt anhand der Fundstellen in normale und hervorgehobene Teile. */
export function ausschnittTeile(ausschnitt: string, fundstellen: [number, number][] = []): AusschnittTeil[] {
  const sortiert = [...fundstellen]
    .map(([a, e]) => [Math.max(0, a), Math.min(ausschnitt.length, e)] as [number, number])
    .filter(([a, e]) => e > a)
    .sort((x, y) => x[0] - y[0]);
  const teile: AusschnittTeil[] = [];
  let pos = 0;
  for (const [anfang, ende] of sortiert) {
    if (ende <= pos) continue;
    const start = Math.max(anfang, pos);
    if (start > pos) teile.push({ text: ausschnitt.slice(pos, start), treffer: false });
    teile.push({ text: ausschnitt.slice(start, ende), treffer: true });
    pos = ende;
  }
  if (pos < ausschnitt.length) teile.push({ text: ausschnitt.slice(pos), treffer: false });
  return teile;
}

/** Wählt bei Pfeiltasten den nächsten Eintrag, am Ende geht es vorn weiter. */
export function naechsteWahl(aktuell: number, anzahl: number, schritt: number): number {
  if (anzahl <= 0) return -1;
  return (((aktuell + schritt) % anzahl) + anzahl) % anzahl;
}
