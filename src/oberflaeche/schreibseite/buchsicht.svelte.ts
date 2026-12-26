/**
 * Buchseite auf der Schreibseite (Entwurf Buchseiten 01): was gerade offen ist, das Bild der Seite und die
 * Schritte der Bedienung. Welche Kachel offen ist, weiß allein die Fläche; hier steht nur, was die Oberfläche dazu braucht.
 */
import {
  ersteOffene, freierName, kachelAusgefuellt, kachelVersetzt, neuerZettel, rahmenGueltig, zettelBeschrieben, type Bereich, type Buchangabe, type Kachel,
} from '../../handschrift/buchseite';
import type { Rahmen } from '../../handschrift/modell';
import { AnbindungsFehler, anbindungen, BUECHERFREUNDE } from '../../kern/anbindungen.svelte';
import { bildBreite, buchbildHolen } from '../../kern/buchseiten';
import { istTauri } from '../../kern/befehle';
import { dokumente } from '../../kern/dokument.svelte';
import { T } from '../../texte/huelle';
import { externOeffnen } from '../dienste/extern';
import type { Schreibflaeche } from './flaeche';
import { schreibzustand } from './zustand.svelte';

/** Wie die Buchseite gerade auf der Fläche steht. */
export interface BuchAnsicht {
  /** So viel größer als in der Ansicht der ganzen Seite. */
  fach: number;
  /** Rahmen der offenen Kachel in Pixeln der Fläche. */
  kachel: Rahmen | null;
}

export interface KachelStand {
  kachel: Kachel;
  voll: boolean;
}

export class BuchSicht {
  /** Rahmen ändern: Kacheln lassen sich schieben, ziehen, neu aufziehen und entfernen. */
  rahmen = $state(false);
  gewaehlt = $state<string | null>(null);
  ansicht = $state.raw<BuchAnsicht>({ fach: 1, kachel: null });
  /** Warum die Seite nicht zu sehen ist. */
  bildFehler = $state('');
  private bildDa = 0;
  private bildLaeuft = 0;
  private adressen: string[] = [];

  constructor(private readonly holen: () => Schreibflaeche | null) {}

  /** Fläche, neu gelesen bei jeder Änderung des Blatts. */
  private get flaeche(): Schreibflaeche | null {
    void schreibzustand.stand;
    return this.holen();
  }

  get buch(): Buchangabe | undefined {
    return this.flaeche?.blatt.buch;
  }

  get kachel(): Kachel | null {
    return this.flaeche?.kachel ?? null;
  }

  get kacheln(): KachelStand[] {
    const blatt = this.flaeche?.blatt;
    return blatt?.buch?.kacheln.map((kachel) => ({ kachel, voll: kachelAusgefuellt(blatt, kachel) })) ?? [];
  }

  /** Steht auf dem Zettel dieser Kachel etwas? Dann bleiben Zettel und Rahmen da. */
  beschrieben(k: Kachel | null | undefined): boolean {
    const blatt = this.flaeche?.blatt;
    return !!k && !!blatt && zettelBeschrieben(blatt, k);
  }

  zeigen(id: string | null): void {
    this.rahmen = false;
    this.gewaehlt = null;
    this.holen()?.kachelZeigen(id);
  }

  /** "Los" und "Weiter": zur ersten Kachel, in der noch nichts steht. */
  los(): void {
    const blatt = this.holen()?.blatt;
    const k = blatt && ersteOffene(blatt);
    if (k) this.zeigen(k.id);
  }

  /** Vorige oder nächste Kachel, wenn es sie gibt. */
  nachbar(richtung: 1 | -1): Kachel | undefined {
    const kacheln = this.buch?.kacheln ?? [];
    const i = kacheln.findIndex((k) => k.id === this.kachel?.id);
    return i < 0 ? undefined : kacheln[i + richtung];
  }

  blaettern(richtung: 1 | -1): void {
    const k = this.nachbar(richtung);
    if (k) this.zeigen(k.id);
  }

  /** Zettel anlegen oder, solange er leer ist, wieder wegnehmen. */
  zettelUmschalten(): void {
    const k = this.kachel;
    if (!k || this.beschrieben(k)) return;
    const { zettel, ...ohne } = k;
    this.setzen(zettel ? ohne : { ...k, zettel: neuerZettel(k) });
  }

  // ---------- Rahmen ----------

  private setzen(neu: Kachel): void {
    const flaeche = this.holen();
    flaeche?.kachelnSetzen(flaeche.blatt.buch?.kacheln.map((k) => (k.id === neu.id ? neu : k)) ?? []);
  }

  rahmenUmschalten(): void {
    this.rahmen = !this.rahmen;
    this.gewaehlt = null;
  }

  /** Gezogener Rahmen: für eine Kachel (`id`) oder als neue; zu klein gezogen ändert er nichts. */
  rahmenSetzen(id: string | null, r: Bereich): void {
    const flaeche = this.holen();
    const blatt = flaeche?.blatt;
    if (!flaeche || !blatt?.buch) return;
    const gueltig = rahmenGueltig(r, blatt.breite, blatt.buch.hoehe);
    if (!gueltig) return;
    const alt = blatt.buch.kacheln.find((k) => k.id === id);
    if (alt) return this.setzen(kachelVersetzt(blatt, alt, gueltig));
    const neu: Kachel = { id: crypto.randomUUID(), name: freierName(blatt.buch.kacheln, T.buchseite.neu), ...gueltig };
    flaeche.kachelnSetzen([...blatt.buch.kacheln, neu]);
    this.gewaehlt = neu.id;
  }

  rahmenEntfernen(): void {
    const flaeche = this.holen();
    const kacheln = flaeche?.blatt.buch?.kacheln;
    const k = kacheln?.find((x) => x.id === this.gewaehlt);
    if (!flaeche || !kacheln || !k || this.beschrieben(k)) return;
    flaeche.kachelnSetzen(kacheln.filter((x) => x !== k));
    this.gewaehlt = null;
  }

  // ---------- Bild der Seite ----------

  /** Holt das Bild so groß, wie die Seite gerade steht; ein kleineres bleibt, bis das größere da ist. */
  async bildNachfuehren(): Promise<void> {
    const flaeche = this.holen();
    const buch = flaeche?.blatt.buch;
    if (!flaeche || !buch) return;
    const breite = bildBreite(flaeche.blatt.breite * flaeche.zoom * (globalThis.devicePixelRatio || 1));
    if (breite <= Math.max(this.bildDa, this.bildLaeuft)) return;
    this.bildLaeuft = breite;
    try {
      const bild = await buchbildHolen(buch.buch, buch.seite, breite);
      if (this.holen() !== flaeche || bild.breite <= this.bildDa) return;
      const adresse = URL.createObjectURL(bild.daten);
      this.adressen.push(adresse);
      await flaeche.buchbildSetzen(adresse);
      this.bildDa = bild.breite;
      this.bildFehler = '';
    } catch (fehler) {
      if (!this.bildDa) this.bildFehler = fehler instanceof AnbindungsFehler ? fehler.message : T.buchseite.bildFehlt;
    } finally {
      if (this.bildLaeuft === breite) this.bildLaeuft = 0;
    }
  }

  // ---------- Zurück ins Buch ----------

  /** Adresse der Seite im Leser von BücherFreunde; leer, solange der Sync-Dienst sie nicht nennt. */
  get leserAdresse(): string {
    const adresse = anbindungen.nach(BUECHERFREUNDE)?.adresse?.replace(/\/+$/, '');
    return adresse && this.buch ? `${adresse}/book/${this.buch.buch}/read?page=${this.buch.seite}` : '';
  }

  /** Alles sichern, dann zurück zur Seite im Buch; ohne Adresse nimmt die Leiste ihren üblichen Weg (`sonst`). */
  async zurueckInsBuch(sonst: () => Promise<void>): Promise<void> {
    this.holen()?.laufendAbschliessen();
    await dokumente.sichernWennAutomatisch();
    if (!this.leserAdresse) return sonst();
    if (dokumente.hatUngespeichertes()) return;
    // Das Fenster der App für den Rechner lädt keine fremden Seiten, das Buch öffnet dort im Browser.
    if (istTauri) externOeffnen(this.leserAdresse);
    else globalThis.location.assign(this.leserAdresse);
  }

  zerstoeren(): void {
    for (const a of this.adressen) URL.revokeObjectURL(a);
    this.adressen = [];
  }
}
