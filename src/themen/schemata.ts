/**
 * Farbschemata. Jedes Schema setzt denselben Satz Farbwerte; die Oberfläche nutzt nur die CSS-Variablen
 * `--kt-<name>`. Ein neues Schema ist ein Eintrag mit `basis` (hell oder dunkel) und den abweichenden Werten.
 */

import { T } from '../texte/huelle';

export const FARB_NAMEN = [
  // Flächen
  'flaeche-inhalt', 'flaeche-leiste', 'flaeche-hover', 'flaeche-aktiv', 'flaeche-schwebend', 'flaeche-eingabe',
  'flaeche-code', 'flaeche-zitat', 'abdunkeln',
  // Linien
  'linie', 'linie-stark',
  // Text
  'text', 'text-leiste', 'text-gedimmt', 'platzhalter', 'symbol', 'link',
  // Akzent und Zustände
  'akzent', 'akzent-text', 'akzent-flaeche', 'auswahl', 'textauswahl', 'ablage-linie',
  // Kommentierte Stellen im Text: dezent hinterlegt, die gewählte kräftiger
  'kommentar', 'kommentar-aktiv',
  'gefahr', 'gefahr-flaeche', 'erfolg', 'warnung',
  // Schatten schwebender Elemente
  'schatten',
  // Arten der Wege und Seiten: je Art die Farbe des Symbols; Zuordnung in oberflaeche/logik/arten.ts
  'art-bereich', 'art-markdown', 'art-text', 'art-handschrift', 'art-scan', 'art-malerei', 'art-kalender', 'art-datei',
  // Hinweisboxen: je Typ Fläche und Kopffarbe
  'box-note', 'box-note-flaeche', 'box-info', 'box-info-flaeche', 'box-tip', 'box-tip-flaeche',
  'box-important', 'box-important-flaeche', 'box-success', 'box-success-flaeche', 'box-warning', 'box-warning-flaeche',
  'box-caution', 'box-caution-flaeche', 'box-error', 'box-error-flaeche', 'box-neutral', 'box-neutral-flaeche',
  // Textfarben und Markierungen (Palette mit Namen statt Werten in der Datei)
  'farbe-grau', 'farbe-braun', 'farbe-orange', 'farbe-gelb', 'farbe-gruen', 'farbe-blau', 'farbe-lila', 'farbe-pink', 'farbe-rot',
  'mark-grau', 'mark-braun', 'mark-orange', 'mark-gelb', 'mark-gruen', 'mark-blau', 'mark-lila', 'mark-pink', 'mark-rot',
  // Codefarben
  'syn-text', 'syn-kommentar', 'syn-schluessel', 'syn-zeichenkette', 'syn-zahl', 'syn-funktion', 'syn-typ',
  'syn-variable', 'syn-attribut', 'syn-operator', 'syn-meta',
] as const;

export type FarbName = (typeof FARB_NAMEN)[number];
export type Farben = Record<FarbName, string>;
export type SchemaId = 'hell' | 'creme' | 'warm' | 'sepia' | 'dunkel' | 'darcula' | 'nacht';

export interface Farbschema {
  id: SchemaId;
  name: string;
  art: 'hell' | 'dunkel';
  farben: Farben;
}

const HELL: Farben = {
  'flaeche-inhalt': '#ffffff',
  'flaeche-leiste': '#f6f7f9',
  'flaeche-hover': '#eceef1',
  'flaeche-aktiv': '#e2e5e9',
  'flaeche-schwebend': '#ffffff',
  'flaeche-eingabe': '#ffffff',
  'flaeche-code': '#f5f6f8',
  'flaeche-zitat': 'transparent',
  'abdunkeln': 'rgba(20, 22, 26, 0.32)',
  'linie': '#e1e4e8',
  'linie-stark': '#ced4da',
  'text': '#1d1f23',
  'text-leiste': '#454a51',
  'text-gedimmt': '#5c636b',
  'platzhalter': '#8a9099',
  'symbol': '#6b727a',
  'link': '#1d1f23',
  'akzent': '#0b60d8',
  'akzent-text': '#ffffff',
  'akzent-flaeche': '#e3eefd',
  'auswahl': 'rgba(11, 96, 216, 0.10)',
  'textauswahl': 'rgba(11, 96, 216, 0.20)',
  'ablage-linie': '#458bf2',
  'kommentar': 'rgba(217, 158, 6, 0.16)',
  'kommentar-aktiv': 'rgba(217, 158, 6, 0.36)',
  'gefahr': '#bc2727',
  'gefahr-flaeche': '#fdecec',
  'erfolg': '#1f7a3a',
  'warnung': '#a15c00',
  'schatten': '0 4px 16px rgba(20, 22, 26, 0.12), 0 1px 3px rgba(20, 22, 26, 0.08)',
  'art-bereich': '#1658c0',
  'art-markdown': '#1b6e35',
  'art-text': '#9a4300',
  'art-handschrift': '#7329b8',
  'art-scan': '#a8325e',
  'art-malerei': '#8a5a00',
  'art-kalender': '#b42318',
  'art-datei': '#0b6680',
  'box-note': '#4b5563', 'box-note-flaeche': '#f3f4f6',
  'box-info': '#0b60d8', 'box-info-flaeche': '#eaf2fe',
  'box-tip': '#0f7b6c', 'box-tip-flaeche': '#e7f5f2',
  'box-important': '#7c3aed', 'box-important-flaeche': '#f2ecfd',
  'box-success': '#1f7a3a', 'box-success-flaeche': '#e9f6ec',
  'box-warning': '#a15c00', 'box-warning-flaeche': '#fdf3e2',
  'box-caution': '#c2410c', 'box-caution-flaeche': '#fdeee6',
  'box-error': '#bc2727', 'box-error-flaeche': '#fdecec',
  'box-neutral': '#6b727a', 'box-neutral-flaeche': '#f6f7f9',
  'farbe-grau': '#78716c', 'farbe-braun': '#92400e', 'farbe-orange': '#c2570c', 'farbe-gelb': '#a16207',
  'farbe-gruen': '#15803d', 'farbe-blau': '#2563eb', 'farbe-lila': '#7e22ce', 'farbe-pink': '#be185d', 'farbe-rot': '#c81e1e',
  'mark-grau': '#e7e5e4', 'mark-braun': '#eadccf', 'mark-orange': '#fbdcc3', 'mark-gelb': '#fbf1a9',
  'mark-gruen': '#cdeec6', 'mark-blau': '#cfe6fb', 'mark-lila': '#e6dcf5', 'mark-pink': '#f8d6e5', 'mark-rot': '#fbd2ce',
  'syn-text': '#24292f', 'syn-kommentar': '#6e7781', 'syn-schluessel': '#cf222e', 'syn-zeichenkette': '#0a3069',
  'syn-zahl': '#0550ae', 'syn-funktion': '#8250df', 'syn-typ': '#953800', 'syn-variable': '#24292f',
  'syn-attribut': '#116329', 'syn-operator': '#cf222e', 'syn-meta': '#6e7781',
};

const DUNKEL: Farben = {
  'flaeche-inhalt': '#242424',
  'flaeche-leiste': '#1f1f1f',
  'flaeche-hover': '#2e2e2e',
  'flaeche-aktiv': '#383838',
  'flaeche-schwebend': '#2b2b2b',
  'flaeche-eingabe': '#1c1c1c',
  'flaeche-code': '#1c1c1c',
  'flaeche-zitat': 'transparent',
  'abdunkeln': 'rgba(0, 0, 0, 0.55)',
  'linie': '#3a3a3a',
  'linie-stark': '#4a4a4a',
  'text': '#e6e6e6',
  'text-leiste': '#cfcfcf',
  'text-gedimmt': '#a0a0a0',
  'platzhalter': '#7a7a7a',
  'symbol': '#9a9a9a',
  'link': '#e6e6e6',
  'akzent': '#5b9bf5',
  'akzent-text': '#0d1117',
  'akzent-flaeche': 'rgba(91, 155, 245, 0.16)',
  'auswahl': 'rgba(91, 155, 245, 0.16)',
  'textauswahl': 'rgba(91, 155, 245, 0.32)',
  'ablage-linie': '#5b9bf5',
  'kommentar': 'rgba(232, 197, 71, 0.14)',
  'kommentar-aktiv': 'rgba(232, 197, 71, 0.32)',
  'gefahr': '#f07070',
  'gefahr-flaeche': 'rgba(240, 112, 112, 0.14)',
  'erfolg': '#5cc07a',
  'warnung': '#e0a040',
  'schatten': '0 6px 20px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.35)',
  'art-bereich': '#7cb0f8',
  'art-markdown': '#6cc987',
  'art-text': '#e8a95a',
  'art-handschrift': '#bea2f3',
  'art-scan': '#f08cb4',
  'art-malerei': '#e9c46a',
  'art-kalender': '#f2877b',
  'art-datei': '#5cc8de',
  'box-note': '#b0b0b0', 'box-note-flaeche': '#2a2a2a',
  'box-info': '#6ea6f6', 'box-info-flaeche': 'rgba(110, 166, 246, 0.12)',
  'box-tip': '#4cc3b0', 'box-tip-flaeche': 'rgba(76, 195, 176, 0.12)',
  'box-important': '#b392f0', 'box-important-flaeche': 'rgba(179, 146, 240, 0.12)',
  'box-success': '#5cc07a', 'box-success-flaeche': 'rgba(92, 192, 122, 0.12)',
  'box-warning': '#e0a040', 'box-warning-flaeche': 'rgba(224, 160, 64, 0.12)',
  'box-caution': '#f08a4b', 'box-caution-flaeche': 'rgba(240, 138, 75, 0.12)',
  'box-error': '#f07070', 'box-error-flaeche': 'rgba(240, 112, 112, 0.12)',
  'box-neutral': '#9a9a9a', 'box-neutral-flaeche': '#2a2a2a',
  'farbe-grau': '#a8a29e', 'farbe-braun': '#c8946a', 'farbe-orange': '#f59e57', 'farbe-gelb': '#e8c547',
  'farbe-gruen': '#5cc07a', 'farbe-blau': '#6ea6f6', 'farbe-lila': '#b392f0', 'farbe-pink': '#f07bb0', 'farbe-rot': '#f07070',
  'mark-grau': 'rgba(168, 162, 158, 0.28)', 'mark-braun': 'rgba(200, 148, 106, 0.28)', 'mark-orange': 'rgba(245, 158, 87, 0.28)',
  'mark-gelb': 'rgba(232, 197, 71, 0.30)', 'mark-gruen': 'rgba(92, 192, 122, 0.28)', 'mark-blau': 'rgba(110, 166, 246, 0.28)',
  'mark-lila': 'rgba(179, 146, 240, 0.28)', 'mark-pink': 'rgba(240, 123, 176, 0.28)', 'mark-rot': 'rgba(240, 112, 112, 0.28)',
  // Codefarben im Dunkeln nach Darcula (Nutzerwunsch)
  'syn-text': '#a9b7c6', 'syn-kommentar': '#808080', 'syn-schluessel': '#cc7832', 'syn-zeichenkette': '#6a8759',
  'syn-zahl': '#6897bb', 'syn-funktion': '#ffc66d', 'syn-typ': '#a9b7c6', 'syn-variable': '#9876aa',
  'syn-attribut': '#bababa', 'syn-operator': '#a9b7c6', 'syn-meta': '#bbb529',
};

/** Ein Schema; der Name kommt aus dem Katalog der Oberfläche (`T.darstellung.schemata`), sonst die Kennung. */
function schema(id: SchemaId, art: 'hell' | 'dunkel', abweichend: Partial<Farben>): Farbschema {
  return { id, name: T.darstellung.schemata[id] ?? id, art, farben: { ...(art === 'hell' ? HELL : DUNKEL), ...abweichend } };
}

export const SCHEMATA: Farbschema[] = [
  schema('hell', 'hell', {}),
  schema('creme', 'hell', {
    'flaeche-inhalt': '#fdfbf6', 'flaeche-leiste': '#f6f2e9', 'flaeche-hover': '#ede7da', 'flaeche-aktiv': '#e4dccb',
    'flaeche-schwebend': '#fffdf8', 'flaeche-eingabe': '#fffdf8', 'flaeche-code': '#f4efe4', 'linie': '#e6dfd0',
    'linie-stark': '#d6ccb8', 'text': '#2a2620', 'text-leiste': '#4d463b', 'text-gedimmt': '#6b6355', 'platzhalter': '#968d7d',
    'symbol': '#7d7465', 'link': '#2a2620', 'box-note-flaeche': '#f2ede2', 'box-neutral-flaeche': '#f6f2e9',
  }),
  schema('warm', 'hell', {
    'flaeche-inhalt': '#fbf6ef', 'flaeche-leiste': '#f3e9dc', 'flaeche-hover': '#eadccb', 'flaeche-aktiv': '#e0cfb9',
    'flaeche-schwebend': '#fdf9f3', 'flaeche-eingabe': '#fdf9f3', 'flaeche-code': '#f2e7d8', 'linie': '#e5d6c3',
    'linie-stark': '#d4c0a6', 'text': '#2f241a', 'text-leiste': '#54412f', 'text-gedimmt': '#73604c', 'platzhalter': '#9c8771',
    'symbol': '#866f58', 'link': '#2f241a', 'akzent': '#b4541a', 'akzent-flaeche': '#f7e4d4', 'auswahl': 'rgba(180, 84, 26, 0.10)',
    'textauswahl': 'rgba(180, 84, 26, 0.20)', 'ablage-linie': '#d07a3e', 'box-note-flaeche': '#f1e6d8', 'box-neutral-flaeche': '#f3e9dc',
  }),
  schema('sepia', 'hell', {
    'flaeche-inhalt': '#f4ecd8', 'flaeche-leiste': '#ebe0c6', 'flaeche-hover': '#e0d3b4', 'flaeche-aktiv': '#d6c6a2',
    'flaeche-schwebend': '#f7f0de', 'flaeche-eingabe': '#f7f0de', 'flaeche-code': '#eadfc4', 'linie': '#dccfae',
    'linie-stark': '#c9b88f', 'text': '#433422', 'text-leiste': '#5b4a33', 'text-gedimmt': '#76644a', 'platzhalter': '#9a876a',
    'symbol': '#857256', 'link': '#433422', 'akzent': '#8a5a1f', 'akzent-flaeche': '#eadbbd', 'auswahl': 'rgba(138, 90, 31, 0.12)',
    'textauswahl': 'rgba(138, 90, 31, 0.22)', 'ablage-linie': '#a8742f', 'box-note-flaeche': '#e9dec3', 'box-neutral-flaeche': '#ebe0c6',
  }),
  schema('dunkel', 'dunkel', {}),
  schema('darcula', 'dunkel', {
    // Überfahren eine Spur dunkler als das Vorbild, damit die gedämpfte Schrift darauf 4,5:1 erreicht.
    'flaeche-inhalt': '#2b2b2b', 'flaeche-leiste': '#3c3f41', 'flaeche-hover': '#434748', 'flaeche-aktiv': '#4e5254',
    'flaeche-schwebend': '#3c3f41', 'flaeche-eingabe': '#2b2b2b', 'flaeche-code': '#232525', 'linie': '#323232',
    'linie-stark': '#515658', 'text': '#a9b7c6', 'text-leiste': '#bbbbbb', 'text-gedimmt': '#8c8c8c', 'platzhalter': '#6f737a',
    'symbol': '#9a9da0', 'link': '#a9b7c6', 'akzent': '#4a88c7', 'akzent-text': '#ffffff', 'akzent-flaeche': 'rgba(74, 136, 199, 0.22)',
    'auswahl': 'rgba(33, 66, 131, 0.55)', 'textauswahl': 'rgba(33, 66, 131, 0.85)', 'ablage-linie': '#4a88c7',
    'box-note-flaeche': '#313335', 'box-neutral-flaeche': '#313335',
  }),
  schema('nacht', 'dunkel', {
    'flaeche-inhalt': '#151a23', 'flaeche-leiste': '#11151c', 'flaeche-hover': '#1d2430', 'flaeche-aktiv': '#252e3c',
    'flaeche-schwebend': '#1a202b', 'flaeche-eingabe': '#0f131a', 'flaeche-code': '#0f131a', 'linie': '#232b38',
    'linie-stark': '#2f3a4a', 'text': '#dbe2ec', 'text-leiste': '#c2cbd8', 'text-gedimmt': '#8c97a8', 'platzhalter': '#667185',
    'symbol': '#8793a5', 'link': '#dbe2ec', 'box-note-flaeche': '#1a202b', 'box-neutral-flaeche': '#1a202b',
  }),
];

export function schemaNach(id: string): Farbschema {
  return SCHEMATA.find((s) => s.id === id) ?? SCHEMATA[0];
}
