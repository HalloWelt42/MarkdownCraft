/**
 * Vorschauen der Blätter für die Kacheln (Stufe 3): Jedes Blatt wird über die Ablage gelesen (jeder Speicher)
 * und als Bild in den Farben des Schemas gezeichnet (`handschrift/vorschau.ts`). Gemerkt je Datei und Stand
 * (Änderungszeit), damit die Übersicht beim Zurückkehren sofort steht; ein neuer Stand liest neu. Gelesen wird in
 * kleinen Gruppen, damit viele Blätter die Ablage nicht fluten. Das Deckblatt eines Hefts (erste Seite mit Rücken) ist
 * eine eigene Art der Vorschau derselben Datei.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { RelPfad } from '../../ablage/schnittstelle';
import { blattLesen } from '../../handschrift/format/svg';
import { vorschauSvg } from '../../handschrift/vorschau';
import type { PapierArt } from '../../handschrift/vorgaben';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';

export interface BlattVorschau {
  /** Datei und Stand, aus dem die Vorschau entstand. */
  schluessel: string;
  /** null: die Datei ließ sich nicht als Handschrift lesen. */
  svg: string | null;
  laenger: boolean;
  papier: PapierArt | null;
  /** Feste Seite eines Hefts (ganz gezeigt, Stufe 4). */
  fest: boolean;
}

/** Deckblatt eines Hefts (mit Rücken) oder schlichtes Blatt. */
export type VorschauArt = 'blatt' | 'deckblatt';

const GLEICHZEITIG = 4;
let kennungen = 0;

class Vorschauen {
  private readonly fertig = new SvelteMap<string, BlattVorschau>();
  private readonly laufend = new Map<string, Promise<void>>();
  private readonly warteschlange: { datei: RelPfad; art: VorschauArt; schluessel: string; bereich: string; fertig: () => void }[] = [];
  private aktiv = 0;
  private bereichId = '';

  private schluessel(datei: RelPfad, art: VorschauArt): string {
    return `${this.bereichId}|${datei}|${art}|${arbeitsbereich.geaendert(datei) ?? ''}`;
  }

  /** Vorschau der Datei im aktuellen Stand; fehlt sie oder ist sie alt, wird sie gelesen (die alte bleibt so lange). */
  von(datei: RelPfad, art: VorschauArt = 'blatt'): BlattVorschau | undefined {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return undefined;
    void this.anstossen(datei, art);
    const da = this.fertig.get(`${datei}|${art}`);
    return da?.schluessel.startsWith(`${bereich.id}|`) ? da : undefined;
  }

  /** Vorschau jetzt (gelesen, wenn nötig), etwa für eine Bestätigung. */
  async laden(datei: RelPfad, art: VorschauArt = 'blatt'): Promise<BlattVorschau | undefined> {
    await this.anstossen(datei, art);
    return this.von(datei, art);
  }

  private anstossen(datei: RelPfad, art: VorschauArt): Promise<void> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return Promise.resolve();
    // Anderer Bereich: Was noch wartet, gehört zum alten (alte Vorschauen passen am Schlüssel nicht mehr).
    if (bereich.id !== this.bereichId) {
      this.bereichId = bereich.id;
      for (const alt of this.warteschlange.splice(0)) {
        this.laufend.delete(alt.schluessel);
        alt.fertig();
      }
    }
    const schluessel = this.schluessel(datei, art);
    if (this.fertig.get(`${datei}|${art}`)?.schluessel === schluessel) return Promise.resolve();
    const laeuft = this.laufend.get(schluessel);
    if (laeuft) return laeuft;
    const fertig = new Promise<void>((ok) => {
      this.warteschlange.push({ datei, art, schluessel, bereich: bereich.id, fertig: ok });
    });
    this.laufend.set(schluessel, fertig);
    queueMicrotask(() => this.weiter());
    return fertig;
  }

  private weiter(): void {
    while (this.aktiv < GLEICHZEITIG && this.warteschlange.length) {
      const auftrag = this.warteschlange.shift();
      if (!auftrag) break;
      this.aktiv++;
      void this.lesen(auftrag).finally(() => {
        this.aktiv--;
        this.laufend.delete(auftrag.schluessel);
        auftrag.fertig();
        this.weiter();
      });
    }
  }

  private async lesen({ datei, art, schluessel, bereich: id }: { datei: RelPfad; art: VorschauArt; schluessel: string; bereich: string }): Promise<void> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich || bereich.id !== id) return;
    const r = await bereich.leseText(datei);
    if (arbeitsbereich.zustand.bereich?.id !== id) return;
    if (!r.ok) return;
    const blatt = blattLesen(r.wert.text);
    if (!blatt.ok) {
      this.fertig.set(`${datei}|${art}`, { schluessel, svg: null, laenger: false, papier: null, fest: false });
      return;
    }
    const v = vorschauSvg(blatt.blatt, `kt-vorschau-${++kennungen}`, { ruecken: art === 'deckblatt' });
    this.fertig.set(`${datei}|${art}`, { schluessel, svg: v.svg, laenger: v.laenger, papier: blatt.blatt.papier.art, fest: v.fest });
  }
}

export const vorschauen = new Vorschauen();
