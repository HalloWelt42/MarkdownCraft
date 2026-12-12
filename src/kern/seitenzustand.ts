/**
 * Zustand je Seite auf diesem Gerät: was sich eine Seite im Speicher des Browsers bzw. der App merkt, ohne
 * dass die Datei sich ändert. Je Art, Bereich und Seite ein Eintrag als JSON unter `<vorsilbe><bereich>:<pfad>`.
 *
 * Eine Wahrheit für alle Arten: Schlüssel, sicheres Lesen und Schreiben, der Umzug und das Übernehmen. Benennt jemand
 * eine Seite um oder verschiebt sie (auch einen ganzen Ordner samt Unterseiten, auch nicht offene Seiten), zieht der
 * Zustand jeder Art an den neuen Ort. Bekommt die offene Seite einen neuen Ort (Speichern unter, erstes Speichern eines
 * Entwurfs), übernimmt der neue Ort jede Art, die er noch nicht hat; der alte behält seinen Zustand. Löschen räumt
 * nichts auf: Eine Seite aus dem Papierkorb findet ihren Zustand wieder.
 *
 * Neue Arten tragen sich in `VORSILBEN` ein und ziehen damit von selbst mit.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { Umzug } from './ereignisse';
import { pfadNachHandlung } from './seitenpfade';

/** Arten von Zustand je Seite und ihre Vorsilbe im Speicher; die Vorsilben bleiben, wie sie sind (gespeicherte Daten). */
const VORSILBEN = {
  /** Zu- und aufgeklappte Überschriften und Aufklapper (`klappzustand.ts`). */
  klappen: 'klartext.klappen.',
  /** Breite der Seite (`seitenbreite.ts`). */
  breite: 'klartext.breite.',
} as const;

export type SeitenzustandArt = keyof typeof VORSILBEN;

export type SeitenAblage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Ablage, deren Schlüssel sich aufzählen lassen (für den Umzug). */
export type DurchsuchbareAblage = SeitenAblage & Pick<Storage, 'length' | 'key'>;

export function seitenSchluessel(art: SeitenzustandArt, bereichId: string, pfad: RelPfad): string {
  return `${VORSILBEN[art]}${bereichId}:${pfad}`;
}

/** Eintrag einer Seite; Lesen und Schreiben scheitern nie nach außen. */
export interface SeitenEintrag {
  /** Gespeicherter Wert, ungeprüft; null ohne Eintrag oder wenn er nicht lesbar ist. */
  lesen(): unknown;
  /** null entfernt den Eintrag. */
  schreiben(wert: unknown): void;
}

export function seitenEintrag(art: SeitenzustandArt, bereichId: string, pfad: RelPfad, speicher: SeitenAblage | null = lokalerSpeicher()): SeitenEintrag {
  const schluessel = seitenSchluessel(art, bereichId, pfad);
  return {
    lesen() {
      try {
        return JSON.parse(speicher?.getItem(schluessel) ?? 'null') as unknown;
      } catch {
        return null;
      }
    },
    schreiben(wert) {
      try {
        if (wert === null || wert === undefined) speicher?.removeItem(schluessel);
        else speicher?.setItem(schluessel, JSON.stringify(wert));
      } catch {
        /* nicht speicherbar: gilt, solange die Seite offen ist */
      }
    },
  };
}

/** Schlüssel aller Einträge eines Bereichs, jeder Art, samt dem Pfad der Seite. */
function eintraegeImBereich(bereichId: string, speicher: DurchsuchbareAblage): { schluessel: string; art: SeitenzustandArt; pfad: RelPfad }[] {
  const liste: { schluessel: string; art: SeitenzustandArt; pfad: RelPfad }[] = [];
  for (let i = 0; i < speicher.length; i++) {
    const schluessel = speicher.key(i);
    if (!schluessel) continue;
    for (const art of Object.keys(VORSILBEN) as SeitenzustandArt[]) {
      const vorsilbe = `${VORSILBEN[art]}${bereichId}:`;
      if (schluessel.startsWith(vorsilbe)) liste.push({ schluessel, art, pfad: schluessel.slice(vorsilbe.length) });
    }
  }
  return liste;
}

/**
 * Nach Umbenennen oder Verschieben im Bereich (auch eines Ordners samt Unterseiten, auch nicht offener Seiten) zieht
 * der Zustand jeder Art an den neuen Ort. Ein Eintrag am neuen Ort wird dabei ersetzt: Die Seite, die jetzt dort liegt,
 * ist die umgezogene.
 *
 * Erst werden alle Werte gelesen, dann geschrieben, zuletzt die alten Orte geräumt: So hängt nichts an der Reihenfolge
 * (ein Ziel, das selbst umzieht, etwa beim Tausch zweier Namen), und scheitert das Schreiben eines Eintrags (Speicher
 * voll), bleibt er am alten Ort, während alle anderen umziehen.
 */
export function seitenzustandNachUmzug(bereichId: string, umzuege: readonly Umzug[], speicher: DurchsuchbareAblage | null = lokalerSpeicher()): void {
  if (!speicher) return;
  let wechsel: { alt: string; neu: string; wert: string }[];
  try {
    wechsel = eintraegeImBereich(bereichId, speicher).flatMap(({ schluessel, art, pfad }) => {
      const ziel = umzugsZiel(pfad, umzuege);
      const wert = ziel === null ? null : speicher.getItem(schluessel);
      return ziel === null || wert === null ? [] : [{ alt: schluessel, neu: seitenSchluessel(art, bereichId, ziel), wert }];
    });
  } catch {
    return; /* nicht lesbar: Der Zustand bleibt am alten Ort */
  }
  const belegt = new Set<string>();
  for (const w of wechsel) {
    try {
      speicher.setItem(w.neu, w.wert);
      belegt.add(w.neu);
    } catch {
      /* nicht speicherbar: Dieser Eintrag bleibt am alten Ort */
    }
  }
  for (const w of wechsel) {
    if (!belegt.has(w.neu) || belegt.has(w.alt)) continue;
    try {
      speicher.removeItem(w.alt);
    } catch {
      /* bleibt zusätzlich am alten Ort */
    }
  }
}

/** Neuer Pfad nach dem ersten passenden Umzug (wie der Umzug im Arbeitsbereich); null, wenn die Seite bleibt. */
export function umzugsZiel(pfad: RelPfad, umzuege: readonly Umzug[]): RelPfad | null {
  const neu = pfadNachHandlung(pfad, umzuege);
  return neu === pfad ? null : neu;
}

// ---------- Ort einer Seite und Übernehmen ----------

/**
 * Wo der Zustand einer Seite liegt: im Speicher des Browsers bzw. der App unter Bereich und Pfad oder, für eine Seite
 * ohne Ort (Entwurf), in einem Speicher nur für die Sitzung (`sitzungsAblage`, Bereich und Pfad leer).
 */
export interface SeitenOrt {
  readonly speicher: SeitenAblage | null;
  readonly bereichId: string;
  readonly pfad: RelPfad;
  /** Entwurf ohne Ort: Der Zustand gilt nur, solange die Seite offen ist. */
  readonly ohneOrt: boolean;
}

/** Ort im Speicher des Browsers bzw. der App. */
export function seitenOrtImSpeicher(bereichId: string, pfad: RelPfad, speicher: SeitenAblage | null = lokalerSpeicher()): SeitenOrt {
  return { speicher, bereichId, pfad, ohneOrt: false };
}

/** Ort einer Seite ohne Ort (Entwurf): ihr Speicher nur für die Sitzung. */
export function seitenOrtOhneOrt(sitzung: SeitenAblage): SeitenOrt {
  return { speicher: sitzung, bereichId: '', pfad: '', ohneOrt: true };
}

export function gleicherOrt(a: SeitenOrt, b: SeitenOrt): boolean {
  return a.speicher === b.speicher && a.bereichId === b.bereichId && a.pfad === b.pfad;
}

/** Speicher nur für die Sitzung, mit derselben Schnittstelle wie der des Browsers. */
export function sitzungsAblage(): DurchsuchbareAblage {
  const daten = new Map<string, string>();
  return {
    get length() {
      return daten.size;
    },
    key: (i) => [...daten.keys()][i] ?? null,
    getItem: (k) => daten.get(k) ?? null,
    setItem: (k, v) => void daten.set(k, String(v)),
    removeItem: (k) => void daten.delete(k),
  };
}

/**
 * Die offene Seite liegt jetzt an einem neuen Ort: Der neue Ort übernimmt jede Art, die er noch nicht hat; eine eigene
 * behält er. Der alte Ort bleibt, wie er ist (Speichern unter legt eine zweite Seite an); Umzüge räumt
 * `seitenzustandNachUmzug` auf.
 */
export function seitenzustandUebernehmen(von: SeitenOrt, nach: SeitenOrt): void {
  if (gleicherOrt(von, nach) || !von.speicher || !nach.speicher) return;
  for (const art of Object.keys(VORSILBEN) as SeitenzustandArt[]) {
    try {
      const wert = von.speicher.getItem(seitenSchluessel(art, von.bereichId, von.pfad));
      const ziel = seitenSchluessel(art, nach.bereichId, nach.pfad);
      if (wert !== null && nach.speicher.getItem(ziel) === null) nach.speicher.setItem(ziel, wert);
    } catch {
      /* nicht lesbar oder nicht speicherbar: Diese Art bleibt nur am alten Ort */
    }
  }
}

/** Speicher des Browsers bzw. der App; null, wenn er fehlt oder gesperrt ist (privates Fenster). */
export function lokalerSpeicher(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
