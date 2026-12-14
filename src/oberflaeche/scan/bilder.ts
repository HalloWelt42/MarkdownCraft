/**
 * Bilder der Scanmappe für die Anzeige: kleine Vorschauen fürs Raster und das ganze Bild für die
 * Einzelansicht, beide als Adresse auf einen Blob. Gelesen wird über die Ablage, also über jeden Speicher. Vorschauen
 * merkt sich die Mappe je Datei und Stand (Größe und Zeit), so lädt ein gedrehtes oder umgerechnetes Bild neu, ein
 * unverändertes nicht. Gemerkt werden höchstens `HOECHSTENS` Vorschauen, die ältesten gehen zuerst.
 */
import type { Arbeitsbereich, Fassung, RelPfad } from '../../ablage/schnittstelle';
import { bildOeffnen } from '../../scan/umrechnen';

/** Lange Kante einer Vorschau in Pixeln (scharf für Kacheln bis etwa 240 Punkte auf Retina). */
const VORSCHAU_LANG = 480;
const HOECHSTENS = 400;

const vorschauen = new Map<string, Promise<string | null>>();

function schluessel(bereich: Arbeitsbereich, datei: RelPfad, fassung?: Fassung): string {
  return `${bereich.id}|${datei}|${fassung ? `${fassung.geaendert}:${fassung.groesse}` : ''}`;
}

async function blobVon(bereich: Arbeitsbereich, datei: RelPfad): Promise<Blob | null> {
  const r = await bereich.leseBinaer(datei);
  return r.ok ? new Blob([r.wert.daten as Uint8Array<ArrayBuffer>]) : null;
}

async function verkleinern(blob: Blob): Promise<Blob> {
  const bild = await bildOeffnen(blob);
  try {
    const faktor = Math.min(1, VORSCHAU_LANG / Math.max(bild.width, bild.height));
    const breite = Math.max(1, Math.round(bild.width * faktor));
    const hoehe = Math.max(1, Math.round(bild.height * faktor));
    const c = document.createElement('canvas');
    c.width = breite;
    c.height = hoehe;
    const ctx = c.getContext('2d');
    if (!ctx) return blob;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bild, 0, 0, breite, hoehe);
    return await new Promise<Blob>((ja) => c.toBlob((b) => ja(b ?? blob), 'image/jpeg', 0.82));
  } finally {
    bild.close();
  }
}

/** Adresse der Vorschau einer Seite; null, wenn sich das Bild nicht lesen lässt. */
export function vorschau(bereich: Arbeitsbereich, datei: RelPfad, fassung?: Fassung): Promise<string | null> {
  const k = schluessel(bereich, datei, fassung);
  const da = vorschauen.get(k);
  if (da) {
    // Zuletzt gebraucht: ans Ende, damit beim Aufräumen die ältesten zuerst gehen.
    vorschauen.delete(k);
    vorschauen.set(k, da);
    return da;
  }
  const neu = (async () => {
    try {
      const blob = await blobVon(bereich, datei);
      return blob ? URL.createObjectURL(await verkleinern(blob)) : null;
    } catch {
      return null;
    }
  })();
  vorschauen.set(k, neu);
  aufraeumen();
  return neu;
}

function aufraeumen(): void {
  while (vorschauen.size > HOECHSTENS) {
    const [aeltester, adresse] = vorschauen.entries().next().value as [string, Promise<string | null>];
    vorschauen.delete(aeltester);
    void adresse.then((a) => a && URL.revokeObjectURL(a));
  }
}

/** Das ganze Bild als Adresse; der Aufrufer gibt sie mit `URL.revokeObjectURL` frei. */
export async function ganzesBild(bereich: Arbeitsbereich, datei: RelPfad): Promise<string | null> {
  const blob = await blobVon(bereich, datei);
  return blob ? URL.createObjectURL(blob) : null;
}

/** Das ganze Bild als Blob (für die Qualitätsvorschau). */
export function bildBlob(bereich: Arbeitsbereich, datei: RelPfad): Promise<Blob | null> {
  return blobVon(bereich, datei);
}
