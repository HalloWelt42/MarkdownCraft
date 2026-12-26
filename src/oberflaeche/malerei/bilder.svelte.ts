/**
 * Leinwände im Bereich: anlegen und kleine Vorschauen für die Übersicht. Die Malfläche selbst steht in
 * `studio.svelte.ts` und lädt erst, wenn jemand malt.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { MALEREI_DATEI, MALEREI_ORDNER, verbinden } from '../../kern/pfade';
import { bildNeu, bildSchreiben, GESAMTBILD } from '../../malerei/modell';
import { istSvg, svgLesen } from '../../malerei/svg/lesen';
import { MALEREI } from '../../malerei/vorgaben';
import { M } from '../../texte/malerei';
import * as aktion from '../dienste/aktionen';
import { fehlerText } from '../logik/fehler';
import { bildnameErfragen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';

/** Ordner `Malerei/` des Bereichs, angelegt, wenn er fehlt. */
async function wurzel(): Promise<string | null> {
  const da = arbeitsbereich.knoten(MALEREI_ORDNER);
  if (da) return da.id;
  const erg = await arbeitsbereich.ordnerAnlegen(null, MALEREI_ORDNER);
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  }
  return arbeitsbereich.knoten(MALEREI_ORDNER)?.id ?? null;
}

/** Dateien, die ihre neue Leinwand beim ersten Öffnen einsetzt, nach Ordner. */
const mitgebracht = new Map<RelPfad, File>();
/** Datei für diese Leinwand, genau einmal. */
export function mitgebrachtes(ordner: RelPfad): File | undefined {
  const datei = mitgebracht.get(ordner);
  mitgebracht.delete(ordner);
  return datei;
}

/** Maße einer Leinwand für diese Datei: so groß wie das Bild, in den Grenzen; ein SVG bekommt die lange Seite der Vorgabe. */
async function massVon(datei: File): Promise<{ breite: number; hoehe: number } | null> {
  const { min, max, breite: lang } = MALEREI.blatt;
  let mass: { width: number; height: number } | null;
  if (istSvg(datei)) {
    const svg = svgLesen(await datei.text());
    const k = svg ? lang / Math.max(svg.breite, svg.hoehe) : 1;
    mass = svg && { width: svg.breite * k, height: svg.hoehe * k };
  } else {
    const bild = await createImageBitmap(datei).catch(() => null);
    mass = bild && { width: bild.width, height: bild.height };
    bild?.close();
  }
  if (!mass?.width || !mass.height) return null;
  const k = Math.min(1, max / Math.max(mass.width, mass.height));
  const seite = (w: number): number => Math.max(min, Math.round(w * k));
  return { breite: seite(mass.width), hoehe: seite(mass.height) };
}

/** Lässt ein Bild oder SVG wählen und legt es als neue Leinwand an. Gehört in einen Klick, sonst öffnet keine Dateiwahl. */
export function bildAusDatei(ort?: string): void {
  const wahl = document.createElement('input');
  wahl.type = 'file';
  wahl.accept = 'image/*,.svg';
  wahl.onchange = () => {
    const datei = wahl.files?.[0];
    if (datei) void neuesBild(ort, datei);
  };
  wahl.click();
}

/** Neue Leinwand in `Malerei/` oder im Ordner `ort`, leer oder mit dem Inhalt einer Datei; sie öffnet gleich. */
export async function neuesBild(ort?: string, datei?: File): Promise<boolean> {
  const mass = datei ? await massVon(datei) : einstellungen.malerei.blatt;
  if (!mass) {
    melden(M.referenz.nichtLesbar, 'fehler');
    return false;
  }
  const bereich = arbeitsbereich.zustand.bereich;
  const eltern = ort ?? (await wurzel());
  if (!bereich || !eltern) return false;
  const name = datei?.name.replace(/\.[^.]+$/, '').trim() || M.neuerName;
  let ordner = await arbeitsbereich.ordnerAnlegen(eltern, name, 'ordner');
  if (!ordner.ok && ordner.fehler.art === 'existiert_schon') {
    // Ein anderes Gerät war schneller; nach dem Neulesen gibt es die nächste freie Nummer.
    await arbeitsbereich.neuLaden();
    ordner = await arbeitsbereich.ordnerAnlegen(eltern, name, 'ordner');
  }
  if (!ordner.ok) {
    melden(fehlerText(ordner.fehler, 'anlegen'), 'fehler');
    return false;
  }
  const { breite, hoehe } = mass;
  const w = await bereich.schreibeText(verbinden(ordner.wert, MALEREI_DATEI), bildSchreiben(bildNeu(M.ebenen.name(1), breite, hoehe)), { neu: true });
  await arbeitsbereich.neuLaden();
  if (!w.ok) {
    melden(fehlerText(w.fehler, 'anlegen'), 'fehler');
    return false;
  }
  if (datei) mitgebracht.set(ordner.wert, datei);
  return aktion.malereiOeffnen(ordner.wert);
}

/** Trägt das Bild noch den Namen vom Anlegen, etwa "Neues Bild 2"? */
export function unbenannt(ordner: RelPfad): boolean {
  const titel = arbeitsbereich.knoten(ordner)?.titel ?? '';
  return titel.startsWith(M.neuerName) && /^( \d+)?$/.test(titel.slice(M.neuerName.length));
}
/** Fragt nach einem Namen, mit Vorschlägen zu `bild`, und benennt um. */
export async function bildBenennen(ordner: RelPfad, bild: Blob): Promise<void> {
  const name = await bildnameErfragen(bild, arbeitsbereich.knoten(ordner)?.titel ?? '');
  if (name) await aktion.umbenennen(ordner, name);
}

const VORSCHAU_SEITE = 360;

/** Kleine Bilder der Leinwände, gemerkt je Ordner und Stand; gelesen wird eins nach dem anderen. */
class Bildvorschauen {
  private readonly fertig = new SvelteMap<RelPfad, { stand: string; url: string }>();
  private readonly gefragt = new Map<RelPfad, string>();
  private kette: Promise<void> = Promise.resolve();

  von(ordner: RelPfad): string | undefined {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return undefined;
    const stand = `${bereich.id}|${arbeitsbereich.geaendert(ordner) ?? ''}`;
    if (this.gefragt.get(ordner) !== stand) {
      this.gefragt.set(ordner, stand);
      this.kette = this.kette.then(() => this.lesen(ordner, stand)).catch(() => {});
    }
    const da = this.fertig.get(ordner);
    return da?.stand.startsWith(`${bereich.id}|`) ? da.url : undefined;
  }

  private async lesen(ordner: RelPfad, stand: string): Promise<void> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich || !stand.startsWith(`${bereich.id}|`)) return;
    const r = await bereich.leseBinaer(verbinden(ordner, GESAMTBILD));
    // Eine neue Leinwand hat noch kein Gesamtbild.
    if (!r.ok) return;
    const bild = await createImageBitmap(new Blob([r.wert.daten as BlobPart], { type: 'image/png' }));
    const k = Math.min(1, VORSCHAU_SEITE / Math.max(bild.width, bild.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bild.width * k));
    c.height = Math.max(1, Math.round(bild.height * k));
    c.getContext('2d')?.drawImage(bild, 0, 0, c.width, c.height);
    bild.close();
    this.fertig.set(ordner, { stand, url: c.toDataURL('image/png') });
  }
}

export const bildvorschauen = new Bildvorschauen();
