/**
 * Suche über alle Bausteine und Vorlagen mit deutschen und englischen Suchwörtern, Kürzeln und LaTeX-Befehlen.
 * Umlaute dürfen fehlen oder umschrieben sein ("groesser", "grosser" und "größer" finden dasselbe).
 * Jedes Suchwort muss passen; die Treffer sind nach Güte sortiert, bei Gleichstand in Katalogfolge.
 */
import { ALLE_BAUSTEINE, type Baustein } from './katalog';

/** Kleinbuchstaben, ohne Akzente, ß als ss, ae/oe/ue wie a/o/u. */
export function normalisieren(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u');
}

interface Suchbild {
  baustein: Baustein;
  name: string[];
  woerter: string[];
  kuerzel: string;
  befehle: string[];
  /** Alles zusammen für Teilwort-Treffer. */
  alles: string;
}

function woerter(text: string): string[] {
  return normalisieren(text).split(/[^a-z0-9]+/).filter(Boolean);
}

function suchbild(baustein: Baustein): Suchbild {
  const name = woerter(baustein.name);
  const liste = baustein.suchwoerter.flatMap(woerter);
  const befehle = [...baustein.latex.matchAll(/\\([A-Za-z]+)/g)].map((t) => t[1].toLowerCase());
  const kuerzel = (baustein.kuerzel ?? '').toLowerCase();
  return { baustein, name, woerter: liste, kuerzel, befehle, alles: [...name, ...liste, ...befehle, kuerzel].join(' ') };
}

let bilder: Suchbild[] | null = null;
let bilderVon: readonly Baustein[] | null = null;

function bilderFuer(bausteine: readonly Baustein[]): Suchbild[] {
  if (bilder && bilderVon === bausteine) return bilder;
  bilderVon = bausteine;
  bilder = bausteine.map(suchbild);
  return bilder;
}

/** Güte eines Suchworts für einen Baustein; 0 = kein Treffer. */
function guete(bild: Suchbild, wort: string, befehl: boolean): number {
  if (befehl) {
    if (bild.befehle.includes(wort)) return 90;
    if (bild.befehle.some((b) => b.startsWith(wort))) return 50;
    return 0;
  }
  if (bild.name[0] === wort) return 120;
  if (bild.name.includes(wort)) return 100;
  if (bild.kuerzel === wort) return 85;
  if (bild.name.some((w) => w.startsWith(wort))) return 80;
  if (bild.woerter.includes(wort)) return 70;
  if (bild.befehle.includes(wort)) return 60;
  if (bild.woerter.some((w) => w.startsWith(wort))) return 50;
  if (bild.befehle.some((b) => b.startsWith(wort))) return 35;
  if (wort.length >= 3 && bild.alles.includes(wort)) return 10;
  return 0;
}

/** Bausteine zur Anfrage; leere Anfrage liefert nichts. */
export function bausteineSuchen(anfrage: string, grenze = 40, bausteine: readonly Baustein[] = ALLE_BAUSTEINE): Baustein[] {
  const teile = anfrage.trim().split(/\s+/).filter(Boolean);
  if (!teile.length) return [];
  const begriffe = teile
    .flatMap((teil) =>
      teil.startsWith('\\') ? [{ befehl: true, wort: teil.slice(1).toLowerCase() }] : woerter(teil).map((wort) => ({ befehl: false, wort })),
    )
    .filter((b) => b.wort);
  if (!begriffe.length) return [];
  const treffer: { baustein: Baustein; punkte: number; rang: number }[] = [];
  bilderFuer(bausteine).forEach((bild, rang) => {
    let punkte = 0;
    for (const { wort, befehl } of begriffe) {
      const g = guete(bild, wort, befehl);
      if (!g) return;
      punkte += g;
    }
    treffer.push({ baustein: bild.baustein, punkte, rang });
  });
  return treffer
    .sort((a, b) => b.punkte - a.punkte || a.rang - b.rang)
    .slice(0, grenze)
    .map((t) => t.baustein);
}
