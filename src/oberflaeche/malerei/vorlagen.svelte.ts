/**
 * Vorlagen des Bereichs: fertige Teilfiguren, in jedes Bild einsetzbar. Jede ist eine Datei, so kommen sie
 * auf alle Geräte, und zwei Geräte geraten sich nie in die Quere.
 */
import type { AblageFehler, Arbeitsbereich, Fassung, RelPfad } from '../../ablage/schnittstelle';
import { neueKennung } from '../../handschrift/modell';
import { verbinden } from '../../kern/pfade';
import { VORLAGE_ENDUNG, vorlageLesen, vorlagePacken, VORLAGEN_ORDNER, type Vorlage } from '../../malerei/format/vorlage';

export interface VorlagenEintrag {
  pfad: RelPfad;
  vorlage: Vorlage;
  /** Adresse der kleinen Ansicht. */
  bild: string;
  fassung: Fassung;
}

export class Vorlagen {
  liste = $state.raw<VorlagenEintrag[]>([]);
  geladen = $state(false);

  constructor(private readonly bereich: Arbeitsbereich) {}

  /** Liest, was neu ist oder sich geändert hat. */
  async laden(): Promise<void> {
    const r = await this.bereich.auflisten(VORLAGEN_ORDNER);
    const da = r.ok ? r.wert.filter((e) => e.art === 'datei' && e.name.endsWith(VORLAGE_ENDUNG)) : [];
    const gelesen = await Promise.all(da.map(async (e) => {
      const alt = this.liste.find((v) => v.pfad === e.pfad);
      if (alt && e.fassung?.geaendert === alt.fassung.geaendert && e.fassung.groesse === alt.fassung.groesse) return alt;
      const d = await this.bereich.leseBinaer(e.pfad);
      const vorlage = d.ok ? vorlageLesen(d.wert.daten) : null;
      return d.ok && vorlage ? this.eintrag(e.pfad, vorlage, d.wert.fassung) : null;
    }));
    this.setzen(gelesen.filter((e) => e !== null).filter((e) => !e.vorlage.entfernt));
    this.geladen = true;
  }
  private eintrag(pfad: RelPfad, vorlage: Vorlage, fassung: Fassung): VorlagenEintrag {
    return { pfad, vorlage, bild: URL.createObjectURL(new Blob([vorlage.klein as BlobPart], { type: 'image/png' })), fassung };
  }
  private setzen(neu: VorlagenEintrag[]): void {
    for (const e of this.liste) if (!neu.includes(e)) URL.revokeObjectURL(e.bild);
    this.liste = neu.sort((a, b) => a.vorlage.name.localeCompare(b.vorlage.name, undefined, { numeric: true }) || a.pfad.localeCompare(b.pfad));
  }

  async dazu(v: Vorlage, pfad = verbinden(VORLAGEN_ORDNER, neueKennung('vorlage') + VORLAGE_ENDUNG)): Promise<AblageFehler | null> {
    if (!this.bereich.faehigkeiten.ordnerMitSchreiben) await this.bereich.ordnerAnlegen(VORLAGEN_ORDNER);
    const r = await this.bereich.schreibeBinaer(pfad, vorlagePacken(v), { neu: true });
    if (!r.ok) return r.fehler;
    this.setzen([...this.liste, this.eintrag(pfad, v, r.wert)]);
    return null;
  }
  /** Schreibt eine geänderte Fassung; eine entfernte verschwindet aus der Liste, die Datei bleibt. */
  private async ersetzen(e: VorlagenEintrag, vorlage: Vorlage): Promise<AblageFehler | null> {
    const r = await this.bereich.schreibeBinaer(e.pfad, vorlagePacken(vorlage), { erwartet: e.fassung });
    if (!r.ok) return r.fehler;
    e.fassung = r.wert;
    this.setzen([...this.liste.filter((x) => x.pfad !== e.pfad), ...(vorlage.entfernt ? [] : [this.eintrag(e.pfad, vorlage, r.wert)])]);
    return null;
  }
  umbenennen(e: VorlagenEintrag, name: string): Promise<AblageFehler | null> {
    return this.ersetzen(e, { ...e.vorlage, name });
  }
  entfernen(e: VorlagenEintrag): Promise<AblageFehler | null> {
    return this.ersetzen(e, { ...e.vorlage, entfernt: true });
  }
  zurueckholen(e: VorlagenEintrag): Promise<AblageFehler | null> {
    return this.ersetzen(e, e.vorlage);
  }
  beenden(): void {
    this.setzen([]);
  }
}
