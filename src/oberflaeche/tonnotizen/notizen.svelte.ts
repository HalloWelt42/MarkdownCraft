/**
 * Tonnotizen in der Hülle: aufnehmen, senden, nachreichen, umbenennen, ordnen, löschen. Die Vertonung hält
 * Ton und Text; MarkdownCraft behält nur, was noch nicht angekommen ist (`geraet.ts`). Ansichten lesen `stand` und holen neu,
 * wenn er sich ändert.
 */
import { AnbindungsFehler, anbindungen } from '../../kern/anbindungen.svelte';
import { TEXTE_TON as T } from '../../texte/tonnotizen';
import type { Tonnotiz } from '../../tonnotizen/modell';
import { melden } from '../zustand/meldungen.svelte';
import { tondienst } from './dienst';
import { geraet, sperre, type GeraeteAufnahme } from './geraet';
import { rekorder } from './rekorder.svelte';

/** So oft sieht MarkdownCraft nach, solange ein Text entsteht. */
const NACHSEHEN_MS = 4000;

const satz = (fehler: unknown) => (fehler instanceof Error ? fehler.message : String(fehler));

class Tonnotizen {
  /** Steigt mit jeder Änderung; Ansichten holen dann neu. */
  stand = $state(0);
  /** Suche der Ansicht; das Ordnerfenster gibt sie mit. */
  suche = $state('');
  /** Aufnahmen, die nur auf diesem Gerät liegen. */
  wartend = $state.raw<GeraeteAufnahme[]>([]);
  /** Kennung der Aufnahme, die gerade gesendet wird. */
  sendet = $state<string | null>(null);
  /** Die Aufnahme ist beendet und wird gesichert oder gesendet. */
  speichert = $state(false);

  private uhr: ReturnType<typeof setTimeout> | undefined;
  private fertigMelden: ((notiz: Tonnotiz | null) => void) | null = null;
  /** Die laufende Aufnahme soll in eine Seite. */
  private fuerSeite = false;
  private readonly hoerer = new Set<() => void>();

  bereit(): boolean {
    return anbindungen.kannTonnotizen();
  }

  /** Außerhalb von Svelte (Block im Editor) auf Änderungen hören. */
  beiAenderung(rueckruf: () => void): () => void {
    this.hoerer.add(rueckruf);
    return () => this.hoerer.delete(rueckruf);
  }

  geaendert(): void {
    this.stand++;
    this.hoerer.forEach((f) => f());
  }

  /** Eine gezeigte Notiz ist noch in Arbeit: bald wieder nachsehen, einmal für alle Ansichten. */
  nachsehen(): void {
    if (this.uhr) return;
    this.uhr = setTimeout(() => {
      this.uhr = undefined;
      if (document.hidden) this.nachsehen();
      else this.geaendert();
    }, NACHSEHEN_MS);
  }

  async wartendeLesen(): Promise<void> {
    const laufend = rekorder.aktuell?.id;
    this.wartend = (await geraet.alle()).filter((a) => a.id !== laufend);
  }

  // ---------- Aufnehmen ----------

  /** Beginnt eine Aufnahme; das Ergebnis ist die Notiz in der Vertonung, oder null, wenn sie noch nicht dort ist. */
  aufnehmen(ordner = '', an: GeraeteAufnahme['an'] = null, fuerSeite = false): Promise<Tonnotiz | null> {
    return new Promise((fertig) => {
      rekorder.starten({ ordner, an }, (grund) => {
        if (grund) melden(grund, 'fehler');
        void this.fertig();
      }).then(
        () => {
          this.fertigMelden = fertig;
          this.fuerSeite = fuerSeite;
        },
        (fehler: unknown) => {
          melden(satz(fehler), 'fehler');
          fertig(null);
        },
      );
    });
  }

  /** Beendet die laufende Aufnahme und sendet sie. */
  async fertig(): Promise<void> {
    if (this.speichert) return;
    this.speichert = true;
    const inSeite = this.fertigMelden;
    this.fertigMelden = null;
    let notiz: Tonnotiz | null = null;
    try {
      const a = await rekorder.beenden();
      await this.wartendeLesen();
      if (a) notiz = await this.senden(a, true);
    } catch (fehler) {
      melden(satz(fehler), 'fehler');
    } finally {
      this.speichert = false;
      this.fuerSeite = false;
      inSeite?.(notiz);
    }
  }

  async laufendeVerwerfen(): Promise<void> {
    const fertig = this.fertigMelden;
    this.fertigMelden = null;
    const a = await rekorder.beenden();
    if (a) await this.verwerfen(a);
    fertig?.(null);
  }

  // ---------- Senden ----------

  /**
   * Sendet eine Aufnahme; sie verlässt das Gerät erst, wenn die Vertonung sie angenommen hat. `eben`: gerade
   * aufgenommen, dann steht eine Meldung auch, wenn sie vorerst hier bleibt.
   */
  async senden(a: GeraeteAufnahme, eben = false): Promise<Tonnotiz | null> {
    if (!navigator.locks) return this.sendenJetzt(a, eben);
    // Ein anderes Fenster nimmt sie gerade auf oder sendet sie.
    return navigator.locks.request(sperre(a.id), { ifAvailable: true }, (s) => (s ? this.sendenJetzt(a, eben) : null));
  }

  private async sendenJetzt(a: GeraeteAufnahme, eben: boolean): Promise<Tonnotiz | null> {
    if (this.sendet) return null;
    if (!this.bereit()) {
      if (eben) this.bleibtHier();
      return null;
    }
    this.sendet = a.id;
    try {
      const ton = await geraet.ton(a);
      await geraet.merken({ ...a, versucht: true });
      const notiz = await this.abgeben(a, ton, eben);
      await geraet.entfernen(a.id);
      return notiz;
    } catch (fehler) {
      const status = fehler instanceof AnbindungsFehler ? fehler.status : null;
      // Abgelehnt heißt sicher nicht angekommen; ohne Antwort oder bei einer Störung ist es offen.
      const abgelehnt = status !== null && status < 500;
      if (abgelehnt) await geraet.merken({ ...a, versucht: false }).catch(() => undefined);
      if (abgelehnt) melden(satz(fehler), 'fehler');
      else if (a.an) melden(T.nachfragen(a.an.name), 'fehler');
      else if (eben) this.bleibtHier();
      return null;
    } finally {
      this.sendet = null;
      await this.wartendeLesen();
      this.geaendert();
    }
  }

  private bleibtHier(): void {
    melden(this.fuerSeite ? T.bleibtHierSeite : T.bleibtHier, 'info');
  }

  private async abgeben(a: GeraeteAufnahme, ton: Blob, eben: boolean): Promise<Tonnotiz> {
    const name = a.name + a.endung;
    if (a.an) {
      try {
        const notiz = await tondienst.anhaengen(a.an.id, ton, name);
        melden(T.angehaengt(notiz.name), 'erfolg');
        return notiz;
      } catch (fehler) {
        // Die Notiz gibt es nicht mehr: Die Aufnahme wird eine eigene.
        if (!(fehler instanceof AnbindungsFehler) || fehler.status !== 404) throw fehler;
      }
    }
    const { notiz, hinweis } = await tondienst.aufnehmen(ton, name, a.ordner, a.versucht);
    melden(hinweis || (eben ? T.gespeichert(notiz.name) : T.nachgereicht(notiz.name)), hinweis ? 'info' : 'erfolg');
    return notiz;
  }

  /** Reicht alles nach, was sicher noch nicht angekommen ist. */
  async nachreichen(): Promise<void> {
    await this.wartendeLesen();
    for (const a of [...this.wartend].reverse()) {
      // Ein Anhängen mit offenem Ausgang wiederholt nur, wer nachgehört hat, sonst stünde es doppelt da.
      if (a.an && a.versucht) continue;
      if (!this.bereit()) return;
      await this.senden(a);
    }
  }

  async verwerfen(a: GeraeteAufnahme): Promise<void> {
    // Nimmt ein anderes Fenster sie gerade auf oder sendet es sie, bleibt sie.
    const frei = !navigator.locks || (await navigator.locks.request(sperre(a.id), { ifAvailable: true }, (s) => !!s));
    if (!frei) return;
    await geraet.entfernen(a.id);
    await this.wartendeLesen();
    melden(T.verworfen, 'info');
  }

  // ---------- Verwalten ----------

  private async tun<W>(handlung: () => Promise<W>): Promise<W | null> {
    try {
      const wert = await handlung();
      this.geaendert();
      return wert;
    } catch (fehler) {
      melden(satz(fehler), 'fehler');
      return null;
    }
  }

  umbenennen(id: string, name: string): Promise<Tonnotiz | null> {
    return this.tun(() => tondienst.aendern(id, { name }));
  }

  verschieben(id: string, ordner: string): Promise<Tonnotiz | null> {
    return this.tun(() => tondienst.aendern(id, { ordner }));
  }

  textHolen(id: string): Promise<Tonnotiz | null> {
    return this.tun(() => tondienst.textHolen(id));
  }

  async loeschen(notiz: Tonnotiz): Promise<boolean> {
    const erledigt = await this.tun(async () => {
      await tondienst.loeschen(notiz.id);
      return true;
    });
    if (erledigt) melden(T.geloescht(notiz.name), 'info');
    return !!erledigt;
  }

  async ordnerAnlegen(ordner: string): Promise<boolean> {
    return !!(await this.tun(async () => {
      await tondienst.ordnerAnlegen(ordner);
      return true;
    }));
  }

  async ordnerLoeschen(ordner: string): Promise<boolean> {
    const erledigt = await this.tun(async () => {
      await tondienst.ordnerLoeschen(ordner);
      return true;
    });
    if (erledigt) melden(T.ordnerGeloescht(ordner), 'info');
    return !!erledigt;
  }
}

export const tonnotizen = new Tonnotizen();

/** Einmal in der Wurzel der Hülle: reicht nach, sobald die Vertonung erreichbar ist; liefert die Abmeldung. */
export function tonnotizenAnbinden(): () => void {
  void tonnotizen.wartendeLesen();
  return $effect.root(() => {
    let war = false;
    $effect(() => {
      const da = tonnotizen.bereit();
      if (da === war) return;
      war = da;
      // Die Blöcke in der Seite zeigen, ob ihr Ton erreichbar ist.
      queueMicrotask(() => {
        tonnotizen.geaendert();
        if (da) void tonnotizen.nachreichen();
      });
    });
  });
}
