/**
 * Begleitdateien einer Seite: MarkdownCraft-Daten zu einer Seite unter `.klartext/<art>/`, ein Spiegel
 * des Bereichs (Kommentare). Was zu einer Seite gehört, hält die Ablage nach, im selben Zug wie den Umbau der Seite;
 * der Kern merkt davon nichts. Zwilling von `dienst/markdowncraft_sync/begleitdateien.py`, beide folgen derselben Regel
 * (docs/SYNC.md, "Was zu einer Seite gehört"):
 *
 * - Spiegel eines Pfads: die Datei `<ordner>/<pfad><endung>` (für die Seite selbst) und der Ordner `<ordner>/<pfad>`
 *   (für die Seiten darunter). Was unter `.klartext/` liegt, hat keinen Spiegel.
 * - Eine Seite, die an einen Pfad kommt, bringt ihren Spiegel mit oder beginnt ohne. Verschieben und Umbenennen nehmen
 *   ihn mit; was am Ziel noch von einer früheren Seite liegt, kommt vorher nach
 *   `.klartext/papierkorb/<zeitstempel>/<Pfad des Spiegels>`. Ein Umzug nur in Groß- und Kleinschreibung legt nichts
 *   beiseite (ohne diesen Unterschied ist es dieselbe Datei).
 * - Die Seite ohne Text eines Ordners (`Ordner.md`, noch ohne Datei) zieht mit dem Ordner um, ihr Spiegel ebenso.
 * - Eine neue Seite (`legtSeiteAn`) und das Ziel einer Kopie beginnen ohne Spiegel. Ist das Neue ein Ordner ohne Seite
 *   mit Text (neu angelegt oder kopiert), gilt das auch für seine Seite ohne Text.
 * - Der Papierkorb lässt den Spiegel liegen: Kommt die Seite zurück, findet sie ihn wieder.
 *
 * Ordner im Browser und in der App führen die Regel hier aus (`spiegelUmziehen`, `spiegelFreimachen`); die Ablage
 * "zentral" überlässt sie dem Sync-Dienst, der sie unter der Sperre des Bereichs ausführt, und bildet sie nur ab,
 * solange Umbauten vorgemerkt sind (`zentral-umbau.ts`).
 *
 * Neue Arten tragen sich in `BEGLEITDATEIEN` ein und ziehen damit von selbst mit (im Dienst ebenso).
 */
import type { RelPfad, SchreibOptionen } from './schnittstelle';
import { KLARTEXT_ORDNER, papierkorbOrdner } from './klartext-ordner';
import { liegtIn, verbinden } from '../kern/pfade';
import { kuenftigeSeite } from '../kern/seitenpfade';

export interface BegleitArt {
  /** Ordner unter `.klartext/`, darin der Spiegel unter dem Pfad der Seite. */
  readonly ordner: RelPfad;
  /** Endung der Datei einer Seite, angehängt an den Pfad samt dessen Endung. */
  readonly endung: string;
}

export const BEGLEITDATEIEN = {
  kommentare: { ordner: `${KLARTEXT_ORDNER}/kommentare`, endung: '.json' },
} as const satisfies Record<string, BegleitArt>;

export type BegleitArtName = keyof typeof BEGLEITDATEIEN;

const ARTEN: readonly BegleitArt[] = Object.values(BEGLEITDATEIEN);

export interface SpiegelUmzug {
  alt: RelPfad;
  neu: RelPfad;
}

// ---- Regeln ----

/** Datei einer Art zu einer Seite, etwa `.klartext/kommentare/Notiz.md.json`. */
export function begleitPfad(art: BegleitArtName | BegleitArt, seite: RelPfad): RelPfad {
  const a = typeof art === 'string' ? BEGLEITDATEIEN[art] : art;
  return `${a.ordner}/${seite}${a.endung}`;
}

function spiegelOrdner(art: BegleitArt, pfad: RelPfad): RelPfad {
  return `${art.ordner}/${pfad}`;
}

/** Nur Pfade des Bereichs haben einen Spiegel, nichts unter `.klartext/` (auch der Spiegel selbst nicht). */
export function hatSpiegel(pfad: RelPfad): boolean {
  return pfad !== '' && !liegtIn(pfad, KLARTEXT_ORDNER);
}

/**
 * Was mit einem Umzug von `von` nach `nach` mitzieht: Datei und Ordner des Spiegels je Art, mit `seiteOhneText` (ein
 * Ordner ohne Seite mit Text an beiden Orten) auch die Datei seiner Seite ohne Text.
 */
export function spiegelUmzuege(von: RelPfad, nach: RelPfad, seiteOhneText = false): SpiegelUmzug[] {
  if (!hatSpiegel(von) || !hatSpiegel(nach)) return [];
  return ARTEN.flatMap((art) => [
    { alt: begleitPfad(art, von), neu: begleitPfad(art, nach) },
    { alt: spiegelOrdner(art, von), neu: spiegelOrdner(art, nach) },
    ...(seiteOhneText ? [{ alt: begleitPfad(art, kuenftigeSeite(von)), neu: begleitPfad(art, kuenftigeSeite(nach)) }] : []),
  ]);
}

/**
 * Spiegel eines Pfads: die Datei je Art, mit `mitOrdner` auch der Ordner (für das Ziel einer Kopie), mit
 * `seiteOhneText` (ein Ordner ohne Seite mit Text) auch die Datei seiner Seite ohne Text.
 */
export function spiegelVon(pfad: RelPfad, mitOrdner: boolean, seiteOhneText = false): RelPfad[] {
  if (!hatSpiegel(pfad)) return [];
  return ARTEN.flatMap((art) => [
    begleitPfad(art, pfad),
    ...(mitOrdner ? [spiegelOrdner(art, pfad)] : []),
    ...(seiteOhneText ? [begleitPfad(art, kuenftigeSeite(pfad))] : []),
  ]);
}

export interface ImSpiegel {
  /** Seite (oder Ordner des Bereichs), zu der der Pfad gehört. */
  seite: RelPfad;
  /** Die Datei der Seite (sonst ein Ordner im Spiegel). */
  datei: boolean;
  /** Derselbe Pfad im Spiegel für eine andere Seite. */
  zurueck(seite: RelPfad): RelPfad;
}

/** Wozu ein Pfad im Spiegel gehört; null außerhalb des Spiegels. */
export function seiteImSpiegel(pfad: RelPfad): ImSpiegel | null {
  for (const art of ARTEN) {
    if (pfad === art.ordner || !liegtIn(pfad, art.ordner)) continue;
    const rest = pfad.slice(art.ordner.length + 1);
    if (rest.endsWith(art.endung) && rest.length > art.endung.length) {
      return { seite: rest.slice(0, -art.endung.length), datei: true, zurueck: (s) => begleitPfad(art, s) };
    }
    return { seite: rest, datei: false, zurueck: (s) => spiegelOrdner(art, s) };
  }
  return null;
}

/** Legt dieses Schreiben eine neue Seite an (eine Handlung mit neuer Datei)? Sie beginnt ohne Spiegel. */
export function legtSeiteAn(optionen?: SchreibOptionen): boolean {
  return !!(optionen?.neu && optionen.vorgang);
}

/** Ort im Papierkorb unter `.klartext/`, an dem ein verdrängter Spiegel liegt. */
export function beiseiteOrt(pfad: RelPfad, jetzt: number, nummer: number): RelPfad {
  return verbinden(papierkorbOrdner(jetzt, nummer), pfad);
}

// ---- Ausführen in Ordnern (Browser und App) ----

/** Was eine Ablage für ihren Spiegel können muss. Fehler wirft sie. */
export interface SpiegelOrt {
  art(pfad: RelPfad): Promise<'datei' | 'ordner' | null>;
  /** Verschiebt und legt fehlende Ordner darüber an; nur Groß und Klein geht über einen freien Zwischennamen. */
  verschieben(von: RelPfad, nach: RelPfad): Promise<void>;
  jetzt(): number;
}

/** Nach dem Umzug einer Seite (oder eines Ordners) von `von` nach `nach`: Der Spiegel zieht mit. */
export async function spiegelUmziehen(ort: SpiegelOrt, von: RelPfad, nach: RelPfad): Promise<void> {
  if (!hatSpiegel(von) || !hatSpiegel(nach)) return;
  const seiteOhneText = await schritt(() => seiteOhneTextZiehtMit(ort, von, nach), false);
  for (const u of spiegelUmzuege(von, nach, seiteOhneText)) await schritt(() => einenUmziehen(ort, u), undefined);
}

/**
 * Vor oder nach einer neuen Seite, nach einem neuen Ordner (mit `mitOrdner`: dem Ziel einer Kopie) an `pfad`: Was dort
 * liegt, kommt beiseite, bei einem Ordner ohne Seite mit Text auch der Spiegel seiner Seite ohne Text.
 */
export async function spiegelFreimachen(ort: SpiegelOrt, pfad: RelPfad, mitOrdner: boolean): Promise<void> {
  const seiteOhneText = await schritt(() => hatSeiteOhneText(ort, pfad), false);
  for (const s of spiegelVon(pfad, mitOrdner, seiteOhneText)) {
    await schritt(async () => {
      if ((await ort.art(s)) !== null) await beiseitelegen(ort, s);
    }, undefined);
  }
}

/** Ist `nach` ein Ordner, dessen Seite ohne Text mitzieht? Nur, wenn an keinem der beiden Orte eine Seite mit Text liegt. */
async function seiteOhneTextZiehtMit(ort: SpiegelOrt, von: RelPfad, nach: RelPfad): Promise<boolean> {
  if ((await ort.art(nach)) !== 'ordner') return false;
  return (await ort.art(kuenftigeSeite(von))) === null && (await ort.art(kuenftigeSeite(nach))) === null;
}

/** Ist `pfad` ein Ordner, dessen Seite ohne Text (`Ordner.md`) keine Datei hat? */
async function hatSeiteOhneText(ort: SpiegelOrt, pfad: RelPfad): Promise<boolean> {
  return (await ort.art(pfad)) === 'ordner' && (await ort.art(kuenftigeSeite(pfad))) === null;
}

async function einenUmziehen(ort: SpiegelOrt, u: SpiegelUmzug): Promise<void> {
  if (u.alt.toLowerCase() !== u.neu.toLowerCase() && (await ort.art(u.neu)) !== null) await beiseitelegen(ort, u.neu);
  if ((await ort.art(u.alt)) === null) return;
  await ort.verschieben(u.alt, u.neu);
}

async function beiseitelegen(ort: SpiegelOrt, pfad: RelPfad): Promise<void> {
  const jetzt = ort.jetzt();
  for (let nummer = 0; ; nummer++) {
    const ziel = beiseiteOrt(pfad, jetzt, nummer);
    if ((await ort.art(ziel)) === null) return ort.verschieben(pfad, ziel);
  }
}

/**
 * Ein Schritt am Spiegel. Scheitert er, gilt der Umbau der Seite trotzdem: Der Spiegel bleibt, wo er ist, verloren geht
 * nichts (wie im Dienst, der es nur protokolliert).
 */
async function schritt<T>(tun: () => Promise<T>, sonst: T): Promise<T> {
  try {
    return await tun();
  } catch {
    return sonst;
  }
}
