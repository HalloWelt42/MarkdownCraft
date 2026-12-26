/**
 * Bilder aus dem Netz: Ein Bild, das in einer Seite nur als Adresse steht, wird bei der Seite
 * gespeichert. Geholt wird es je nach Umgebung vom Sync-Dienst (Browser, `anbindungen.svelte.ts`) oder von der App
 * (`src-tauri/src/netzbild.rs`); beide prüfen nach denselben Regeln und nennen den Medientyp nach dem Inhalt
 * (gemeinsame Probe `dienst/tests/gleich_netzbild.json`). Abgelegt wird es wie jede abgelegte Datei über
 * `DokumentDienstVoll.anhangSpeichern`. Hier stehen die Quelle als Schnittstelle, die Endungen je Medientyp und der
 * Dateiname.
 */
import { dateinameAusTitel } from './pfade';

/** Angenommene Medientypen und ihre Endungen, die erste ist die übliche. SVG ist nie dabei. */
export const BILD_ENDUNGEN = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
  'image/avif': ['avif'],
  'image/bmp': ['bmp'],
} as const satisfies Record<string, readonly string[]>;

export type NetzMedientyp = keyof typeof BILD_ENDUNGEN;

export function istNetzMedientyp(typ: string): typ is NetzMedientyp {
  return Object.hasOwn(BILD_ENDUNGEN, typ);
}

/** Ein geholtes Bild: Daten, wie sie kamen, und der Medientyp nach ihrem Inhalt. */
export interface NetzBild {
  daten: Uint8Array;
  medientyp: NetzMedientyp;
}

/** Holen ging nicht; die Nachricht ist ein Satz mit Ursache und Folge für die Meldung. */
export class NetzbildFehler extends Error {}

/** Holt Bilder aus dem Netz; eine Umsetzung je Umgebung. */
export interface NetzbildQuelle {
  /** Warum gerade nichts geholt werden kann (Satz für den Hinweis); null, wenn es geht. Reaktiv. */
  gesperrt(): string | null;
  /** Holt das Bild; wirft `NetzbildFehler` mit einem verständlichen Satz. */
  holen(adresse: string): Promise<NetzBild>;
}

/** Steht das Bild unter einer Adresse im Netz (http, https)? Nur solche lassen sich bei der Seite speichern. */
export function istNetzAdresse(src: string): boolean {
  return /^https?:\/\/[^/?#]/i.test(src.trim());
}

/**
 * Dateiname für ein geholtes Bild: der letzte Teil des Pfads der Adresse ohne Endung, bereinigt wie ein Seitentitel,
 * und die Endung nach dem Medientyp. Passt die Endung der Adresse zum Medientyp ("foto.jpeg"), bleibt sie.
 */
export function netzbildName(adresse: string, medientyp: NetzMedientyp, ersatz: string): string {
  // Dekodiert kann der Teil "/" enthalten: Stamm und Endung darum hier trennen, bereinigt wird nur der Stamm.
  const teil = letzterPfadteil(adresse);
  const punkt = teil.lastIndexOf('.');
  const stamm = punkt > 0 ? teil.slice(0, punkt) : teil;
  const vorhanden = punkt > 0 ? teil.slice(punkt + 1).toLowerCase() : '';
  const endungen: readonly string[] = BILD_ENDUNGEN[medientyp];
  const ext = endungen.includes(vorhanden) ? vorhanden : endungen[0];
  return `${dateinameAusTitel(stamm, ersatz)}.${ext}`;
}

/** Ein Bild aus einem eigenen Dienst: Der liefert auch SVG-Grafiken. */
export interface DienstBild {
  daten: Uint8Array;
  medientyp: NetzMedientyp | 'image/svg+xml';
}

/** Dateiname für ein Bild aus einem eigenen Dienst: sein Titel, bereinigt wie ein Seitentitel, und die Endung nach dem Medientyp. */
export function dienstbildName(titel: string, medientyp: DienstBild['medientyp'], ersatz: string): string {
  const ext = medientyp === 'image/svg+xml' ? 'svg' : BILD_ENDUNGEN[medientyp][0];
  const stamm = titel.trim().replace(/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i, '');
  return `${dateinameAusTitel(stamm, ersatz)}.${ext}`;
}

function letzterPfadteil(adresse: string): string {
  let pfad: string;
  try {
    pfad = new URL(adresse.trim()).pathname;
  } catch {
    return '';
  }
  const teil = pfad.slice(pfad.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(teil);
  } catch {
    return teil;
  }
}
