/**
 * Bild der Übersicht für die Startseite. Ohne offenen Bereich kennt die Startseite keinen Seitenbaum; damit
 * sie trotzdem Mappen, Zahlen und die zuletzt bearbeiteten Dokumente zeigen kann (Entwurf Übersicht 01), merkt sich die
 * Übersicht beim Anzeigen ein kleines Bild je Bereich: Zahl der Dokumente und Mappen, bis zu fünf Umschläge und die vier
 * zuletzt bearbeiteten Dokumente mit Titel, Art und der selbst erzeugten Vorschau. Es liegt nur in diesem Gerät
 * (Browser-Speicher) und ist ein Abbild: Die Wahrheit bleibt der Bereich, das Bild folgt beim nächsten Anzeigen.
 */
import type { DokArt } from '../../uebersicht/bestand';
import type { Umschlag } from '../../uebersicht/umschlag';

export interface StartDokument {
  /** Kennung des Knotens im Baum (öffnet wie eine Karte der Übersicht). */
  id: string;
  titel: string;
  art: DokArt;
  /** Selbst erzeugte Vorschau (SVG aus den Zahlen des Blatts), nur bei Handschrift. */
  svg?: string;
}

export interface StartBild {
  speicher: string;
  bereich: string;
  dokumente: number;
  mappen: number;
  umschlaege: Pick<Umschlag, 'farbe' | 'umschlag' | 'symbol'>[];
  zuletzt: StartDokument[];
  /** Wann das Bild entstand (ms). */
  stand: number;
}

const SCHLUESSEL = 'markdowncraft.startbild';
export const START_UMSCHLAEGE = 5;
export const START_ZULETZT = 4;

const schluessel = (speicher: string, bereich: string): string => `${speicher}/${bereich}`;

function lesen(): Record<string, StartBild> {
  try {
    const roh = typeof localStorage === 'undefined' ? null : localStorage.getItem(SCHLUESSEL);
    const j: unknown = roh ? JSON.parse(roh) : {};
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, StartBild>) : {};
  } catch {
    return {};
  }
}

/** Vergleich ohne Zeitstempel: Ein gleiches Bild wird nicht neu geschrieben. */
function gleich(a: StartBild | undefined, b: StartBild): boolean {
  return !!a && JSON.stringify({ ...a, stand: 0 }) === JSON.stringify({ ...b, stand: 0 });
}

class Startbilder {
  bilder = $state<Record<string, StartBild>>(lesen());

  von(speicher: string, bereich: string): StartBild | undefined {
    return this.bilder[schluessel(speicher, bereich)];
  }

  merken(bild: StartBild): void {
    const k = schluessel(bild.speicher, bild.bereich);
    if (gleich(this.bilder[k], bild)) return;
    this.bilder = { ...this.bilder, [k]: bild };
    try {
      localStorage.setItem(SCHLUESSEL, JSON.stringify(this.bilder));
    } catch {
      /* nicht speicherbar: gilt für diese Sitzung */
    }
  }
}

export const startbilder = new Startbilder();

/**
 * Wunsch beim Öffnen der Übersicht von der Startseite aus: Die Übersicht öffnet dann gleich den Dialog "Neue Mappe".
 * Einmalig: Die Übersicht nimmt ihn beim Anzeigen und setzt ihn zurück.
 */
export const uebersichtWunsch = $state<{ neueMappe: boolean }>({ neueMappe: false });
