/**
 * Speicher mit ihren Bereichen für Startseite und Wechsler: je Speicher die zuletzt geöffneten
 * Bereiche (mit ihrer zuletzt offenen Seite) und die übrigen Bereiche dieses Speichers, dazu gelöschte Bereiche, die
 * sich in MarkdownCraft zurückholen lassen.
 */
import type { AblageArt, BereichImPapierkorb, RelPfad, SpeicherEintrag } from '../../ablage/schnittstelle';
import { speicherRegister } from './ablage';
import { kalenderKennung } from '../kalender/kalenderkennung.svelte';

export interface BereichZeile {
  id: string;
  name: string;
  art: AblageArt;
  /** Zuletzt offene Seite (für den Wechsel zurück). */
  seite?: RelPfad;
  einzeldatei?: boolean;
  /** Zuletzt geöffnet; fehlt bei Bereichen, die hier noch nie offen waren. */
  zuletzt?: number;
  /**
   * Eigener Bereich des Speichers (aus `speicherbereiche()`): Er lässt sich in den Papierkorb legen. Ordner und Dateien,
   * die MarkdownCraft nur geöffnet hat, sind es nicht, auch kein Dokument im Speicher der App; für sie gibt es nur
   * "Aus der Liste entfernen".
   */
  eigen: boolean;
}

export interface SpeicherSpalte {
  eintrag: SpeicherEintrag;
  bereiche: BereichZeile[];
  /** Gelöschte Bereiche; fehlt, wo MarkdownCraft sie nicht zurückholen kann. */
  papierkorb?: BereichImPapierkorb[];
}

export async function spalteLaden(eintrag: SpeicherEintrag): Promise<SpeicherSpalte> {
  const quelle = eintrag.ablage;
  try {
    const [zuletzt, bereiche, papierkorb] = await Promise.all([
      quelle.zuletzt(),
      quelle.speicherbereiche(),
      quelle.bereichePapierkorb?.().catch((): BereichImPapierkorb[] => []),
    ]);
    const bekannt = new Set(zuletzt.map((z) => z.id));
    const eigen = new Set(bereiche.filter((b) => !b.einzeldatei).map((b) => b.id));
    return {
      eintrag,
      papierkorb,
      bereiche: [
        ...[...zuletzt].sort((a, b) => b.zuletzt - a.zuletzt).map((z): BereichZeile => ({
          id: z.id, name: z.name, art: z.art, seite: z.seite, einzeldatei: z.einzeldatei, zuletzt: z.zuletzt, eigen: eigen.has(z.id),
        })),
        ...bereiche.filter((b) => !bekannt.has(b.id)).map((b): BereichZeile => ({
          id: b.id, name: b.name, art: b.art ?? quelle.art, einzeldatei: b.einzeldatei, eigen: !b.einzeldatei,
        })),
      ],
    };
  } catch {
    return { eintrag, bereiche: [] };
  }
}

class Speicherwahl {
  private gelesen = $state.raw<SpeicherSpalte[]>([]);
  private lauf = 0;

  /**
   * Speicher mit ihren Bereichen. Der gemeinsame Kalender ist kein Bereich zum Wählen, hinein geht es über
   * die Übersicht; er fehlt, sobald MarkdownCraft ihn kennt.
   */
  get spalten(): SpeicherSpalte[] {
    const bekannt = kalenderKennung.bekannt;
    if (!bekannt.length) return this.gelesen;
    return this.gelesen.map((s) => ({ ...s, bereiche: s.bereiche.filter((b) => !bekannt.includes(b.id)) }));
  }

  /** Liest alle Speicher neu, ohne die einer anderen App (Buchseiten aus BücherFreunde); ein späterer Aufruf gewinnt. */
  async laden(): Promise<void> {
    const lauf = ++this.lauf;
    const spalten = await Promise.all(speicherRegister.liste().filter((s) => !s.fremd).map(spalteLaden));
    if (lauf === this.lauf) this.gelesen = spalten;
  }
}

export const speicherwahl = new Speicherwahl();

speicherRegister.beiAenderung(() => void speicherwahl.laden());
