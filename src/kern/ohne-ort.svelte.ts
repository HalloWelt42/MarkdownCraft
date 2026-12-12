/**
 * Dokumente ohne Ort: Ein neues Dokument sichert MarkdownCraft sofort im Speicher des Browsers bzw. der App, bis
 * ein Ort gewählt ist. Diese Liste merkt sich die Kennungen solcher Sicherungen (dauerhaft auf diesem Gerät), damit
 * ein später wieder geöffnetes Dokument weiter als "noch ohne Ort" gilt: immer automatisch gesichert, "Speichern unter"
 * legt es an den gewählten Ort und die Sicherung in den Papierkorb.
 *
 * Ein Bereich kann sich auch selbst als ohne Ort ausweisen (`ohneOrt: true`, etwa die Sicherung vor dem ersten
 * Schreiben); `ohneOrtVon` fragt beides.
 */
import { SvelteSet } from 'svelte/reactivity';
import type { Arbeitsbereich } from '../ablage/schnittstelle';
import type { MitOhneOrt } from '../ablage/sicherung';

const SCHLUESSEL = 'klartext.ohneOrt';

export interface OhneOrtSpeicher {
  lesen(): string[];
  schreiben(ids: string[]): void;
}

export function lokalerOhneOrtSpeicher(): OhneOrtSpeicher {
  return {
    lesen: () => {
      try {
        const roh = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]') as unknown;
        return Array.isArray(roh) ? roh.filter((id): id is string => typeof id === 'string') : [];
      } catch {
        return [];
      }
    },
    schreiben: (ids) => {
      try {
        localStorage.setItem(SCHLUESSEL, JSON.stringify(ids));
      } catch {
        /* nicht speicherbar: gilt für diese Sitzung */
      }
    },
  };
}

export class OhneOrtListe {
  private readonly ids: SvelteSet<string>;

  constructor(private readonly speicher: OhneOrtSpeicher = lokalerOhneOrtSpeicher()) {
    this.ids = new SvelteSet(speicher.lesen());
  }

  ist(id: string): boolean {
    return this.ids.has(id);
  }

  merken(id: string): void {
    if (this.ids.has(id)) return;
    this.ids.add(id);
    this.speicher.schreiben([...this.ids]);
  }

  vergessen(id: string): void {
    if (!this.ids.delete(id)) return;
    this.speicher.schreiben([...this.ids]);
  }
}

export const ohneOrt = new OhneOrtListe();

/** Ist der Bereich ein Dokument ohne Ort (Sicherung vor oder nach dem ersten Schreiben)? */
export function ohneOrtVon(bereich: Arbeitsbereich | null | undefined, liste: OhneOrtListe = ohneOrt): boolean {
  if (!bereich) return false;
  return (bereich as Partial<MitOhneOrt>).ohneOrt === true || liste.ist(bereich.id);
}
