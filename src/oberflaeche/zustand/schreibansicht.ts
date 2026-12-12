/**
 * Fokus und Schreibmaschine: einzige Stelle für die Regeln, wann sie wirken. Beide schalten einzeln, ihr
 * Zustand steht in den Einstellungen und bleibt gemerkt. Sie wirken nur, solange eine Seite aus Text zu sehen ist
 * (Markdown oder wörtlicher Text); auf der Schreibseite der Handschrift, in Begriffen und in der Übersicht der
 * Handschrift bleibt alles, wie es ist, und kehrt man zur Seite zurück, gilt der gemerkte Zustand wieder.
 *
 * - Fokus: Seitenleiste, Gliederung, Kopf, Tabs, Werkzeugleiste und Statusleiste treten zurück, nur der Text bleibt.
 *   Wahlweise treten auch alle Absätze außer dem mit der Schreibmarke zurück (`fokusDimmen`, nur in Bearbeiten).
 *   Esc verlässt den Fokus, wenn nichts anderes die Taste braucht; wer Seitenleiste oder Gliederung holt, verlässt ihn auch.
 * - Schreibmaschine: Die Zeile mit der Schreibmarke bleibt beim Tippen in der Mitte (`dienste/schreibmaschine.ts`),
 *   in Bearbeiten und im Quelltext, nicht beim Lesen.
 */
import { imeTaste, tasteGenutzt } from '../../kern/befehle';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { dialoge } from './dialoge.svelte';
import { sitzung } from './sitzung.svelte';

/** Ist eine Seite aus Text zu sehen (keine Handschrift, nicht Begriffe oder die Übersicht der Handschrift)? */
export function textSeiteZuSehen(): boolean {
  const dok = dokumente.zustand.aktuell;
  return !!dok && dok.art !== 'handschrift' && !sitzung.sonderansicht;
}

export function fokusWirkt(): boolean {
  return einstellungen.fokus && textSeiteZuSehen();
}

export function fokusUmschalten(): void {
  einstellungen.fokus = !einstellungen.fokus;
}

export function fokusBeenden(): void {
  einstellungen.fokus = false;
}

/** Treten im Fokus die Absätze außer dem mit der Schreibmarke zurück? */
export function absaetzeDimmen(): boolean {
  return fokusWirkt() && einstellungen.fokusDimmen && sitzung.ansicht === 'bearbeiten';
}

export function schreibmaschineWirkt(): boolean {
  return einstellungen.schreibmaschine && textSeiteZuSehen() && sitzung.ansicht !== 'lesen';
}

export function schreibmaschineUmschalten(): void {
  einstellungen.schreibmaschine = !einstellungen.schreibmaschine;
}

/**
 * Esc verlässt den Fokus. Menüs, Fenster, Felder und das Ziehen fangen die Taste vorher ab (sie verhindern die
 * Vorgabe); was bis zum Fenster durchkommt, gehört niemandem sonst. Der Editor hält Esc immer vom Browser fern und
 * meldet sie als ungenutzt, wenn im Text nichts sie brauchte (`tasteGenutzt`). Beim Umwandeln mit IME gehört Esc der
 * Eingabe (`imeTaste`), und solange ein Fenster über allem liegt (`aria-modal`, etwa Skizze oder Formel aus dem
 * Editor), gehört sie dem Fenster, auch wenn es sie nicht nutzt. `zuSehen` sagt, ob die Arbeitsfläche vorn liegt
 * (nicht etwa die Hilfe darüber). Liefert die Abmeldung.
 */
export function fokusEscAnmelden(zuSehen: () => boolean, ziel: Window = window): () => void {
  const fensterDarueber = () => !!ziel.document.querySelector('[aria-modal="true"]');
  const taste = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || tasteGenutzt(e) || imeTaste(e)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!fokusWirkt() || dialoge.offen || sitzung.palette || fensterDarueber() || !zuSehen()) return;
    e.preventDefault();
    fokusBeenden();
  };
  ziel.addEventListener('keydown', taste);
  return () => ziel.removeEventListener('keydown', taste);
}
