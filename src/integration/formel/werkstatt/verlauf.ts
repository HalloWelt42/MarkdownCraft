/**
 * Zuletzt genutzte Bausteine, Favoriten und offene LaTeX-Ansicht der Formel-Werkstatt, je Gerät im Speicher des
 * Browsers; dazu, ob der Stift an ist, und der gewählte Zeichenvorrat. Ohne Speicher (privates Fenster,
 * gesperrt) gilt alles nur für diese Sitzung.
 */
import { istZeichenvorrat, type Zeichenvorrat } from '../../../handschrift/schreiben/zeichen';

/** Wie viele zuletzt genutzte Bausteine die Werkstatt zeigt. */
export const ZULETZT_ANZAHL = 12;

const SCHLUESSEL = 'klartext.formel-werkstatt';

export interface WerkstattSpeicher {
  lesen(): string | null;
  schreiben(wert: string): void;
}

export const BROWSER_SPEICHER: WerkstattSpeicher = {
  lesen: () => {
    try {
      return localStorage.getItem(SCHLUESSEL);
    } catch {
      return null;
    }
  },
  schreiben: (wert) => {
    try {
      localStorage.setItem(SCHLUESSEL, wert);
    } catch {
      /* nicht speicherbar, gilt für diese Sitzung */
    }
  },
};

interface Stand {
  zuletzt: string[];
  favoriten: string[];
  latexOffen: boolean;
  /** Stift an: Die Werkstatt öffnet mit der Schreibfläche (wenn es den Stift hier gibt). */
  stiftOffen: boolean;
  /** Zeichenvorrat der Schreibfläche; ohne Wahl gilt die Vorgabe (`ZEICHENFELD.vorrat`). */
  zeichenvorrat: Zeichenvorrat | null;
}

function textListe(wert: unknown): string[] {
  return Array.isArray(wert) ? wert.filter((x): x is string => typeof x === 'string') : [];
}

export class WerkstattVerlauf {
  private stand: Stand;

  /** `bekannt` filtert Kennungen, die es im Katalog nicht mehr gibt. */
  constructor(
    private readonly speicher: WerkstattSpeicher = BROWSER_SPEICHER,
    bekannt: (id: string) => boolean = () => true,
  ) {
    let roh: Partial<Stand> = {};
    try {
      roh = JSON.parse(speicher.lesen() ?? '{}') as Partial<Stand>;
    } catch {
      roh = {};
    }
    this.stand = {
      zuletzt: textListe(roh.zuletzt).filter(bekannt).slice(0, ZULETZT_ANZAHL),
      favoriten: textListe(roh.favoriten).filter(bekannt),
      latexOffen: typeof roh.latexOffen === 'boolean' ? roh.latexOffen : true,
      stiftOffen: roh.stiftOffen === true,
      zeichenvorrat: istZeichenvorrat(roh.zeichenvorrat) ? roh.zeichenvorrat : null,
    };
  }

  get zuletzt(): readonly string[] {
    return this.stand.zuletzt;
  }

  get favoriten(): readonly string[] {
    return this.stand.favoriten;
  }

  get latexOffen(): boolean {
    return this.stand.latexOffen;
  }

  set latexOffen(offen: boolean) {
    this.stand.latexOffen = offen;
    this.sichern();
  }

  get stiftOffen(): boolean {
    return this.stand.stiftOffen;
  }

  set stiftOffen(offen: boolean) {
    this.stand.stiftOffen = offen;
    this.sichern();
  }

  get zeichenvorrat(): Zeichenvorrat | null {
    return this.stand.zeichenvorrat;
  }

  set zeichenvorrat(vorrat: Zeichenvorrat | null) {
    this.stand.zeichenvorrat = vorrat;
    this.sichern();
  }

  /** Baustein wurde eingesetzt: nach vorn, doppelte entfallen. */
  benutzt(id: string): void {
    this.stand.zuletzt = [id, ...this.stand.zuletzt.filter((x) => x !== id)].slice(0, ZULETZT_ANZAHL);
    this.sichern();
  }

  istFavorit(id: string): boolean {
    return this.stand.favoriten.includes(id);
  }

  /** Schaltet den Favoriten um; liefert den neuen Zustand. */
  favoritUmschalten(id: string): boolean {
    const an = !this.istFavorit(id);
    this.stand.favoriten = an ? [...this.stand.favoriten, id] : this.stand.favoriten.filter((x) => x !== id);
    this.sichern();
    return an;
  }

  private sichern(): void {
    this.speicher.schreiben(JSON.stringify(this.stand));
  }
}
