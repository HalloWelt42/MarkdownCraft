/**
 * Schwebendes Fenster für Menüs außerhalb des Textflusses (Slash, Link, Blockmenü, Vorschauen):
 * hängt eine Svelte-Komponente an den Seitenkörper, hält sie am Anker im Bild und schließt
 * bei Esc und Klick daneben.
 */
import { mount, unmount, type Component } from 'svelte';
import { beimAbbau } from '../abbau';
import { danebenGetippt, ebeneOeffnen } from './ebene';
import { beiSichtbaremBereich, platzieren, type Kasten, type LageOptionen } from './lage';

export interface SchwebeOptionen extends LageOptionen {
  /** Anker in Fensterkoordinaten; null schließt das Fenster (Anker verschwunden). */
  anker: () => Kasten | null;
  /** Bereiche, in denen ein Klick nicht als "daneben" zählt. */
  innen?: () => (Element | null | undefined)[];
  /** Esc schließt (aus, wenn der Editor Esc selbst behandelt, etwa bei Vorschlagslisten). */
  escSchliesst?: boolean;
  /** Klick daneben schließt. */
  klickSchliesst?: boolean;
  beiSchliessen?: () => void;
  /** Klasse des Rahmens, etwa zur Breite. */
  klasse?: string;
  /** Signal des Besitzers (Ansicht oder Editor): Bricht es ab, schließt das Fenster. Pflicht. */
  signal: AbortSignal;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Svelte-Props sind beliebige Objekte
export class Schwebend<P extends Record<string, any>> {
  readonly rahmen: HTMLDivElement;
  private instanz: ReturnType<typeof mount> | null;
  private geplant = 0;
  /** Alles, was das Fenster anmeldet, hängt hieran; Schließen heißt abbrechen. */
  private readonly zu = new AbortController();

  constructor(
    komponente: Component<P>,
    props: P,
    private readonly optionen: SchwebeOptionen,
  ) {
    this.rahmen = document.createElement('div');
    this.rahmen.className = `kt-schwebe-rahmen ${optionen.klasse ?? ''}`.trim();
    document.body.appendChild(this.rahmen);
    this.instanz = mount(komponente, { target: this.rahmen, props });
    beimAbbau(this.zu.signal, ebeneOeffnen(this.rahmen));
    this.anmelden();
    beimAbbau(optionen.signal, this.schliessen, this.zu.signal);
    this.neuPlatzieren();
  }

  get offen(): boolean {
    return this.instanz !== null;
  }

  /** Neu an den Anker setzen (nach Inhaltsänderung, Rollen, Größenänderung). */
  neuPlatzieren = (): void => {
    if (!this.offen) return;
    const anker = this.optionen.anker();
    if (!anker) {
      this.schliessen();
      return;
    }
    platzieren(this.rahmen, anker, this.optionen);
  };

  /** Neu platzieren im nächsten Bild (bündelt viele Anlässe). */
  spaeterPlatzieren = (): void => {
    cancelAnimationFrame(this.geplant);
    this.geplant = requestAnimationFrame(this.neuPlatzieren);
  };

  schliessen = (): void => {
    if (!this.instanz) return;
    const instanz = this.instanz;
    this.instanz = null;
    cancelAnimationFrame(this.geplant);
    this.zu.abort();
    void unmount(instanz);
    this.rahmen.remove();
    this.optionen.beiSchliessen?.();
  };

  private anmelden(): void {
    const { escSchliesst = true, klickSchliesst = true } = this.optionen;
    const beiZeiger = (e: PointerEvent) => {
      if (danebenGetippt(e, this.rahmen, ...(this.optionen.innen?.() ?? []))) this.schliessen();
    };
    const beiTaste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      this.schliessen();
    };
    const { signal } = this.zu;
    if (klickSchliesst) document.addEventListener('pointerdown', beiZeiger, { capture: true, signal });
    if (escSchliesst) document.addEventListener('keydown', beiTaste, { capture: true, signal });
    window.addEventListener('scroll', this.spaeterPlatzieren, { capture: true, signal });
    window.addEventListener('resize', this.spaeterPlatzieren, { signal });
    beimAbbau(signal, beiSichtbaremBereich(this.spaeterPlatzieren));
    if (typeof ResizeObserver !== 'undefined') {
      const beobachter = new ResizeObserver(this.spaeterPlatzieren);
      beobachter.observe(this.rahmen);
      beimAbbau(signal, () => beobachter.disconnect());
    }
  }
}
