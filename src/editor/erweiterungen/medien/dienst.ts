/**
 * Mediendienst: alle Datei-Vorgänge der Baugruppe über den Editor-Kontext, mit verständlichen Meldungen.
 * Ansichten, Ablegen und Slash-Einträge rufen nur diesen Dienst, nie den Kontext direkt.
 */
import type { EditorKontext } from '../../vertrag';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { herunterladen, inNeuemFensterOeffnen } from './bedienung/dateiwahl';
import { anzeigeErlaubt, externErlaubt, externGesperrtMeldung, sicherAnzeigbar } from '../../../kern/extern';
import { dateinameAusPfad } from './dateiarten';

const M = TEXTE_MEDIEN.meldung;

/** MIME-Typ für frisch geschriebene Dateien nach ihrer Endung; nur SVG wird hier neu geschrieben. */
function mimeFuer(verweis: string): string {
  return /\.svg$/i.test(verweis.split(/[?#]/)[0]) ? 'image/svg+xml' : 'application/octet-stream';
}

function eigeneAdresseMoeglich(): boolean {
  return typeof URL.createObjectURL === 'function' && typeof URL.revokeObjectURL === 'function';
}

export class MedienDienst {
  /**
   * Anzeigeadressen für Dateien, die diese Baugruppe eben neu geschrieben hat (Skizze, Zeichnung). Die Hülle
   * kann für denselben Verweis noch die alte Adresse vorhalten; so erscheint die neue Fassung sofort.
   */
  private readonly frisch = new Map<string, string>();

  constructor(private readonly kontext: EditorKontext) {}

  melden(text: string, art: 'info' | 'erfolg' | 'fehler' = 'info'): void {
    this.kontext.melden(text, art);
  }

  /** Legt eine Datei als Anhang ab; null bei Fehler (Meldung ist erfolgt). */
  async ablegen(datei: File): Promise<string | null> {
    try {
      return await this.kontext.anhangSpeichern(datei);
    } catch {
      this.melden(M.ablegenFehler, 'fehler');
      return null;
    }
  }

  async adresse(verweis: string): Promise<string | null> {
    if (!verweis) return null;
    const eigene = this.frisch.get(verweis);
    if (eigene) return eigene;
    try {
      return await this.kontext.anzeigeUrl(verweis);
    } catch {
      return null;
    }
  }

  async lesen(verweis: string): Promise<Uint8Array | null> {
    try {
      return await this.kontext.anhangLesen(verweis);
    } catch {
      return null;
    }
  }

  /** Schreibt eine Datei neben der Seite; false bei Fehler (Meldung ist erfolgt). */
  async schreiben(verweis: string, daten: Uint8Array | string): Promise<boolean> {
    try {
      await this.kontext.anhangSchreiben(verweis, daten);
      this.frischMerken(verweis, daten);
      return true;
    } catch {
      this.melden(M.speichernFehler, 'fehler');
      return false;
    }
  }

  async herunterladen(verweis: string, name?: string): Promise<void> {
    const adresse = await this.adresse(verweis);
    if (!adresse) {
      this.melden(M.herunterladenFehler, 'fehler');
      return;
    }
    herunterladen(adresse, name || dateinameAusPfad(verweis));
  }

  async oeffnen(verweis: string): Promise<void> {
    const adresse = await this.adresse(verweis);
    if (!adresse) {
      this.melden(M.herunterladenFehler, 'fehler');
      return;
    }
    // Nach außen nur erlaubte Schemata, dazu eigene Anzeigeadressen.
    if (!anzeigeErlaubt(adresse)) {
      this.melden(externGesperrtMeldung(adresse), 'info');
      return;
    }
    // Eigene Objektadressen erben den Ursprung der App: HTML, SVG und Unbekanntes nur herunterladen.
    if (!externErlaubt(adresse) && !sicherAnzeigbar(verweis)) {
      herunterladen(adresse, dateinameAusPfad(verweis));
      return;
    }
    inNeuemFensterOeffnen(adresse);
  }

  private frischMerken(verweis: string, daten: Uint8Array | string): void {
    if (!eigeneAdresseMoeglich()) return;
    const alt = this.frisch.get(verweis);
    if (alt) URL.revokeObjectURL(alt);
    this.frisch.set(verweis, URL.createObjectURL(new Blob([daten as BlobPart], { type: mimeFuer(verweis) })));
  }

  linkOeffnen(href: string): void {
    this.kontext.linkOeffnen(href);
  }

  dunkel(): boolean {
    return this.kontext.dunkel();
  }

  zeichnungQuelle(): string {
    return this.kontext.zeichnungQuelle();
  }

  zeichnungMitgeliefert(): string | null {
    return this.kontext.zeichnungMitgeliefert?.() ?? null;
  }

  /** Größte SVG-Datei, die beim Ablegen ein SVG-Block wird (Bytes); 0 heißt nie. */
  svgBlockBisBytes(): number {
    return this.kontext.svgBlockBisBytes?.() ?? 0;
  }

  /** Handschrift-Notizen als Block (Stufe 6); ohne Angabe null. */
  handschrift(): import('../../vertrag').HandschriftAnbindung | null {
    return this.kontext.handschrift ?? null;
  }

  /** Textstellen aus BücherFreunde; ohne Angabe null. */
  textstellen(): import('../../vertrag').TextstellenAnbindung | null {
    return this.kontext.textstellen ?? null;
  }

  /** Tonnotizen aus der Vertonung; ohne Angabe null. */
  tonnotizen(): import('../../vertrag').TonnotizAnbindung | null {
    return this.kontext.tonnotizen ?? null;
  }

  /** Bilder aus dem Netz bei der Seite speichern; ohne Angabe null. */
  netzbild(): import('../../vertrag').NetzbildAnbindung | null {
    return this.kontext.netzbild ?? null;
  }

  /** Karten aus eigenen Diensten; ohne Angabe null. */
  dienstkarten(): import('../../vertrag').DienstkartenAnbindung | null {
    return this.kontext.dienstkarten ?? null;
  }

  /** Lokal abgelegte Vorschauen (Kartenbilder); ohne Angabe keine. */
  vorschauen(): import('../../../kern/vorschau').VorschauAblage | null {
    return this.kontext.vorschauen ?? null;
  }
}
