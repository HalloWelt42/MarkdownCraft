/**
 * Angaben der Hefte (Stufe 4): `heft.json` je Heft über die Ablage gelesen (jeder Speicher) und je Stand
 * gemerkt, damit Übersicht, Schreibseite und Pfad im Kopf die Reihenfolge der Seiten sofort kennen. Ein neuer Stand der
 * Datei (anderes Gerät, von außen) liest neu; eigene Änderungen setzen den neuen Stand gleich (`setzen`).
 *
 * Eine fehlende oder unlesbare `heft.json` zählt als Heft ohne Angaben: Seiten in der Reihenfolge des Seitenbaums,
 * Format und Papier nach den Vorgaben. Geschrieben wird hier nie; das tun die Handlungen in `heft.ts`.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { Fassung, RelPfad } from '../../ablage/schnittstelle';
import { heftLesen, type HeftAngaben } from '../../handschrift/heft';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { heftImOrdner, heftSeitenOrdnen, heftVonSeite, type BlattEintrag, type HeftEintrag } from '../../kern/handschrift';
import { dateiName, HEFT_DATEI, verbinden } from '../../kern/pfade';
import type { Knoten } from '../../kern/vertrag';

interface Gelesen {
  schluessel: string;
  /** null: keine oder keine lesbare `heft.json`. */
  angaben: HeftAngaben | null;
}

/** Ohne Stand aus der Auflistung zählt jeder neue Baum als neuer Stand (dann wird die kleine Datei neu gelesen). */
const baumStaende = new WeakMap<readonly Knoten[], number>();
let baumZaehler = 0;

function baumStand(): number {
  const baum = arbeitsbereich.zustand.baum;
  let n = baumStaende.get(baum);
  if (n === undefined) {
    n = ++baumZaehler;
    baumStaende.set(baum, n);
  }
  return n;
}

export function heftDatei(ordner: RelPfad): RelPfad {
  return verbinden(ordner, HEFT_DATEI);
}

function standText(f: Fassung | undefined): string {
  return f ? `${f.geaendert}:${f.groesse}` : `baum:${baumStand()}`;
}

class Hefte {
  private readonly gelesen = new SvelteMap<RelPfad, Gelesen>();
  private readonly laufend = new Map<string, Promise<HeftAngaben | null>>();

  private schluessel(ordner: RelPfad): string {
    const bereich = arbeitsbereich.zustand.bereich?.id ?? '';
    return `${bereich}|${ordner}|${standText(arbeitsbereich.fassungVon(heftDatei(ordner)))}`;
  }

  /** Angaben im aktuellen Stand, reaktiv; fehlen sie oder sind sie alt, wird gelesen (die alten gelten so lange). */
  von(ordner: RelPfad): HeftAngaben | null | undefined {
    const schluessel = this.schluessel(ordner);
    const da = this.gelesen.get(ordner);
    if (da?.schluessel !== schluessel) queueMicrotask(() => void this.lesen(ordner, schluessel));
    const bereich = arbeitsbereich.zustand.bereich?.id ?? '';
    return da && da.schluessel.startsWith(`${bereich}|`) ? da.angaben : undefined;
  }

  /** Angaben jetzt (gelesen, wenn nötig), etwa vor dem Öffnen einer Seite. */
  async laden(ordner: RelPfad): Promise<HeftAngaben | null> {
    const schluessel = this.schluessel(ordner);
    const da = this.gelesen.get(ordner);
    if (da?.schluessel === schluessel) return da.angaben;
    return this.lesen(ordner, schluessel);
  }

  /** Eigene Änderung: gilt sofort, bis die nächste Auflistung den neuen Stand der Datei bringt. */
  setzen(ordner: RelPfad, angaben: HeftAngaben, fassung: Fassung): void {
    const bereich = arbeitsbereich.zustand.bereich?.id ?? '';
    this.gelesen.set(ordner, { schluessel: `${bereich}|${ordner}|${standText(fassung)}`, angaben });
  }

  private lesen(ordner: RelPfad, schluessel: string): Promise<HeftAngaben | null> {
    const laeuft = this.laufend.get(schluessel);
    if (laeuft) return laeuft;
    const arbeit = (async () => {
      const bereich = arbeitsbereich.zustand.bereich;
      if (!bereich) return null;
      const r = await bereich.leseText(heftDatei(ordner));
      const h = r.ok ? heftLesen(r.wert.text) : null;
      const angaben = h?.ok ? h.heft : null;
      if (arbeitsbereich.zustand.bereich === bereich) this.gelesen.set(ordner, { schluessel, angaben });
      return angaben;
    })();
    this.laufend.set(schluessel, arbeit);
    void arbeit.finally(() => this.laufend.delete(schluessel));
    return arbeit;
  }

  /** Dateinamen der Seiten in der Reihenfolge der Angaben `angaben` (für Änderungen an `heft.json`). */
  seitenNamen(heft: HeftEintrag, angaben: HeftAngaben | null): string[] {
    return heftSeitenOrdnen(heft, angaben).map((b) => dateiName(b.datei));
  }

  /** Seiten eines Hefts in seiner Reihenfolge (reaktiv). */
  seiten(heft: HeftEintrag): BlattEintrag[] {
    return heftSeitenOrdnen(heft, this.von(heft.ordner) ?? null);
  }

  /** Heft, Seiten und Stelle der Datei, wenn sie eine Seite eines Hefts ist (reaktiv). */
  umgebung(datei: RelPfad): { heft: HeftEintrag; seiten: BlattEintrag[]; index: number } | undefined {
    const heft = heftVonSeite(arbeitsbereich.zustand.baum, datei);
    if (!heft) return undefined;
    const seiten = this.seiten(heft);
    const index = seiten.findIndex((b) => b.datei === datei);
    return index < 0 ? undefined : { heft, seiten, index };
  }

  /** Datei der Seite `nummer` (ab 1) eines Hefts; über die Seitenzahl hinaus die letzte. */
  async seitenDatei(ordner: RelPfad, nummer: number | undefined): Promise<RelPfad | undefined> {
    const heft = heftImOrdner(arbeitsbereich.zustand.baum, ordner);
    if (!heft) return undefined;
    const seiten = heftSeitenOrdnen(heft, await this.laden(ordner));
    if (!seiten.length) return undefined;
    return seiten[Math.min(seiten.length, Math.max(1, nummer ?? 1)) - 1].datei;
  }
}

export const hefte = new Hefte();
