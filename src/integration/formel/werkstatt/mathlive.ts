/**
 * Strukturfeld der Formel-Werkstatt mit MathLive (MIT). MathLive wird erst beim Öffnen der Werkstatt geladen
 * (eigener Bündelteil) und arbeitet ohne Netz: Die Schriften sind dieselben wie die von KaTeX, deren Stil vorher
 * geladen wird, MathLive selbst lädt keine Schriften (`fontsDirectory = null`) und keine Klänge.
 *
 * Angepasst für MarkdownCraft:
 * - Kürzel des Feldes, deren Ergebnis KaTeX nicht setzen kann, entfallen; die eigenen Kürzel kommen dazu.
 * - Tab und Umschalt+Tab springen zum nächsten bzw. vorigen Platzhalter.
 * - Wahltaste-Kürzel mit Buchstaben entfallen, weil sie auf deutschen Tastaturen Zeichen wie `@`, `~`, `\`
 *   oder `|` verdecken. Escape verlässt das Feld nicht in den LaTeX-Modus, es gehört der Werkstatt.
 * - Ausgabe in der wörtlichen Schreibweise unveränderter Teile, ohne leere Platzhalter und mit KaTeX-tauglichen
 *   Befehlen (`vertraeglich.ts`).
 * - Stellen für den Stift: Auswahl als Bereich der Offsets von MathLive mit dem Stand der Formel; Ersetzen
 *   meldet keine Eingabe und lässt die Auswahl, wo sie war (`stelle.ts`).
 * - Alles, was die Werkstatt einsetzt (Bausteine, Stift), kommt als Formel ins Feld (`alsFormelEinsetzen`).
 * - Getipptes in einem gewählten Platzhalter eines Textteils bleibt Text (`inTextPlatzhalterTippen`).
 */
import type {
  InlineShortcutDefinitions, InsertOptions, Keybinding, MathfieldElement, VirtualKeyboardKeycap, VirtualKeyboardLayout,
} from 'mathlive';
import { TEXTE_WERKSTATT } from '../../../texte/formel-werkstatt';
import { katexLaden } from '../katex';
import type { FeldStelle, FormelFeld, FormelFeldFabrik, FormelFeldOptionen } from './feld';
import { alsMuster } from './platzhalter';
import { bereichVerschieben, type Bereich } from './stelle';
import type { Taste, TastaturEbene } from './tastatur';
import { katexTauglich } from './vertraeglich';
import { sprache } from '../../../sprachen/sprachen';

type MathliveModul = typeof import('mathlive');
type Katex = Awaited<ReturnType<typeof katexLaden>>;

let laden: Promise<{ ml: MathliveModul; katex: Katex }> | null = null;
let vorgabeKuerzel: InlineShortcutDefinitions | null = null;

function mathliveLaden(): Promise<{ ml: MathliveModul; katex: Katex }> {
  laden ??= (async () => {
    // Zuerst KaTeX samt Stil: dessen Schriften (KaTeX_Main und weitere) sind dann im Dokument bekannt.
    const katex = await katexLaden();
    const ml = await import('mathlive');
    const Feld = ml.MathfieldElement;
    Feld.fontsDirectory = null;
    Feld.soundsDirectory = null;
    Feld.keypressSound = null;
    Feld.plonkSound = null;
    Feld.locale = sprache();
    // Links aus LaTeX (`\href`) öffnen nichts, die Werkstatt bleibt im Heimnetz.
    Feld.openUrl = () => undefined;
    return { ml, katex };
  })();
  laden.catch(() => {
    laden = null;
  });
  return laden;
}

function setzbar(katex: Katex, latex: string): boolean {
  try {
    katex.renderToString(katexTauglich(alsMuster(latex)), { throwOnError: true, strict: false });
    return true;
  } catch {
    return false;
  }
}

/** Kürzel des Feldes ohne die, die KaTeX (nach `katexTauglich`) nicht setzt, plus die eigenen (diese gewinnen). */
export function kuerzelZusammenfuehren(
  vorgaben: Readonly<InlineShortcutDefinitions>,
  eigene: Record<string, string>,
  setzt: (latex: string) => boolean,
): InlineShortcutDefinitions {
  const ergebnis: InlineShortcutDefinitions = {};
  for (const [kuerzel, wert] of Object.entries(vorgaben)) {
    if (setzt(typeof wert === 'string' ? wert : wert.value)) ergebnis[kuerzel] = wert;
  }
  return { ...ergebnis, ...eigene };
}

const BEWEGUNG = /\[(?:tab|enter|return|space|backspace|arrow\w*)\]/;

/** Tastenbelegung des Feldes für MarkdownCraft (siehe Kopf der Datei). */
export function tastenAnpassen(vorgaben: readonly Keybinding[]): Keybinding[] {
  const behalten = vorgaben.filter((b) => {
    const taste = b.key.toLowerCase();
    if ((taste === '[tab]' || taste === 'shift+[tab]') && b.ifMode !== 'latex') return false;
    if (taste === '[escape]' && b.ifMode !== 'latex') return false;
    if (/(?:^|\+)alt\+/.test(taste) && !/ctrl|cmd|meta|win/.test(taste) && !BEWEGUNG.test(taste)) return false;
    return true;
  });
  return [
    ...behalten,
    { key: '[Tab]', ifMode: 'math', command: 'moveToNextPlaceholder' },
    { key: 'shift+[Tab]', ifMode: 'math', command: 'moveToPreviousPlaceholder' },
    { key: '[Tab]', ifMode: 'text', command: 'moveToNextPlaceholder' },
    { key: 'shift+[Tab]', ifMode: 'text', command: 'moveToPreviousPlaceholder' },
  ];
}

function html(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const AKTION_TASTEN: Record<string, string | Partial<VirtualKeyboardKeycap>> = {
  links: '[left]',
  rechts: '[right]',
  loeschen: '[backspace]',
  weiter: { label: '&#8677;', class: 'action', command: 'moveToNextPlaceholder', tooltip: TEXTE_WERKSTATT.tasteWeiter },
};

function tasteAlsKappe(taste: Taste): string | Partial<VirtualKeyboardKeycap> {
  if (taste.art === 'aktion') return AKTION_TASTEN[taste.aktion];
  if (taste.art === 'vorlage') return { label: html(taste.titel), insert: taste.latex, class: 'small', width: 2, tooltip: taste.titel };
  return { latex: taste.latex, tooltip: taste.titel };
}

export function alsLayout(ebene: TastaturEbene): VirtualKeyboardLayout | 'alphabetic' {
  if (ebene.art === 'buchstaben') return 'alphabetic';
  return { id: ebene.id, label: html(ebene.titel), tooltip: ebene.titel, rows: ebene.zeilen.map((z) => z.map(tasteAlsKappe)) };
}

function tastaturEinrichten(feld: MathfieldElement, angaben: NonNullable<FormelFeldOptionen['tastatur']>): () => void {
  const tastatur = window.mathVirtualKeyboard;
  tastatur.layouts = angaben.ebenen.map(alsLayout);
  tastatur.alphabeticLayout = 'qwertz';
  tastatur.container = angaben.bereich;
  const melden = () => angaben.beiHoehe(tastatur.visible ? Math.ceil(tastatur.boundingRect.height) : 0);
  tastatur.addEventListener('geometrychange', melden);
  feld.mathVirtualKeyboardPolicy = 'auto';
  return () => {
    tastatur.removeEventListener('geometrychange', melden);
    tastatur.hide({ animate: false });
    tastatur.container = document.body;
    angaben.beiHoehe(0);
  };
}

/** Erster Bereich der Auswahl, von vorn nach hinten. */
function auswahl(feld: MathfieldElement): Bereich {
  const [a, b] = feld.selection.ranges[0] ?? [feld.position, feld.position];
  return [Math.min(a, b), Math.max(a, b)];
}

/** Wie eingesetzt wird; Format und Art legt `alsFormelEinsetzen` fest. */
type EinsetzArt = Omit<InsertOptions, 'format' | 'mode'>;

/**
 * Der eine Weg, auf dem die Werkstatt LaTeX ins Feld setzt (Bausteine und Stift), immer als Formel (`mode: 'math'`):
 * MathLive nimmt sonst die Art der letzten Schreibmarke, und nach einem Tipp in einen Textteil (`\text{...}`) stünde
 * `\alpha` als Text in der Formel (`\text{\textbackslash alpha}`), auch in einem danach gewählten Platzhalter. Die
 * Bildschirmtastatur von MathLive setzt ihre Tasten ebenso als Formel ein.
 */
function alsFormelEinsetzen(feld: MathfieldElement, latex: string, art: EinsetzArt): void {
  feld.insert(latex, { ...art, format: 'latex', mode: 'math', scrollIntoView: true });
}

/** Setzt LaTeX an der Stelle ein (Stift), ohne eine Eingabe zu melden; die Auswahl bleibt, wo sie war. */
function ersetzen(feld: MathfieldElement, stelle: FeldStelle, latex: string): FeldStelle {
  const vorher = auswahl(feld);
  const laenge = feld.lastOffset;
  feld.selection = { ranges: [[stelle.von, stelle.bis]] };
  alsFormelEinsetzen(feld, latex, { insertionMode: 'replaceSelection', selectionMode: 'item', silenceNotifications: true });
  const [von, bis] = auswahl(feld);
  if (vorher[0] === stelle.von && vorher[1] === stelle.bis) feld.position = bis;
  else feld.selection = { ranges: [bereichVerschieben(vorher, [stelle.von, stelle.bis], feld.lastOffset - laenge, bis)] };
  return { von, bis, stand: feld.getValue('latex') };
}

/** Bereich eines gewählten Platzhalters in einem Textteil (`\text{\placeholder{}}`); null, wenn keiner gewählt ist. */
function textPlatzhalter(feld: MathfieldElement): Bereich | null {
  const [von, bis] = auswahl(feld);
  return bis - von === 1 && feld.getValue(von, bis, 'latex') === '\\text{\\placeholder{}}' ? [von, bis] : null;
}

/** Zeichen, das eine Taste schreibt; null für Befehle (Strg, Befehlstaste), Steuertasten und tote Tasten. */
function getipptesZeichen(e: KeyboardEvent): string | null {
  if (e.ctrlKey || e.metaKey || e.isComposing) return null;
  return [...e.key].length === 1 ? e.key : null;
}

/**
 * Tippen in den gewählten Platzhalter eines Textteils (nach dem Baustein Text, dem Kürzel `tt` oder Tab): MathLive
 * löscht dabei zuerst den Platzhalter, nimmt die Art der Stelle davor (meist Formel) und setzt das Zeichen als Formel,
 * `\text{}` ginge verloren. Darum stellt hier die Schreibmarke hinter dem Platzhalter das Feld auf Text, der Platzhalter
 * wird wieder gewählt und das Zeichen wie getippt eingesetzt; alle weiteren Zeichen tippt MathLive dann selbst als Text.
 */
function inTextPlatzhalterTippen(feld: MathfieldElement, e: KeyboardEvent): void {
  const zeichen = getipptesZeichen(e);
  const platz = zeichen !== null && !feld.readOnly ? textPlatzhalter(feld) : null;
  if (!platz) return;
  e.preventDefault();
  e.stopPropagation();
  feld.position = platz[1];
  feld.selection = { ranges: [[platz[0], platz[1]]] };
  feld.executeCommand(['typedText', zeichen]);
}

/** Fehler des Feldes als Befehlsnamen (oder Fehlerart, wenn kein Befehl genannt ist). */
function fehlerNamen(feld: MathfieldElement): string[] {
  return [...new Set(feld.errors.map((f) => f.arg ?? f.latex ?? f.code))];
}

export const mathliveFeld: FormelFeldFabrik = async (wirt, optionen) => {
  const { ml, katex } = await mathliveLaden();
  const feld = new ml.MathfieldElement();
  feld.classList.add('kt-fw-mathfield');
  wirt.append(feld);
  feld.defaultMode = optionen.abgesetzt ? 'math' : 'inline-math';
  feld.smartMode = false;
  feld.mathVirtualKeyboardPolicy = 'manual';
  vorgabeKuerzel ??= { ...feld.inlineShortcuts };
  feld.inlineShortcuts = kuerzelZusammenfuehren(vorgabeKuerzel, optionen.kuerzel, (latex) => setzbar(katex, latex));
  feld.keybindings = tastenAnpassen(feld.keybindings);
  // Vor MathLive (Erfassen am Feld, die Taste geht an dessen Tastatursenke darin).
  feld.addEventListener('keydown', (e) => inTextPlatzhalterTippen(feld, e), true);
  const tastaturAbbauen = optionen.tastatur ? tastaturEinrichten(feld, optionen.tastatur) : () => undefined;
  feld.setValue(optionen.latex, { silenceNotifications: true, mode: 'math' });

  const ergebnis: FormelFeld = {
    // Format `latex` behält die wörtliche Eingabe unveränderter Teile; leere Platzhalter entfernt `katexTauglich`.
    wert: () => katexTauglich(feld.getValue('latex')),
    schreibweise: () => katexTauglich(feld.getValue('latex-without-placeholders')),
    // Immer als Formel: Ohne Art nimmt MathLive die der Schreibmarke, und stünde sie in einem Textteil, würde die ganze
    // Formel zu Text (`\text{y=\textbackslash ...}`).
    setzen: (latex) => feld.setValue(latex, { silenceNotifications: true, mode: 'math' }),
    unverstanden: () => fehlerNamen(feld),
    einfuegen: (baustein) => alsFormelEinsetzen(feld, baustein, { selectionMode: 'placeholder', focus: true }),
    fokus: () => feld.focus(),
    sperren: (an) => {
      feld.readOnly = an;
    },
    beiEingabe: (rueckruf) => feld.addEventListener('input', rueckruf),
    beiFokus: (rueckruf) => feld.addEventListener('focusin', rueckruf),
    brauchtTaste: (e) => e.key === 'Escape' && feld.mode === 'latex',
    stelle: () => {
      const [von, bis] = auswahl(feld);
      return { von, bis, stand: feld.getValue('latex') };
    },
    stelleGilt: (stelle) => stelle.stand === feld.getValue('latex') && stelle.bis <= feld.lastOffset,
    ersetzen: (stelle, latex) => ersetzen(feld, stelle, latex),
    beiAuswahl: (rueckruf) => feld.addEventListener('selection-change', rueckruf),
    tastaturZulassen: (an) => {
      if (!optionen.tastatur) return;
      feld.mathVirtualKeyboardPolicy = an ? 'auto' : 'manual';
      if (!an) window.mathVirtualKeyboard.hide({ animate: false });
      else if (feld.hasFocus()) window.mathVirtualKeyboard.show({ animate: false });
    },
    zerstoeren: () => {
      tastaturAbbauen();
      feld.remove();
    },
  };
  return ergebnis;
};
