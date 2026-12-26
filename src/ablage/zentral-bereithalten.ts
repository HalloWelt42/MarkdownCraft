/**
 * Texte zentraler Bereiche für die Zeit ohne Netz vorhalten. Die zuletzt geöffneten Bereiche (Zahl
 * einstellbar, Vorgabe 3) holt das Gerät im Hintergrund vollständig: Baum und alle Texte bis zur Grenze je Bereich
 * (Vorgabe 50 MB), zuerst die zuletzt geöffneten Seiten (Stufe 7: Notizen mit vielen Strichen sind groß), dann
 * die neuesten. Was schon in derselben Fassung im Gerät liegt, wird nicht noch einmal geholt.
 * Abgelegt wird am selben Ort wie beim Lesen (`stand`, `baeume`); Bilder und andere Dateien spiegelt der Service
 * Worker nach dem ersten Ansehen.
 *
 * Ändert ein anderes Gerät etwas in einem vorgehaltenen Bereich, holt das Gerät es nach kurzer Ruhe nach (Stufe 7):
 * So sind auch Notizen, die dort neu entstanden oder geändert wurden, ohne Netz da.
 *
 * Läuft nur mit Verbindung; reißt sie ab, endet der Durchgang und beginnt beim nächsten Anstoß neu.
 */
import type { RelPfad } from './schnittstelle';
import { ohneVerbindung } from './ausgang-anzeige';
import { Getrennt, type DienstEintrag, type SyncDienst } from './zentral-dienst';
import { dateiSchluessel, textAusDaten, type BereitEintrag, type StandEintrag, type ZentralZwischenspeicher } from './zentral-zwischenspeicher';

export const BEREITHALTEN_VORGABEN = {
  /** Ruhe nach der letzten Änderung eines anderen Geräts, bevor der Bereich nachgeholt wird. */
  ruheMs: 2_000,
  /** Ein größerer Text wartet beim Vorhalten, bis alle kleineren liegen. */
  grossAbBytes: 10 * 1024 * 1024,
} as const;

export interface BereithaltenGrenzen {
  /** So viele zuletzt geöffnete Bereiche; 0 schaltet das Vorhalten ab. */
  bereiche: number;
  /** Höchstens so viele Bytes Text je Bereich. */
  texteBytes: number;
}

export interface BereithalterOptionen {
  dienst: SyncDienst;
  speicher: ZentralZwischenspeicher;
  grenzen: () => BereithaltenGrenzen;
  /** Welche Dateien die App als Text liest (dieselben, die `leseText` im Gerät ablegt). */
  istText: (pfad: RelPfad) => boolean;
  uhr?: () => number;
  gleichzeitig?: number;
  /** Legt den Baum ab (der Anschluss hält ihn auch im Arbeitsspeicher); Vorgabe ist `speicher.baeume`. */
  baumMerken?: (bereich: string, eintraege: DienstEintrag[]) => Promise<void>;
  /** Ruhe vor dem Nachholen nach Änderungen eines anderen Geräts; Vorgabe `BEREITHALTEN_VORGABEN.ruheMs`. */
  ruheMs?: number;
}

export class Bereithalter {
  private lauf: Promise<void> | null = null;
  private nochmal = false;
  private abgebrochen = false;
  private readonly beobachter = new Set<() => void>();
  private readonly nachholZeitgeber = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly o: BereithalterOptionen) {}

  /** Hält die zuletzt geöffneten Bereiche vor; läuft schon ein Durchgang, folgt genau einer danach. */
  anstossen(): Promise<void> {
    if (this.lauf) {
      this.nochmal = true;
      return this.lauf;
    }
    this.abgebrochen = false;
    this.lauf = (async () => {
      do {
        this.nochmal = false;
        const zuletzt = await this.vorzuhalten();
        if (!zuletzt) return;
        for (const z of zuletzt) {
          if (this.abgebrochen || ohneVerbindung(this.o.dienst.verbindung)) return;
          await this.bereithalten(z.id);
        }
      } while (this.nochmal && !this.abgebrochen);
    })().finally(() => (this.lauf = null));
    return this.lauf;
  }

  abbrechen(): void {
    this.abgebrochen = true;
    for (const zeitgeber of this.nachholZeitgeber.values()) clearTimeout(zeitgeber);
    this.nachholZeitgeber.clear();
  }

  /**
   * Ein anderes Gerät hat in `bereich` etwas geändert: Gehört er zu den vorgehaltenen Bereichen, holt das Gerät nach
   * kurzer Ruhe, was neu oder anders ist (Unverändertes kostet nur den Baum).
   */
  nachAenderung(bereich: string): void {
    clearTimeout(this.nachholZeitgeber.get(bereich));
    const zeitgeber = setTimeout(() => {
      this.nachholZeitgeber.delete(bereich);
      void this.nachholen(bereich).catch(() => undefined);
    }, this.o.ruheMs ?? BEREITHALTEN_VORGABEN.ruheMs);
    this.nachholZeitgeber.set(bereich, zeitgeber);
  }

  private async nachholen(bereich: string): Promise<void> {
    if (this.abgebrochen || ohneVerbindung(this.o.dienst.verbindung)) return;
    const vorgehalten = await this.vorzuhalten();
    if (vorgehalten?.some((z) => z.id === bereich)) await this.bereithalten(bereich);
  }

  /**
   * Die zuletzt geöffneten zentralen Bereiche, die es beim Dienst noch gibt, höchstens so viele wie eingestellt (ohne
   * solche Bereiche fragt das Gerät gar nicht erst nach der Liste). Ein
   * Bereich im Papierkorb bleibt im Verlauf (er kann zurückkommen), wird aber nicht abgefragt: Sein Baum antwortete mit
   * 410 und stünde bei jedem Start rot in der Konsole. null, wenn die Liste ohne Verbindung nicht kam.
   */
  private async vorzuhalten() {
    const n = Math.max(0, this.o.grenzen().bereiche);
    const zuletzt = (await this.o.speicher.zuletzt.alle()).filter((z) => z.art === 'zentral');
    if (!n || !zuletzt.length) return [];
    let liste;
    try {
      liste = await this.o.dienst.bereiche();
    } catch (fehler) {
      if (fehler instanceof Getrennt) return null;
      throw fehler;
    }
    if (!liste.ok) return null;
    const da = new Set(liste.wert.map((b) => b.id));
    return zuletzt.filter((z) => da.has(z.id)).slice(0, n);
  }

  /** Stand des Vorhaltens eines Bereichs (Einstellungen). */
  stand(bereich: string): Promise<BereitEintrag | undefined> {
    return this.o.speicher.bereit.lesen(bereich).catch(() => undefined);
  }

  /** Nach jedem vorgehaltenen Bereich (Anzeige in den Einstellungen). */
  beiAenderung(rueckruf: () => void): () => void {
    this.beobachter.add(rueckruf);
    return () => this.beobachter.delete(rueckruf);
  }

  /** Holt Baum und Texte eines Bereichs; null, wenn es ohne Verbindung nicht ging. */
  async bereithalten(bereich: string): Promise<BereitEintrag | null> {
    try {
      const baum = await this.o.dienst.baum(bereich);
      if (!baum.ok) return null;
      if (this.o.baumMerken) await this.o.baumMerken(bereich, baum.wert);
      else await this.o.speicher.baeume.schreiben(bereich, { bereich, eintraege: baum.wert }).catch(() => undefined);
      const benutzt = (await this.o.speicher.zuletzt.lesen(bereich))?.benutzt ?? [];
      const { auswahl, ausgelassen } = this.auswaehlen(baum.wert, benutzt);
      let bytes = 0;
      let fehlt = 0;
      const offen = [...auswahl];
      const arbeiter = async () => {
        for (let e = offen.shift(); e && !this.abgebrochen; e = offen.shift()) {
          if (await this.textHolen(bereich, e)) bytes += e.groesse;
          else fehlt++;
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, this.o.gleichzeitig ?? 4) }, arbeiter));
      if (this.abgebrochen) return null;
      const eintrag: BereitEintrag = { bereich, zeit: (this.o.uhr ?? Date.now)(), dateien: auswahl.length - fehlt, bytes, ausgelassen: ausgelassen + fehlt };
      await this.o.speicher.bereit.schreiben(bereich, eintrag).catch(() => undefined);
      for (const r of [...this.beobachter]) r();
      return eintrag;
    } catch (fehler) {
      if (fehler instanceof Getrennt) return null;
      throw fehler;
    }
  }

  /**
   * Texte des Baums bis zur Grenze: die zuletzt geöffneten Seiten (`benutzt`) in ihrer Reihenfolge, dann die neuesten.
   * Sehr große Dateien kommen zuletzt: Ein einziges Protokoll verdrängt sonst alle Seiten.
   */
  private auswaehlen(baum: DienstEintrag[], benutzt: readonly RelPfad[]): { auswahl: DienstEintrag[]; ausgelassen: number } {
    const grenze = this.o.grenzen().texteBytes;
    const rang = new Map(benutzt.map((pfad, i) => [pfad, i]));
    const reihe = (e: DienstEintrag) => rang.get(e.pfad) ?? benutzt.length;
    const texte = baum
      .filter((e) => e.art === 'datei' && this.o.istText(e.pfad))
      .sort((a, b) => Number(a.groesse > BEREITHALTEN_VORGABEN.grossAbBytes) - Number(b.groesse > BEREITHALTEN_VORGABEN.grossAbBytes) || reihe(a) - reihe(b) || b.geaendert - a.geaendert);
    const auswahl: DienstEintrag[] = [];
    let summe = 0;
    for (const e of texte) {
      if (summe + e.groesse > grenze) continue;
      summe += e.groesse;
      auswahl.push(e);
    }
    return { auswahl, ausgelassen: texte.length - auswahl.length };
  }

  /** Legt einen Text in den Stand des Geräts, wenn er dort fehlt oder veraltet ist. Wirft `Getrennt`. */
  private async textHolen(bereich: string, e: DienstEintrag): Promise<boolean> {
    const schluessel = dateiSchluessel(bereich, e.pfad);
    const stand = await this.o.speicher.stand.lesen(schluessel).catch(() => undefined);
    if (stand && e.fassung && stand.etag === e.fassung) return true;
    const r = await this.o.dienst.datei(bereich, e.pfad, stand?.etag);
    if (!r.ok) return false;
    if (r.wert.unveraendert) return !!stand;
    const neu: StandEintrag = { bereich, pfad: e.pfad, etag: r.wert.fassung, text: textAusDaten(r.wert.daten), groesse: r.wert.daten.length };
    await this.o.speicher.stand.schreiben(schluessel, neu).catch(() => undefined);
    return true;
  }
}
