/**
 * Befehlsregister: einzige Wahrheit für Befehle, Kürzel, Befehlspalette, Menüs und (später) das native Menü.
 *
 * Kürzel werden plattformneutral geschrieben: "Mod" ist Cmd auf dem Mac und Strg sonst,
 * Teile mit "+" verbunden, Taste zuletzt, etwa "Mod+Shift+K", "F2", "Mod+Alt+1".
 * Die Taste wird über `KeyboardEvent.key` verglichen (deutsche Tastatur), Buchstaben ohne Groß/Klein.
 */

import { TASTEN_TEXTE } from '../texte/tasten';

export type Plattform = 'mac' | 'andere';

export interface Kuerzel {
  /** Belegung für alle Plattformen. */
  alle?: string;
  mac?: string;
  andere?: string;
  /** Nur in der Webvariante abweichend (Browser reserviert manche Kürzel), `null` = im Web keins. */
  web?: string | null;
}

export type BefehlsGruppe = 'datei' | 'bearbeiten' | 'ansicht' | 'einfuegen' | 'format' | 'navigation' | 'hilfe';

export interface Befehl {
  id: string;
  titel: string;
  gruppe: BefehlsGruppe;
  symbol?: string;
  kuerzel?: Kuerzel;
  /** Suchwörter für die Befehlspalette. */
  suchwoerter?: string[];
  /** Kürzel auch auslösen, wenn der Fokus in einem Eingabefeld oder im Editor liegt. */
  ueberall?: boolean;
  /**
   * Befehl des Editors (Format, Block, Einfügen): Sein Kürzel liest die Tastenbelegung des Editors und
   * führt ihn dort aus. Die globale Tastenbehandlung übergeht es, damit etwa Mod+B in einem Eingabefeld nichts am
   * Text ändert.
   */
  imEditor?: true;
  /** Zusatz zum Kürzel für die Übersicht, etwa "mit Textauswahl". */
  hinweis?: string;
  verfuegbar?: () => boolean;
  /** Schalter: Ist er gerade an? Menüs und Befehlspalette zeigen dann einen Haken. */
  an?: () => boolean;
  /**
   * Kurzer Name für Menüs, in denen Haken oder Untermenü den Rest sagen: "Fokus" statt "Fokus ein/aus",
   * "Überschrift 1" unter Format > Block statt "Block: Überschrift 1".
   */
  kurz?: string;
  ausfuehren: () => void;
}

const register = new Map<string, Befehl>();
const beobachter = new Set<() => void>();

export const plattform: Plattform =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? 'mac' : 'andere';

export const istTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export function registrieren(...befehle: Befehl[]): () => void {
  for (const b of befehle) register.set(b.id, b);
  beobachter.forEach((f) => f());
  return () => {
    for (const b of befehle) if (register.get(b.id) === b) register.delete(b.id);
    beobachter.forEach((f) => f());
  };
}

export function alleBefehle(): Befehl[] {
  return [...register.values()];
}

export function befehl(id: string): Befehl | undefined {
  return register.get(id);
}

export function ausfuehren(id: string): boolean {
  const b = register.get(id);
  if (!b || (b.verfuegbar && !b.verfuegbar())) return false;
  b.ausfuehren();
  return true;
}

export function beiRegisterAenderung(f: () => void): () => void {
  beobachter.add(f);
  return () => beobachter.delete(f);
}

/** Gültiges Kürzel für die laufende Plattform und Variante. */
export function gueltigesKuerzel(k: Kuerzel | undefined): string | null {
  if (!k) return null;
  if (!istTauri && k.web !== undefined) return k.web;
  return (plattform === 'mac' ? k.mac : k.andere) ?? k.alle ?? null;
}

const MAC_ZEICHEN: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
const ANDERE_NAMEN: Record<string, string> = { Mod: TASTEN_TEXTE.strg, Shift: TASTEN_TEXTE.umschalt, Alt: 'Alt', Ctrl: TASTEN_TEXTE.strg };
const TASTEN_NAMEN: Record<string, string> = {
  Enter: '↵', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backspace: '⌫', Delete: TASTEN_TEXTE.entf, ' ': TASTEN_TEXTE.leertaste,
};

/** Kürzel zur Anzeige zerlegt, etwa ["⌘", "⇧", "K"] oder ["Strg", "Umschalt", "K"]. */
export function kuerzelTeile(kuerzel: string): string[] {
  return kuerzel.split('+').map((teil) => {
    if (plattform === 'mac' && MAC_ZEICHEN[teil]) return MAC_ZEICHEN[teil];
    if (ANDERE_NAMEN[teil]) return ANDERE_NAMEN[teil];
    return TASTEN_NAMEN[teil] ?? (teil.length === 1 ? teil.toUpperCase() : teil);
  });
}

export function kuerzelText(kuerzel: string): string {
  return kuerzelTeile(kuerzel).join(plattform === 'mac' ? '' : '+');
}

/** Strg+Alt außerhalb des Macs: So meldet der Browser AltGr, mit dem etwa die deutsche Tastatur "}", "²" oder "@" tippt. */
function altGr(ereignis: KeyboardEvent): boolean {
  return plattform !== 'mac' && ereignis.ctrlKey && ereignis.altKey;
}

export function passt(ereignis: KeyboardEvent, kuerzel: string): boolean {
  const teile = kuerzel.split('+');
  const taste = teile[teile.length - 1];
  const will = new Set(teile.slice(0, -1));
  const mod = plattform === 'mac' ? ereignis.metaKey : ereignis.ctrlKey;
  if (will.has('Mod') !== mod) return false;
  if (will.has('Shift') !== ereignis.shiftKey) return false;
  if (will.has('Alt') !== ereignis.altKey) return false;
  if (plattform === 'mac' && will.has('Ctrl') !== ereignis.ctrlKey) return false;
  if (plattform !== 'mac' && ereignis.metaKey) return false;
  const key = ereignis.key.length === 1 ? ereignis.key.toLowerCase() : ereignis.key;
  const soll = taste.length === 1 ? taste.toLowerCase() : taste;
  if (key === soll) return true;
  // Mit Alt oder Shift liefert die deutsche Tastatur andere Zeichen; dann über den Tastencode vergleichen. Nicht bei
  // AltGr außerhalb des Macs: Der Browser meldet es als Strg+Alt, die Taste tippt aber ein Zeichen ("}" ist AltGr+0).
  // Und nicht, wenn die Taste selbst einen Buchstaben oder eine Ziffer liefert: Bei anderer Belegung (Dvorak liegt "c"
  // auf der Taste KeyI) gilt der Buchstabe, sonst würde Mod+C kursiv statt zu kopieren.
  if (soll.length === 1 && /[a-z0-9]/.test(soll) && !/^[a-z0-9]$/.test(key) && !altGr(ereignis)) {
    return ereignis.code === (/[0-9]/.test(soll) ? `Digit${soll}` : `Key${soll.toUpperCase()}`);
  }
  return false;
}

/**
 * Anschläge, die ein Bereich nur vom Browser ferngehalten, aber nicht genutzt hat. Der Editor hält Enter und Escape
 * immer vom Browser fern (sonst schriebe der Browser selbst ins Dokument), auch wenn im Text nichts sie braucht; er
 * meldet sie hier, damit Kürzel wie Mod+Alt+Enter und Esc (Fokus verlassen) auch beim Schreiben wirken.
 */
const ungenutzt = new WeakSet<Event>();

export function tasteUngenutzt(e: KeyboardEvent): void {
  ungenutzt.add(e);
}

/** Hat schon jemand die Taste genutzt (Vorgabe verhindert und nicht als ungenutzt gemeldet)? */
export function tasteGenutzt(e: KeyboardEvent): boolean {
  return e.defaultPrevented && !ungenutzt.has(e);
}

/**
 * Gehört der Anschlag der Eingabe mit IME (Japanisch, Chinesisch)? Safari und die App am Mac schicken `compositionend`
 * vor dem keydown der Taste, die das Umwandeln beendet (Enter, Esc); dort fehlt `isComposing`, der Code ist aber 229
 * ("von der IME verarbeitet", UI Events).
 */
export function imeTaste(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}

function imEingabefeld(ziel: EventTarget | null): boolean {
  const el = ziel as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Globale Tastenbehandlung; einmal in der Hülle anmelden. */
export function tastenAnmelden(ziel: Window = window): () => void {
  const behandeln = (e: KeyboardEvent) => {
    if (tasteGenutzt(e) || e.isComposing) return;
    const feld = imEingabefeld(e.target);
    for (const b of register.values()) {
      if (b.imEditor) continue;
      const k = gueltigesKuerzel(b.kuerzel);
      if (!k || !passt(e, k)) continue;
      if (feld && !b.ueberall && !k.includes('Mod') && !/^F\d+$/.test(k)) continue;
      if (b.verfuegbar && !b.verfuegbar()) continue;
      e.preventDefault();
      b.ausfuehren();
      return;
    }
  };
  ziel.addEventListener('keydown', behandeln);
  return () => ziel.removeEventListener('keydown', behandeln);
}
