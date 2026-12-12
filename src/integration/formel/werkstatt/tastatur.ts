/**
 * Ebenen der Bildschirmtastatur (iPad, Telefon) unabhängig vom Formelfeld beschrieben: 123, abc, Griechisch,
 * Relationen, Analysis, Vorlagen. Die Tasten kommen aus dem Katalog, damit Kacheln und Tasten gleich bleiben.
 */
import { TEXTE_WERKSTATT } from '../../../texte/formel-werkstatt';
import { bausteinNachId, themaNachId, type Baustein } from './katalog';

const T = TEXTE_WERKSTATT.tastatur;

export type TastenAktion = 'links' | 'rechts' | 'loeschen' | 'weiter';

export type Taste =
  | { art: 'latex'; latex: string; titel: string }
  | { art: 'vorlage'; latex: string; titel: string }
  | { art: 'aktion'; aktion: TastenAktion };

export type TastaturEbene =
  | { id: string; titel: string; art: 'tasten'; zeilen: Taste[][] }
  /** Buchstaben in deutscher Belegung, vom Feld selbst gebaut. */
  | { id: string; titel: string; art: 'buchstaben' };

const BREITE = 9;

const AKTIONEN: Taste[] = [
  { art: 'aktion', aktion: 'links' },
  { art: 'aktion', aktion: 'rechts' },
  { art: 'aktion', aktion: 'weiter' },
  { art: 'aktion', aktion: 'loeschen' },
];

function taste(b: Baustein): Taste {
  return { art: b.thema === 'vorlagen' ? 'vorlage' : 'latex', latex: b.latex, titel: b.name };
}

function zeichen(latex: string): Taste {
  return { art: 'latex', latex, titel: latex };
}

function nachIds(ids: readonly string[]): Taste[] {
  return ids.map((id) => bausteinNachId(id)).filter((b): b is Baustein => Boolean(b)).map(taste);
}

/** Tasten in Zeilen fester Breite, Bewegung und Löschen in der letzten Zeile. */
function zeilen(tasten: Taste[], breite = BREITE): Taste[][] {
  const ergebnis: Taste[][] = [];
  for (let i = 0; i < tasten.length; i += breite) ergebnis.push(tasten.slice(i, i + breite));
  ergebnis.push([...AKTIONEN]);
  return ergebnis;
}

export function tastaturEbenen(): TastaturEbene[] {
  const ziffern: Taste[][] = [
    [...['7', '8', '9'].map(zeichen), ...nachIds(['geteilt', 'plus', 'bruch', 'hoch', 'wurzel', 'rundeKlammern'])],
    [...['4', '5', '6'].map(zeichen), ...nachIds(['mal', 'minus', 'tief', 'quadrat', 'nteWurzel', 'betrag'])],
    [...['1', '2', '3'].map(zeichen), ...nachIds(['gleich', 'plusminus', 'kleiner', 'groesser', 'pi', 'unendlich'])],
    [...['0', '.', 'x', 'y', 'n'].map(zeichen), ...AKTIONEN],
  ];
  const relationen = nachIds([
    'ungleich', 'kleinerGleich', 'groesserGleich', 'ungefaehr', 'identisch', 'proportional', 'definiert', 'teilt', 'senkrecht',
    'element', 'keinElement', 'teilmenge', 'vereinigung', 'schnitt', 'differenz', 'leereMenge', 'folgt', 'aequivalent',
    'natuerlich', 'ganz', 'rational', 'reell', 'komplex', 'fuerAlle', 'existiert', 'und', 'oder',
  ]);
  return [
    { id: 'kt-ziffern', titel: T.ziffern, art: 'tasten', zeilen: ziffern },
    { id: 'kt-buchstaben', titel: T.buchstaben, art: 'buchstaben' },
    { id: 'kt-griechisch', titel: T.griechisch, art: 'tasten', zeilen: zeilen(themaNachId('griechisch').bausteine.map(taste)) },
    { id: 'kt-relationen', titel: T.relationen, art: 'tasten', zeilen: zeilen(relationen) },
    { id: 'kt-analysis', titel: T.analysis, art: 'tasten', zeilen: zeilen(themaNachId('analysis').bausteine.map(taste), 10) },
    { id: 'kt-vorlagen', titel: T.vorlagen, art: 'tasten', zeilen: zeilen(themaNachId('vorlagen').bausteine.map(taste), 4) },
  ];
}
