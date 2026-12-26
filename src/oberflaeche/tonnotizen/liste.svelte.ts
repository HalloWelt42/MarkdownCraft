/** Eine Liste von Tonnotizen, die beim Rollen wächst. Beim Neuladen bleiben die alten Zeilen stehen. */
import { untrack } from 'svelte';
import type { TonOrdner, Tonnotiz } from '../../tonnotizen/modell';
import { SCHUB, tondienst } from './dienst';
import { tonnotizen } from './notizen.svelte';

/** So viele holt ein Abruf höchstens (Grenze des Dienstes). */
const HOECHSTENS = 200;

export class NotizListe {
  eintraege = $state.raw<Tonnotiz[]>([]);
  ordner = $state.raw<TonOrdner[]>([]);
  gesamt = $state(0);
  alle = $state(0);
  /** Einmal geladen; bis dahin ist "leer" keine Aussage. */
  geladen = $state(false);
  fehler = $state('');
  private lauf: AbortController | null = null;
  private wahl: { ordner?: string; suche?: string } = {};

  /** Lädt ab oben, so viele, wie schon da sind. Aus einem Effekt gerufen, hängt der nicht an der eigenen Liste. */
  async laden(wahl: { ordner?: string; suche?: string }, hoechstens = SCHUB): Promise<void> {
    const gleich = wahl.ordner === this.wahl.ordner && wahl.suche === this.wahl.suche;
    this.wahl = wahl;
    const da = untrack(() => this.eintraege.length);
    await this.holen(0, gleich ? Math.min(HOECHSTENS, Math.max(hoechstens, da)) : hoechstens);
  }

  async mehr(): Promise<void> {
    if (this.lauf || this.eintraege.length >= this.gesamt) return;
    await this.holen(this.eintraege.length, SCHUB);
  }

  private async holen(ab: number, anzahl: number): Promise<void> {
    this.lauf?.abort();
    const lauf = (this.lauf = new AbortController());
    try {
      const l = await tondienst.liste({ ...this.wahl, ab, anzahl }, lauf.signal);
      if (lauf.signal.aborted) return;
      const davor = ab ? this.eintraege : [];
      const bekannt = new Set(davor.map((n) => n.id));
      // Kam inzwischen eine Notiz dazu, rutscht eine schon gezeigte in den nächsten Schub.
      this.eintraege = [...davor, ...l.eintraege.filter((n) => !bekannt.has(n.id))];
      this.ordner = l.ordner;
      this.gesamt = l.gesamt;
      this.alle = l.alle;
      this.geladen = true;
      this.fehler = '';
      if (this.eintraege.some((n) => n.arbeit)) tonnotizen.nachsehen();
    } catch (fehler) {
      if (!lauf.signal.aborted) this.fehler = fehler instanceof Error ? fehler.message : String(fehler);
    } finally {
      if (this.lauf === lauf) this.lauf = null;
    }
  }

  abbauen(): void {
    this.lauf?.abort();
  }
}
