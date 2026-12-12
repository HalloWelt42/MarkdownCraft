/**
 * Knopf "Bei der Seite speichern" der Bildleisten, für das Bild als Block und das Bild im Text: Ein Bild unter einer
 * Adresse im Netz (http, https) kommt in den Ordner für Anhänge der Seite, wie eine abgelegte Datei; im Markdown steht
 * danach der lokale Pfad, Alt-Text und Titel bleiben. Das ist ein eigener Schritt im Verlauf: Rückgängig stellt die
 * alte Adresse wieder her, die Datei bleibt liegen. Holen und Ablegen macht die Hülle (`EditorKontext.netzbild`).
 *
 * Den Knopf gibt es nur an Bildern mit einer Adresse im Netz. Wo gerade nichts gehen kann (kein Netz, kein Sync-Dienst,
 * Seite ohne Ordner), ist er gesperrt und nennt den Grund; ein Tippen darauf meldet ihn.
 */
import { istNetzAdresse } from '../../../../kern/netzbild';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import type { LeistenAngabe } from '../bedienung/leiste';
import type { MedienDienst } from '../dienst';
import type { Umgebung } from './umgebung';
import { beimAbbau } from '../../../abbau';

const M = TEXTE_MEDIEN.meldung;

/** Pfad, wie er im Markdown steht, lesbar (ohne Prozent-Kodierung). */
function lesbar(verweis: string): string {
  try {
    return decodeURI(verweis);
  } catch {
    return verweis;
  }
}

export class NetzbildKnopf {
  private laeuft = false;

  /** `aktualisieren` zeichnet die Leiste neu, wenn sich die Sperre ändert. */
  constructor(
    private readonly dienst: MedienDienst,
    private readonly u: Umgebung,
    private readonly aktualisieren: () => void,
  ) {
    const abmelden = dienst.netzbild()?.beiAenderung(aktualisieren);
    if (abmelden) beimAbbau(u.signal, abmelden);
  }

  knopf(): LeistenAngabe {
    return {
      symbol: 'fa-solid fa-cloud-arrow-down',
      titel: TEXTE_MEDIEN.leiste.beiSeiteSpeichern,
      aktion: () => void this.speichern(),
      sichtbar: () => this.dienst.netzbild() !== null && istNetzAdresse(this.quelle()),
      gesperrt: () => this.grund(),
    };
  }

  private quelle(): string {
    return String(this.u.knoten.attrs.src ?? '');
  }

  private grund(): string | null {
    if (this.laeuft) return M.netzbildLaeuft;
    return this.dienst.netzbild()?.gesperrt() ?? null;
  }

  private async speichern(): Promise<void> {
    const netzbild = this.dienst.netzbild();
    if (!netzbild) return;
    const grund = this.grund();
    if (grund) {
      this.dienst.melden(grund, 'info');
      return;
    }
    const adresse = this.quelle();
    this.laeuft = true;
    this.aktualisieren();
    try {
      const { verweis, schonDa } = await netzbild.speichern(adresse);
      // Inzwischen ersetzt oder gelöscht: Das Dokument bleibt, wie es ist; die Datei liegt trotzdem bereit.
      if (!this.u.editor.isDestroyed && this.quelle() === adresse) this.u.attributeSetzen({ src: verweis }, { spaet: true });
      this.dienst.melden(schonDa ? M.netzbildSchonDa(lesbar(verweis)) : M.netzbildGespeichert(lesbar(verweis)), 'erfolg');
    } catch (fehler) {
      this.dienst.melden(fehler instanceof Error && fehler.message ? fehler.message : M.netzbildFehler, 'fehler');
    } finally {
      this.laeuft = false;
      this.aktualisieren();
    }
  }
}
