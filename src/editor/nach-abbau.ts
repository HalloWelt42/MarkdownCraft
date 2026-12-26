/**
 * Editor nach dem Abbau: Nach `zerstoeren` hat keine Methode der Schnittstelle mehr eine Wirkung, und keine
 * wirft. Eine Ausnahme im Abbau einer Seite bräche den Aufbau der nächsten ab (so entstand), und eine stille
 * Änderung am abgehängten Zustand (neuer Inhalt, anderer Modus) gälte für einen Editor, den es nicht mehr gibt.
 *
 * Die Regel steht hier an einer Stelle für jede Methode. Der Typ verlangt einen Eintrag für jede Methode von
 * `MarkdownCraftEditor`, auch für die freiwilligen; `nachAbbauOhneWirkung` setzt sie an der Umsetzung durch. Sie gilt für die
 * Methoden, nicht für das Feld `tiptap`: Wer darüber geht, umgeht sie (siehe `MarkdownCraftEditor.tiptap`).
 */
import type { MarkdownCraftEditor } from './vertrag';

/** Namen aller Methoden von `MarkdownCraftEditor`, auch der freiwilligen. */
export type EditorMethode = {
  [Name in keyof MarkdownCraftEditor]-?: NonNullable<MarkdownCraftEditor[Name]> extends (...argumente: never[]) => unknown ? Name : never;
}[keyof MarkdownCraftEditor];

type Methode<Name extends EditorMethode> = NonNullable<MarkdownCraftEditor[Name]>;

/** Liest weiter den Stand beim Abbau (der Editor ändert sich nicht mehr), etwa das Markdown für ein spätes Speichern. */
export const LIEST_WEITER = 'liest weiter';

/** Ohne Wirkung: liefert nur das Ergebnis, das ein abgebauter Editor gibt. */
type OhneWirkung<Name extends EditorMethode> = (...argumente: Parameters<Methode<Name>>) => ReturnType<Methode<Name>>;

const nichts = (): void => undefined;
const nein = (): boolean => false;
const abmelden = (): (() => void) => nichts;

/** Was jede Methode nach dem Abbau tut. */
export const NACH_DEM_ABBAU: { [Name in EditorMethode]: typeof LIEST_WEITER | OhneWirkung<Name> } = {
  markdown: LIEST_WEITER,
  geaendert: LIEST_WEITER,
  gliederung: LIEST_WEITER,
  blockAlsMarkdown: LIEST_WEITER,
  // Der Schalter der Linkvorschau hängt am Editor, nicht nur am Text: Abgebaut gibt es keinen mehr.
  linkVorschau: () => null,
  klappStand: LIEST_WEITER,
  kommentarStellen: LIEST_WEITER,
  kommentarAnker: LIEST_WEITER,
  setzeMarkdown: nichts,
  setzeVorspann: nichts,
  inhaltErsetzen: nichts,
  // Abgebaut gibt es nichts mehr vorzulesen und nichts zu hinterlegen.
  vorlesetext: () => ({ text: '', spannen: [] }),
  mitlesen: nichts,
  alsGespeichertMarkieren: nichts,
  setzeModus: nichts,
  springeZu: nichts,
  linkVorschauSchalten: nein,
  kontextmenue: nein,
  alleKlappen: nichts,
  weitersuchen: nein,
  setzeTastatur: nichts,
  setzeFokus: nichts,
  textEinfuegen: nichts,
  absatz: nichts,
  linkZiehen: () => null,
  kommentareSetzen: nichts,
  kommentarZeigen: nichts,
  kommentarBeginnen: nein,
  kommentarBeenden: nichts,
  fokus: nichts,
  // Nichts ist mehr offen: Ein Wechsel der Seite darf weitergehen.
  eingabenUebernehmen: () => Promise.resolve(true),
  eingabenVerwerfen: nichts,
  eingabenFesthalten: nichts,
  eingabeFokussieren: nichts,
  // Mit der Ansicht sind ihre Eingaben fort: nichts mehr zu merken, nichts mehr einzusetzen.
  eingabenEntwuerfe: () => [],
  entwuerfeEinsetzen: nichts,
  zerstoeren: nichts,
  beiAenderung: abmelden,
  beiZustand: abmelden,
};

/**
 * Setzt `NACH_DEM_ABBAU` an `editor` durch: Jede Methode, die nicht nur liest, fragt bei jedem Aufruf `abgebaut` und
 * liefert danach das Ergebnis ohne Wirkung. Einmal im Konstruktor der Umsetzung aufrufen.
 */
export function nachAbbauOhneWirkung(editor: MarkdownCraftEditor, abgebaut: () => boolean): void {
  const methoden = editor as unknown as Record<string, unknown>;
  for (const [name, regel] of Object.entries(NACH_DEM_ABBAU)) {
    const methode = methoden[name];
    if (regel === LIEST_WEITER || typeof methode !== 'function') continue;
    const ohneWirkung = regel as (...argumente: unknown[]) => unknown;
    methoden[name] = (...argumente: unknown[]) => (abgebaut() ? ohneWirkung(...argumente) : methode.apply(editor, argumente));
  }
}
