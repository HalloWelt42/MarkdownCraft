/**
 * Abschreiben: Eine Handschrift liegt als Vorlage neben oder über der Textseite, beide rollen für sich. Ein
 * Lineal markiert die Zeile der Vorlage, die gerade abgeschrieben wird; Eingabe im Text rückt es weiter (Mitlaufen),
 * Alt mit Pfeil oder die Tasten am Fuß bewegen nur das Lineal. Untereinander gibt es die Mitschrift: Die Zeile mit der
 * Schreibmarke bleibt oben an der Kante unter der Vorlage, der übrige Text rollt darunter weg (wie in der Schule, das
 * Heft unter dem Tafelbild).
 *
 * Hier steht die einzige Wahrheit, wann die Teilung wirkt und wie: Die Vorlage gilt für die Sitzung, Teilung,
 * Mitschrift, Lineal, Maßstab und Anteil merken die Einstellungen (`einstellungen.abschreiben`). Am Telefon gibt es
 * keine Teilung; nebeneinander nur am Rechner mit genug Breite, am Tablet steht die Vorlage immer oben.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import type { Zeile } from '../../handschrift/zeilen';
import { zeileBegrenzt } from '../../handschrift/zeilen';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { einstellungen, type Teilung } from '../../kern/einstellungen.svelte';
import { geraetArt } from '../../kern/geraet';
import { bereichEintraege, type BereichEintrag, type BlattEintrag } from '../../kern/handschrift';
import { sichtbarerStapel, sichtbaresHeft } from '../handschrift/dienst';
import { hefte } from '../handschrift/hefte.svelte';
import { anzeige } from './anzeige.svelte';
import { textSeiteZuSehen } from './schreibansicht';
import { sitzung } from './sitzung.svelte';

/** Ab dieser Breite des Fensters (Bildschirmpunkte) stehen Vorlage und Text am Rechner nebeneinander. */
export const NEBEN_AB_PX = 960;

/** Gewählte Vorlage: ein Blatt, ein Stapel oder ein Heft des Bereichs Handschrift. */
export interface Vorlage {
  art: BereichEintrag['art'];
  /** Kennung im Seitenbaum (Datei des Blatts, Ordner von Stapel und Heft). */
  id: string;
  titel: string;
}

class Abschrift {
  vorlage = $state.raw<Vorlage | null>(null);
  /** Offenes Blatt der Vorlage (bei Stapel und Heft eines ihrer Blätter). */
  datei = $state<RelPfad | null>(null);
  /** Stelle des Lineals in den Zeilen des offenen Blatts. */
  zeile = $state(0);
  /** Zeilen des offenen Blatts, sobald es gelesen ist (die Ansicht meldet sie). */
  zeilen = $state.raw<Zeile[]>([]);
  /** Nach dem Wechsel auf das vorige Blatt steht das Lineal auf dessen letzter Zeile. */
  amEnde = false;
  /** Wahl der Vorlage offen. */
  wahlOffen = $state(false);
  /** Woran die Wahl der Vorlage hängt (Taste im Kopf oder Name der Vorlage). */
  anker = $state.raw<HTMLElement | null>(null);
}

export const abschrift = new Abschrift();

/** Einträge des Bereichs Handschrift, die als Vorlage taugen (Blätter, Stapel und Hefte mit mindestens einem Blatt). */
export function vorlagen(): BereichEintrag[] {
  return bereichEintraege(arbeitsbereich.zustand.baum).filter((e) => e.art === 'blatt' || blaetterVon(e).length > 0);
}

function blaetterVon(e: BereichEintrag): BlattEintrag[] {
  if (e.art === 'blatt') return [e];
  if (e.art === 'stapel') return sichtbarerStapel(e.ordner)?.blaetter ?? [];
  const heft = sichtbaresHeft(e.ordner);
  return heft ? hefte.seiten(heft) : [];
}

/** Blätter der gewählten Vorlage in ihrer Reihenfolge (reaktiv); leer, wenn es sie nicht mehr gibt. */
export function vorlageBlaetter(): BlattEintrag[] {
  const v = abschrift.vorlage;
  if (!v) return [];
  const e = bereichEintraege(arbeitsbereich.zustand.baum).find((x) => x.id === v.id);
  return e ? blaetterVon(e) : [];
}

/** Gibt es hier eine Teilung zum Abschreiben (Textseite zu sehen, kein Telefon)? */
export function abschreibenMoeglich(): boolean {
  return textSeiteZuSehen() && geraetArt() !== 'telefon';
}

/** Ist der Bildschirm gerade geteilt? */
export function abschreibenAktiv(): boolean {
  return abschreibenMoeglich() && !!abschrift.vorlage && !!abschrift.datei;
}

/** Können Vorlage und Text nebeneinander stehen (Rechner, breites Fenster)? */
export function nebenMoeglich(): boolean {
  return geraetArt() === 'rechner' && anzeige.breite >= NEBEN_AB_PX;
}

/** Teilung, die gerade gilt: die gewählte, wo nebeneinander nicht geht untereinander. */
export function teilungWirksam(): Teilung {
  return einstellungen.abschreiben.teilung === 'neben' && nebenMoeglich() ? 'neben' : 'unter';
}

/** Bleibt die Zeile mit der Schreibmarke oben an der Kante (Mitschrift)? Nur untereinander und beim Schreiben. */
export function mitschriftWirkt(): boolean {
  return abschreibenAktiv() && teilungWirksam() === 'unter' && einstellungen.abschreiben.mitschrift && sitzung.ansicht !== 'lesen';
}

/** Teilung wählen; ohne Vorlage öffnet die Wahl der Vorlage. */
export function teilen(teilung: Teilung): void {
  einstellungen.abschreiben.teilung = teilung;
  if (!abschreibenAktiv()) abschrift.wahlOffen = true;
}

/** Zurück zur einzelnen Seite; die Vorlage bleibt für das nächste Teilen gemerkt. */
export function teilungBeenden(): void {
  abschrift.datei = null;
  abschrift.wahlOffen = false;
}

/** Abschreiben an oder aus (Befehl): an mit der zuletzt gewählten Vorlage, sonst mit der Wahl. */
export function abschreibenUmschalten(): void {
  if (abschreibenAktiv()) {
    teilungBeenden();
    return;
  }
  const erstes = vorlageBlaetter()[0];
  if (abschrift.vorlage && erstes) abschrift.datei = erstes.datei;
  else abschrift.wahlOffen = true;
}

/** Vorlage wählen: Sie öffnet mit ihrem ersten Blatt, das Lineal oben. */
export function vorlageWaehlen(e: BereichEintrag): void {
  abschrift.vorlage = { art: e.art, id: e.id, titel: e.titel };
  abschrift.wahlOffen = false;
  blattOeffnen(blaetterVon(e)[0]?.datei ?? null, false);
}

function blattOeffnen(datei: RelPfad | null, amEnde: boolean): void {
  abschrift.zeilen = [];
  abschrift.zeile = 0;
  abschrift.amEnde = amEnde;
  abschrift.datei = datei;
}

/** Die Ansicht hat das Blatt gelesen: seine Zeilen; das Lineal bleibt in ihnen (nach "zurück" auf der letzten). */
export function zeilenGelesen(zeilen: Zeile[]): void {
  abschrift.zeilen = zeilen;
  abschrift.zeile = abschrift.amEnde ? Math.max(0, zeilen.length - 1) : zeileBegrenzt(zeilen, abschrift.zeile);
  abschrift.amEnde = false;
}

/** Stelle des offenen Blatts in der Vorlage. */
export function blattStelle(): { index: number; anzahl: number } {
  const blaetter = vorlageBlaetter();
  return { index: Math.max(0, blaetter.findIndex((b) => b.datei === abschrift.datei)), anzahl: blaetter.length };
}

/** Ein Blatt der Vorlage weiter oder zurück; false, wenn es dort keins gibt. */
export function blattWechseln(richtung: 1 | -1, amEnde = false): boolean {
  const blaetter = vorlageBlaetter();
  const { index } = blattStelle();
  const ziel = blaetter[index + richtung];
  if (!ziel) return false;
  blattOeffnen(ziel.datei, amEnde);
  return true;
}

/**
 * Lineal um `schritt` Zeilen bewegen. Über die letzte Zeile hinaus geht es auf das nächste Blatt eines Stapels oder
 * Hefts, vor die erste zurück auf das vorige (dort auf seine letzte Zeile).
 */
export function linealUm(schritt: 1 | -1): void {
  if (!abschreibenAktiv()) return;
  const ziel = abschrift.zeile + schritt;
  if (ziel >= abschrift.zeilen.length && abschrift.zeilen.length) {
    blattWechseln(1);
    return;
  }
  if (ziel < 0) {
    blattWechseln(-1, true);
    return;
  }
  abschrift.zeile = ziel;
}

/** Lineal auf eine Zeile setzen (Tipp in die Vorlage). */
export function linealAuf(i: number): void {
  abschrift.zeile = zeileBegrenzt(abschrift.zeilen, i);
}
