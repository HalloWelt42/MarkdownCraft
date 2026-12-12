/**
 * Lizenzen aller Bausteine anderer Projekte, die MarkdownCraft ausliefert, je Gruppe eine
 * Liste, erzeugt von tools/lizenzen.mjs (eine Wahrheit: der tatsächliche Bau, die Sperrdateien und die Pakete selbst):
 *
 * - `oberflaeche`: App-Oberfläche, jedes npm-Paket im Bau der Web-App (auch die Oberfläche der Desktop-App), die
 *   mitgelieferte Zeichnung mit ihren Bausteinen und die Schriften der Skizze. Liegt im Pflichtteil des Vorrats, die
 *   Ansicht geht also ohne Netz (src/vorrat/regeln.ts).
 * - `satzkern`: PDF-Satz im Browser, die Rust-Bausteine im WASM von typst-ts-web-compiler; kommt mit dem Satzkern in
 *   den Vorrat.
 * - `desktop`: Desktop-App, die Rust-Bausteine von src-tauri; zeigt nur die Desktop-App.
 * - `dienst`: Sync-Dienst, die Python-Pakete aus dienst/requirements.lock und was ihre Räder mitbringen.
 *
 * Jede Liste wird erst geladen, wenn die Ansicht "Lizenzen" aufgeht.
 */

export type Gruppe = 'oberflaeche' | 'satzkern' | 'desktop' | 'dienst';

/** Gruppen in der Reihenfolge der Ansicht. */
export const GRUPPEN: readonly Gruppe[] = ['oberflaeche', 'satzkern', 'desktop', 'dienst'];

export interface Baustein {
  name: string;
  fassung: string;
  /** Lizenz als SPDX-Ausdruck, wie der Baustein sie nennt ("siehe Lizenztext", wenn er keine nennt). */
  lizenz: string;
  /** Nummern in `Lizenzliste.texte`; nie leer (tools/lizenzen.mjs bricht sonst ab). */
  texte: number[];
  /** Wo der Quelltext genau dieser Fassung liegt, bei Lizenzen, die das verlangen (MPL, LGPL, EPL, GPL). */
  quelltext?: string;
  /** Teil eines anderen Bausteins (etwa eine Schrift in einem Paket oder ein Crate in einem Python-Rad). */
  enthaltenIn?: string;
  /** Kommt mit der Rust-Toolchain (Standardbibliothek und was sie mitbringt), steht in keiner Cargo.lock. */
  ausToolchain?: boolean;
}

/** Bausteine einer Gruppe mit ihren Lizenz- und Hinweistexten (jeder gleiche Text einmal). */
export interface Lizenzliste {
  bezeichnung: string;
  plattform: string;
  /** Woraus die Liste ermittelt ist (Bau, Sperrdatei, Stand, Merkmale). */
  herkunft: string;
  bausteine: Baustein[];
  texte: string[];
}

/** Pfade wörtlich, damit jede Liste als eigener Teil gebaut wird (Zuordnung zum Vorrat nach Dateinamen). */
const LADEN: Record<Gruppe, () => Promise<{ default: unknown }>> = {
  oberflaeche: () => import('./oberflaeche.json'),
  satzkern: () => import('./rust-satzkern.json'),
  desktop: () => import('./rust.json'),
  dienst: () => import('./dienst.json'),
};

export async function listeLaden(gruppe: Gruppe): Promise<Lizenzliste> {
  return (await LADEN[gruppe]()).default as Lizenzliste;
}

/** Bausteine, deren Name, Lizenz oder Herkunft (`enthaltenIn`) die Suche enthält (ohne Groß- und Kleinschreibung). */
export function bausteineFiltern(liste: Lizenzliste, suche: string): Baustein[] {
  const s = suche.trim().toLowerCase();
  if (!s) return liste.bausteine;
  return liste.bausteine.filter((b) => [b.name, b.lizenz, b.enthaltenIn ?? ''].some((feld) => feld.toLowerCase().includes(s)));
}
