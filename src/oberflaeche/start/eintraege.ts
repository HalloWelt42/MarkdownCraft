/**
 * Eine Liste je Speicher auf der Startseite: Bereiche und Dokumente stehen je genau einmal, auch wenn ein
 * Dokument zugleich in "Zuletzt geöffnet" und im Speicher des Browsers steht. Je Zeile der Ort als kurzes Wort, eine
 * Zeit (geändert, wo bekannt, sonst geöffnet) und, wo bekannt, die Größe. Gezeigt werden die zuletzt geöffneten, der
 * Rest unter "Alle zeigen" mit Suche und Sortierung. Reine Logik ohne Oberfläche.
 */
import type { BrowserDokument } from '../../ablage/gemeinsam';
import { dokumentArt } from '../../kern/pfade';
import type { Art } from '../logik/arten';
import type { BereichZeile } from '../dienste/speicherwahl.svelte';
import { sprache } from '../../sprachen/sprachen';

export type EintragOrt = 'browser' | 'ordner' | 'datei' | 'ohne-ort' | 'keiner';

export interface StartEintrag {
  id: string;
  name: string;
  /** Einzelnes Dokument (ohne Seitenbaum) statt Bereich. */
  dokument: boolean;
  art: Art;
  ort: EintragOrt;
  /** Zuletzt geöffnet; fehlt, wenn es hier noch nie offen war. */
  geoeffnet?: number;
  /** Zuletzt geändert; nur bei Dokumenten im Browser bekannt. */
  geaendert?: number;
  groesse?: number;
  /** Zeile aus "Zuletzt geöffnet" bzw. den Bereichen des Speichers (Fortsetzen, Vergessen, Papierkorb). */
  zeile?: BereichZeile;
  /** Dokument im Speicher des Browsers (Öffnen, Herunterladen, Papierkorb im Browser, Übernehmen). */
  imBrowser?: BrowserDokument;
}

export type Sortierung = 'geoeffnet' | 'geaendert' | 'name';
export const SORTIERUNGEN: readonly Sortierung[] = ['geoeffnet', 'geaendert', 'name'];

/** Zeit, die die Zeile zeigt: geändert, wo bekannt, sonst geöffnet. */
export function zeitVon(e: StartEintrag): { art: 'geaendert' | 'geoeffnet'; wann: number } | null {
  if (e.geaendert !== undefined) return { art: 'geaendert', wann: e.geaendert };
  if (e.geoeffnet !== undefined) return { art: 'geoeffnet', wann: e.geoeffnet };
  return null;
}

function ortVon(z: BereichZeile): EintragOrt {
  if (z.art === 'browser-speicher') return 'browser';
  if (z.art === 'zentral') return 'keiner';
  return z.einzeldatei ? 'datei' : 'ordner';
}

/**
 * Führt die Zeilen eines Speichers mit den Dokumenten im Browser zusammen (dieselbe Kennung = derselbe Eintrag).
 * `ohneOrt` nennt Dokumente, die noch keinen Ort haben.
 */
export function eintraegeBilden(zeilen: readonly BereichZeile[], imBrowser: readonly BrowserDokument[] = [], ohneOrt: (id: string) => boolean = () => false): StartEintrag[] {
  const dokumente = new Map(imBrowser.map((d) => [d.id, d]));
  const liste: StartEintrag[] = zeilen.map((z) => {
    const d = dokumente.get(z.id);
    dokumente.delete(z.id);
    const dokument = !!z.einzeldatei || !!d;
    return {
      id: z.id,
      name: d?.name ?? z.name,
      dokument,
      art: dokument ? dokumentArt(d?.name ?? z.name) : 'bereich',
      ort: ohneOrt(z.id) ? 'ohne-ort' : d ? 'browser' : ortVon(z),
      geoeffnet: z.zuletzt,
      geaendert: d?.geaendert,
      groesse: d?.groesse,
      zeile: z,
      imBrowser: d,
    };
  });
  for (const d of dokumente.values()) {
    liste.push({
      id: d.id, name: d.name, dokument: true, art: dokumentArt(d.name), ort: ohneOrt(d.id) ? 'ohne-ort' : 'browser',
      geaendert: d.geaendert, groesse: d.groesse, imBrowser: d,
    });
  }
  return liste;
}

const namen = new Intl.Collator(sprache(), { numeric: true, sensitivity: 'base' });

export function sortieren(liste: readonly StartEintrag[], nach: Sortierung): StartEintrag[] {
  const zeit = (e: StartEintrag) => (nach === 'geaendert' ? (zeitVon(e)?.wann ?? -1) : (e.geoeffnet ?? -1));
  return [...liste].sort((a, b) => {
    if (nach === 'name') return namen.compare(a.name, b.name);
    const unterschied = zeit(b) - zeit(a);
    if (unterschied !== 0) return unterschied;
    // Gleich (etwa nie geöffnet): das zuletzt geänderte, dann nach Name.
    return (b.geaendert ?? -1) - (a.geaendert ?? -1) || namen.compare(a.name, b.name);
  });
}

/** Treffer der Suche im Namen, ohne Groß- und Kleinschreibung. */
export function filtern(liste: readonly StartEintrag[], suche: string): StartEintrag[] {
  const wort = suche.trim().toLocaleLowerCase(sprache());
  return wort ? liste.filter((e) => e.name.toLocaleLowerCase(sprache()).includes(wort)) : [...liste];
}

/** Die ersten `anzahl` zuletzt geöffneten; der Rest steht unter "Alle zeigen". */
export function zuletztGeoeffnete(liste: readonly StartEintrag[], anzahl: number): StartEintrag[] {
  return sortieren(liste, 'geoeffnet').slice(0, Math.max(0, anzahl));
}

/**
 * Steht die ganze Liste offen (Suche, Sortierung, "Weniger zeigen")? Nur, solange es mehr Einträge gibt, als zuerst
 * stehen: Schrumpft die Liste darunter (Papierkorb, Aus der Liste nehmen), gilt wieder die kurze Liste.
 */
export function alleOffen(gewaehlt: boolean, gesamt: number, anzahl: number): boolean {
  return gewaehlt && gesamt > anzahl;
}
