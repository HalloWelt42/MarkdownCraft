/**
 * Scanmappen der Oberfläche: `mappe.json` und die Bilder im Ordner, über die Ablage gelesen (jeder
 * Speicher), dazu kleine Vorschaubilder. Die Bilder einer Mappe stehen nicht im Seitenbaum; die Ansicht lädt die Mappe
 * beim Öffnen, nach jeder eigenen Änderung und wenn sich der Baum des Bereichs ändert (anderes Gerät, von außen).
 *
 * Eine fehlende oder unlesbare `mappe.json` zählt als Mappe ohne Angaben: Bilder nach ihren Namen sortiert. Geschrieben
 * wird hier nie; das tun die Handlungen in `mappe.ts`.
 */
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { Eintrag, Fassung, RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { MAPPE_DATEI, natuerlich, verbinden } from '../../kern/pfade';
import { istScanBild, mappeLesen, seitenOrdnen, type Herkunft, type MappeAngaben } from '../../scan/mappe';

export interface ScanSeite {
  name: string;
  datei: RelPfad;
  /** Nummer ab 1: die Stelle in der Mappe. */
  nummer: number;
  herkunft?: Herkunft;
  fassung?: Fassung;
}

interface Stand {
  bereich: string;
  /** null: keine oder keine lesbare `mappe.json`. */
  angaben: MappeAngaben | null;
  /** `mappe.json` war da, aber unlesbar: dann ändert MarkdownCraft sie nicht. */
  unlesbar: boolean;
  bilder: Eintrag[];
}

export function mappeDatei(ordner: RelPfad): RelPfad {
  return verbinden(ordner, MAPPE_DATEI);
}

class Mappen {
  private readonly staende = new SvelteMap<RelPfad, Stand>();
  /** Seiten, die gerade auf den Papierkorb warten (Rückgängig noch möglich): unsichtbar, aber noch da. */
  readonly wartend = new SvelteSet<RelPfad>();

  /** Stand der Mappe im offenen Bereich, reaktiv; undefined, solange nicht geladen. */
  stand(ordner: RelPfad): Stand | undefined {
    const s = this.staende.get(ordner);
    return s && s.bereich === arbeitsbereich.zustand.bereich?.id ? s : undefined;
  }

  /** Liest `mappe.json` und die Bilder im Ordner neu. */
  async laden(ordner: RelPfad): Promise<Stand | undefined> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return undefined;
    const [liste, text] = await Promise.all([bereich.auflisten(ordner), bereich.leseText(mappeDatei(ordner))]);
    if (arbeitsbereich.zustand.bereich !== bereich) return undefined;
    const bilder = liste.ok ? liste.wert.filter((e) => e.art === 'datei' && istScanBild(e.name)) : [];
    bilder.sort((a, b) => natuerlich.compare(a.name, b.name));
    const gelesen = text.ok ? mappeLesen(text.wert.text) : null;
    const stand: Stand = {
      bereich: bereich.id,
      angaben: gelesen?.ok ? gelesen.mappe : null,
      unlesbar: text.ok && !gelesen?.ok,
      bilder,
    };
    this.staende.set(ordner, stand);
    return stand;
  }

  /** Eigene Änderung an `mappe.json`: gilt sofort, die Bilder lädt `laden` danach. */
  setzen(ordner: RelPfad, angaben: MappeAngaben): void {
    const s = this.staende.get(ordner);
    if (s) this.staende.set(ordner, { ...s, angaben, unlesbar: false });
  }

  /** Wirksame Reihenfolge der Dateinamen (genannte zuerst, dann die übrigen Bilder). */
  ordnung(ordner: RelPfad, angaben: MappeAngaben | null = this.stand(ordner)?.angaben ?? null): string[] {
    const s = this.stand(ordner);
    return seitenOrdnen(angaben, (s?.bilder ?? []).map((b) => b.name));
  }

  /** Seiten der Mappe in ihrer Reihenfolge, ohne die, die auf den Papierkorb warten (reaktiv). */
  seiten(ordner: RelPfad): ScanSeite[] {
    const s = this.stand(ordner);
    if (!s) return [];
    const nachName = new Map(s.bilder.map((b) => [b.name, b]));
    return this.ordnung(ordner)
      .map((name) => ({ name, datei: verbinden(ordner, name) }))
      .filter((x) => !this.wartend.has(x.datei))
      .map((x, i) => {
        const herkunft = s.angaben?.herkunft[x.name];
        const fassung = nachName.get(x.name)?.fassung;
        return { ...x, nummer: i + 1, ...(herkunft ? { herkunft } : {}), ...(fassung ? { fassung } : {}) };
      });
  }
}

export const mappen = new Mappen();
