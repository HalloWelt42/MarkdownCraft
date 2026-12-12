/**
 * Auswahlliste für Emoji als Raster. Pfeiltasten bewegen, Enter oder Tab setzt ein, Escape schließt.
 * Im Editor schwebt das Raster unter der Schreibmarke, folgt ihr beim Rollen und bleibt im sichtbaren Bereich
 * (gemeinsame Lage `menues/lage.ts`: über der Bildschirmtastatur, ohne Platz unten darüber); es meldet sich als offene
 * Fläche an, Griffe weichen ihm (`menues/ebene.ts`). Ohne Anfrage stehen die zuletzt gewählten Zeichen vorn. Dasselbe Raster steht in der Wahl des Seitensymbols, dort in einer eigenen Fläche.
 */
import { beimAbbau } from '../../../abbau';
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import type { EmojiItem } from '@tiptap/extension-emoji';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { emojiZuletzt } from '../emoji-daten';
import { element } from './dom';
import { beiSichtbaremBereich, platzieren } from '../../../menues/lage';
import { ebeneOeffnen } from '../../../menues/ebene';
import './emoji-auswahl.css';

export const EMOJI_SPALTEN = 8;

/** Ein Abschnitt des Rasters, etwa "Zuletzt"; ohne Titel steht er ohne Überschrift. */
export interface EmojiAbschnitt {
  titel?: string;
  eintraege: EmojiItem[];
}

/** Abschnitte ohne Anfrage: zuletzt gewählt, dann die übrigen Treffer; mit Anfrage nur die Treffer. */
export function emojiAbschnitte(anfrage: string, treffer: EmojiItem[]): EmojiAbschnitt[] {
  const zuletzt = anfrage.trim() === '' ? emojiZuletzt() : [];
  if (zuletzt.length === 0) return [{ eintraege: treffer }];
  return [
    { titel: TEXTE_MEDIEN.emoji.zuletzt, eintraege: zuletzt },
    { titel: TEXTE_MEDIEN.emoji.gesichter, eintraege: treffer },
  ];
}

export class EmojiRaster {
  readonly element: HTMLElement;
  private abschnitte: EmojiAbschnitt[] = [];
  private gewaehlt = 0;
  private waehlen: (eintrag: EmojiItem) => void = () => undefined;
  private anker: (() => DOMRect | null) | null = null;

  /** `schwebend`: eigene Fläche unter der Schreibmarke (Editor); sonst steht das Raster in der Fläche, die es aufnimmt. */
  constructor(schwebend = true) {
    this.element = element('div', { klasse: schwebend ? 'kt-emoji-raster kt-schwebend kt-emoji-auswahl' : 'kt-emoji-raster', attribute: { role: 'listbox' } });
    this.element.style.setProperty('--kt-emoji-spalten', String(EMOJI_SPALTEN));
  }

  zeigen(abschnitte: EmojiAbschnitt[], waehlen: (eintrag: EmojiItem) => void): void {
    this.abschnitte = abschnitte.filter((a) => a.eintraege.length > 0);
    this.waehlen = waehlen;
    this.gewaehlt = 0;
    this.zeichnen();
  }

  setzen(props: SuggestionProps<EmojiItem>): void {
    this.zeigen(emojiAbschnitte(props.query, props.items), (eintrag) => props.command(eintrag));
    this.anker = props.clientRect ?? null;
    this.platzieren();
  }

  private get anzahl(): number {
    return this.abschnitte.reduce((summe, a) => summe + a.eintraege.length, 0);
  }

  private zeichnen(): void {
    if (this.anzahl === 0) {
      this.element.replaceChildren(element('div', { klasse: 'kt-gedimmt kt-klein kt-emoji-leer', text: TEXTE_MEDIEN.emoji.keineTreffer }));
      return;
    }
    let index = 0;
    this.element.replaceChildren(
      ...this.abschnitte.map((abschnitt) => {
        const gruppe = element('div', { klasse: 'kt-emoji-gruppe', attribute: abschnitt.titel ? { role: 'group', 'aria-label': abschnitt.titel } : { role: 'presentation' } });
        if (abschnitt.titel) gruppe.append(element('div', { klasse: 'kt-emoji-abschnitt kt-gedimmt kt-klein', text: abschnitt.titel, attribute: { 'aria-hidden': 'true' } }));
        gruppe.append(...abschnitt.eintraege.map((eintrag) => this.knopf(eintrag, index++)));
        return gruppe;
      }),
    );
    this.element.querySelector('.kt-emoji-eintrag.gewaehlt')?.scrollIntoView?.({ block: 'nearest' });
  }

  private knopf(eintrag: EmojiItem, index: number): HTMLButtonElement {
    const kurz = eintrag.shortcodes[0] ?? (eintrag.name !== eintrag.emoji ? eintrag.name : '');
    const knopf = element('button', {
      klasse: `kt-emoji-eintrag${index === this.gewaehlt ? ' gewaehlt' : ''}`,
      text: eintrag.emoji ?? '',
      titel: kurz ? `:${kurz}:` : (eintrag.emoji ?? ''),
      attribute: { type: 'button', role: 'option', 'aria-selected': String(index === this.gewaehlt) },
    });
    knopf.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
    knopf.addEventListener('click', () => this.waehlen(eintrag));
    return knopf;
  }

  /** An die Schreibmarke, wo sie jetzt steht, ganz im sichtbaren Bereich (nach Rollen, Fenstergröße, Tastatur, Zoomen). */
  readonly platzieren = (): void => {
    const rechteck = this.anker?.();
    if (rechteck) platzieren(this.element, rechteck, { seite: 'unten' });
  };

  /** Stelle des gewählten Eintrags eine Reihe tiefer oder höher, über Abschnitte hinweg in derselben Spalte. */
  private senkrecht(richtung: 1 | -1): number {
    const laengen = this.abschnitte.map((a) => a.eintraege.length);
    const anfang = (a: number) => laengen.slice(0, a).reduce((summe, l) => summe + l, 0);
    let a = 0;
    let stelle = this.gewaehlt;
    while (a < laengen.length - 1 && stelle >= laengen[a]) stelle -= laengen[a++];
    const spalte = stelle % EMOJI_SPALTEN;
    const ziel = stelle + richtung * EMOJI_SPALTEN;
    if (ziel >= 0 && ziel < laengen[a]) return anfang(a) + ziel;
    if (richtung === 1) {
      // Eine kürzere letzte Reihe im selben Abschnitt: auf ihren letzten Eintrag.
      if (Math.floor(stelle / EMOJI_SPALTEN) < Math.floor((laengen[a] - 1) / EMOJI_SPALTEN)) return anfang(a) + laengen[a] - 1;
      return a + 1 < laengen.length ? anfang(a + 1) + Math.min(spalte, laengen[a + 1] - 1) : this.gewaehlt;
    }
    if (a === 0) return this.gewaehlt;
    const letzteReihe = Math.floor((laengen[a - 1] - 1) / EMOJI_SPALTEN) * EMOJI_SPALTEN;
    return anfang(a - 1) + Math.min(letzteReihe + spalte, laengen[a - 1] - 1);
  }

  taste(ereignis: KeyboardEvent): boolean {
    const anzahl = this.anzahl;
    if (ereignis.key === 'Escape') return false;
    if (anzahl === 0) return false;
    const neu: Record<string, () => number> = {
      ArrowRight: () => this.gewaehlt + 1,
      ArrowLeft: () => this.gewaehlt - 1,
      ArrowDown: () => this.senkrecht(1),
      ArrowUp: () => this.senkrecht(-1),
    };
    if (ereignis.key in neu) {
      this.gewaehlt = Math.min(anzahl - 1, Math.max(0, neu[ereignis.key]()));
      this.zeichnen();
      return true;
    }
    if (ereignis.key === 'Enter' || ereignis.key === 'Tab') {
      const eintrag = this.abschnitte.flatMap((a) => a.eintraege)[this.gewaehlt];
      if (eintrag) this.waehlen(eintrag);
      return true;
    }
    return false;
  }
}

/** Darstellung für `suggestion.render` der Emoji-Erweiterung. */
export function emojiAuswahl() {
  let raster: EmojiRaster | null = null;
  /** Offen bis `onExit` (auch beim Abbau des Editors, das Vorschlags-Plugin ruft es dann); Raster und Listener hängen daran. */
  let offen: AbortController | null = null;
  return {
    onStart: (props: SuggestionProps<EmojiItem>) => {
      const neu = new EmojiRaster();
      raster = neu;
      offen = new AbortController();
      const { signal } = offen;
      document.body.append(neu.element);
      window.addEventListener('scroll', neu.platzieren, { capture: true, signal });
      window.addEventListener('resize', neu.platzieren, { signal });
      beimAbbau(signal, ebeneOeffnen(neu.element));
      beimAbbau(signal, beiSichtbaremBereich(neu.platzieren));
      beimAbbau(signal, () => neu.element.remove());
      neu.setzen(props);
    },
    onUpdate: (props: SuggestionProps<EmojiItem>) => raster?.setzen(props),
    onKeyDown: ({ event }: SuggestionKeyDownProps) => raster?.taste(event) ?? false,
    onExit: () => {
      offen?.abort();
      offen = null;
      raster = null;
    },
  };
}
