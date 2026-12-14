/**
 * Zeilen eines Blatts zum Abschreiben: Das Lineal der Vorlage markiert eine Zeile der Handschrift und rückt
 * Zeile um Zeile weiter. Die Zeilen folgen dem Raster des Papiers (Zeilenhöhe, beim linierten Papier ab der ersten
 * Linie), damit das Lineal genau zwischen den Linien liegt. Gezählt werden nur Zeilen, in denen etwas steht: Leere
 * Zeilen überspringt das Lineal, so wie man beim Abschreiben auch über sie hinwegliest. Ein leeres Blatt hat die
 * Zeilen seines ganzen Rasters.
 *
 * Reine Rechnung ohne DOM; die Lage in Bildschirmpunkten rechnet die Ansicht aus dem Maßstab.
 */
import { formRahmen } from './formen/geometrie';
import { rahmenVon, type Blatt } from './modell';
import { hoeheAllerSeiten, seitenHoehe } from './seiten';
import { zeilenRaster } from './papier/papier';

/** Eine Zeile des Rasters in Blattpixeln. */
export interface Zeile {
  oben: number;
  unten: number;
  /** Seite des Blatts (0 die erste), auf der die Zeile liegt. */
  seite: number;
}

/**
 * Oberkante der ersten Zeile des Rasters. Auf Papier mit Linien steht die Schrift auf den Linien: Die Zeile über der
 * ersten Linie beginnt eine Zeilenhöhe darüber. Das Raster läuft von dort aus nach oben bis an den Rand weiter, damit
 * auch eine Überschrift im Kopfraum eine Zeile bekommt. Das Raster selbst kommt vom Papier (`zeilenRaster`); bei einer
 * Vorlage, die jede Seite neu gliedert, gilt der Beginn ab dem oberen Rand jeder Seite.
 */
export function rasterBeginn(b: Pick<Blatt, 'papier'>): number {
  const { erste, hoehe } = zeilenRaster(b.papier);
  return erste - Math.ceil(erste / hoehe) * hoehe;
}

/** Zeilen je Seite bei einem Raster, das jede Seite neu beginnt. */
function zeilenJeSeite(b: Pick<Blatt, 'papier' | 'fest' | 'hoehe'>): number {
  return Math.max(1, Math.ceil((seitenHoehe(b) - rasterBeginn(b)) / zeilenRaster(b.papier).hoehe));
}

function zeileNummer(b: Pick<Blatt, 'papier' | 'fest' | 'hoehe'>, y: number): number {
  const r = zeilenRaster(b.papier);
  if (!r.jeSeite) return Math.floor((y - rasterBeginn(b)) / r.hoehe);
  const sh = seitenHoehe(b);
  const seite = Math.max(0, Math.floor(y / sh));
  const k = Math.min(zeilenJeSeite(b) - 1, Math.max(0, Math.floor((y - seite * sh - rasterBeginn(b)) / r.hoehe)));
  return seite * zeilenJeSeite(b) + k;
}

function zeileVon(b: Pick<Blatt, 'papier' | 'fest' | 'hoehe'>, nummer: number): Zeile {
  const r = zeilenRaster(b.papier);
  const sh = seitenHoehe(b);
  if (r.jeSeite) {
    const je = zeilenJeSeite(b);
    const seite = Math.floor(nummer / je);
    const oben = rasterBeginn(b) + (nummer % je) * r.hoehe;
    return { oben: seite * sh + Math.max(0, oben), unten: seite * sh + Math.min(sh, oben + r.hoehe), seite };
  }
  const oben = rasterBeginn(b) + nummer * r.hoehe;
  const mitte = Math.max(0, oben + r.hoehe / 2);
  return { oben: Math.max(0, oben), unten: oben + r.hoehe, seite: Math.floor(mitte / sh) };
}

/**
 * Zeilen mit Schrift oder Formen, von oben nach unten. Ein Strich zählt zu der Zeile, in der seine Mitte liegt; so
 * landen Unterlängen und i-Punkte in der Zeile ihres Worts. Ohne Striche und Formen: alle Zeilen des Blatts.
 */
export function zeilenVon(b: Blatt): Zeile[] {
  const nummern = new Set<number>();
  const dazu = (y0: number, y1: number) => nummern.add(zeileNummer(b, (y0 + y1) / 2));
  for (const s of b.striche) {
    const r = rahmenVon(s);
    dazu(r.y0, r.y1);
  }
  for (const f of b.formen) {
    const r = formRahmen(f);
    dazu(r.y0, r.y1);
  }
  if (!nummern.size) {
    const bis = zeileNummer(b, hoeheAllerSeiten(b) - 1);
    for (let n = Math.max(0, zeileNummer(b, 0)); n <= bis; n++) nummern.add(n);
  }
  return [...nummern].sort((a, c) => a - c).map((n) => zeileVon(b, n));
}

/** Stelle `i` auf die vorhandenen Zeilen begrenzt (0 bei keiner Zeile). */
export function zeileBegrenzt(zeilen: readonly Zeile[], i: number): number {
  if (!zeilen.length || !Number.isFinite(i)) return 0;
  return Math.min(zeilen.length - 1, Math.max(0, Math.round(i)));
}

/** Erste Zeile, die auf der Seite `seite` liegt, oder die nächste danach; sonst die letzte. */
export function zeileAufSeite(zeilen: readonly Zeile[], seite: number): number {
  const i = zeilen.findIndex((z) => z.seite >= seite);
  return i < 0 ? Math.max(0, zeilen.length - 1) : i;
}
