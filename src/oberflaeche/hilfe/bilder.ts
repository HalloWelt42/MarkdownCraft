/**
 * Bildschirmfotos der Hilfe als reine Logik: Schreibweise der Bildvermerke, Marke für den Editor, Liste
 * der vorhandenen Bilder und Wahl des Bildes passend zur Art des Farbschemas.
 *
 * Schreibweise in den Hilfe-Dateien: `<!-- bild: <kennung> | <Beschreibung> -->`, die Kennung in Kleinbuchstaben,
 * Ziffern und Bindestrichen. Die Bilder legt `tools/hilfe-bilder/aufnehmen.mjs` je Sprache als
 * `public/hilfe-bilder/<sprache>/<kennung>-hell.png` und `-dunkel.png` ab, dazu `liste.json` mit Größe und Stand: Jede
 * Sprache zeigt ihre Oberfläche und ihren Beispiel-Bereich. Was nicht in der Liste steht, zeigt die Hilfe
 * nicht (kein toter Platzhalter). Dieselbe Regel liest das Skript in `tools/hilfe-bilder/lib/vermerke.mjs`.
 */
import { sprache, type Sprache } from '../../sprachen/sprachen';

/** Ordner aller Bilder der Hilfe relativ zur Wurzel der App, darunter einer je Sprache. */
export const BILDER_WURZEL = 'hilfe-bilder';
/** Ordner der Bilder des Malbuchs, nur eine Sprache. */
export const MALBUCH_BILDER = 'malbuch';

/** Ordner der Bilder einer Sprache unter der Basis der App (`/` oder etwa `/MarkdownCraft/`), ohne Angabe die der Sitzung. */
export function bildOrdner(s: Sprache = sprache()): string {
  return `${import.meta.env.BASE_URL}${BILDER_WURZEL}/${s}`;
}
/** Marke im aufbereiteten Markdown; der Editor liest sie als Rohblock, die Anzeige macht daraus das Bild. */
export const BILD_MARKE = 'hilfe:bild';

const KENNUNG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type BildArt = 'hell' | 'dunkel';

export interface BildVermerk {
  kennung: string;
  beschreibung: string;
}

/** Inhalt eines Bildvermerks (zwischen `bild:` und `-->`); ohne gültige Kennung null. */
export function bildVermerkLesen(innen: string): BildVermerk | null {
  const strich = innen.indexOf('|');
  if (strich < 0) return null;
  const kennung = innen.slice(0, strich).trim();
  const beschreibung = innen.slice(strich + 1).replace(/\s+/g, ' ').trim();
  return KENNUNG.test(kennung) ? { kennung, beschreibung } : null;
}

/** Alle gültigen Bildvermerke eines Textes. */
export function bildVermerkeDerDatei(text: string): BildVermerk[] {
  return [...text.matchAll(/<!--\s*bild\s*:([\s\S]*?)-->/g)].flatMap((m) => {
    const v = bildVermerkLesen(m[1]);
    return v ? [v] : [];
  });
}

/** Marke für den Editor; `-->` in der Beschreibung würde den Kommentar beenden und entfällt. */
export function bildMarke(v: BildVermerk): string {
  return `<!-- ${BILD_MARKE} ${v.kennung} | ${v.beschreibung.replace(/--+>?/g, '-')} -->`;
}

/** Umkehrung von `bildMarke` für den Quelltext eines Rohblocks; sonst null. */
export function bildAusMarke(quelle: string): BildVermerk | null {
  const m = new RegExp(`^<!--\\s*${BILD_MARKE}\\s+([\\s\\S]*?)-->$`).exec(quelle.trim());
  return m ? bildVermerkLesen(m[1]) : null;
}

// ---------- Liste der Bilder ----------

export interface BildDatei {
  datei: string;
  /** Pixel der Datei. */
  breite: number;
  hoehe: number;
}

export interface BildEintrag {
  kennung: string;
  /** Pixel je CSS-Pixel bei der Aufnahme. */
  dichte: number;
  hell?: BildDatei;
  dunkel?: BildDatei;
}

export type BildListe = ReadonlyMap<string, BildEintrag>;

function istDatei(wert: unknown): wert is BildDatei {
  const d = wert as BildDatei | null;
  return !!d && typeof d.datei === 'string' && /^[a-z0-9-]+\.png$/.test(d.datei) && d.breite > 0 && d.hoehe > 0;
}

/** Prüft den Inhalt von `liste.json`; Unbrauchbares entfällt. */
export function bildListeAus(roh: unknown): BildListe {
  const bilder = (roh as { bilder?: unknown } | null)?.bilder;
  const liste = new Map<string, BildEintrag>();
  if (!Array.isArray(bilder)) return liste;
  for (const b of bilder as Record<string, unknown>[]) {
    if (typeof b?.kennung !== 'string' || !KENNUNG.test(b.kennung)) continue;
    const dichte = typeof b.dichte === 'number' && b.dichte > 0 ? b.dichte : 1;
    liste.set(b.kennung, {
      kennung: b.kennung,
      dichte,
      ...(istDatei(b.hell) ? { hell: b.hell } : {}),
      ...(istDatei(b.dunkel) ? { dunkel: b.dunkel } : {}),
    });
  }
  return liste;
}

let geladen: Promise<BildListe> | null = null;

/** Liste der vorhandenen Bilder, einmal je Sitzung geladen; ohne Liste (Fehler, keine Bilder) leer. */
export function bildListeLaden(abrufen: typeof fetch = fetch): Promise<BildListe> {
  geladen ??= abrufen(`${bildOrdner()}/liste.json`)
    .then((a) => (a.ok ? a.json() : null))
    .then(bildListeAus)
    .catch(() => new Map());
  return geladen;
}

/** Nur für Tests: die nächste Anfrage lädt neu. */
export function bildListeVergessen(): void {
  geladen = null;
}

// ---------- Wahl ----------

export interface GewaehltesBild {
  adresse: string;
  /** Größe in CSS-Pixeln (Größe der Datei geteilt durch die Dichte). */
  breite: number;
  hoehe: number;
}

/** Art des aktiven Farbschemas aus `data-art` an der Wurzel; ohne Angabe hell. */
export function aktiveArt(wurzel: HTMLElement = document.documentElement): BildArt {
  return wurzel.dataset.art === 'dunkel' ? 'dunkel' : 'hell';
}

/** Bild einer Kennung für die Art des Farbschemas aus dem Ordner `ordner`; null, wenn es dafür keines gibt. */
export function bildWaehlen(liste: BildListe, kennung: string, art: BildArt, ordner: string = bildOrdner()): GewaehltesBild | null {
  const eintrag = liste.get(kennung);
  const datei = eintrag?.[art];
  if (!eintrag || !datei) return null;
  return {
    adresse: `${ordner}/${datei.datei}`,
    breite: Math.round(datei.breite / eintrag.dichte),
    hoehe: Math.round(datei.hoehe / eintrag.dichte),
  };
}
