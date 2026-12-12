/**
 * Svelte-Aktion: hält eine schwebende Liste (`position: fixed`) über die gemeinsame Platzierung (lage.ts) an ihrem
 * Anker, ganz im sichtbaren Bereich, auch nach Rollen, Größenänderung und mit Bildschirmtastatur. Für Listen, die den
 * Fokus nicht nehmen, etwa Vorschläge unter einem Eingabefeld (das Feld behält Fokus und Pfeiltasten); Menüs, die den
 * Fokus nehmen, stehen in oberflaeche/bausteine/Schwebend.svelte.
 *
 *   <div class="kt-schwebend kt-menue" use:portal use:amAnker={feld}>...</div>
 */
import { beiSichtbaremBereich, platzieren } from './lage';

export function amAnker(element: HTMLElement, anker: HTMLElement | null | undefined) {
  let ziel = anker;
  const setzen = (): void => {
    if (ziel?.isConnected) platzieren(element, ziel.getBoundingClientRect());
  };
  setzen();
  const beobachter = new ResizeObserver(setzen);
  beobachter.observe(element);
  if (ziel) beobachter.observe(ziel);
  window.addEventListener('resize', setzen);
  window.addEventListener('scroll', setzen, true);
  const abSicht = beiSichtbaremBereich(setzen);
  return {
    update(neu: HTMLElement | null | undefined): void {
      if (ziel) beobachter.unobserve(ziel);
      ziel = neu;
      if (ziel) beobachter.observe(ziel);
      setzen();
    },
    destroy(): void {
      abSicht();
      beobachter.disconnect();
      window.removeEventListener('resize', setzen);
      window.removeEventListener('scroll', setzen, true);
    },
  };
}
