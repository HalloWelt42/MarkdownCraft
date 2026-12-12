/**
 * Suche im Slash-Menü: Umlaut-Faltung, einfache Tippfehler-Toleranz, Rangfolge und Gruppierung.
 * Reine Funktionen ohne Editor, damit sie sich prüfen lassen.
 */
import type { SlashEintrag, SlashGruppe } from '../vertrag';

/** Reihenfolge der Gruppen im Menü. */
export const GRUPPEN_REIHENFOLGE: SlashGruppe[] = ['text', 'listen', 'bloecke', 'medien', 'diagramme', 'einbetten', 'einfuegen'];

const UMSCHREIBUNG: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** Klein, Umlaute als ae/oe/ue/ss, andere Akzente entfernt. */
export function falten(text: string): string {
  return ohneAkzente(text.toLowerCase().replace(/[äöüß]/g, (z) => UMSCHREIBUNG[z]));
}

/** Klein, Umlaute als Grundbuchstabe (ä wird a). Für Eingaben wie "uberschrift". */
export function faltenOhneE(text: string): string {
  return ohneAkzente(text.toLowerCase().replace(/ß/g, 'ss'));
}

function ohneAkzente(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Beide Faltungen eines Zieltextes; die Anfrage passt, wenn sie zu einer davon passt. */
function varianten(text: string): string[] {
  const a = falten(text);
  const b = faltenOhneE(text);
  return a === b ? [a] : [a, b];
}

/** Abstand nach Damerau-Levenshtein (Vertauschung zählt als ein Fehler). */
export function abstand(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const kosten = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + kosten);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Erlaubte Tippfehler je Länge des Suchworts: kurze Wörter müssen stimmen. */
export function erlaubteFehler(laenge: number): number {
  if (laenge < 4) return 0;
  return laenge < 8 ? 1 : 2;
}

/** Passt das Suchwort mit wenigen Fehlern auf den Anfang eines Wortes? */
function passtUngefaehr(suchwort: string, wort: string): boolean {
  const grenze = erlaubteFehler(suchwort.length);
  if (grenze === 0) return false;
  for (const laenge of [suchwort.length - 1, suchwort.length, suchwort.length + 1]) {
    if (laenge > 0 && laenge <= wort.length && abstand(suchwort, wort.slice(0, laenge)) <= grenze) return true;
  }
  return false;
}

/** Buchstabenfolge in Reihenfolge enthalten ("ubs" in "ueberschrift")? */
function enthaeltFolge(suchwort: string, text: string): boolean {
  let i = 0;
  for (const z of text) if (z === suchwort[i] && ++i === suchwort.length) return true;
  return false;
}

function woerter(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Punkte eines Suchworts gegen einen Text; Gewicht nach Fundort (Titel zählt mehr). */
function punkteFuer(suchwort: string, text: string, gewicht: number): number {
  let beste = 0;
  for (const v of varianten(text)) {
    if (v.startsWith(suchwort)) beste = Math.max(beste, 10);
    else if (woerter(v).some((w) => w.startsWith(suchwort))) beste = Math.max(beste, 8);
    else if (v.includes(suchwort)) beste = Math.max(beste, 6);
    else if (woerter(v).some((w) => passtUngefaehr(suchwort, w))) beste = Math.max(beste, 3);
    else if (suchwort.length >= 3 && enthaeltFolge(suchwort, v.replace(/\s+/g, ''))) beste = Math.max(beste, 1);
  }
  return beste * gewicht;
}

/** Punkte eines Eintrags für die ganze Anfrage; 0 heißt: passt nicht. Jedes Suchwort muss irgendwo passen. */
export function punkte(eintrag: Pick<SlashEintrag, 'titel' | 'suchwoerter' | 'beschreibung'>, anfrage: string): number {
  const suchwoerter = falten(anfrage).split(/\s+/).filter(Boolean);
  if (suchwoerter.length === 0) return 1;
  let summe = 0;
  for (const s of suchwoerter) {
    // In der Beschreibung zählen nur echte Teilwörter, Tippfehler dort brächten zu viel Rauschen.
    const inBeschreibung = punkteFuer(s, eintrag.beschreibung, 2);
    const p = Math.max(
      punkteFuer(s, eintrag.titel, 10),
      ...eintrag.suchwoerter.map((w) => punkteFuer(s, w, 7)),
      inBeschreibung >= 12 ? inBeschreibung : 0,
    );
    if (p === 0) return 0;
    summe += p;
  }
  return summe;
}

export interface SlashGruppeMitEintraegen {
  gruppe: SlashGruppe;
  eintraege: SlashEintrag[];
}

/**
 * Filtert und gruppiert. Ohne Anfrage gilt die feste Gruppenfolge und die gelieferte Reihenfolge,
 * mit Anfrage stehen die Gruppen mit den besten Treffern oben, innerhalb der Gruppe nach Punkten.
 */
export function slashFiltern(eintraege: SlashEintrag[], anfrage: string): SlashGruppeMitEintraegen[] {
  const bewertet = eintraege
    .map((eintrag, index) => ({ eintrag, index, punkte: punkte(eintrag, anfrage) }))
    .filter((b) => b.punkte > 0);
  const gruppen = new Map<SlashGruppe, typeof bewertet>();
  for (const b of bewertet) gruppen.set(b.eintrag.gruppe, [...(gruppen.get(b.eintrag.gruppe) ?? []), b]);
  const sortiert = [...gruppen.entries()].map(([gruppe, liste]) => ({
    gruppe,
    liste: liste.sort((x, y) => y.punkte - x.punkte || x.index - y.index),
    beste: Math.max(...liste.map((b) => b.punkte)),
  }));
  const rang = (g: SlashGruppe) => {
    const i = GRUPPEN_REIHENFOLGE.indexOf(g);
    return i === -1 ? GRUPPEN_REIHENFOLGE.length : i;
  };
  const mitAnfrage = anfrage.trim().length > 0;
  sortiert.sort((a, b) => (mitAnfrage ? b.beste - a.beste : 0) || rang(a.gruppe) - rang(b.gruppe));
  return sortiert.map((g) => ({ gruppe: g.gruppe, eintraege: g.liste.map((b) => b.eintrag) }));
}

/** Gruppen flach in Anzeigereihenfolge (für Pfeiltasten). */
export function flach(gruppen: SlashGruppeMitEintraegen[]): SlashEintrag[] {
  return gruppen.flatMap((g) => g.eintraege);
}
