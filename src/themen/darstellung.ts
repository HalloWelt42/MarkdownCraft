/**
 * Setzt Farbschema, Dichte, Schrift und Textbreite als CSS-Variablen auf das Dokument.
 * Alle Maße der Oberfläche sind in rem; die Schriftgröße setzt die Wurzel, damit alles mitwächst.
 */
import { FARB_NAMEN, schemaNach, type Farbschema } from './schemata';
import { wirksameSchrift, type Einstellungen } from '../kern/einstellungen.svelte';

export type Dichte = 'dicht' | 'standard' | 'sparsam';
export type Schriftart = 'sans' | 'serif' | 'mono';
export type Textbreite = 'schmal' | 'normal' | 'breit' | 'voll';

/** Maße je Dichte in rem (bei 17 px Grundschrift). */
const DICHTE: Record<Dichte, Record<string, string>> = {
  dicht: {
    'abstand-1': '0.125rem', 'abstand-2': '0.25rem', 'abstand-3': '0.5rem', 'abstand-4': '0.75rem', 'abstand-5': '1rem', 'abstand-6': '1.5rem',
    'zeile': '1.625rem', 'knopf': '1.75rem', 'kopf': '2.375rem', 'leiste-polster': '0.5rem', 'inhalt-rand': '2rem',
    'inhalt-oben': '1.75rem', 'block-abstand': '0.5em', 'zeilenhoehe-text': '1.55',
  },
  standard: {
    'abstand-1': '0.25rem', 'abstand-2': '0.375rem', 'abstand-3': '0.625rem', 'abstand-4': '1rem', 'abstand-5': '1.5rem', 'abstand-6': '2rem',
    'zeile': '1.875rem', 'knopf': '2rem', 'kopf': '2.75rem', 'leiste-polster': '0.75rem', 'inhalt-rand': '3rem',
    'inhalt-oben': '2.75rem', 'block-abstand': '0.75em', 'zeilenhoehe-text': '1.65',
  },
  sparsam: {
    'abstand-1': '0.375rem', 'abstand-2': '0.5rem', 'abstand-3': '0.875rem', 'abstand-4': '1.25rem', 'abstand-5': '2rem', 'abstand-6': '3rem',
    'zeile': '2.125rem', 'knopf': '2.25rem', 'kopf': '3.25rem', 'leiste-polster': '1rem', 'inhalt-rand': '4rem',
    'inhalt-oben': '4rem', 'block-abstand': '0.95em', 'zeilenhoehe-text': '1.75',
  },
};

export const SCHRIFTEN: Record<Schriftart, string> = {
  sans: "'Barlow', system-ui, sans-serif",
  serif: "'Merriweather', Georgia, serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
};

const BREITEN: Record<Textbreite, string> = { schmal: '40rem', normal: '48rem', breit: '60rem', voll: 'none' };

/** Wert der CSS-Variable `--kt-textbreite`; eine Seite mit eigener Breite setzt ihn für sich. */
export function textbreiteWert(b: Textbreite): string {
  return BREITEN[b];
}

export function aktivesSchema(e: Einstellungen, systemDunkel: boolean): Farbschema {
  if (e.farbschema === 'system') return schemaNach(systemDunkel ? e.systemDunkel : e.systemHell);
  return schemaNach(e.farbschema);
}

export function anwenden(e: Einstellungen, systemDunkel: boolean, wurzel: HTMLElement = document.documentElement): Farbschema {
  const schema = aktivesSchema(e, systemDunkel);
  const stil = wurzel.style;
  for (const name of FARB_NAMEN) stil.setProperty(`--kt-${name}`, schema.farben[name]);
  for (const [name, wert] of Object.entries(DICHTE[e.dichte])) stil.setProperty(`--kt-${name}`, wert);
  stil.setProperty('--kt-schrift-ui', SCHRIFTEN.sans);
  stil.setProperty('--kt-schrift-text', SCHRIFTEN[e.schriftart]);
  stil.setProperty('--kt-schrift-code', SCHRIFTEN.mono);
  stil.setProperty('--kt-textbreite', BREITEN[e.textbreite]);
  stil.fontSize = `${wirksameSchrift(e)}px`;
  wurzel.dataset.schema = schema.id;
  wurzel.dataset.art = schema.art;
  wurzel.dataset.dichte = e.dichte;
  wurzel.style.colorScheme = schema.art === 'dunkel' ? 'dark' : 'light';
  return schema;
}
