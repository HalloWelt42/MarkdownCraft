/**
 * Dienstkarten: Einträge eigener Dienste (Videos aus Videoarchiv, Dateien der Cloud, Bilder aus
 * Bildarchiv) als Link mit Karte. Reine Logik ohne Oberfläche: welche Dienste es gibt, woran eine Adresse zu
 * erkennen ist, Treffer der Suche und die Angaben einer Karte als kurze Texte.
 *
 * Woran ein Dienst seine Adressen erkennt, meldet der Sync-Dienst je Anbindung (`karten`: Ursprung der Oberfläche und
 * Pfadanfänge). Ob die Adresse wirklich zu einem Eintrag führt, prüft er erst beim Holen. In der Datei steht nur der
 * Link mit der Marke der Linkvorschau (FORMAT.md); Titel, Angaben und Bild liegen unter `.klartext/vorschau/`.
 */
import { TEXTE_EDITOR_BASIS } from '../texte/editor-basis';
import { datumText, groesseText } from '../texte/editor-medien';

/** Die Dienste in der Reihenfolge des Menüs "/"; die Kennung ist die der Anbindung im Sync-Dienst. */
export const DIENSTKARTEN = ['videoarchiv', 'cloud-dateien', 'bildarchiv'] as const;
export type DienstkartenArt = (typeof DIENSTKARTEN)[number];

const SYMBOLE: Record<DienstkartenArt, string> = {
  videoarchiv: 'fa-solid fa-film',
  'cloud-dateien': 'fa-solid fa-cloud',
  bildarchiv: 'fa-regular fa-images',
};

export function istDienstkartenArt(id: string): id is DienstkartenArt {
  return (DIENSTKARTEN as readonly string[]).includes(id);
}

/** Symbol eines Dienstes (Font Awesome) für Menü, Karte und Einstellungen; null für andere Anbindungen. */
export function dienstSymbol(id: string): string | null {
  return istDienstkartenArt(id) ? SYMBOLE[id] : null;
}

/** Woran die Geräte eine Adresse des Dienstes erkennen, so wie der Sync-Dienst es meldet. */
export interface KartenAngebot {
  /** Ursprung der Oberfläche des Dienstes, etwa https://tube.example.org. */
  oberflaeche: string;
  /** Pfadanfänge, die zu einem Eintrag führen, etwa /watch/. */
  pfade: string[];
  /** Die Einträge sind Bilder, und der Dienst liefert sie in voller Größe; ohne Angabe nicht. */
  bilder?: true;
}

export function angebotAus(roh: unknown): KartenAngebot | null {
  const r = roh as { oberflaeche?: unknown; pfade?: unknown; bilder?: unknown } | null;
  if (!r || typeof r !== 'object' || typeof r.oberflaeche !== 'string' || !Array.isArray(r.pfade)) return null;
  const pfade = r.pfade.filter((p): p is string => typeof p === 'string' && p.startsWith('/'));
  if (!r.oberflaeche || !pfade.length) return null;
  return { oberflaeche: r.oberflaeche, pfade, ...(r.bilder === true ? { bilder: true as const } : {}) };
}

function urlVon(adresse: string): URL | null {
  try {
    return new URL(adresse.trim());
  } catch {
    return null;
  }
}

/** Führt die Adresse in die Oberfläche des Dienstes, zu einem seiner Einträge (gleicher Ursprung, Pfad mit Anfang)? */
export function angebotErkennt(angebot: KartenAngebot, adresse: string): boolean {
  const url = urlVon(adresse);
  const basis = urlVon(angebot.oberflaeche);
  if (!url || !basis || url.origin !== basis.origin || url.username || url.password) return false;
  return angebot.pfade.some((anfang) => url.pathname.startsWith(anfang) && url.pathname.length > anfang.length);
}

/** Kurze Angaben einer Karte, so wie der Dienst sie liefert (roh, Formatierung erst in der Anzeige). */
export interface DienstAngaben {
  /** Dauer eines Videos in Sekunden. */
  dauerS: number | null;
  kanal: string | null;
  /** Maße eines Bilds in Pixeln. */
  breite: number | null;
  hoehe: number | null;
  /** Kurzname der Dateiart in Großbuchstaben, etwa PDF. */
  format: string | null;
  /** Größe einer Datei in Bytes. */
  groesse: number | null;
  /** Datum der letzten Änderung (JJJJ-MM-TT). */
  datum: string | null;
  /** Ordner einer Datei (nur in der Suche). */
  ordner: string | null;
  inhaltstyp: string | null;
}

function ganzzahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) && wert > 0 ? Math.round(wert) : null;
}

function kurztext(wert: unknown, hoechstens: number): string | null {
  return typeof wert === 'string' && wert.trim() ? wert.trim().slice(0, hoechstens) : null;
}

export function angabenAus(roh: unknown): DienstAngaben {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const datum = typeof r.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.datum) ? r.datum : null;
  return {
    dauerS: ganzzahl(r.dauer_s),
    kanal: kurztext(r.kanal, 120),
    breite: ganzzahl(r.breite),
    hoehe: ganzzahl(r.hoehe),
    format: kurztext(r.format, 12),
    groesse: ganzzahl(r.groesse),
    datum,
    ordner: kurztext(r.ordner, 600),
    inhaltstyp: kurztext(r.inhaltstyp, 120),
  };
}

/** Ein Eintrag in der Suche eines Dienstes. */
export interface DienstTreffer {
  /** Link auf den Eintrag in der Oberfläche des Dienstes. */
  adresse: string;
  titel: string;
  angaben: DienstAngaben;
  /** Kennung für das kleine Bild der Suche; null ohne Bild. */
  bild: string | null;
}

export function trefferAus(roh: unknown): DienstTreffer | null {
  const r = roh as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r.adresse !== 'string' || !/^https?:\/\//i.test(r.adresse)) return null;
  return {
    adresse: r.adresse,
    titel: kurztext(r.titel, 300) ?? r.adresse,
    angaben: angabenAus(r.angaben),
    bild: typeof r.bild === 'string' && r.bild ? r.bild : null,
  };
}

/** Dauer wie in Spielern üblich: 0:42, 30:34, 1:02:03. */
export function dauerText(sekunden: number): string {
  const s = Math.max(0, Math.round(sekunden));
  const zwei = (n: number) => String(n).padStart(2, '0');
  const stunden = Math.floor(s / 3600);
  const minuten = Math.floor((s % 3600) / 60);
  return stunden ? `${stunden}:${zwei(minuten)}:${zwei(s % 60)}` : `${minuten}:${zwei(s % 60)}`;
}

/** Eine Angabe zur Anzeige: Symbol, kurzer Wert und wofür er steht (Tooltip, Bildschirmleser). */
export interface AngabeText {
  symbol: string;
  text: string;
  titel: string;
}

/** Die Angaben einer Karte als kurze Werte mit Symbol, in fester Reihenfolge; `ordner` nur, wenn gewünscht. */
export function angabenTexte(a: DienstAngaben, mitOrdner = false): AngabeText[] {
  const T = TEXTE_EDITOR_BASIS.vorschau.angaben;
  const liste: AngabeText[] = [];
  if (a.dauerS !== null) liste.push({ symbol: 'fa-regular fa-clock', text: dauerText(a.dauerS), titel: T.dauer });
  if (a.kanal) liste.push({ symbol: 'fa-regular fa-circle-user', text: a.kanal, titel: T.kanal });
  if (a.format) liste.push({ symbol: 'fa-regular fa-file', text: a.format, titel: T.format });
  if (a.breite !== null && a.hoehe !== null) liste.push({ symbol: 'fa-solid fa-expand', text: `${a.breite} x ${a.hoehe}`, titel: T.masse });
  if (a.groesse !== null) liste.push({ symbol: 'fa-regular fa-hard-drive', text: groesseText(a.groesse), titel: T.groesse });
  if (a.datum) liste.push({ symbol: 'fa-regular fa-calendar', text: datumText(new Date(`${a.datum}T12:00:00`)), titel: T.datum });
  if (mitOrdner && a.ordner) liste.push({ symbol: 'fa-regular fa-folder', text: a.ordner.split('/').join(' / '), titel: T.ordner });
  return liste;
}
