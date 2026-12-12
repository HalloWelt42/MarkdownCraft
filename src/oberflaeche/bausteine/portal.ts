/** Hängt ein Element an `body`, damit Schwebeflächen von keinem Rollfeld abgeschnitten werden. */
export function portal(knoten: HTMLElement): { destroy(): void } {
  document.body.appendChild(knoten);
  return { destroy: () => knoten.remove() };
}

const FOKUSSIERBAR = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function fokussierbare(wurzel: HTMLElement): HTMLElement[] {
  return [...wurzel.querySelectorAll<HTMLElement>(FOKUSSIERBAR)].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/**
 * Oberste offene Fokusfalle: der zuletzt geöffnete modale Dialog (Dialoge, Schnellsuche). Offene hängen über `portal`
 * am Ende von `body`, geschlossene sind nicht mehr im Dokument; der letzte ist also der oberste.
 */
function obersteFalle(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].at(-1);
}

/**
 * Bedienbares in den Flächen über allen Schichten (die Meldungen, `data-kt-ueber-allem`), ohne Träges: Eine Falle lässt
 * sie zu, damit Rückgängig und die Zeile "weitere Meldungen" auch bei offenem Dialog erreichbar sind.
 */
function ueberAllenZiele(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-kt-ueber-allem]')].flatMap(fokussierbare).filter((el) => !el.closest('[inert]'));
}

/**
 * Hält den Tab-Fokus in `wurzel` (Vorgabe: der oberste offene modale Dialog) und in den Meldungen: Tab vom letzten Element der
 * Falle geht in die Meldungen, von der letzten Meldung zurück zum ersten Element; Umschalt+Tab umgekehrt. Innerhalb der
 * Falle läuft Tab wie gewohnt.
 */
export function fokusFalle(e: KeyboardEvent, wurzel: HTMLElement | undefined = obersteFalle()): void {
  if (e.key !== 'Tab' || !wurzel) return;
  const innen = fokussierbare(wurzel);
  if (innen.length === 0) return;
  const aussen = ueberAllenZiele();
  const aktiv = document.activeElement as HTMLElement | null;
  const reihe = [...innen, ...aussen];
  const i = aktiv ? reihe.indexOf(aktiv) : -1;
  if (i < 0) return;
  // Innerhalb der Falle, nicht an ihrem Rand: wie gewohnt.
  const amRand = e.shiftKey ? i === 0 || i >= innen.length : i >= innen.length - 1;
  if (!amRand) return;
  e.preventDefault();
  reihe[(i + (e.shiftKey ? reihe.length - 1 : 1)) % reihe.length].focus();
}
