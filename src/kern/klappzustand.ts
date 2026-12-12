/**
 * Klappzustand je Gerät: welche Überschriften und Aufklapper einer Seite abweichend von der Vorgabe zu-
 * oder aufgeklappt sind. Liegt als Zustand je Seite im Speicher des Browsers bzw. der App (`seitenzustand.ts`) und
 * zieht dort beim Umbenennen und Verschieben mit; die Datei bleibt unverändert. Fehlt der Speicher (privates
 * Fenster, gesperrt), gilt der Zustand nur, solange die Seite offen ist.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { KlappSpeicher } from '../editor/vertrag';
import { lokalerSpeicher, seitenEintrag, seitenSchluessel, type SeitenAblage, type SeitenOrt } from './seitenzustand';

export function klappSchluessel(bereichId: string, pfad: RelPfad): string {
  return seitenSchluessel('klappen', bereichId, pfad);
}

function istZustand(wert: unknown): wert is Record<string, boolean> {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert) && Object.values(wert).every((z) => typeof z === 'boolean');
}

/** Speicher für eine Seite; Lesen und Schreiben scheitern nie nach außen. */
export function klappSpeicher(bereichId: string, pfad: RelPfad, speicher: SeitenAblage | null = lokalerSpeicher()): KlappSpeicher {
  const eintrag = seitenEintrag('klappen', bereichId, pfad, speicher);
  return {
    lesen() {
      const wert = eintrag.lesen();
      return istZustand(wert) ? wert : {};
    },
    schreiben(zustand) {
      eintrag.schreiben(Object.keys(zustand).length === 0 ? null : zustand);
    },
  };
}

/**
 * Speicher für die offene Seite: Der Ort wird bei jedem Lesen und Schreiben neu erfragt, nicht beim Öffnen festgelegt.
 * Umbenennen und Verschieben ändern den Pfad am selben Dokument, und ein Entwurf bekommt beim ersten Speichern einen
 * Ort; geschrieben wird immer am jetzigen. Ohne Ort liegt der Zustand im Speicher der Sitzung.
 */
export function klappSpeicherFuer(ort: () => SeitenOrt): KlappSpeicher {
  const jetzt = () => {
    const o = ort();
    return klappSpeicher(o.bereichId, o.pfad, o.speicher);
  };
  return {
    lesen: () => jetzt().lesen(),
    schreiben: (zustand) => jetzt().schreiben(zustand),
  };
}
