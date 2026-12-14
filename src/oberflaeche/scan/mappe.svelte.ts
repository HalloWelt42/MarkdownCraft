/**
 * Handlungen einer Scanmappe: anlegen, Seiten hinzufügen, drehen, in den Papierkorb legen und Qualität
 * anwenden. Alles läuft über den Arbeitsbereich und die Ablage, also über jeden Speicher.
 *
 * `mappe.json` wird gelesen, geändert und mit dem gelesenen Stand geschrieben (`erwartet`); hat ein anderes Gerät sie
 * inzwischen geändert, wird einmal neu gelesen und neu angewandt. Eine unlesbare `mappe.json` überschreibt MarkdownCraft nie.
 * Was in den Papierkorb geht (Seiten, Originale nach dem Umrechnen), bestätigt vorher eine Nachfrage mit den Seiten und
 * Dateien; Seiten lassen sich danach noch einige Sekunden zurückholen.
 */
import type { Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { papierkorbAufschub } from '../../kern/aufschub.svelte';
import { dateiName, SCAN_ORDNER, verbinden } from '../../kern/pfade';
import { groesseText } from '../../texte/editor-medien';
import { VORGABEN } from '../../handschrift/vorgaben';
import {
  mappeLesen, mappeNeu, mappeSchreiben, neuerBildName, ohneSeiten, seitenEinfuegen, seitenUmbenennen,
  type Herkunft, type MappeAngaben,
} from '../../scan/mappe';
import { formatVonName, MEDIENTYP, type QualitaetsWahl } from '../../scan/qualitaet';
import { drehen as bildDrehen, umrechnen } from '../../scan/umrechnen';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { fehlerText } from '../logik/fehler';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { mappeDatei, mappen, type ScanSeite } from './mappen.svelte';

const S = T.scan;

// ---------- Fortschritt ----------

/** Laufende Arbeit an einer Mappe (Umrechnen, Hinzufügen, Drehen): was, wie weit. Die Ansicht zeigt sie. */
export const arbeit = $state<{ ordner: RelPfad | null; text: string; fertig: number; gesamt: number }>({ ordner: null, text: '', fertig: 0, gesamt: 0 });

export function arbeitBeginnen(ordner: RelPfad, text: string, gesamt: number): void {
  Object.assign(arbeit, { ordner, text, fertig: 0, gesamt });
}

export function arbeitEnde(): void {
  Object.assign(arbeit, { ordner: null, text: '', fertig: 0, gesamt: 0 });
}

// ---------- mappe.json ändern ----------

export async function mappeAendern(ordner: RelPfad, aendern: (m: MappeAngaben, ordnung: string[]) => MappeAngaben): Promise<MappeAngaben | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  const datei = mappeDatei(ordner);
  for (let versuch = 0; versuch < 2; versuch++) {
    const r = await bereich.leseText(datei);
    const fehlt = !r.ok && r.fehler.art === 'nicht_gefunden';
    if (!r.ok && !fehlt) {
      melden(fehlerText(r.fehler, 'speichern'), 'fehler');
      return null;
    }
    const gelesen = r.ok ? mappeLesen(r.wert.text) : { ok: true as const, mappe: mappeNeu() };
    if (!gelesen.ok) {
      melden(S.unlesbar(dateiName(ordner)), 'fehler');
      return null;
    }
    const neu = aendern(gelesen.mappe, mappen.ordnung(ordner, gelesen.mappe));
    const text = mappeSchreiben(neu);
    const w = r.ok
      ? await bereich.schreibeText(datei, text, { erwartet: r.wert.fassung, basisText: r.wert.text })
      : await bereich.schreibeText(datei, text, { neu: true });
    if (w.ok) {
      const gilt = w.wert.text && w.wert.text !== text ? mappeLesen(w.wert.text) : { ok: true as const, mappe: neu };
      const angaben = gilt.ok ? gilt.mappe : neu;
      mappen.setzen(ordner, angaben);
      return angaben;
    }
    if (w.fehler.art !== 'konflikt') {
      melden(fehlerText(w.fehler, 'speichern'), 'fehler');
      return null;
    }
  }
  melden(S.geaendert, 'fehler');
  return null;
}

// ---------- Anlegen ----------

/** Ordner `Scans/` des Bereichs, angelegt, wenn er fehlt. */
async function scanWurzel(): Promise<string | null> {
  const da = arbeitsbereich.knoten(SCAN_ORDNER);
  if (da) return da.id;
  const erg = await arbeitsbereich.ordnerAnlegen(null, SCAN_ORDNER);
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  }
  return arbeitsbereich.knoten(SCAN_ORDNER)?.id ?? null;
}

/** Neue, leere Scanmappe in `Scans/`; sie öffnet gleich. */
export async function neueScanmappe(ort?: string): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  // Ohne Ort im Sammelordner Scans; aus einer Mappe der Übersicht in deren Ordner.
  const wurzel = ort ?? (await scanWurzel());
  if (!bereich || !wurzel) return false;
  const ordner = await arbeitsbereich.ordnerAnlegen(wurzel, S.mappeName, 'ordner');
  if (!ordner.ok) {
    melden(fehlerText(ordner.fehler, 'anlegen'), 'fehler');
    return false;
  }
  const w = await bereich.schreibeText(mappeDatei(ordner.wert), mappeSchreiben(mappeNeu()), { neu: true });
  await arbeitsbereich.neuLaden();
  if (!w.ok) {
    melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
    return false;
  }
  return aktion.scanmappeOeffnen(ordner.wert);
}

// ---------- Seiten hinzufügen ----------

/** Bildarten, die eine Mappe so übernimmt, wie sie sind; alles andere (etwa HEIC) wird zu JPEG. */
const UEBERNEHMEN = new Set(Object.values(MEDIENTYP));

/** Lässt sich die Datei als Bild lesen? Eine halbe Übertragung oder ein falsch benanntes Dokument wird so keine Seite. */
async function lesbar(datei: Blob): Promise<boolean> {
  try {
    (await createImageBitmap(datei)).close();
    return true;
  } catch {
    return false;
  }
}

/** Eine Datei als Seitenbild: wie sie ist oder als JPEG in hoher Güte; null, wenn sie sich nicht als Bild lesen lässt. */
async function alsSeitenbild(datei: File): Promise<{ daten: Uint8Array; name: string } | null> {
  if (UEBERNEHMEN.has(datei.type)) {
    if (!(await lesbar(datei))) return null;
    const format = datei.type === 'image/png' ? 'png' : datei.type === 'image/webp' ? 'webp' : 'jpeg';
    return { daten: new Uint8Array(await datei.arrayBuffer()), name: neuerBildName(format) };
  }
  try {
    const bild = await umrechnen(datei, { farbe: 'farbe', dpi: 10_000, qualitaet: 92, format: 'jpeg' });
    return { daten: new Uint8Array(await bild.blob.arrayBuffer()), name: neuerBildName('jpeg') };
  } catch {
    return null;
  }
}

/**
 * Schreibt die Dateien als Seitenbilder in den Ordner der Mappe, ohne `mappe.json` zu ändern: `namen` sind die neuen
 * Bilder in ihrer Reihenfolge, `abgelehnt` die Dateien, die kein Bild sind. `jeDatei` meldet jede fertige Datei.
 */
export async function bilderSchreiben(
  bereich: Arbeitsbereich, ordner: RelPfad, dateien: readonly File[], jeDatei?: () => void,
): Promise<{ namen: string[]; abgelehnt: string[] }> {
  const namen: string[] = [];
  const abgelehnt: string[] = [];
  for (const datei of dateien) {
    const bild = await alsSeitenbild(datei);
    if (!bild) {
      abgelehnt.push(datei.name);
    } else {
      const w = await bereich.schreibeBinaer(verbinden(ordner, bild.name), bild.daten, { neu: true });
      if (w.ok) namen.push(bild.name);
      else melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
    }
    jeDatei?.();
  }
  return { namen, abgelehnt };
}

/**
 * Bilder als neue Seiten, fortlaufend nummeriert: ans Ende oder hinter die Seite `nach` (Nummer ab 1). Was kein Bild
 * ist, bleibt draußen und wird genannt. `leise`: ohne Meldung "hinzugefügt" (die Kamera zählt selbst).
 */
export async function seitenHinzufuegen(
  ordner: RelPfad, dateien: readonly File[], herkunft: Herkunft, optionen: { nach?: number; leise?: boolean } = {},
): Promise<number> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich || !dateien.length) return 0;
  arbeitBeginnen(ordner, S.fuegtHinzu, dateien.length);
  let namen: string[] = [];
  let abgelehnt: string[] = [];
  try {
    ({ namen, abgelehnt } = await bilderSchreiben(bereich, ordner, dateien, () => arbeit.fertig++));
    if (namen.length) await mappeAendern(ordner, (m, ordnung) => seitenEinfuegen(m, ordnung, namen, herkunft, optionen.nach));
    await mappen.laden(ordner);
  } finally {
    arbeitEnde();
  }
  if (abgelehnt.length) melden(S.keinBild(abgelehnt.join(', ')), 'fehler');
  if (namen.length && !optionen.leise) melden(S.hinzugefuegt(namen.length), 'info');
  return namen.length;
}

// ---------- Drehen ----------

/** Dreht die Seiten um 90 Grad; die Datei wird im selben Format neu geschrieben. */
export async function seitenDrehen(ordner: RelPfad, seiten: readonly ScanSeite[], richtung: 1 | -1 = 1): Promise<void> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich || !seiten.length) return;
  arbeitBeginnen(ordner, S.dreht, seiten.length);
  try {
    for (const s of seiten) {
      const r = await bereich.leseBinaer(s.datei);
      if (!r.ok) {
        melden(fehlerText(r.fehler, 'oeffnen'), 'fehler');
        continue;
      }
      const gedreht = await bildDrehen(new Blob([r.wert.daten as Uint8Array<ArrayBuffer>]), formatVonName(s.name), richtung);
      const w = await bereich.schreibeBinaer(s.datei, new Uint8Array(await gedreht.blob.arrayBuffer()), { erwartet: r.wert.fassung });
      if (!w.ok) melden(fehlerText(w.fehler, 'speichern'), 'fehler');
      arbeit.fertig++;
    }
    await mappen.laden(ordner);
  } finally {
    arbeitEnde();
  }
}

// ---------- Papierkorb ----------

function nummernText(seiten: readonly ScanSeite[]): string {
  return seiten.map((s) => s.nummer).join(', ');
}

/**
 * Seiten in den Papierkorb, nach einer Nachfrage mit Seiten und Dateien. Danach verschwinden sie sofort, die Nummern
 * rücken nach; in den Papierkorb gehen sie erst, wenn die Meldung mit Rückgängig zu ist.
 */
export async function seitenWegwerfen(ordner: RelPfad, titel: string, seiten: readonly ScanSeite[]): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich || !seiten.length) return false;
  const ort = bereich.faehigkeiten.papierkorb === 'system' ? T.papierkorb.textSystem : T.papierkorb.textEigen;
  const ja = await bestaetigen({
    titel: S.wegFrage(seiten.length, titel),
    text: [S.wegText(seiten.length), ort].join(' '),
    knopf: T.papierkorb.knopf,
    gefahr: true,
    angaben: [
      { name: S.mappeAngabe, wert: titel },
      { name: S.seitenAngabe, wert: nummernText(seiten) },
    ],
    abschnitte: [{ titel: S.dateienAngabe, symbol: 'fa-regular fa-image', eintraege: seiten.map((s) => s.datei) }],
  });
  if (!ja) return false;
  const kennung = `scan:${ordner}:${seiten.map((s) => s.name).join('|')}`;
  for (const s of seiten) mappen.wartend.add(s.datei);
  const zurueck = () => {
    for (const s of seiten) mappen.wartend.delete(s.datei);
  };
  const vorgemerkt = papierkorbAufschub.vormerken(kennung, async () => {
    const r = await arbeitsbereich.dateienInPapierkorb(seiten.map((s) => s.datei), titel);
    if (r.fehler) melden(fehlerText(r.fehler, 'papierkorb'), 'fehler');
    const weg = seiten.filter((s) => r.erledigt.includes(s.datei)).map((s) => s.name);
    if (weg.length) await mappeAendern(ordner, (m, ordnung) => ohneSeiten(m, ordnung, weg));
    await mappen.laden(ordner);
    zurueck();
  });
  if (!vorgemerkt) {
    zurueck();
    return false;
  }
  melden(S.imPapierkorb(seiten.length), 'info', {
    titel: S.rueckgaengig,
    ausfuehren: () => {
      if (papierkorbAufschub.zuruecknehmen(kennung)) zurueck();
    },
  }, { dauer: VORGABEN.bereich.rueckgaengigMs, geschlossen: () => void papierkorbAufschub.ausfuehren(kennung) });
  return true;
}

// ---------- Qualität anwenden ----------

export interface Umrechnung {
  seite: ScanSeite;
  daten: Uint8Array;
  name: string;
}

/**
 * Rechnet die Seiten nach `wahl` um und ersetzt sie, nach einer Nachfrage mit Größen und Dateien. Die neue Fassung
 * bekommt einen neuen Namen (das Format kann wechseln) an derselben Stelle; das Original geht in den Papierkorb. Wird
 * eine Seite dabei nicht kleiner, bleibt sie, wie sie ist.
 */
export async function qualitaetAnwenden(ordner: RelPfad, titel: string, seiten: readonly ScanSeite[], wahl: QualitaetsWahl): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich || !seiten.length) return false;
  arbeitBeginnen(ordner, S.rechnet, seiten.length);
  const fertig: Umrechnung[] = [];
  let vorher = 0;
  let nachher = 0;
  try {
    for (const seite of seiten) {
      const r = await bereich.leseBinaer(seite.datei);
      arbeit.fertig++;
      if (!r.ok) continue;
      const bild = await umrechnen(new Blob([r.wert.daten as Uint8Array<ArrayBuffer>]), wahl);
      if (bild.blob.size >= r.wert.daten.byteLength) continue;
      vorher += r.wert.daten.byteLength;
      nachher += bild.blob.size;
      fertig.push({ seite, daten: new Uint8Array(await bild.blob.arrayBuffer()), name: neuerBildName(wahl.format) });
    }
  } finally {
    arbeitEnde();
  }
  if (!fertig.length) {
    melden(S.nichtKleiner, 'info');
    return false;
  }
  const ort = bereich.faehigkeiten.papierkorb === 'system' ? T.papierkorb.textSystem : T.papierkorb.textEigen;
  const bleiben = seiten.length - fertig.length;
  const ja = await bestaetigen({
    titel: S.anwendenFrage(fertig.length, titel),
    text: [S.anwendenText(groesseText(vorher), groesseText(nachher)), bleiben ? S.anwendenBleiben(bleiben) : '', ort].filter(Boolean).join(' '),
    knopf: S.anwendenKnopf,
    gefahr: true,
    angaben: [
      { name: S.mappeAngabe, wert: titel },
      { name: S.seitenAngabe, wert: nummernText(fertig.map((f) => f.seite)) },
    ],
    abschnitte: [{ titel: S.originaleAngabe, symbol: 'fa-regular fa-image', eintraege: fertig.map((f) => f.seite.datei) }],
  });
  if (!ja) return false;
  arbeitBeginnen(ordner, S.ersetzt, fertig.length);
  const ersetztListe: Umrechnung[] = [];
  try {
    for (const f of fertig) {
      const w = await bereich.schreibeBinaer(verbinden(ordner, f.name), f.daten, { neu: true });
      arbeit.fertig++;
      if (!w.ok) {
        melden(fehlerText(w.fehler, 'speichern'), 'fehler');
        continue;
      }
      ersetztListe.push(f);
    }
    // Erst steht jede neue Fassung an der Stelle der alten, dann gehen die Originale gemeinsam in den Papierkorb.
    const umbenannt = ersetztListe.length
      ? await mappeAendern(ordner, (m, ordnung) => seitenUmbenennen(m, ordnung, ersetztListe.map((f) => [f.seite.name, f.name] as const)))
      : null;
    if (umbenannt) {
      const r = await arbeitsbereich.dateienInPapierkorb(ersetztListe.map((f) => f.seite.datei), titel);
      if (r.fehler) melden(fehlerText(r.fehler, 'papierkorb'), 'fehler');
    }
    await mappen.laden(ordner);
  } finally {
    arbeitEnde();
  }
  const ersetzt = ersetztListe.length;
  melden(S.angewandt(ersetzt, groesseText(vorher - nachher)), 'info');
  return ersetzt > 0;
}
