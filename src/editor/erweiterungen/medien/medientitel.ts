/**
 * Titel-Schreibweise der Medien (FORMAT.md): `"width=60; align=center; caption=Text"`.
 * Breite in Prozent, Höhe in Pixeln, Ausrichtung left/center/right. Standardwerte entfallen beim Schreiben,
 * unbekannte Teile bleiben wörtlich und in ihrer Reihenfolge erhalten. `caption` steht immer zuletzt und
 * darf selbst Semikolons enthalten.
 *
 * Einbettung und Anhang tragen ein Schlüsselwort vorn: `"embed; height=450"`, `"anhang"`.
 */

export type Ausrichtung = 'left' | 'center' | 'right';

export const AUSRICHTUNGEN: readonly Ausrichtung[] = ['left', 'center', 'right'];
export const STANDARD_AUSRICHTUNG: Ausrichtung = 'center';

export interface MedienTitel {
  /** Breite in Prozent (1 bis 100); null = natürliche Größe. */
  breite: number | null;
  /** Höhe in Pixeln (PDF, Einbettung); null = Standardhöhe. */
  hoehe: number | null;
  ausrichtung: Ausrichtung;
  unterschrift: string | null;
  /** Unbekannte Teile wörtlich. */
  weitere: string[];
}

export const LEERER_TITEL: MedienTitel = { breite: null, hoehe: null, ausrichtung: STANDARD_AUSRICHTUNG, unterschrift: null, weitere: [] };

const UNTERSCHRIFT = /^caption\s*=\s*/i;

function ganzzahl(wert: string, min: number, max: number): number | null {
  const treffer = /^(\d+(?:\.\d+)?)\s*(%|px)?$/i.exec(wert.trim());
  if (!treffer) return null;
  const zahl = Math.round(Number(treffer[1]));
  return zahl >= min && zahl <= max ? zahl : null;
}

function ausrichtungLesen(wert: string): Ausrichtung | null {
  const klein = wert.trim().toLowerCase();
  return (AUSRICHTUNGEN as readonly string[]).includes(klein) ? (klein as Ausrichtung) : null;
}

/** Wendet einen bekannten Schlüssel an; liefert false, wenn der Teil unbekannt oder ungültig ist. */
function schluesselAnwenden(titel: MedienTitel, schluessel: string, wert: string): boolean {
  switch (schluessel) {
    case 'width': {
      const zahl = ganzzahl(wert, 1, 100);
      if (zahl === null) return false;
      titel.breite = zahl;
      return true;
    }
    case 'height': {
      const zahl = ganzzahl(wert, 1, 100000);
      if (zahl === null) return false;
      titel.hoehe = zahl;
      return true;
    }
    case 'align': {
      const ausrichtung = ausrichtungLesen(wert);
      if (!ausrichtung) return false;
      titel.ausrichtung = ausrichtung;
      return true;
    }
    default:
      return false;
  }
}

/** Liest einen Medientitel; ein Titel ohne bekannte Schlüssel bleibt vollständig in `weitere`. */
export function titelLesen(roh: string | null | undefined): MedienTitel {
  const titel: MedienTitel = { ...LEERER_TITEL, weitere: [] };
  if (!roh) return titel;
  const teile = roh.split(';');
  for (let i = 0; i < teile.length; i += 1) {
    const teil = teile[i].trim();
    if (!teil) continue;
    if (UNTERSCHRIFT.test(teil)) {
      titel.unterschrift = teile.slice(i).join(';').trim().replace(UNTERSCHRIFT, '');
      break;
    }
    const gleich = teil.indexOf('=');
    const bekannt = gleich > 0 && schluesselAnwenden(titel, teil.slice(0, gleich).trim().toLowerCase(), teil.slice(gleich + 1));
    if (!bekannt) titel.weitere.push(teil);
  }
  return titel;
}

/** Schreibt die Teile in fester Reihenfolge; nur Abweichungen vom Standard. */
export function titelSchreiben(titel: Partial<MedienTitel>): string {
  const teile: string[] = [];
  if (titel.breite != null) teile.push(`width=${titel.breite}`);
  if (titel.hoehe != null) teile.push(`height=${titel.hoehe}`);
  if (titel.ausrichtung && titel.ausrichtung !== STANDARD_AUSRICHTUNG) teile.push(`align=${titel.ausrichtung}`);
  teile.push(...(titel.weitere ?? []));
  if (titel.unterschrift) teile.push(`caption=${titel.unterschrift.replace(/[\r\n]+/g, ' ')}`);
  return teile.join('; ');
}

export const SCHLUESSEL_EINBETTUNG = 'embed';
export const SCHLUESSEL_ANHANG = 'anhang';
export const SCHLUESSEL_TONNOTIZ = 'tonnotiz';

const SCHLUESSEL = [SCHLUESSEL_EINBETTUNG, SCHLUESSEL_ANHANG, SCHLUESSEL_TONNOTIZ] as const;

/** Erstes Wort eines Linktitels, wenn es ein Schlüsselwort ist (`embed`, `anhang`, `tonnotiz`), sonst null. */
export function titelSchluessel(roh: string | null | undefined): (typeof SCHLUESSEL)[number] | null {
  if (!roh) return null;
  const erstes = roh.split(';')[0].trim().toLowerCase();
  return SCHLUESSEL.find((s) => s === erstes) ?? null;
}

/** Rest eines Linktitels hinter dem Schlüsselwort als Medientitel. */
export function titelNachSchluessel(roh: string): MedienTitel {
  const semikolon = roh.indexOf(';');
  return titelLesen(semikolon < 0 ? '' : roh.slice(semikolon + 1));
}

export function titelMitSchluessel(schluessel: string, rest: Partial<MedienTitel>): string {
  const hinten = titelSchreiben(rest);
  return hinten ? `${schluessel}; ${hinten}` : schluessel;
}
