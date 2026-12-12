/**
 * Mitgelieferte Hilfe: je Seite eine Markdown-Datei in diesem Ordner, schreibgeschützt. Aufbau und
 * Abdeckung beschreibt docs/PLAN.md, Abschnitt Hilfe; gelesen und aufbereitet wird in `oberflaeche/hilfe/`.
 * Bilder und andere Anhänge liegen in `assets/` und werden als Adresse eingebunden.
 *
 * Je Sprache: Deutsch ist die Quelle in diesem Ordner, jede andere Sprache liegt mit denselben Dateinamen in
 * `<sprache>/` (übersetzt mit `tools/sprachen/uebersetzen.py hilfe`). Fehlt dort eine Seite, gilt die deutsche.
 */
import { QUELLSPRACHE, sprache, type Sprache } from '../../sprachen/sprachen';

const deutsch = import.meta.glob('./*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const andere = import.meta.glob('./*/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const anhaenge = import.meta.glob('./assets/**/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Datei der Startseite (ohne Endung), Ziel von F1 und dem Eintrag in der Seitenleiste. */
export const HILFE_START = 'start';
/** Seite mit der Übersicht aller Tastenkürzel (aus dem Befehlsregister); gibt es die Datei nicht, steht nur die Übersicht da. */
export const HILFE_KUERZEL = 'tastenkuerzel';

export interface HilfeQuelle {
  /** Dateiname ohne `.md`, zugleich Teil der Adresse `/~hilfe/<datei>`. */
  datei: string;
  text: string;
}

function dateiName(schluessel: string): string {
  return schluessel.replace(/^\.\/(?:[\w-]+\/)?/, '').replace(/\.md$/, '');
}

/** Die Hilfeseiten in einer Sprache, ohne Rückfall: nur, was es in ihr gibt. */
export function hilfeQuellenIn(s: Sprache): HilfeQuelle[] {
  const dateien = s === QUELLSPRACHE ? deutsch : Object.fromEntries(Object.entries(andere).filter(([k]) => k.startsWith(`./${s}/`)));
  return Object.entries(dateien).map(([schluessel, text]) => ({ datei: dateiName(schluessel), text }));
}

/** Die Hilfeseiten in der Sprache der Oberfläche; fehlt eine Übersetzung, steht die deutsche Seite da. */
export function hilfeQuellen(): HilfeQuelle[] {
  const uebersetzt = new Map(hilfeQuellenIn(sprache()).map((q) => [q.datei, q]));
  return hilfeQuellenIn(QUELLSPRACHE)
    .map((q) => uebersetzt.get(q.datei) ?? q)
    .sort((a, b) => a.datei.localeCompare(b.datei, sprache()));
}

/** Adresse eines Anhangs (`assets/bild.png`), sonst null. */
export function hilfeAnhang(verweis: string): string | null {
  const weg = verweis.replace(/^\.\//, '');
  return anhaenge[`./${weg}`] ?? null;
}
