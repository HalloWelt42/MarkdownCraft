/**
 * Importieren in den offenen Bereich (Entwurf Sicherung 01): Dateien, ein Ordner oder ein ZIP, erst mit
 * Vorschau (`import/plan.ts`), dann geschrieben mit `neu`, so überschreibt nichts eine vorhandene Datei.
 */
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { alleKnoten, istHandschriftKnoten } from '../../kern/seitenbaum';
import { verbinden } from '../../kern/pfade';
import type { RelPfad } from '../../ablage/schnittstelle';
import { geraetArt } from '../../kern/geraet';
import { importArt, importPlan, noetigeOrdner, type ImportEintrag } from '../../import/plan';
import { sichererPfad, SICHERUNG_GRENZEN } from '../../sicherung/format';
import { zipLesen, ZipZuGrossZumLesen } from '../../sicherung/zip-lesen';
import { dateienWaehlen } from '../../editor/erweiterungen/medien/bedienung/dateiwahl';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';

export type ImportWeg = 'dateien' | 'ordner' | 'zip';

/** Eine gewählte Datei: Pfad relativ zur Auswahl und ihr Inhalt, gelesen erst beim Schreiben. */
export interface ImportDatei {
  pfad: string;
  groesse: number;
  daten: () => Promise<Uint8Array>;
}

export interface ImportAuswahl {
  /** Name der Auswahl für die Anzeige: Dateiname des ZIP, Name des Ordners oder der ersten Datei. */
  name: string;
  weg: ImportWeg;
  dateien: ImportDatei[];
  /** Einträge eines ZIP, die nicht entpackt wurden (unsicher oder unbekannte Art). */
  draussen: string[];
}

/** Kann der Browser hier einen ganzen Ordner wählen? Auf Telefon und Tablet nicht. */
export function ordnerWahlMoeglich(): boolean {
  return typeof HTMLInputElement !== 'undefined' && 'webkitdirectory' in HTMLInputElement.prototype && geraetArt() === 'rechner';
}

/** Kann der offene Bereich Dateien und Ordner aufnehmen? */
export function importMoeglich(): boolean {
  const f = arbeitsbereich.zustand.bereich?.faehigkeiten;
  return !!f?.schreiben && !!f.ordner;
}

/** Ziele zur Wahl: oben im Bereich und jede Seite oder jeder Ordner, der Unterseiten haben kann (null = oben). */
export function importZiele(): { id: string | null; titel: string }[] {
  const ziele: { id: string | null; titel: string }[] = [{ id: null, titel: '' }];
  for (const k of alleKnoten(arbeitsbereich.zustand.baum)) {
    if (k.art === 'datei' || istHandschriftKnoten(k) || k.heft || k.mappe || k.kalender || k.malerei) continue;
    ziele.push({ id: k.id, titel: k.titel });
  }
  return ziele;
}

const ganz = (b: Blob) => async () => new Uint8Array(await b.arrayBuffer());

function ordnerWaehlen(): Promise<File[]> {
  return new Promise((erfuellen) => {
    const feld = document.createElement('input');
    feld.type = 'file';
    (feld as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
    feld.className = 'kt-unsichtbar';
    feld.tabIndex = -1;
    let erledigt = false;
    const ende = (dateien: File[]) => {
      if (erledigt) return;
      erledigt = true;
      feld.remove();
      erfuellen(dateien);
    };
    feld.addEventListener('change', () => ende(Array.from(feld.files ?? [])));
    feld.addEventListener('cancel', () => ende([]));
    document.body.append(feld);
    feld.click();
  });
}

/** Öffnet die Auswahl des Wegs; null bei Abbruch oder wenn nichts zu lesen war (mit Meldung). */
export async function auswaehlen(weg: ImportWeg): Promise<ImportAuswahl | null> {
  if (weg === 'dateien') {
    const dateien = await dateienWaehlen({ typen: '', mehrere: true });
    if (!dateien.length) return null;
    return { name: dateien[0].name, weg, dateien: dateien.map((d) => ({ pfad: d.name, groesse: d.size, daten: ganz(d) })), draussen: [] };
  }
  if (weg === 'ordner') {
    const dateien = await ordnerWaehlen();
    if (!dateien.length) return null;
    const pfad = (d: File) => (d as File & { webkitRelativePath?: string }).webkitRelativePath || d.name;
    return { name: pfad(dateien[0]).split('/')[0], weg, dateien: dateien.map((d) => ({ pfad: pfad(d), groesse: d.size, daten: ganz(d) })), draussen: [] };
  }
  const [zip] = await dateienWaehlen({ typen: '.zip,application/zip', mehrere: false });
  if (!zip) return null;
  if (zip.size > SICHERUNG_GRENZEN.zipBytes) {
    melden(T.importieren.zuGross, 'fehler');
    return null;
  }
  try {
    const inhalt = await zipLesen(new Uint8Array(await zip.arrayBuffer()), (name) => !!sichererPfad(name.replace(/^\.\/+/, '')) && !!importArt(name));
    return {
      name: zip.name,
      weg,
      dateien: [...inhalt.dateien].map(([pfad, daten]) => ({ pfad, groesse: daten.length, daten: async () => daten })),
      draussen: inhalt.abgelehnt,
    };
  } catch (f) {
    melden(f instanceof ZipZuGrossZumLesen ? T.importieren.zuGross : T.importieren.unlesbar, 'fehler');
    return null;
  }
}

/** Namen oben im Zielordner, gegen die der Plan prüft. */
async function namenIn(ordner: RelPfad): Promise<string[]> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return [];
  const r = await bereich.auflisten(ordner);
  return r.ok ? r.wert.map((e) => e.name) : [];
}

/** Plan für eine Auswahl unter `eltern`; ein ZIP nennt dabei auch seine Einträge, die draußen blieben. */
export async function planen(auswahl: ImportAuswahl, eltern: string | null): Promise<ImportEintrag[]> {
  const ziel = arbeitsbereich.zielOrdner(eltern);
  const vorhanden = ziel.ok && !ziel.wert.anlegen ? await namenIn(ziel.wert.ordner) : [];
  return importPlan(
    [...auswahl.dateien.map((d) => ({ pfad: d.pfad, groesse: d.groesse })), ...auswahl.draussen.map((pfad) => ({ pfad, groesse: 0 }))],
    vorhanden,
  );
}

/** Schreibt die Einträge des Plans; meldet, was ankam und was nicht. */
export async function importieren(
  auswahl: ImportAuswahl,
  eltern: string | null,
  plan: ImportEintrag[],
  fortschritt?: (fertig: number, gesamt: number) => void,
): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  const ziel = arbeitsbereich.zielOrdner(eltern);
  if (!bereich || !ziel.ok) {
    melden(T.importieren.keinZiel, 'fehler');
    return false;
  }
  if (ziel.wert.anlegen) {
    const r = await bereich.ordnerAnlegen(ziel.wert.ordner);
    if (!r.ok && r.fehler.art !== 'existiert_schon') {
      melden(T.importieren.keinZiel, 'fehler');
      return false;
    }
  }
  const dateien = plan.filter((e) => e.ziel);
  for (const ordner of noetigeOrdner(dateien)) {
    const r = await bereich.ordnerAnlegen(verbinden(ziel.wert.ordner, ordner));
    if (!r.ok && r.fehler.art !== 'existiert_schon') break;
  }
  const quellen = new Map(auswahl.dateien.map((d) => [d.pfad.replace(/^\.\/+/, ''), d]));
  const gescheitert: string[] = [];
  let fertig = 0;
  for (const e of dateien) {
    const q = quellen.get(e.quelle.replace(/^\.\/+/, ''));
    const daten = q ? await q.daten().catch(() => null) : null;
    const r = daten ? await bereich.schreibeBinaer(verbinden(ziel.wert.ordner, e.ziel as string), daten, { neu: true }) : null;
    if (!r?.ok) gescheitert.push(e.quelle);
    fortschritt?.(++fertig, dateien.length);
  }
  await arbeitsbereich.neuLaden();
  const angekommen = dateien.length - gescheitert.length;
  if (angekommen) melden(T.importieren.fertig(angekommen), 'erfolg');
  if (gescheitert.length) melden(T.importieren.gescheitert(gescheitert.join(', ')), 'fehler');
  return angekommen > 0;
}
