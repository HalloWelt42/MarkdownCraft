/**
 * Datei der Kommentare einer Seite lesen und schreiben (FORMAT.md, Abschnitt Kommentare). Gültiges JSON in einer
 * festen Zeilenform: Die erste Zeile ist der Kopf ohne schließende Klammer, danach steht jeder Kommentar in genau einer
 * Zeile, die mit einem Komma beginnt, zuletzt `}`:
 *
 * ```
 * {"fassung": 1
 * ,"k-<uuid>": {"anker": {"zitat": "...", "vorher": "...", "nachher": "...", "stelle": 120}, "autor": "iPad", "erstellt": "...", "text": "..."}
 * ,"k-<uuid>": {"zu": "k-<uuid>", "autor": "Mac", "erstellt": "...", "text": "..."}
 * }
 * ```
 *
 * So ändert Anlegen, Bearbeiten, Erledigen und Löschen jeweils nur die Zeile dieses Kommentars, und der Sync-Dienst
 * führt Änderungen zweier Geräte über die Kennungen zusammen, Angabe für Angabe (`dienst/markdowncraft_sync/kommentare.py`).
 * Die Datei liegt im Spiegel der Seite unter `.klartext/kommentare/` und zieht mit ihr um; das hält die Ablage nach
 * (`ablage/begleitdateien.ts`).
 *
 * Rundlauf: Eine Datei in dieser Form ergibt gelesen und geschrieben Zeichen für Zeichen sich selbst. Unveränderte
 * Kommentare stehen wörtlich wieder da, unbekannte Angaben bleiben mit Wert und Stelle. Eine Datei in anderer Form (etwa
 * von einem anderen Programm eingerückt) liest MarkdownCraft ebenso und schreibt sie bei der nächsten Änderung in dieser Form.
 */
import type { BlockArt } from './bloecke';
import { istKommentarKennung, type Erledigt, type Kommentar, type KommentarAnker } from './modell';

/** Version des Formats, die diese Version schreibt. */
export const KOMMENTARE_FASSUNG = 1;

export interface KommentarDatei {
  fassung: number;
  /** Weitere Angaben neben `fassung` (einer neueren Version oder unlesbare Einträge), in ihrer Reihenfolge. */
  kopf: Readonly<Record<string, unknown>>;
  kommentare: readonly Kommentar[];
  /** Zeile eines Kommentars, wie sie in der gelesenen Datei stand, mit ihrem Inhalt in Schreibform. */
  zeilen: ReadonlyMap<string, { zeile: string; form: string }>;
  /** Kopfzeile der gelesenen Datei mit ihrem Inhalt in Schreibform. */
  kopfzeile?: { zeile: string; form: string };
}

export const LEERE_KOMMENTARE: KommentarDatei = { fassung: KOMMENTARE_FASSUNG, kopf: {}, kommentare: [], zeilen: new Map() };

/** Text einer Datei ohne Kommentare (auch Grundlage beim Zusammenführen, wenn es noch keine gab). */
export const LEERER_TEXT = `{"fassung": ${KOMMENTARE_FASSUNG}\n}\n`;

export type GelesenOderNicht = { art: 'gelesen'; datei: KommentarDatei; nurLesen: boolean } | { art: 'unlesbar' };

/**
 * Liest den Text einer Kommentar-Datei. `nurLesen`, wenn eine neuere Version sie geschrieben hat: MarkdownCraft zeigt, was
 * es kennt, und ändert die Datei nicht. Lässt sie sich nicht als JSON lesen, überschreibt MarkdownCraft sie nie.
 */
export function kommentareLesen(text: string): GelesenOderNicht {
  let roh: unknown;
  try {
    roh = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return { art: 'unlesbar' };
  }
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { art: 'unlesbar' };
  const werte = roh as Record<string, unknown>;
  const fassung = typeof werte.fassung === 'number' && Number.isInteger(werte.fassung) && werte.fassung > 0 ? werte.fassung : KOMMENTARE_FASSUNG;
  const kopf: Record<string, unknown> = {};
  const kommentare: Kommentar[] = [];
  for (const [schluessel, wert] of Object.entries(werte)) {
    if (schluessel === 'fassung') continue;
    const k = istKommentarKennung(schluessel) ? kommentarAus(schluessel, wert) : null;
    if (k) kommentare.push(k);
    else kopf[schluessel] = wert;
  }
  const datei: KommentarDatei = { fassung, kopf, kommentare, zeilen: zeilenLesen(text), kopfzeile: kopfzeileLesen(text) };
  return { art: 'gelesen', datei, nurLesen: fassung > KOMMENTARE_FASSUNG };
}

/** Text der Datei in der Zeilenform; Unverändertes steht wörtlich wie gelesen. */
export function kommentareText(d: KommentarDatei): string {
  const kopfForm = kopfInhalt(d);
  const kopf = d.kopfzeile?.form === kopfForm ? d.kopfzeile.zeile : `{${kopfForm}`;
  const zeilen = d.kommentare.map((k) => {
    const form = einzeilig(kommentarObjekt(k));
    const gelesen = d.zeilen.get(k.id);
    return gelesen?.form === form ? gelesen.zeile : `,${JSON.stringify(k.id)}: ${form}`;
  });
  return [kopf, ...zeilen, '}'].join('\n') + '\n';
}

/** Kommentare einer Datei durch neue ersetzt, alles andere (Kopf, gelesene Zeilen) bleibt. */
export function mitKommentaren(d: KommentarDatei, kommentare: readonly Kommentar[]): KommentarDatei {
  return { ...d, kommentare };
}

// ---------- Kommentare aus der Datei und in die Datei ----------

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

const text = (wert: unknown): string | undefined => (typeof wert === 'string' ? wert : undefined);

const ganzzahl = (wert: unknown): number => (typeof wert === 'number' && Number.isFinite(wert) && wert >= 0 ? Math.floor(wert) : 0);

/**
 * Anker aus der Datei: Textstelle, Block oder ganze Seite. Ein Block unbekannter Art (neuere Version) bleibt
 * als Anker mit seinen Angaben stehen und gilt als nicht gefunden.
 */
function ankerAus(wert: unknown): KommentarAnker | undefined {
  if (!istObjekt(wert)) return undefined;
  if (typeof wert.zitat === 'string') {
    return { zitat: wert.zitat, vorher: text(wert.vorher) ?? '', nachher: text(wert.nachher) ?? '', stelle: ganzzahl(wert.stelle) };
  }
  if (istObjekt(wert.block) && typeof wert.block.art === 'string') {
    const b = wert.block;
    // Eine unbekannte Art (neuere Version) bleibt stehen; kein Block der Seite hat sie, der Faden gilt als nicht gefunden.
    return { block: { art: b.art as BlockArt, nr: Math.max(1, ganzzahl(b.nr)), auszug: text(b.auszug) ?? '', abdruck: text(b.abdruck) ?? '' } };
  }
  if (wert.seite === true) return { seite: true };
  return undefined;
}

function erledigtAus(wert: unknown): Erledigt | undefined {
  if (!istObjekt(wert)) return undefined;
  return { von: text(wert.von) ?? '', am: text(wert.am) ?? '' };
}

/** Kommentar aus einem Eintrag der Datei; null, wenn er sich nicht lesen lässt (er bleibt dann wörtlich im Kopf). */
function kommentarAus(id: string, wert: unknown): Kommentar | null {
  if (!istObjekt(wert) || typeof wert.text !== 'string') return null;
  if ('zu' in wert && (typeof wert.zu !== 'string' || !istKommentarKennung(wert.zu))) return null;
  const k: Kommentar = { id, autor: text(wert.autor) ?? '', erstellt: text(wert.erstellt) ?? '', text: wert.text, roh: wert };
  if (typeof wert.zu === 'string') k.zu = wert.zu;
  const anker = ankerAus(wert.anker);
  if (anker) k.anker = anker;
  const geaendert = text(wert.geaendert);
  if (geaendert) k.geaendert = geaendert;
  const erledigt = erledigtAus(wert.erledigt);
  if (erledigt) k.erledigt = erledigt;
  return k;
}

/** Anker für die Datei: unbekannte Angaben des gelesenen bleiben, auch im Block; eine andere Art von Anker ersetzt ihn. */
function ankerObjekt(anker: KommentarAnker, roh: unknown): Record<string, unknown> {
  const alt = istObjekt(roh) ? roh : {};
  const gleicheArt = Object.keys(anker).some((k) => k in alt);
  if (!gleicheArt) return { ...anker };
  if ('block' in anker) return { ...alt, block: { ...(istObjekt(alt.block) ? alt.block : {}), ...anker.block } };
  return { ...alt, ...anker };
}

/** Bekannte Angaben in der Reihenfolge, in der ein neuer Kommentar sie bekommt. */
const BEKANNT = ['zu', 'anker', 'autor', 'erstellt', 'geaendert', 'erledigt', 'text'] as const;

/**
 * Eintrag eines Kommentars für die Datei: die gelesenen Angaben in ihrer Reihenfolge, bekannte mit dem neuen Wert
 * (fehlende entfallen, neue kommen vor die nächste bekannte), unbekannte unverändert; ebenso unbekannte Angaben in Anker
 * und Erledigt.
 */
function kommentarObjekt(k: Kommentar): Record<string, unknown> {
  const werte: Record<(typeof BEKANNT)[number], unknown> = {
    zu: k.zu,
    anker: k.anker && ankerObjekt(k.anker, k.roh?.anker),
    autor: k.autor,
    erstellt: k.erstellt,
    geaendert: k.geaendert,
    erledigt: k.erledigt && { ...(istObjekt(k.roh?.erledigt) ? k.roh.erledigt : {}), ...k.erledigt },
    text: k.text,
  };
  const namen = Object.keys(k.roh ?? {});
  BEKANNT.forEach((name, i) => {
    if (werte[name] === undefined || namen.includes(name)) return;
    const naechste = BEKANNT.slice(i + 1).find((n) => namen.includes(n));
    namen.splice(naechste ? namen.indexOf(naechste) : namen.length, 0, name);
  });
  const aus: Record<string, unknown> = {};
  for (const name of namen) {
    const wert = (BEKANNT as readonly string[]).includes(name) ? werte[name as (typeof BEKANNT)[number]] : k.roh?.[name];
    if (wert !== undefined) aus[name] = wert;
  }
  return aus;
}

// ---------- Zeilenform ----------

/** JSON in einer Zeile mit Leerzeichen nach `:` und `,`, wie es MarkdownCraft schreibt. */
export function einzeilig(wert: unknown): string {
  if (Array.isArray(wert)) return `[${wert.map(einzeilig).join(', ')}]`;
  if (istObjekt(wert)) {
    return `{${Object.entries(wert)
      .filter(([, w]) => w !== undefined)
      .map(([s, w]) => `${JSON.stringify(s)}: ${einzeilig(w)}`)
      .join(', ')}}`;
  }
  return JSON.stringify(wert) ?? 'null';
}

function kopfInhalt(d: KommentarDatei): string {
  return [['fassung', d.fassung] as const, ...Object.entries(d.kopf)].map(([s, w]) => `${JSON.stringify(s)}: ${einzeilig(w)}`).join(', ');
}

/** `,"<kennung>": {...}` in einer Zeile. */
const ZEILE = /^,[ \t]*("(?:[^"\\]|\\.)*")[ \t]*:[ \t]*(\{.*\})[ \t]*\r?$/;

function zeilenLesen(text: string): Map<string, { zeile: string; form: string }> {
  const zeilen = new Map<string, { zeile: string; form: string }>();
  for (const zeile of text.split('\n')) {
    const m = ZEILE.exec(zeile);
    if (!m) continue;
    try {
      const id = JSON.parse(m[1]) as string;
      zeilen.set(id, { zeile: zeile.replace(/\r$/, ''), form: einzeilig(JSON.parse(m[2])) });
    } catch {
      /* keine Zeile in Schreibform: wird bei Änderung neu geschrieben */
    }
  }
  return zeilen;
}

function kopfzeileLesen(text: string): { zeile: string; form: string } | undefined {
  const erste = text.replace(/^﻿/, '').split('\n')[0].replace(/\r$/, '');
  if (!erste.startsWith('{') || erste.trimEnd().endsWith('}')) return undefined;
  try {
    const kopf = JSON.parse(`${erste}}`) as unknown;
    if (!istObjekt(kopf)) return undefined;
    return { zeile: erste, form: Object.entries(kopf).map(([s, w]) => `${JSON.stringify(s)}: ${einzeilig(w)}`).join(', ') };
  } catch {
    return undefined;
  }
}
