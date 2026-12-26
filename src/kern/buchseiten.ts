/**
 * Bilder von Buchseiten aus BücherFreunde, über den Sync-Dienst und auf dem Gerät behalten: Was einmal zu
 * sehen war, steht auch ohne Netz unter der Tinte. Eine Buchseite ändert sich nie, darum gilt das Behaltene immer.
 */
import { VORGABEN } from '../handschrift/vorgaben';
import { ANBINDUNG_TEXTE } from '../texte/kern';
import { ZWISCHENSPEICHER } from '../vorrat/regeln';
import { anbindungen } from './anbindungen.svelte';

export interface Buchbild {
  daten: Blob;
  /** Breite in Pixeln, in der das Bild vorliegt. */
  breite: number;
}

const BREITEN = VORGABEN.buchseite.bildBreiten;

/** Kleinste gelieferte Breite, die für diese Anzeige scharf ist. */
export function bildBreite(pixel: number): number {
  return BREITEN.find((b) => b >= pixel) ?? BREITEN[BREITEN.length - 1];
}

/** Schlüssel im Speicher des Geräts, kein Ort im Netz. */
function schluessel(buch: number, seite: number, breite: number): string {
  return `https://buchseiten.invalid/${encodeURIComponent(anbindungen.dienstAdresse)}/${buch}/${seite}/${breite}`;
}

/** Ohne Speicher (privates Fenster, voll) kommt das Bild eben jedes Mal aus dem Netz. */
async function speicher(): Promise<Cache | null> {
  try {
    return await caches.open(ZWISCHENSPEICHER.buchseiten);
  } catch {
    return null;
  }
}

/** Bild in dieser Breite; ohne Netz auch in einer anderen. Wirft `AnbindungsFehler`, wenn es keins gibt. */
export async function buchbildHolen(buch: number, seite: number, breite: number): Promise<Buchbild> {
  await anbindungen.starten();
  const ort = await speicher();
  const behalten = async (b: number): Promise<Buchbild | null> => {
    const r = await ort?.match(schluessel(buch, seite, b));
    return r ? { daten: await r.blob(), breite: b } : null;
  };
  const da = await behalten(breite);
  if (da) return da;
  try {
    const daten = await anbindungen.buchseiteHolen(buch, seite, breite, ANBINDUNG_TEXTE.buchseite);
    await ort?.put(schluessel(buch, seite, breite), new Response(daten, { headers: { 'Content-Type': daten.type } })).catch(() => undefined);
    return { daten, breite };
  } catch (fehler) {
    for (const b of [...BREITEN].reverse()) {
      const anderes = await behalten(b);
      if (anderes) return anderes;
    }
    throw fehler;
  }
}
