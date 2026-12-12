/**
 * Übernehmen an einen anderen Ort: Was im Speicher des Browsers liegt (Dokumente der Liste "Im Browser",
 * Bereiche im Browser), lässt sich nach Cloud oder NAS übernehmen, sobald der Speicher erreichbar ist, und auf
 * das Gerät, wo Dateizugriff geht (ein Dokument als Datei, ein Bereich in einen Ordner). Als Kopie oder Verschieben:
 * Verschieben legt das Original erst in den Papierkorb im Browser, wenn alles am Ziel angekommen ist; liegt noch etwas
 * im Ausgang des Geräts (keine Verbindung), bleibt das Original, bis es gesendet ist. Ein Bereich nimmt dabei denselben
 * Weg wie "In den Papierkorb" auf der Startseite (`bereichInPapierkorb` der Ablage): Er liegt danach unter
 * Lokal > Papierkorb und kommt nur im Stand vor dem Kopieren hinein; hat er sich währenddessen geändert, bleibt er.
 *
 * Es steht nur zur Wahl, was in diesem Moment geht (`zielArten`, `verschiebenMoeglich`). Auswahl auf dem Gerät
 * (Speicherdialog, Ordnerwahl) geschieht als erstes, noch in der Nutzergeste des Klicks.
 */
import { gut, schlecht, type Arbeitsbereich, type Ergebnis, type RelPfad } from '../../ablage/schnittstelle';
import { ausgangVon } from '../../ablage/ausgang-anzeige';
import { browserDokumente } from '../../ablage/browser-ordner';
import { browserBereiche } from '../../ablage/index';
import { KLARTEXT_ORDNER, PAPIERKORB_ORDNER } from '../../ablage/gemeinsam';
import { dateiName, eindeutigerName, endung, liegtIn, ohneEndung, verbinden } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import type { UebernahmeQuelle } from '../zustand/dialoge.svelte';
import { speicherZiele } from '../start/ziele.svelte';
import { ablage, ablageVon, LOKAL } from './ablage';
import type { SpeicherSpalte } from './speicherwahl.svelte';

/** Ein Bereich eines zentralen Speichers: ein vorhandener oder ein neuer mit diesem Namen. */
export interface ZentralZiel {
  art: 'zentral';
  speicher: string;
  bereich: { id: string; name: string } | { neu: string };
}

export type UebernahmeZiel = ZentralZiel | { art: 'datei' } | { art: 'ordner' };
export type ZielArt = UebernahmeZiel['art'];
export type UebernahmeModus = 'kopie' | 'verschieben';

/** Quellen im Speicher des Browsers (das offene Dokument geht über "Speichern unter"). */
export type GespeicherteQuelle = Exclude<UebernahmeQuelle, { art: 'offen' }>;

export interface UebernahmeErgebnis {
  /** Übernommene Dateien. */
  anzahl: number;
  /** Dateien, die sich nicht übernehmen ließen. */
  fehler: RelPfad[];
  /** Etwas liegt noch im Ausgang des Geräts und geht raus, sobald Verbindung besteht. */
  wartet: boolean;
  /** Das Original liegt jetzt im Papierkorb im Browser. */
  entfernt: boolean;
  /** Anzeigename des Ziels ("Cloud, Notizen"). */
  zielName: string;
}

/** Zentrale Speicher, die gerade erreichbar sind; nur dorthin wird übernommen. */
export function erreichbareSpeicher(spalten: SpeicherSpalte[]): SpeicherSpalte[] {
  return spalten.filter((s) => s.eintrag.id !== LOKAL && s.eintrag.ablage.art === 'zentral' && s.eintrag.erreichbar);
}

/** Ziele, die für diese Quelle jetzt gehen. */
export function zielArten(quelle: UebernahmeQuelle, spalten: SpeicherSpalte[]): ZielArt[] {
  const arten: ZielArt[] = [];
  if (erreichbareSpeicher(spalten).length > 0) arten.push('zentral');
  if (quelle.art === 'dokument' && speicherZiele.aktuell.neueDateiWaehlen) arten.push('datei');
  if (quelle.art === 'bereich' && ablage.echteDateien) arten.push('ordner');
  return arten;
}

/** Lässt sich das Original nach dem Übernehmen in den Papierkorb im Browser legen? */
export function verschiebenMoeglich(quelle: UebernahmeQuelle): boolean {
  if (quelle.art === 'dokument') return browserDokumente(ablage) !== null;
  if (quelle.art === 'bereich') return browserBereiche(ablage) !== null && !!ablage.bereichFolgen && !!ablage.bereichInPapierkorb;
  return false;
}

/** Dateien der Quelle für die Folgenvorschau, relativ zur Quelle. */
export async function quellDateien(quelle: UebernahmeQuelle): Promise<RelPfad[]> {
  if (quelle.art !== 'bereich') return [quelle.name];
  const bereich = await bereichImBrowser(quelle.id);
  if (!bereich.ok) return [];
  try {
    return (await bereichsInhalt(bereich.wert)).filter((e) => e.art === 'datei').map((e) => e.pfad);
  } finally {
    bereich.wert.schliessen();
  }
}

/** Freier Name in `ordner` des Bereichs; ein belegter bekommt eine Zahl angehängt ("Idee 2.md"). */
export async function freierPfad(bereich: Arbeitsbereich, ordner: RelPfad, name: string): Promise<RelPfad> {
  const r = await bereich.auflisten(ordner);
  const belegt = r.ok ? r.wert.map((e) => e.name) : [];
  const e = endung(name);
  const endungMitPunkt = e ? dateiName(name).slice(-e.length) : '';
  return verbinden(ordner, eindeutigerName(ohneEndung(name), endungMitPunkt, belegt));
}

/** Öffnet den Bereich eines zentralen Ziels oder legt ihn an. */
export async function zentralBereich(ziel: ZentralZiel): Promise<Ergebnis<Arbeitsbereich>> {
  const quelle = ablageVon(ziel.speicher);
  if (!quelle || quelle.art !== 'zentral') return schlecht('nicht_gefunden');
  return 'id' in ziel.bereich ? quelle.wiederOeffnen(ziel.bereich.id) : quelle.speicherbereichAnlegen(ziel.bereich.neu);
}

/** Anzeigename eines zentralen Ziels ("Cloud, Notizen"). */
export function zentralZielName(ziel: ZentralZiel, spalten: SpeicherSpalte[]): string {
  const speicher = spalten.find((s) => s.eintrag.id === ziel.speicher)?.eintrag.name ?? ziel.speicher;
  return T.speichern.zielBereich(speicher, 'id' in ziel.bereich ? ziel.bereich.name : ziel.bereich.neu);
}

/**
 * Übernimmt Dokument oder Bereich an das Ziel. Ein Fehlschlag bei einzelnen Dateien bricht nicht ab; dann bleibt das
 * Original auch beim Verschieben, wo es ist.
 */
export async function uebernehmen(
  quelle: GespeicherteQuelle,
  ziel: UebernahmeZiel,
  modus: UebernahmeModus,
  spalten: SpeicherSpalte[],
  fortschritt?: (fertig: number, gesamt: number) => void,
): Promise<Ergebnis<UebernahmeErgebnis>> {
  const zielBereich = await zielOeffnen(quelle, ziel);
  if (!zielBereich.ok) return zielBereich;
  const nach = zielBereich.wert;
  try {
    // Stand des Bereichs vor dem Kopieren: nur genau der kommt nach dem Verschieben in den Papierkorb.
    const stand = modus === 'verschieben' && quelle.art === 'bereich' ? await bereichStand(quelle.id) : undefined;
    const kopie = quelle.art === 'dokument' ? await dokumentKopieren(quelle, nach, ziel) : await bereichKopieren(quelle, nach, ziel, fortschritt);
    if (!kopie.ok) return kopie;
    const { geschrieben, fehler, unter } = kopie.wert;
    const ausgang = ausgangVon(nach);
    const wartet = !!ausgang && geschrieben.some((p) => ausgang.ausstehend(p));
    const entfernt = modus === 'verschieben' && fehler.length === 0 && !wartet && (await originalEntfernen(quelle, stand));
    const zielName = ziel.art === 'zentral' ? zentralZielName(ziel, spalten) : verbinden(nach.name, unter) || nach.name;
    return gut({ anzahl: geschrieben.length, fehler, wartet, entfernt, zielName });
  } finally {
    nach.schliessen();
  }
}

// ---- Ablauf ----

/** Ziel öffnen; Speicherdialog und Ordnerwahl zuerst, sie brauchen die Nutzergeste. */
function zielOeffnen(quelle: GespeicherteQuelle, ziel: UebernahmeZiel): Promise<Ergebnis<Arbeitsbereich>> {
  if (ziel.art === 'datei') {
    const waehlen = speicherZiele.aktuell.neueDateiWaehlen;
    return waehlen ? waehlen(quelle.name) : Promise.resolve(schlecht('nicht_gefunden'));
  }
  if (ziel.art === 'ordner') return ablage.ordnerWaehlen();
  return zentralBereich(ziel);
}

interface Kopie {
  geschrieben: RelPfad[];
  fehler: RelPfad[];
  /** Unterordner am Ziel (Bereich in einen Ordner auf dem Gerät). */
  unter: RelPfad;
}

async function dokumentKopieren(quelle: Extract<GespeicherteQuelle, { art: 'dokument' }>, nach: Arbeitsbereich, ziel: UebernahmeZiel): Promise<Ergebnis<Kopie>> {
  const imBrowser = browserDokumente(ablage);
  if (!imBrowser) return schlecht('nicht_gefunden');
  const gelesen = await imBrowser.lesen(quelle.id);
  if (!gelesen.ok) return gelesen;
  const daten = new Uint8Array(await gelesen.wert.daten.arrayBuffer());
  // Die neue Datei aus dem Speicherdialog ist schon da (leer); im Bereich bekommt sie einen freien Namen.
  const pfad = ziel.art === 'datei' && nach.einzeldatei ? nach.einzeldatei : await freierPfad(nach, '', quelle.name);
  const r = await nach.schreibeBinaer(pfad, daten, ziel.art === 'datei' ? undefined : { neu: true });
  if (!r.ok) return r;
  return gut({ geschrieben: [pfad], fehler: [], unter: '' });
}

async function bereichKopieren(
  quelle: Extract<GespeicherteQuelle, { art: 'bereich' }>,
  nach: Arbeitsbereich,
  ziel: UebernahmeZiel,
  fortschritt?: (fertig: number, gesamt: number) => void,
): Promise<Ergebnis<Kopie>> {
  const von = await bereichImBrowser(quelle.id);
  if (!von.ok) return von;
  try {
    let unter = '';
    if (ziel.art === 'ordner') {
      unter = await freierPfad(nach, '', quelle.name);
      const angelegt = await nach.ordnerAnlegen(unter);
      if (!angelegt.ok) return angelegt;
    }
    const inhalt = await bereichsInhalt(von.wert);
    const dateien = inhalt.filter((e) => e.art === 'datei');
    const geschrieben: RelPfad[] = [];
    const fehler: RelPfad[] = [];
    for (const ordner of inhalt.filter((e) => e.art === 'ordner')) {
      const r = await nach.ordnerAnlegen(verbinden(unter, ordner.pfad));
      if (!r.ok && r.fehler.art !== 'existiert_schon') fehler.push(ordner.pfad);
    }
    for (const datei of dateien) {
      const gelesen = await von.wert.leseBinaer(datei.pfad);
      const ort = verbinden(unter, datei.pfad);
      const r = gelesen.ok ? await nach.schreibeBinaer(ort, gelesen.wert.daten, { neu: true }) : gelesen;
      if (r.ok) geschrieben.push(ort);
      else fehler.push(datei.pfad);
      fortschritt?.(geschrieben.length + fehler.length, dateien.length);
    }
    return gut({ geschrieben, fehler, unter });
  } finally {
    von.wert.schliessen();
  }
}

/** Bereich im Browser lesen, ohne ihn in "Zuletzt geöffnet" zu tragen. */
function bereichImBrowser(id: string): Promise<Ergebnis<Arbeitsbereich>> {
  const zugang = browserBereiche(ablage);
  return zugang ? zugang.oeffnen(id) : Promise.resolve(schlecht('nicht_gefunden'));
}

/**
 * Alles, was mit dem Bereich geht: Seiten, Anhänge und die Angaben in `.klartext/` (Begriffe, Reihenfolge), ohne
 * seinen Papierkorb. Ordner vor ihrem Inhalt.
 */
async function bereichsInhalt(bereich: Arbeitsbereich): Promise<{ pfad: RelPfad; art: 'datei' | 'ordner' }[]> {
  const [sichtbar, steuerung] = await Promise.all([
    bereich.auflisten('', { rekursiv: true }),
    bereich.auflisten(KLARTEXT_ORDNER, { rekursiv: true }),
  ]);
  const eintraege = [...(sichtbar.ok ? sichtbar.wert : []), ...(steuerung.ok ? steuerung.wert : [])];
  const ohneKorb = eintraege.filter((e) => !liegtIn(e.pfad, PAPIERKORB_ORDNER));
  const appOrdner = steuerung.ok && steuerung.wert.length > 0 ? [{ pfad: KLARTEXT_ORDNER, art: 'ordner' as const }] : [];
  return [...appOrdner, ...ohneKorb.map((e) => ({ pfad: e.pfad, art: e.art }))].sort((a, b) => a.pfad.localeCompare(b.pfad));
}

/** Stand eines Bereichs im Browser aus seiner Folgenvorschau; ohne Vorschau keiner. */
async function bereichStand(id: string): Promise<string | undefined> {
  const folgen = await ablage.bereichFolgen?.(id);
  return folgen?.ok ? folgen.wert.stand : undefined;
}

/**
 * Original in den Papierkorb im Browser: ein Dokument in den der Liste "Im Browser", ein Bereich über die Ablage in
 * den Papierkorb seines Speichers, nur im Stand vor dem Kopieren.
 */
async function originalEntfernen(quelle: GespeicherteQuelle, stand: string | undefined): Promise<boolean> {
  if (quelle.art === 'dokument') return !!(await browserDokumente(ablage)?.inPapierkorb(quelle.id))?.ok;
  if (stand === undefined || !ablage.bereichInPapierkorb) return false;
  return (await ablage.bereichInPapierkorb(quelle.id, stand)).ok;
}
