/**
 * Liste "Im Browser" der Startseite: Einzeldokumente, die nur im Speicher des Browsers liegen (`dokumente/<id>`), mit
 * Öffnen, Herunterladen und Entfernen. Im Browser gibt es keinen Papierkorb des Systems, darum geht Entfernen erst in
 * den Papierkorb im Browser (Folgenvorschau, ausdrückliche Bestätigung); endgültig gelöscht wird nur von Hand, wieder
 * mit Folgenvorschau. Die Liste liest den Speicher selbst: "Aus der Liste entfernen" in "Zuletzt" lässt sie unberührt.
 */
import type { BrowserDokument, BrowserDokumentAblage } from '../../ablage/gemeinsam';
import { browserDokumente } from '../../ablage/browser-ordner';
import { T } from '../../texte/huelle';
import { groesseText } from '../../texte/editor-medien';
import { wannText } from '../logik/text';
import { melden } from '../zustand/meldungen.svelte';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { ablage } from '../dienste/ablage';
import { gespeicherteDateiHerunterladen } from '../dienste/export';
import { dateiOeffnen, fehlerMelden } from './oeffnen';

/**
 * Namen für die Folgenvorschau, je Dokument genau einer: Gleichnamige bekommen Größe und Änderungszeit dazu, damit
 * klar ist, welches gemeint ist (und die Liste der Vorschau keine doppelten Einträge hat).
 */
export function vorschauNamen(liste: BrowserDokument[]): string[] {
  const anzahl = new Map<string, number>();
  for (const d of liste) anzahl.set(d.name, (anzahl.get(d.name) ?? 0) + 1);
  const vergeben = new Set<string>();
  return liste.map((d) => {
    let name = (anzahl.get(d.name) ?? 0) > 1 ? `${d.name} (${groesseText(d.groesse)}, ${T.imBrowser.geaendert(wannText(d.geaendert))})` : d.name;
    for (let n = 2; vergeben.has(name); n++) name = `${d.name} (${n})`;
    vergeben.add(name);
    return name;
  });
}

export class DokumenteImBrowserListe {
  liste = $state.raw<BrowserDokument[]>([]);
  papierkorb = $state.raw<BrowserDokument[]>([]);
  private lauf = 0;

  constructor(private readonly quelle: BrowserDokumentAblage | null) {}

  /** Gibt es hier Dokumente im Browser (Browser mit privatem Dateisystem)? */
  get verfuegbar(): boolean {
    return this.quelle !== null;
  }

  /** Steht das Dokument mit dieser Kennung in der Liste (Kennzeichnung "im Browser" in "Zuletzt")? */
  hat(id: string): boolean {
    return this.liste.some((d) => d.id === id);
  }

  /** Liest Liste und Papierkorb neu; ein späterer Aufruf gewinnt. */
  async laden(): Promise<void> {
    if (!this.quelle) return;
    const lauf = ++this.lauf;
    const [liste, papierkorb] = await Promise.all([this.quelle.liste(), this.quelle.papierkorb()]);
    if (lauf !== this.lauf) return;
    this.liste = liste;
    this.papierkorb = papierkorb;
  }

  async oeffnen(dok: BrowserDokument): Promise<boolean> {
    if (!this.quelle) return false;
    const r = await this.quelle.oeffnen(dok.id);
    if (!r.ok) {
      fehlerMelden(r.fehler, 'oeffnen');
      await this.laden();
      return false;
    }
    return dateiOeffnen(r.wert);
  }

  async herunterladen(dok: BrowserDokument): Promise<void> {
    if (!this.quelle) return;
    const r = await this.quelle.lesen(dok.id);
    if (!r.ok) {
      fehlerMelden(r.fehler, 'herunterladen');
      return;
    }
    gespeicherteDateiHerunterladen(r.wert.name, r.wert.daten);
  }

  /**
   * In den Papierkorb im Browser, erst nach Folgenvorschau und ausdrücklicher Bestätigung. Gibt es den Namen mehrmals
   * (etwa jede neue Notiz "Handschrift"), nennt die Vorschau Größe und Änderungszeit dazu, damit klar ist,
   * welches gemeint ist.
   */
  async entfernen(dok: BrowserDokument): Promise<boolean> {
    if (!this.quelle) return false;
    const liste = this.liste.some((d) => d.id === dok.id) ? this.liste : [...this.liste, dok];
    const name = vorschauNamen(liste)[liste.findIndex((d) => d.id === dok.id)];
    const ja = await bestaetigen({
      titel: T.imBrowser.entfernenFrage(dok.name),
      text: T.imBrowser.entfernenText,
      knopf: T.imBrowser.entfernenKnopf,
      folgen: { dateien: [name], verweise: [] },
    });
    if (!ja) return false;
    const r = await this.quelle.inPapierkorb(dok.id);
    await this.laden();
    if (!r.ok) {
      fehlerMelden(r.fehler, 'papierkorb');
      return false;
    }
    melden(T.imBrowser.entfernt(dok.name), 'erfolg');
    return true;
  }

  async wiederherstellen(dok: BrowserDokument): Promise<boolean> {
    if (!this.quelle) return false;
    const r = await this.quelle.wiederherstellen(dok.id);
    await this.laden();
    if (!r.ok) {
      fehlerMelden(r.fehler, 'wiederherstellen');
      return false;
    }
    melden(T.imBrowser.wiederhergestellt(dok.name), 'erfolg');
    return true;
  }

  /** Leert den Papierkorb im Browser endgültig: genau die Dokumente, die die Folgenvorschau nennt. */
  async leeren(): Promise<boolean> {
    const quelle = this.quelle;
    const betroffen = this.papierkorb;
    if (!quelle || betroffen.length === 0) return false;
    const ja = await bestaetigen({
      titel: T.imBrowser.leerenFrage(betroffen.length),
      text: T.imBrowser.leerenText,
      knopf: T.imBrowser.leerenKnopf,
      gefahr: true,
      folgen: { dateien: vorschauNamen(betroffen), verweise: [] },
    });
    if (!ja) return false;
    const r = await quelle.endgueltigLoeschen(betroffen.map((d) => d.id));
    await this.laden();
    if (!r.ok) {
      fehlerMelden(r.fehler, 'loeschen');
      return false;
    }
    melden(T.imBrowser.geleert(r.wert), 'erfolg');
    return true;
  }
}

export const dokumenteImBrowser = new DokumenteImBrowserListe(browserDokumente(ablage));
