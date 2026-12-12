/**
 * Papierkorb mit Rückgängig (Stufe 3): Kein Speicher gibt etwas aus seinem Papierkorb zurück (Papierkorb des
 * Systems, der Cloud, `.klartext/papierkorb/`). Darum wird ein weggewischtes Blatt sofort ausgeblendet und erst
 * in den Papierkorb gelegt, wenn die Meldung mit "Rückgängig" verschwindet, der Bereich schließt oder die Seite
 * verlassen wird. Rückgängig nimmt den Auftrag zurück, bevor etwas geschehen ist. Geht dabei etwas schief (oder schließt
 * das Fenster vorher), bleibt die Datei, wo sie war: Nichts geht verloren, nichts wird ohne Auftrag gelöscht.
 */
import { SvelteSet } from 'svelte/reactivity';

export class Aufschub {
  /** Kennungen, die gerade ausgeblendet sind (Knoten im Seitenbaum). */
  readonly ausgeblendet = new SvelteSet<string>();
  private readonly auftraege = new Map<string, () => Promise<void>>();

  /**
   * Blendet `id` aus und merkt den Auftrag vor. Wartet oder läuft für `id` schon einer (zweimal schnell gewischt), bleibt
   * es bei ihm: Der zweite entfällt (Ergebnis false), und der erste läuft nicht vorzeitig, seine Frist bleibt.
   */
  vormerken(id: string, ausfuehren: () => Promise<void>): boolean {
    if (this.auftraege.has(id) || this.ausgeblendet.has(id)) return false;
    this.auftraege.set(id, ausfuehren);
    this.ausgeblendet.add(id);
    return true;
  }

  /** Rückgängig: Der Auftrag entfällt, `id` ist wieder zu sehen. Liefert, ob noch etwas zurückzunehmen war. */
  zuruecknehmen(id: string): boolean {
    const da = this.auftraege.delete(id);
    this.ausgeblendet.delete(id);
    return da;
  }

  vorgemerkt(id: string): boolean {
    return this.auftraege.has(id);
  }

  /** Führt den Auftrag aus (einmal); danach ist `id` nicht mehr ausgeblendet (der Seitenbaum kennt es nicht mehr). */
  async ausfuehren(id: string): Promise<void> {
    const auftrag = this.auftraege.get(id);
    if (!auftrag) return;
    this.auftraege.delete(id);
    try {
      await auftrag();
    } finally {
      this.ausgeblendet.delete(id);
    }
  }

  /** Alle vorgemerkten Aufträge jetzt (Bereich schließt, Seite wird verlassen). */
  async alleAusfuehren(): Promise<void> {
    for (const id of [...this.auftraege.keys()]) await this.ausfuehren(id);
  }
}

/** Der eine Aufschub der App: Übersicht und Schreibseite legen hier vor, Schließen des Bereichs führt alles aus. */
export const papierkorbAufschub = new Aufschub();
