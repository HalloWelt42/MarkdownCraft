/**
 * Vorschauen für den Editor: liest Linkvorschauen und Kartenbilder aus `.klartext/vorschau/` des offenen
 * Bereichs und lässt den Sync-Dienst neu holen. Der Editor sieht nur `VorschauAblage`; die fremde Seite erreicht er nie.
 *
 * Lesen geht in jeder Ablage, in der die Dateien liegen (auch ein lokaler Ordner mit Dateien aus der Cloud).
 * Holen geht nur, wenn der Sync-Dienst den Bereich führt (Ablage "zentral") und die Anbindung bereit ist.
 * Bilder werden über die Ablage gelesen und als Adresse im Gerät gezeigt; so ist nach "Aktualisieren" sofort die neue
 * Fassung zu sehen, auch wenn sie unter demselben Namen liegt.
 */
import type { Arbeitsbereich } from '../../ablage/schnittstelle';
import {
  vorschauLesen,
  vorschauPfad,
  vorschauSchluessel,
  type Abgelegt,
  type VorschauAblage,
  type VorschauArt,
  type VorschauVon,
} from '../../kern/vorschau';
import { ANBINDUNG_TEXTE as T } from '../../texte/kern';

export interface VorschauDienst {
  kannVorschau(art: VorschauArt, adresse?: string, anbindung?: string): boolean;
  vorschauHolen(art: VorschauArt, bereich: string, adresse: string, anbindung?: string): Promise<unknown>;
}

export interface VorschauQuellen {
  bereich: () => Arbeitsbereich | null;
  dienst: VorschauDienst;
  /** Adresse für Bilddaten; ohne Angabe `URL.createObjectURL`. */
  bildAdresse?: (daten: Uint8Array) => string;
  bildFreigeben?: (adresse: string) => void;
  /** Gibt es in dieser Ausgabe einen Weg zu holen (`VorschauAblage.holenGibtEs`)? */
  holenGibtEs: boolean;
}

function blobAdresse(daten: Uint8Array): string {
  return URL.createObjectURL(new Blob([daten as Uint8Array<ArrayBuffer>], { type: 'image/webp' }));
}

/** Die Ablage der Vorschauen über dem offenen Bereich. */
export function vorschauAblage(q: VorschauQuellen): VorschauAblage {
  const bildAdresse = q.bildAdresse ?? blobAdresse;
  const freigeben = q.bildFreigeben ?? ((adresse: string) => URL.revokeObjectURL(adresse));
  /** Gezeigte Bilder je Bereich und Pfad, mit dem Zeitpunkt der Vorschau, zu der sie gehören. */
  const bilder = new Map<string, { geholt: number; adresse: Promise<string | null> }>();

  function bild(bereich: Arbeitsbereich, pfad: string | null, geholt: Date | null): Promise<string | null> {
    if (!pfad) return Promise.resolve(null);
    const schluessel = `${bereich.id}\n${pfad}`;
    const stand = geholt?.getTime() ?? 0;
    const bekannt = bilder.get(schluessel);
    if (bekannt && bekannt.geholt === stand) return bekannt.adresse;
    if (bekannt) void bekannt.adresse.then((alt) => alt && freigeben(alt));
    const adresse = bereich.leseBinaer(pfad).then((r) => (r.ok ? bildAdresse(r.wert.daten) : null)).catch(() => null);
    bilder.set(schluessel, { geholt: stand, adresse });
    return adresse;
  }

  async function mitBild<A extends VorschauArt>(bereich: Arbeitsbereich, gelesen: Abgelegt<VorschauVon<A>>): Promise<VorschauVon<A>> {
    const { bildDatei, ...rest } = gelesen;
    return { ...rest, bild: await bild(bereich, bildDatei, gelesen.geholt) } as unknown as VorschauVon<A>;
  }

  return {
    async lesen<A extends VorschauArt>(art: A, adresse: string): Promise<VorschauVon<A> | null> {
      const bereich = q.bereich();
      const schluessel = bereich ? await vorschauSchluessel(art, adresse) : null;
      if (!bereich || !schluessel) return null;
      const datei = await bereich.leseText(vorschauPfad(schluessel)).catch(() => null);
      if (!datei?.ok) return null;
      let roh: unknown;
      try {
        roh = JSON.parse(datei.wert.text);
      } catch {
        return null;
      }
      const gelesen = vorschauLesen(art, roh);
      // Gleicher Schlüssel, andere Adresse: gehört nicht zu diesem Link.
      if (!gelesen || gelesen.adresse !== adresse.trim()) return null;
      return mitBild<A>(bereich, gelesen);
    },

    holenGibtEs: q.holenGibtEs,

    kannHolen(art: VorschauArt, adresse?: string, anbindung?: string): boolean {
      return q.bereich()?.art === 'zentral' && q.dienst.kannVorschau(art, adresse, anbindung);
    },

    async holen<A extends VorschauArt>(art: A, adresse: string, anbindung?: string): Promise<VorschauVon<A>> {
      const bereich = q.bereich();
      if (!bereich || bereich.art !== 'zentral') throw new Error(T.vorschau.nurZentral);
      const gelesen = vorschauLesen(art, await q.dienst.vorschauHolen(art, bereich.id, adresse.trim(), anbindung));
      if (!gelesen) throw new Error(T.vorschau.unlesbar);
      return mitBild<A>(bereich, gelesen);
    },
  };
}
