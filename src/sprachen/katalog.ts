/**
 * Kataloge der Oberfläche: je Datei in `src/texte` ein Katalog je Sprache, `src/sprachen/<sprache>/<bereich>.json`,
 * flach von Schlüssel (Pfad in der Schnittstelle, etwa `T.einzel.gespeichertAls`) zu Wortlaut im ICU-Format; Listen von
 * Suchwörtern stehen als Liste darin.
 *
 * Die Dateien in `src/texte` bleiben die typisierte Schnittstelle: `T.einzel.gespeichertAls(name)` ruft
 * `m('T.einzel.gespeichertAls', { name })`. Ein unbekannter Schlüssel ist ein Fehler im Code und wirft.
 *
 * Geladen wird nur die Sprache der Sitzung: Jede Sprache ist ein eigener Baustein (`src/sprachen/<sprache>/index.ts`,
 * im Bau ein eigenes Skript), den dieses Modul vor allem anderen lädt. Weil es darauf wartet (`await` auf oberster
 * Ebene), stehen die Texte bereit, bevor ein Modul in `src/texte` sie liest; die Aufrufer merken davon nichts. Ohne Netz
 * hält der Vorrat die Bausteine aller Sprachen bereit, damit auch ein Wechsel der Sprache unterwegs geht. Fehlt einer
 * Sprache ein Text, gilt der deutsche, wenn er geladen ist; vollständig sind die Sprachen durch Prüfung 1 in
 * tests/sprachen.test.ts.
 */
import { EIGENER_FORMATIERER, type NachrichtenFormatierer, type NachrichtenWerte } from './nachricht';
import { QUELLSPRACHE, sprache, type Sprache } from './sprachen';

export type KatalogWert = string | readonly string[];
export type Katalog = Readonly<Record<string, KatalogWert>>;

/** Je Sprache ein Baustein mit allen Katalogen dieser Sprache, geladen erst bei Bedarf. */
const BAUSTEINE = import.meta.glob<{ kataloge: Readonly<Record<string, Katalog>> }>('./*/index.ts');

const geladen: Record<string, Readonly<Record<string, Katalog>>> = {};

/** Die geladenen Kataloge: Sprache, Bereich, Katalog. */
export const KATALOGE: Readonly<Record<string, Readonly<Record<string, Katalog>>>> = geladen;

/** Lädt die Kataloge einer Sprache (einmal); danach liest `katalog(bereich, s)` sie ohne Warten. */
export async function katalogeLaden(s: Sprache): Promise<void> {
  if (geladen[s]) return;
  const laden = BAUSTEINE[`./${s}/index.ts`];
  if (!laden) throw new Error(`Für die Sprache ${s} gibt es keine Kataloge`);
  geladen[s] = (await laden()).kataloge;
}

await katalogeLaden(sprache());

let formatierer: NachrichtenFormatierer = EIGENER_FORMATIERER;

/** Tauscht den Formatierer (etwa gegen intl-messageformat); Kataloge und Aufrufer bleiben, wie sie sind. */
export function formatiererSetzen(f: NachrichtenFormatierer): void {
  formatierer = f;
}

export interface Texte {
  /** Wortlaut zu `schluessel` in der Sprache der Sitzung, mit eingesetzten Werten. */
  m(schluessel: string, werte?: NachrichtenWerte): string;
  /** Liste von Wörtern zu `schluessel`, etwa Suchwörter eines Befehls. */
  ml(schluessel: string): string[];
}

function eintrag(bereich: string, schluessel: string, s: Sprache): KatalogWert {
  const wert = geladen[s]?.[bereich]?.[schluessel] ?? geladen[QUELLSPRACHE]?.[bereich]?.[schluessel];
  if (wert === undefined) throw new Error(`Text ${bereich}:${schluessel} steht in keinem geladenen Katalog (${s})`);
  return wert;
}

/** Die Texte eines Bereichs (Name der Datei in `src/texte` ohne Endung) in der Sprache `s`, sonst der Sitzung. */
export function katalog(bereich: string, s?: Sprache): Texte {
  const welche = () => s ?? sprache();
  return {
    m(schluessel, werte) {
      const wert = eintrag(bereich, schluessel, welche());
      if (typeof wert !== 'string') throw new Error(`Text ${bereich}:${schluessel} ist eine Liste`);
      return formatierer.formatieren(wert, werte, welche());
    },
    ml(schluessel) {
      const wert = eintrag(bereich, schluessel, welche());
      if (typeof wert === 'string') throw new Error(`Text ${bereich}:${schluessel} ist keine Liste`);
      return [...wert];
    },
  };
}
