/**
 * Format der Gesamtsicherung: ein ZIP mit allem, was MarkdownCraft in diesem Browser ablegt.
 *
 *   markdowncraft-sicherung.json          Inhaltsverzeichnis (`Manifest`), zuletzt geschrieben
 *   bereiche/<id>/<pfad>             jeder Bereich roh, auch `.klartext/` (Kommentare, Papierkorb des Bereichs)
 *   dokumente/<id>/<name>            jedes Dokument im Browser
 *   einstellungen.json               Einstellungen, Favoriten und Bild der Startseite (Schlüssel und Wert)
 *
 * Eine Sicherung kommt von außen und ist darum nie vertrauenswürdig: Kennungen, Namen und Pfade gehen erst nach
 * `manifestLesen` und `eintragZuordnen` weiter. Was nicht passt, bleibt draußen; nichts davon schreibt außerhalb des
 * eigenen Bereichs.
 */
import { gueltigerName, normalisieren, teile } from '../kern/pfade';

export const SICHERUNG = {
  format: 'markdowncraft-sicherung',
  fassung: 1,
  manifest: 'markdowncraft-sicherung.json',
  bereiche: 'bereiche',
  dokumente: 'dokumente',
  einstellungen: 'einstellungen.json',
} as const;

/** Grenzen beim Lesen einer Sicherung; an einem Ort, damit Prüfung und Meldung dieselben Zahlen nennen. */
export const SICHERUNG_GRENZEN = {
  /** Größte Sicherung, die MarkdownCraft einspielt (das ZIP liegt beim Einspielen ganz im Speicher des Browsers). */
  zipBytes: 1536 * 1024 * 1024,
  /** Längster Pfad in einem Bereich und längster Name. */
  pfadZeichen: 1024,
  namenZeichen: 255,
  /** Höchstens so viele Bereiche und Dokumente in einer Sicherung. */
  eintraege: 10_000,
} as const;

export interface GesicherterBereich {
  id: string;
  name: string;
  angelegt: number;
  dateien: number;
  bytes: number;
}

export interface GesichertesDokument {
  id: string;
  name: string;
  bytes: number;
}

export interface Manifest {
  format: typeof SICHERUNG.format;
  fassung: number;
  /** Fassung von MarkdownCraft, die gesichert hat. */
  app: string;
  /** Zeitpunkt der Sicherung (ms seit 1970). */
  erstellt: number;
  bereiche: GesicherterBereich[];
  dokumente: GesichertesDokument[];
  einstellungen: boolean;
}

/** Wo ein Eintrag des ZIP hingehört; null für alles, was keiner der Arten entspricht oder unsicher ist. */
export type Zuordnung =
  | { art: 'manifest' }
  | { art: 'einstellungen' }
  | { art: 'bereich'; id: string; pfad: string }
  | { art: 'dokument'; id: string; name: string };

const KENNUNG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Kennung eines Bereichs oder Dokuments: so wie MarkdownCraft sie vergibt (UUID), nichts, was ein Pfad sein könnte. */
export function gueltigeKennung(id: unknown): id is string {
  return typeof id === 'string' && KENNUNG.test(id);
}

/** Anzeigename ohne Steuerzeichen, getrimmt und begrenzt; leer wird zum Ersatz. */
/** Zeichen, die die Schreibrichtung umkehren oder unsichtbar sind: Sie verfälschen, wie ein Name aussieht. */
const UNSICHTBAR = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/** Namen, die Windows für Geräte vorhält, auch mit Endung (`con.md`); beim Export in einen Ordner gingen sie schief. */
const GERAETENAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;

export function anzeigeName(name: unknown, ersatz: string): string {
  const roh = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(new RegExp(UNSICHTBAR.source, 'g'), '').trim() : '';
  return (roh || ersatz).slice(0, SICHERUNG_GRENZEN.namenZeichen);
}

/**
 * Pfad innerhalb eines Bereichs: relativ, ohne `.` und `..`, ohne Rückstrich, Steuer- und unsichtbare Zeichen und leere
 * Teile, jeder Teil ein gültiger Name ohne Punkt oder Leerzeichen am Ende und kein Gerätename von Windows. Gibt den Pfad unverändert zurück oder null; bereinigt wird nichts, was nicht schon sauber ist.
 */
export function sichererPfad(pfad: string): string | null {
  if (!pfad || pfad.length > SICHERUNG_GRENZEN.pfadZeichen || /[\u0000-\u001f\u007f\\]/.test(pfad)) return null;
  if (pfad.startsWith('/') || normalisieren(pfad) !== pfad) return null;
  if (UNSICHTBAR.test(pfad)) return null;
  const stuecke = teile(pfad);
  const gut = (t: string) => gueltigerName(t) && t.length <= SICHERUNG_GRENZEN.namenZeichen && !/[. ]$/.test(t) && !GERAETENAME.test(t);
  return stuecke.every(gut) ? pfad : null;
}

/** Ordnet einen Namen im ZIP zu; Ordnereinträge (mit `/` am Ende) und alles Unbekannte ergeben null. */
export function eintragZuordnen(name: string): Zuordnung | null {
  if (name === SICHERUNG.manifest) return { art: 'manifest' };
  if (name === SICHERUNG.einstellungen) return { art: 'einstellungen' };
  if (name.endsWith('/')) return null;
  const [oben, id, ...rest] = name.split('/');
  if (!gueltigeKennung(id) || rest.length === 0) return null;
  const pfad = sichererPfad(rest.join('/'));
  if (!pfad) return null;
  if (oben === SICHERUNG.bereiche) return { art: 'bereich', id, pfad };
  if (oben === SICHERUNG.dokumente && rest.length === 1) return { art: 'dokument', id, name: pfad };
  return null;
}

const zahl = (w: unknown): number => (typeof w === 'number' && Number.isFinite(w) && w >= 0 ? Math.floor(w) : 0);

/** Liest das Inhaltsverzeichnis; null, wenn es keine Sicherung von MarkdownCraft ist oder eine neuere Fassung. */
export function manifestLesen(text: string, ersatzName: string): Manifest | null {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return null;
  }
  if (!roh || typeof roh !== 'object') return null;
  const m = roh as Record<string, unknown>;
  if (m.format !== SICHERUNG.format || typeof m.fassung !== 'number' || m.fassung < 1 || m.fassung > SICHERUNG.fassung) return null;
  const liste = (w: unknown) => (Array.isArray(w) ? w.slice(0, SICHERUNG_GRENZEN.eintraege) : []);
  const gesehen = new Set<string>();
  const einmal = (id: string) => !gesehen.has(id) && !!gesehen.add(id);
  const bereiche = liste(m.bereiche)
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object' && gueltigeKennung((b as Record<string, unknown>).id))
    .filter((b) => einmal(`b:${b.id as string}`))
    .map((b) => ({ id: b.id as string, name: anzeigeName(b.name, ersatzName), angelegt: zahl(b.angelegt), dateien: zahl(b.dateien), bytes: zahl(b.bytes) }));
  const dokumente = liste(m.dokumente)
    .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object' && gueltigeKennung((d as Record<string, unknown>).id))
    .filter((d) => typeof d.name === 'string' && !!sichererPfad(d.name) && !(d.name as string).includes('/'))
    .filter((d) => einmal(`d:${d.id as string}`))
    .map((d) => ({ id: d.id as string, name: d.name as string, bytes: zahl(d.bytes) }));
  return {
    format: SICHERUNG.format,
    fassung: m.fassung,
    app: typeof m.app === 'string' ? anzeigeName(m.app, '') : '',
    erstellt: zahl(m.erstellt),
    bereiche,
    dokumente,
    einstellungen: m.einstellungen === true,
  };
}

/** Einstellungen aus der Sicherung: nur Schlüssel, die MarkdownCraft für sich sichert, je als Text. */
export function einstellungenLesen(text: string, erlaubt: (schluessel: string) => boolean): Record<string, string> {
  try {
    const roh = JSON.parse(text) as unknown;
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {};
    return Object.fromEntries(Object.entries(roh as Record<string, unknown>).filter(([k, w]) => erlaubt(k) && typeof w === 'string')) as Record<string, string>;
  } catch {
    return {};
  }
}
