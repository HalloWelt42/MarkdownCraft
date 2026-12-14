/**
 * Plan zum Importieren: Welche Dateien kommen in den Bereich, unter welchem Namen, und was bleibt draußen?
 * Dateien kommen von außen (gewählte Dateien, ein Ordner, ein ZIP), darum prüft der Plan jeden Pfad: Nichts verlässt
 * den Zielordner, nichts überschreibt Vorhandenes. Gibt es oben schon einen Namen, kommt die ganze Gruppe (Seite samt
 * Ordner ihrer Unterseiten) unter dem nächsten freien Namen dazu, so bleiben Links innerhalb der Gruppe heil.
 */
import { artAusPfad } from '../editor/erweiterungen/medien/dateiarten';
import { istHandschrift, istSeitenDatei, ohneEndung } from '../kern/pfade';
import { sichererPfad } from '../sicherung/format';

export type ImportArt = 'seite' | 'handschrift' | 'bild' | 'video' | 'audio' | 'pdf';

export interface ImportQuelle {
  /** Pfad relativ zur Auswahl, mit `/` (beim ZIP der Name im ZIP, beim Ordner samt Ordnername). */
  pfad: string;
  groesse: number;
}

export interface ImportEintrag {
  quelle: string;
  /** Pfad relativ zum Zielordner; null, wenn die Datei draußen bleibt. */
  ziel: string | null;
  art: ImportArt | null;
  status: 'neu' | 'kopie' | 'draussen';
  /** Warum draußen: unbekannte Art oder ein Pfad, der nicht sicher ist. */
  grund?: 'art' | 'pfad';
  groesse: number;
  /** Bei einer Kopie: neuer Name oben im Ziel ("Ideen 2"). */
  alsName?: string;
}

/** Dateien und Ordner des Systems, die nie mitkommen und auch nicht als "draußen" erscheinen. */
const SYSTEMNAMEN = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', '__macosx', '.klartext', '.git']);

export function importArt(pfad: string): ImportArt | null {
  if (istHandschrift(pfad)) return 'handschrift';
  if (istSeitenDatei(pfad)) return 'seite';
  const art = artAusPfad(pfad);
  return art === 'datei' ? null : art;
}

/** Name ohne Endung; bei Handschrift ohne die zweiteilige Endung. */
function stammVon(name: string, istDatei: boolean): string {
  return istDatei ? ohneEndung(name) : name;
}

/**
 * Plan für alle Quellen gegen die Namen, die oben im Zielordner schon liegen. Quellen mit Systemnamen fallen still weg.
 */
export function importPlan(quellen: ImportQuelle[], vorhandeneNamen: Iterable<string>): ImportEintrag[] {
  const belegt = new Set<string>();
  for (const n of vorhandeneNamen) {
    belegt.add(n.toLowerCase());
    belegt.add(ohneEndung(n).toLowerCase());
  }
  const sichtbar = quellen
    .map((q) => ({ ...q, pfad: q.pfad.replace(/^\.\/+/, '') }))
    .filter((q) => !q.pfad.split('/').some((t) => SYSTEMNAMEN.has(t.toLowerCase().replace(/[. ]+$/, '')) || t.startsWith('._')));
  // Gruppen oben: "Kuchen.md" und "Kuchen/" gehören zusammen und bekommen gemeinsam einen neuen Namen.
  const umbenannt = new Map<string, string>();
  const gruppen = new Set<string>();
  for (const q of sichtbar) {
    const pfad = sichererPfad(q.pfad);
    if (!pfad || !importArt(pfad)) continue;
    const teile = pfad.split('/');
    gruppen.add(stammVon(teile[0], teile.length === 1).toLowerCase());
  }
  const vergeben = new Set(belegt);
  for (const g of [...gruppen].sort()) {
    if (!belegt.has(g)) continue;
    let n = 2;
    while (vergeben.has(`${g} ${n}`) || gruppen.has(`${g} ${n}`)) n++;
    umbenannt.set(g, String(n));
    vergeben.add(`${g} ${n}`);
  }
  return sichtbar.map((q): ImportEintrag => {
    const pfad = sichererPfad(q.pfad);
    if (!pfad) return { quelle: q.pfad, ziel: null, art: null, status: 'draussen', grund: 'pfad', groesse: q.groesse };
    const art = importArt(pfad);
    if (!art) return { quelle: q.pfad, ziel: null, art: null, status: 'draussen', grund: 'art', groesse: q.groesse };
    const [oben, ...rest] = pfad.split('/');
    const istDatei = rest.length === 0;
    const stamm = stammVon(oben, istDatei);
    const zahl = umbenannt.get(stamm.toLowerCase());
    if (!zahl) return { quelle: q.pfad, ziel: pfad, art, status: 'neu', groesse: q.groesse };
    const neuerStamm = `${stamm} ${zahl}`;
    const neuOben = istDatei ? neuerStamm + oben.slice(stamm.length) : neuerStamm;
    return { quelle: q.pfad, ziel: [neuOben, ...rest].join('/'), art, status: 'kopie', groesse: q.groesse, alsName: neuerStamm };
  });
}

/** Ordner, die für die Ziele des Plans angelegt werden müssen, flache zuerst. */
export function noetigeOrdner(plan: ImportEintrag[]): string[] {
  const ordner = new Set<string>();
  for (const e of plan) {
    if (!e.ziel) continue;
    const teile = e.ziel.split('/');
    for (let i = 1; i < teile.length; i++) ordner.add(teile.slice(0, i).join('/'));
  }
  return [...ordner].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
}
