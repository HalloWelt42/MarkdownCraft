/**
 * Reine Logik des Seitenbaums: sichtbare Zeilen, Tastatur nach WAI-ARIA, Ablageziele beim Ziehen.
 */
import type { Knoten } from '../../kern/vertrag';
import type { LinkEintrag } from '../../editor/vertrag';
import { anzeigeTitel, gleichnamigeSeiten, istHandschriftKnoten } from '../../kern/seitenbaum';
import { istHeftKnoten, istStapelKnoten } from '../../kern/handschrift';
import { HANDSCHRIFT_ORDNER } from '../../kern/pfade';
import { sprache } from '../../sprachen/sprachen';

export interface Zeile {
  knoten: Knoten;
  /** Angezeigter Name: der Titel, bei gleichnamigen Seiten derselben Reihe (`probe.md`, `probe.txt`) mit Endung. */
  name: string;
  ebene: number;
  elternId: string | null;
  /** Stelle in der Geschwisterreihe (0-basiert). */
  index: number;
  anzahl: number;
  hatKinder: boolean;
  offen: boolean;
}

export function sichtbareZeilen(baum: Knoten[], aufgeklappt: ReadonlySet<string>): Zeile[] {
  const zeilen: Zeile[] = [];
  const gehen = (liste: Knoten[], ebene: number, elternId: string | null) => {
    const gleichnamig = gleichnamigeSeiten(liste);
    liste.forEach((knoten, index) => {
      // Ein Heft, ein Kalender und ein gemaltes Bild stehen als eine Zeile da.
      const hatKinder = !knoten.heft && !knoten.kalender && !knoten.malerei && knoten.kinder.length > 0;
      const offen = hatKinder && aufgeklappt.has(knoten.id);
      zeilen.push({ knoten, name: anzeigeTitel(knoten, gleichnamig), ebene, elternId, index, anzahl: liste.length, hatKinder, offen });
      if (offen) gehen(knoten.kinder, ebene + 1, knoten.id);
    });
  };
  gehen(baum, 1, null);
  return zeilen;
}

/** Kette der Knoten von der Wurzel bis einschließlich des gesuchten. */
export function kette(baum: Knoten[], pruefen: (k: Knoten) => boolean): Knoten[] | null {
  for (const knoten of baum) {
    if (pruefen(knoten)) return [knoten];
    const unten = kette(knoten.kinder, pruefen);
    if (unten) return [knoten, ...unten];
  }
  return null;
}

export function findeKnoten(baum: Knoten[], id: string): Knoten | undefined {
  return kette(baum, (k) => k.id === id)?.at(-1);
}

export function istNachfahre(baum: Knoten[], vorfahrId: string, id: string): boolean {
  const vorfahr = findeKnoten(baum, vorfahrId);
  return !!vorfahr && !!kette(vorfahr.kinder, (k) => k.id === id);
}

/** Alle Knoten in Baumreihenfolge, mit Ebene (für Ziel-Auswahl und erste Seite). */
export function flach(baum: Knoten[], ebene = 1): { knoten: Knoten; ebene: number }[] {
  return baum.flatMap((knoten) => [{ knoten, ebene }, ...flach(knoten.kinder, ebene + 1)]);
}

/** Angezeigter Name eines Knotens im Baum (wie in seiner Zeile), etwa für Suche, Breadcrumbs und Dialoge. */
export function knotenAnzeige(baum: Knoten[], id: string): string | undefined {
  const weg = kette(baum, (k) => k.id === id);
  const knoten = weg?.at(-1);
  if (!weg || !knoten) return undefined;
  const geschwister = weg.length > 1 ? weg[weg.length - 2].kinder : baum;
  return anzeigeTitel(knoten, gleichnamigeSeiten(geschwister));
}

/** Erste Textseite (Markdown oder Text) in der Reihenfolge des Baums; Handschrift zählt nicht. */
export function ersteSeite(baum: Knoten[]): Knoten | undefined {
  return flach(baum).find((x) => x.knoten.art === 'seite' && !!x.knoten.datei && !istHandschriftKnoten(x.knoten))?.knoten;
}

/** Was ein Bereich ohne zuletzt offene Seite zeigt: die erste Textseite, sonst bei Handschrift deren Übersicht. */
export type StartZiel = { art: 'seite'; pfad: string } | { art: 'handschrift' } | null;

export function startZiel(baum: Knoten[]): StartZiel {
  const seite = ersteSeite(baum)?.datei;
  if (seite) return { art: 'seite', pfad: seite };
  return flach(baum).some((x) => istHandschriftKnoten(x.knoten)) ? { art: 'handschrift' } : null;
}

// ---------- Tastatur ----------

export type BaumSchritt =
  | { art: 'fokus'; id: string }
  | { art: 'aufklappen'; id: string }
  | { art: 'zuklappen'; id: string }
  | { art: 'geschwisterAufklappen'; ids: string[] };

export function tastaturSchritt(zeilen: Zeile[], aktuellId: string | null, taste: string): BaumSchritt | null {
  if (zeilen.length === 0) return null;
  const i = Math.max(0, zeilen.findIndex((z) => z.knoten.id === aktuellId));
  const zeile = zeilen[i];
  switch (taste) {
    case 'ArrowDown':
      return { art: 'fokus', id: zeilen[Math.min(zeilen.length - 1, i + 1)].knoten.id };
    case 'ArrowUp':
      return { art: 'fokus', id: zeilen[Math.max(0, i - 1)].knoten.id };
    case 'Home':
      return { art: 'fokus', id: zeilen[0].knoten.id };
    case 'End':
      return { art: 'fokus', id: zeilen[zeilen.length - 1].knoten.id };
    case 'ArrowRight':
      if (!zeile.hatKinder) return null;
      if (!zeile.offen) return { art: 'aufklappen', id: zeile.knoten.id };
      return { art: 'fokus', id: zeilen[i + 1].knoten.id };
    case 'ArrowLeft':
      if (zeile.offen) return { art: 'zuklappen', id: zeile.knoten.id };
      return zeile.elternId ? { art: 'fokus', id: zeile.elternId } : null;
    case '*':
      return {
        art: 'geschwisterAufklappen',
        ids: zeilen.filter((z) => z.elternId === zeile.elternId && z.hatKinder).map((z) => z.knoten.id),
      };
    default:
      return null;
  }
}

/** Ziel beim Verschieben innerhalb der Geschwisterreihe (Alt+Pfeil hoch/runter); null am Rand der Reihe. */
export function reihenSchritt(zeile: Zeile, richtung: -1 | 1): AblageZiel | null {
  const index = zeile.index + richtung;
  if (index < 0 || index >= zeile.anzahl) return null;
  return { elternId: zeile.elternId, index };
}

/** Tippsuche: nächste Zeile nach `ab`, deren Titel mit `puffer` beginnt. */
export function tippsuche(zeilen: Zeile[], abId: string | null, puffer: string): string | null {
  if (!puffer) return null;
  const start = zeilen.findIndex((z) => z.knoten.id === abId);
  const p = puffer.toLocaleLowerCase(sprache());
  // Bei einem einzelnen Buchstaben zur nächsten passenden Zeile weiter, sonst die aktuelle behalten.
  const versatz = puffer.length === 1 ? 1 : 0;
  for (let n = 0; n < zeilen.length; n++) {
    const z = zeilen[(start + versatz + n + zeilen.length) % zeilen.length];
    if (z.knoten.titel.toLocaleLowerCase(sprache()).startsWith(p)) return z.knoten.id;
  }
  return null;
}

// ---------- Ziehen und Ablegen ----------

export type AblageArt = 'oberhalb' | 'unterhalb' | 'kind';

/**
 * Ablageart aus der senkrechten Lage des Zeigers in der Zielzeile (0 oben, 1 unten).
 * Ein aufgeklappter Knoten mit Kindern nimmt unten nur als Kind auf (sonst mehrdeutig).
 */
export function ablageArt(anteil: number, ziel: Zeile): AblageArt {
  const darfKind = ziel.knoten.art !== 'datei';
  if (!darfKind) return anteil < 0.5 ? 'oberhalb' : 'unterhalb';
  if (anteil < 0.28) return 'oberhalb';
  if (anteil > 0.72) return ziel.offen ? 'kind' : 'unterhalb';
  return 'kind';
}

export interface AblageZiel {
  elternId: string | null;
  /** Stelle in der Geschwisterreihe nach dem Herausnehmen des gezogenen Knotens. */
  index: number;
}

function kinderVon(baum: Knoten[], elternId: string | null): Knoten[] {
  if (elternId === null) return baum;
  return findeKnoten(baum, elternId)?.kinder ?? [];
}

/** Ziel einer Ablage oder null, wenn sie nicht erlaubt ist (auf sich selbst, in eigene Nachfahren, in ein Heft). */
export function ablageZiel(baum: Knoten[], gezogenId: string, ziel: Zeile, art: AblageArt): AblageZiel | null {
  const zielId = ziel.knoten.id;
  if (zielId === gezogenId || istNachfahre(baum, gezogenId, zielId)) return null;
  if (art === 'kind') {
    // Seiten bekommt ein Heft nur über seine eigenen Handlungen (Seite einfügen), nie durch Ziehen im Baum.
    if (ziel.knoten.art === 'datei' || ziel.knoten.heft || ziel.knoten.kalender || ziel.knoten.malerei) return null;
    const kinder = ziel.knoten.kinder.filter((k) => k.id !== gezogenId);
    return { elternId: zielId, index: kinder.length };
  }
  const geschwister = kinderVon(baum, ziel.elternId).filter((k) => k.id !== gezogenId);
  const stelle = geschwister.findIndex((k) => k.id === zielId);
  return { elternId: ziel.elternId, index: art === 'oberhalb' ? stelle : stelle + 1 };
}

/** Ändert die Ablage nichts (gleiche Stelle beim selben Eltern)? */
export function ablageOhneWirkung(baum: Knoten[], gezogenId: string, gezogenEltern: string | null, ziel: AblageZiel): boolean {
  if (ziel.elternId !== gezogenEltern) return false;
  const geschwister = kinderVon(baum, gezogenEltern);
  return geschwister.findIndex((k) => k.id === gezogenId) === ziel.index;
}

// ---------- Ein- und Ausrücken (Tab, Umschalt+Tab) ----------

/** Tab: als letzte Unterseite in die Seite davor; null, wenn es keine Seite davor gibt. */
export function einrueckZiel(zeile: Zeile, baum: Knoten[]): AblageZiel | null {
  if (zeile.index === 0) return null;
  const vorgaenger = kinderVon(baum, zeile.elternId)[zeile.index - 1];
  if (!vorgaenger || vorgaenger.art === 'datei' || vorgaenger.heft || vorgaenger.kalender || vorgaenger.malerei) return null;
  return { elternId: vorgaenger.id, index: vorgaenger.kinder.length };
}

/** Umschalt+Tab: eine Ebene höher, direkt hinter die bisherige Elternseite; null auf oberster Ebene. */
export function ausrueckZiel(zeile: Zeile, baum: Knoten[]): AblageZiel | null {
  if (zeile.elternId === null) return null;
  const weg = kette(baum, (k) => k.id === zeile.elternId);
  if (!weg) return null;
  const grosseltern = weg.length > 1 ? weg[weg.length - 2].id : null;
  const stelle = kinderVon(baum, grosseltern).findIndex((k) => k.id === zeile.elternId);
  return stelle < 0 ? null : { elternId: grosseltern, index: stelle + 1 };
}

// ---------- Ebenenlinie und Unterseiten ----------

export interface EbenenSpanne {
  elternId: string;
  /** Ebene der Kinder; die Linie steht auf dem Einzug der Elternseite. */
  ebene: number;
  vonId: string;
  bisId: string;
}

/** Sichtbare Zeilen, die zur selben Elternseite gehören wie die überfahrene (samt aufgeklappter Nachfahren). */
export function ebenenSpanne(zeilen: Zeile[], id: string): EbenenSpanne | null {
  const zeile = zeilen.find((z) => z.knoten.id === id);
  if (!zeile || zeile.elternId === null) return null;
  const eltern = zeilen.findIndex((z) => z.knoten.id === zeile.elternId);
  if (eltern < 0) return null;
  const elternEbene = zeilen[eltern].ebene;
  let bis = eltern + 1;
  while (bis + 1 < zeilen.length && zeilen[bis + 1].ebene > elternEbene) bis++;
  if (bis <= eltern || bis >= zeilen.length) return null;
  return { elternId: zeile.elternId, ebene: elternEbene + 1, vonId: zeilen[eltern + 1].knoten.id, bisId: zeilen[bis].knoten.id };
}

/** Alle Unterseiten in beliebiger Tiefe (für "3 Unterseiten gehen mit"). */
export function unterseitenAnzahl(knoten: Knoten): number {
  return knoten.kinder.reduce((n, k) => n + (k.art === 'datei' ? 0 : 1) + unterseitenAnzahl(k), 0);
}

/**
 * Was ein Eintrag als Wiki-Link in den Text bringt: eine Seite oder Notiz mit ihrem Pfad, ein Stapel oder Heft
 * der Handschrift mit seinem Ordner (die Seiten eines Hefts stehen nicht einzeln im Baum). Ordner ohne Seite, andere
 * Dateien, der Ordner Handschrift selbst und ein Heft außerhalb von ihm (kein Ziel `~handschrift/...` trifft es)
 * ergeben keinen Link (null).
 */
export function linkEintrag(k: Knoten): LinkEintrag | null {
  const pfad = k.art === 'seite' && k.datei ? k.datei : istStapelKnoten(k) || istHeftKnoten(k) ? k.ordner : undefined;
  if (!pfad) return null;
  const imOrdner = pfad.startsWith(`${HANDSCHRIFT_ORDNER}/`);
  if (!k.datei && !imOrdner) return null;
  const notiz = istHandschriftKnoten(k) || !k.datei;
  return { titel: k.titel, pfad, handschrift: notiz && imOrdner };
}
