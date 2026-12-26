/** Suche in den Ordnern der Tonnotizen: Der Dienst findet Titel und Gesprochenes, hier zählt es je Ordner. */
import type { TonOrdner } from '../../tonnotizen/modell';
import { tondienst } from './dienst';

/** So viele Notizen holt ein Abruf (Grenze des Dienstes). */
const SCHUB = 200;

export class OrdnerSuche {
  ordner = $state.raw<TonOrdner[]>([]);
  alle = $state(0);
  /** Treffer je Ordner, null ohne Suche. */
  treffer = $state.raw<ReadonlyMap<string, number> | null>(null);
  geladen = $state(false);
  fehler = $state('');
  private lauf: AbortController | null = null;

  async laden(suche: string): Promise<void> {
    this.lauf?.abort();
    const lauf = (this.lauf = new AbortController());
    try {
      const zahlen = new Map<string, number>();
      let ab = 0;
      for (;;) {
        const l = await tondienst.liste({ suche, ab, anzahl: suche ? SCHUB : 1 }, lauf.signal);
        if (lauf.signal.aborted) return;
        for (const n of l.eintraege) zahlen.set(n.ordner, (zahlen.get(n.ordner) ?? 0) + 1);
        ab += l.eintraege.length;
        if (suche && l.eintraege.length && ab < l.gesamt) continue;
        this.ordner = l.ordner;
        this.alle = l.alle;
        break;
      }
      this.treffer = suche ? zahlen : null;
      this.geladen = true;
      this.fehler = '';
    } catch (fehler) {
      if (!lauf.signal.aborted) this.fehler = fehler instanceof Error ? fehler.message : String(fehler);
    }
  }

  abbauen(): void {
    this.lauf?.abort();
  }
}
