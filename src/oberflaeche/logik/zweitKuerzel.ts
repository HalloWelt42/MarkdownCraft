/**
 * Zusätzliche Tastenwege zu Befehlen des Registers, die sich in dessen Schreibweise nicht ausdrücken lassen
 * (Taste "+", "?" ohne Umschalt-Bedingung, Alt+Pfeile außerhalb von Eingabefeldern, deutsche Belegung).
 * Das Register bleibt die Wahrheit für Befehle; hier stehen nur weitere Auslöser.
 */
import { kuerzelTeile, plattform } from '../../kern/befehle';

export interface ZweitKuerzel {
  befehl: string;
  /** Anzeige in der Kürzelübersicht (plattformneutral wie im Register). */
  anzeige: string;
  passt(e: KeyboardEvent, imFeld: boolean): boolean;
}

function mod(e: KeyboardEvent): boolean {
  return plattform === 'mac' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

function ohneMod(e: KeyboardEvent): boolean {
  return !e.metaKey && !e.ctrlKey;
}

export const ZWEIT_KUERZEL: ZweitKuerzel[] = [
  // Deutsche Tastatur hat "+" auf eigener Taste, die US-Tastatur liefert "+" mit Umschalt; beides kommt hier an.
  { befehl: 'ansicht.schriftGroesser', anzeige: 'Mod++', passt: (e) => mod(e) && (e.key === '+' || e.code === 'NumpadAdd') },
  { befehl: 'hilfe.kuerzel', anzeige: '?', passt: (e, imFeld) => !imFeld && ohneMod(e) && !e.altKey && e.key === '?' },
  { befehl: 'navigation.zurueck', anzeige: 'Alt+ArrowLeft', passt: (e, imFeld) => !imFeld && ohneMod(e) && e.altKey && !e.shiftKey && e.key === 'ArrowLeft' },
  { befehl: 'navigation.vor', anzeige: 'Alt+ArrowRight', passt: (e, imFeld) => !imFeld && ohneMod(e) && e.altKey && !e.shiftKey && e.key === 'ArrowRight' },
  // Deutsche Belegung: [ und ] brauchen Alt (Mac) bzw. AltGr; das Register vergleicht Alt streng.
  { befehl: 'navigation.zurueck', anzeige: 'Mod+[', passt: (e) => mod(e) && e.altKey && e.key === '[' },
  { befehl: 'navigation.vor', anzeige: 'Mod+]', passt: (e) => mod(e) && e.altKey && e.key === ']' },
];

export function imEingabefeld(ziel: EventTarget | null): boolean {
  const el = ziel as HTMLElement | null;
  if (!el || !('tagName' in el)) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

export function passendesZweitKuerzel(e: KeyboardEvent, liste: ZweitKuerzel[] = ZWEIT_KUERZEL): ZweitKuerzel | undefined {
  const feld = imEingabefeld(e.target);
  return liste.find((z) => z.passt(e, feld));
}

/** Anzeige-Kürzel je Befehl (für Kürzelübersicht), doppelte Anzeigen zusammengefasst. */
export function zweitKuerzelVon(befehlId: string, liste: ZweitKuerzel[] = ZWEIT_KUERZEL): string[] {
  return [...new Set(liste.filter((z) => z.befehl === befehlId).map((z) => z.anzeige))];
}

/** Anzeige-Teile eines Kürzels; versteht auch die Taste "+" am Ende ("Mod++"). */
export function anzeigeTeile(kuerzel: string): string[] {
  if (kuerzel.endsWith('++')) return [...kuerzelTeile(kuerzel.slice(0, -2)), '+'];
  if (kuerzel === '+') return ['+'];
  return kuerzelTeile(kuerzel);
}
