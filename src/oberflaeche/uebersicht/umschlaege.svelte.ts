/**
 * Gestaltung der Mappen des offenen Bereichs: liest `umschlag.json` je Mappe, schreibt Änderungen zurück und
 * legt neue Mappen an. Der Bestand selbst kommt aus dem Seitenbaum (`uebersicht/bestand.ts`).
 */
import { SvelteMap } from 'svelte/reactivity';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import type { Fassung } from '../../ablage/schnittstelle';
import { verbinden } from '../../kern/pfade';
import { UMSCHLAG_DATEI, UMSCHLAG_VORGABE, umschlagLesen, umschlagSchreiben, type Umschlag } from '../../uebersicht/umschlag';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';

class Umschlaege {
  /** Ordner der Mappe -> Gestaltung; fehlt ein Eintrag, gilt die Vorgabe. */
  private readonly gelesen = new SvelteMap<string, Umschlag>();
  /** Was zuletzt gelesen wurde: Stand der Datei (null: es gibt keine), Text und Fassung fürs Schreiben ohne Verlust. */
  private readonly stand = new Map<string, { geaendert: number | null; text?: string; fassung?: Fassung }>();
  private bereichId = '';

  von(mappe: string): Umschlag {
    return this.gelesen.get(mappe) ?? UMSCHLAG_VORGABE;
  }

  /**
   * Gestaltung dieser Mappen lesen. `umschlag.json` steht nicht im Seitenbaum (keine Seite); gelesen wird darum jede Mappe
   * einmal und wieder, wenn sich ihr Ordner geändert hat.
   */
  async laden(mappen: readonly string[]): Promise<void> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return;
    if (bereich.id !== this.bereichId) {
      this.bereichId = bereich.id;
      this.gelesen.clear();
      this.stand.clear();
    }
    await Promise.all(mappen.map(async (m) => {
      const geaendert = arbeitsbereich.geaendert(m) ?? null;
      if (this.stand.has(m) && this.stand.get(m)?.geaendert === geaendert) return;
      const marke = { geaendert };
      this.stand.set(m, marke);
      const r = await bereich.leseText(verbinden(m, UMSCHLAG_DATEI));
      // Inzwischen geschrieben oder neu gelesen: Dieses Ergebnis ist überholt.
      if (this.stand.get(m) !== marke) return;
      if (!r.ok) {
        // Keine Gestaltung (oder nicht lesbar): Die Mappe trägt die Vorgabe.
        this.gelesen.delete(m);
        return;
      }
      this.stand.set(m, { geaendert, text: r.wert.text, fassung: r.wert.fassung });
      this.gelesen.set(m, umschlagLesen(r.wert.text));
    }));
  }

  /** Gestaltung einer Mappe schreiben; true, wenn sie steht. */
  async setzen(mappe: string, u: Umschlag): Promise<boolean> {
    const bereich = arbeitsbereich.zustand.bereich;
    if (!bereich) return false;
    const datei = verbinden(mappe, UMSCHLAG_DATEI);
    const text = umschlagSchreiben(u);
    const vorher = this.stand.get(mappe);
    const r = await bereich.schreibeText(datei, text, vorher?.fassung ? { erwartet: vorher.fassung, basisText: vorher.text } : { neu: true });
    if (!r.ok) {
      melden(fehlerText(r.fehler, 'speichern'), 'fehler');
      return false;
    }
    this.stand.set(mappe, { geaendert: arbeitsbereich.geaendert(mappe) ?? null, text, fassung: r.wert });
    this.gelesen.set(mappe, u);
    return true;
  }

  /** Neue Mappe (Ordner oben im Bereich) mit dieser Gestaltung; liefert ihren Ordner. */
  async anlegen(name: string, u: Umschlag): Promise<string | null> {
    const erg = await arbeitsbereich.ordnerAnlegen(null, name, 'ordner');
    if (!erg.ok) {
      melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
      return null;
    }
    if (!(await this.setzen(erg.wert, u))) return erg.wert;
    await arbeitsbereich.neuLaden();
    return erg.wert;
  }
}

export const umschlaege = new Umschlaege();
