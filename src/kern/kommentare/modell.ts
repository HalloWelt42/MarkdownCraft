/**
 * Kommentare an Textstellen: Modell einer Begleitdatei `.klartext/kommentare/<seite>.json` (FORMAT.md,
 * Abschnitt Kommentare). Ein Kommentar ohne `zu` beginnt einen Faden und hängt an einer Stelle im Text (`anker`),
 * Antworten nennen mit `zu` den Kommentar, auf den sie antworten. Kennungen sind UUIDs (`k-<uuid>`), nie Zähler: Zwei
 * Geräte, die gleichzeitig schreiben, führen über sie zusammen.
 */
import { neueKennung } from '../../handschrift/modell';
import { BLOCK_ARTEN, type BlockAngabe, type BlockArt } from './bloecke';

/**
 * Stelle im Text einer Seite: der markierte Text, je bis zu `ANKER_UMGEBUNG` Zeichen davor und danach und die Lage
 * im Text (Zeichen ab dem Anfang). Gezählt wird im Lesetext der Seite (`editor/kommentare.ts`): Text der Absätze,
 * Überschriften und Zellen, je ein Zeilenumbruch zwischen zwei Blöcken, ein Baustein im Text (Formel, Bild) als `￼`.
 */
export interface TextAnker {
  zitat: string;
  vorher: string;
  nachher: string;
  stelle: number;
}

/** Ein ganzer Block ohne eigenen Fließtext: Diagramm, Formel, Bild und so weiter (`bloecke.ts`). */
export interface BlockAnker {
  block: BlockAngabe;
}

/** Die ganze Seite: Der Faden hängt an keiner Stelle und steht in der Spalte oben. */
export interface SeitenAnker {
  seite: true;
}

export type KommentarAnker = TextAnker | BlockAnker | SeitenAnker;

export const istTextAnker = (a: KommentarAnker | undefined): a is TextAnker => !!a && 'zitat' in a;
export const istBlockAnker = (a: KommentarAnker | undefined): a is BlockAnker => !!a && 'block' in a;
export const istSeitenAnker = (a: KommentarAnker | undefined): a is SeitenAnker => !!a && 'seite' in a;

/** Ist das eine Art von Block, die MarkdownCraft kennt? Unbekannte einer neueren Version gelten als nicht gefunden. */
export const istBlockArt = (art: unknown): art is BlockArt => typeof art === 'string' && (BLOCK_ARTEN as readonly string[]).includes(art);

export interface Erledigt {
  /** Autor dessen, der den Faden erledigt hat. */
  von: string;
  /** Zeitpunkt nach ISO 8601 in UTC. */
  am: string;
}

export interface Kommentar {
  /** `k-<uuid>`. */
  id: string;
  /** Kennung des Kommentars, auf den dieser antwortet; fehlt beim ersten Kommentar eines Fadens. */
  zu?: string;
  /** Stelle im Text; nur beim ersten Kommentar eines Fadens. */
  anker?: KommentarAnker;
  /** Gerätename oder Konto aus der Anmeldung. */
  autor: string;
  /** Zeitpunkt nach ISO 8601 in UTC. */
  erstellt: string;
  /** Zuletzt bearbeitet; fehlt, solange der Text so ist wie beim Schreiben. */
  geaendert?: string;
  /** Faden erledigt; nur beim ersten Kommentar eines Fadens. */
  erledigt?: Erledigt;
  /** Reiner Text, Zeilenumbrüche bleiben. */
  text: string;
  /**
   * Alle Angaben, wie sie in der Datei standen, auch unbekannte einer neueren Version, in ihrer Reihenfolge. Beim
   * Schreiben ändert sich nur, was sich geändert hat; neue Kommentare haben keine.
   */
  roh?: Readonly<Record<string, unknown>>;
}

/** Zeichen Umgebung je Seite einer Stelle. */
export const ANKER_UMGEBUNG = 32;

/** Ein Faden: der erste Kommentar und die Antworten in der Reihenfolge ihres Entstehens. */
export interface Faden {
  /** Kennung des ersten Kommentars (auch wenn er fehlt). */
  id: string;
  /** Der erste Kommentar; null, wenn er auf einem anderen Gerät gelöscht wurde, während hier jemand antwortete. */
  wurzel: Kommentar | null;
  antworten: Kommentar[];
}

export function neueKommentarKennung(): string {
  return neueKennung('k');
}

/** Ist das eine Kennung, wie MarkdownCraft sie für Kommentare vergibt? */
export function istKommentarKennung(id: string): boolean {
  return /^k-[0-9A-Za-z-]{1,64}$/.test(id);
}

/** Zeitpunkt für `erstellt`, `geaendert` und `erledigt.am`. */
export function zeitpunkt(jetzt: number = Date.now()): string {
  return new Date(jetzt).toISOString();
}

/**
 * Fäden aus den Kommentaren einer Datei: je erster Kommentar ein Faden, Antworten darunter nach `erstellt`.
 * Antworten auf einen Kommentar, den es nicht mehr gibt, bilden einen eigenen Faden ohne Wurzel, damit nichts
 * verloren geht. Fäden stehen in der Reihenfolge der Datei.
 */
export function faedenBilden(kommentare: readonly Kommentar[]): Faden[] {
  const wurzeln = new Map<string, Faden>();
  const faeden: Faden[] = [];
  for (const k of kommentare) {
    if (k.zu) continue;
    const f: Faden = { id: k.id, wurzel: k, antworten: [] };
    wurzeln.set(k.id, f);
    faeden.push(f);
  }
  for (const k of kommentare) {
    if (!k.zu) continue;
    let f = wurzeln.get(k.zu);
    if (!f) {
      f = { id: k.zu, wurzel: null, antworten: [] };
      wurzeln.set(k.zu, f);
      faeden.push(f);
    }
    f.antworten.push(k);
  }
  for (const f of faeden) f.antworten.sort((a, b) => (a.erstellt < b.erstellt ? -1 : a.erstellt > b.erstellt ? 1 : 0));
  return faeden;
}
