/**
 * Tabs, reine Logik: Die Leiste merkt sich nur, welche Seiten in welcher Reihenfolge offen stehen, als Pfade.
 * Das Dokument selbst gibt es nur einmal, im Dokument-Kern (`kern/dokument.svelte.ts`): Ein Tab ist ein Verweis, kein
 * zweites offenes Dokument. Wer einen Tab wählt, öffnet die Seite wie jeden anderen Weg (Speichern oder Rückfrage
 * vorher), deshalb hält kein Tab im Hintergrund ungespeicherte Änderungen.
 *
 * `aktiv` ist der Tab, an dessen Stelle das Öffnen einer Seite wirkt (wie ein Link im Browser) und neben dem ein neuer
 * Tab erscheint; welcher Tab hervorgehoben ist, entscheidet allein die sichtbare Seite.
 */
import type { Aenderung, RelPfad } from '../../ablage/schnittstelle';
import type { Umzug } from '../../kern/ereignisse';
import { liegtIn } from '../../kern/pfade';
import { kuenftigeSeite } from '../../kern/seitenpfade';
import { betrifft, pfadNachUmzuegen } from './pfade';

export interface TabStand {
  /** Seiten in der Reihenfolge der Leiste. */
  pfade: readonly RelPfad[];
  aktiv: RelPfad | null;
}

export const KEINE_TABS: TabStand = { pfade: [], aktiv: null };

function einfuegen(pfade: readonly RelPfad[], nach: number, pfad: RelPfad): RelPfad[] {
  const liste = [...pfade];
  liste.splice(nach < 0 ? liste.length : nach + 1, 0, pfad);
  return liste;
}

/**
 * Eine Seite ist zu sehen. Steht sie in der Leiste, wird ihr Tab aktiv. Sonst nimmt sie den Platz des aktiven Tabs
 * ein; ist es die erste Seite nach dem Laden der Leiste (`frisch`) oder gibt es keinen aktiven Tab, kommt sie daneben,
 * damit gemerkte Tabs bleiben.
 */
export function gezeigt(s: TabStand, pfad: RelPfad, frisch: boolean): TabStand {
  if (s.pfade.includes(pfad)) return s.aktiv === pfad ? s : { ...s, aktiv: pfad };
  const stelle = s.aktiv ? s.pfade.indexOf(s.aktiv) : -1;
  if (frisch || stelle < 0) return { pfade: einfuegen(s.pfade, stelle, pfad), aktiv: pfad };
  const pfade = [...s.pfade];
  pfade[stelle] = pfad;
  return { pfade, aktiv: pfad };
}

/** Neuer Tab rechts neben dem aktiven (ohne aktiven am Ende); steht die Seite schon da, bleibt alles, wie es ist. */
export function dazu(s: TabStand, pfad: RelPfad): TabStand {
  if (s.pfade.includes(pfad)) return s;
  return { ...s, pfade: einfuegen(s.pfade, s.aktiv ? s.pfade.indexOf(s.aktiv) : -1, pfad) };
}

/** Nachbar eines Tabs: rechts daneben, sonst links daneben. */
function nachbar(pfade: readonly RelPfad[], stelle: number, weg: (p: RelPfad) => boolean): RelPfad | null {
  for (let i = stelle + 1; i < pfade.length; i++) if (!weg(pfade[i])) return pfade[i];
  for (let i = stelle - 1; i >= 0; i--) if (!weg(pfade[i])) return pfade[i];
  return null;
}

/**
 * Schließt einen Tab. War er aktiv, wird sein Nachbar aktiv (rechts, sonst links) und als `naechster` genannt: Diese
 * Seite soll danach zu sehen sein. Ohne Nachbarn bleibt keine Seite.
 */
export function ohne(s: TabStand, pfad: RelPfad): { stand: TabStand; naechster: RelPfad | null } {
  const stelle = s.pfade.indexOf(pfad);
  if (stelle < 0) return { stand: s, naechster: null };
  const pfade = s.pfade.filter((p) => p !== pfad);
  if (s.aktiv !== pfad) return { stand: { pfade, aktiv: s.aktiv }, naechster: null };
  const naechster = nachbar(s.pfade, stelle, (p) => p === pfad);
  return { stand: { pfade, aktiv: naechster }, naechster };
}

/** Verschiebt einen Tab an die Stelle `stelle` der Leiste (gezählt nach dem Verschieben). */
export function verschoben(s: TabStand, pfad: RelPfad, stelle: number): TabStand {
  const von = s.pfade.indexOf(pfad);
  if (von < 0) return s;
  const ziel = Math.max(0, Math.min(stelle, s.pfade.length - 1));
  if (ziel === von) return s;
  const pfade = s.pfade.filter((p) => p !== pfad);
  pfade.splice(ziel, 0, pfad);
  return { ...s, pfade };
}

/** Nach Umbenennen und Verschieben (auch ganzer Ordner): neue Pfade; fallen zwei zusammen, bleibt der erste. */
export function umgezogen(s: TabStand, umzuege: readonly Umzug[]): TabStand {
  if (umzuege.length === 0) return s;
  const pfade = [...new Set(s.pfade.map((p) => pfadNachUmzuegen(p, umzuege)))];
  return { pfade, aktiv: s.aktiv ? pfadNachUmzuegen(s.aktiv, umzuege) : null };
}

/** Nimmt die Tabs, für die `weg` gilt; traf es den aktiven Tab, wird sein Nachbar aktiv. */
function ohneTabs(s: TabStand, weg: (p: RelPfad) => boolean): TabStand {
  if (!s.pfade.some(weg)) return s;
  const pfade = s.pfade.filter((p) => !weg(p));
  if (!s.aktiv || !weg(s.aktiv)) return { pfade, aktiv: s.aktiv };
  return { pfade, aktiv: nachbar(s.pfade, s.pfade.indexOf(s.aktiv), weg) };
}

/**
 * Nach dem Papierkorb: Tabs auf und unter den Pfaden (Seite samt Unterseiten, beim Ordner auch seine Seite ohne Text)
 * fallen weg, `bleibt` ausgenommen (die offene Seite, solange der Dokument-Kern sie hält).
 */
export function entfernt(s: TabStand, basen: readonly RelPfad[], bleibt?: RelPfad): TabStand {
  return ohneTabs(s, (p) => p !== bleibt && basen.some((b) => betrifft(p, b)));
}

/**
 * Abgleich mit dem Seitenbaum: Tabs, deren Seite es nicht mehr gibt oder die keine Seite öffnen (etwa ein
 * Heft), fallen weg, `bleibt` ausgenommen. So kommt nichts Gemerktes zurück, das sich geändert hat, während die
 * Leiste nicht zusah.
 */
export function nurSeiten(s: TabStand, istSeite: (p: RelPfad) => boolean, bleibt?: RelPfad): TabStand {
  return ohneTabs(s, (p) => p !== bleibt && !istSeite(p));
}

/**
 * Umzüge, die eine Ablage von außen kennt (ein anderes Gerät hat umbenannt oder verschoben, `Aenderung.nach`). Ist
 * nach einem Ordner `Ordner.md` laut neu gelesenem Baum noch eine Seite, hat sie eine eigene Datei und blieb stehen.
 */
export function umzuegeVonAussen(aenderungen: readonly Aenderung[], istSeite: ((p: RelPfad) => boolean) | null): Umzug[] {
  return aenderungen.flatMap((a) => {
    if (a.art !== 'entfernt' || !a.nach) return [];
    return [{ alt: a.pfad, neu: a.nach, ...(istSeite?.(kuenftigeSeite(a.pfad)) ? { seiteMitDatei: true } : {}) }];
  });
}

/**
 * Nach Änderungen von außen: Ist ein Umzug erkennbar, ziehen die Tabs mit, auch der der offenen Seite. Was
 * gelöscht ist, fällt weg, `bleibt` ausgenommen (die offene Seite, solange der Dokument-Kern sie hält). Unter Pfaden,
 * die `unklar` sind (alles neu gelesen), gleicht die Leiste mit dem Seitenbaum ab, wenn `istSeite` ihn kennt; ohne
 * gelesenen Baum bleibt sie, wie sie ist.
 */
export function vonAussen(s: TabStand, aenderungen: readonly Aenderung[], istSeite: ((p: RelPfad) => boolean) | null, bleibt?: RelPfad): TabStand {
  const weg = aenderungen.filter((a) => a.art === 'entfernt' && !a.nach).map((a) => a.pfad);
  const unklar = aenderungen.filter((a) => a.art === 'unklar').map((a) => a.pfad);
  let neu = entfernt(umgezogen(s, umzuegeVonAussen(aenderungen, istSeite)), weg, bleibt);
  if (istSeite && unklar.length > 0) neu = ohneTabs(neu, (p) => p !== bleibt && unklar.some((u) => liegtIn(p, u)) && !istSeite(p));
  return neu;
}

/** Tabs aus `vorher`, die in `nachher` fehlen, ohne umgezogen zu sein: Ihre Seite gibt es nicht mehr. */
export function geschlossenVonAussen(
  vorher: TabStand,
  nachher: TabStand,
  aenderungen: readonly Aenderung[],
  istSeite: ((p: RelPfad) => boolean) | null,
): RelPfad[] {
  const umzuege = umzuegeVonAussen(aenderungen, istSeite);
  return vorher.pfade.filter((p) => !nachher.pfade.includes(pfadNachUmzuegen(p, umzuege)));
}

/** Gemerkter Stand aus dem Speicher; Unbrauchbares ergibt eine leere Leiste. */
export function tabStandLesen(roh: string | null): TabStand {
  if (!roh) return KEINE_TABS;
  try {
    const wert = JSON.parse(roh) as { pfade?: unknown; aktiv?: unknown };
    const pfade = Array.isArray(wert.pfade) ? [...new Set(wert.pfade.filter((p): p is string => typeof p === 'string' && p !== ''))] : [];
    const aktiv = typeof wert.aktiv === 'string' && pfade.includes(wert.aktiv) ? wert.aktiv : null;
    return { pfade, aktiv };
  } catch {
    return KEINE_TABS;
  }
}

export function tabStandSchreiben(s: TabStand): string {
  return JSON.stringify({ pfade: s.pfade, aktiv: s.aktiv });
}
