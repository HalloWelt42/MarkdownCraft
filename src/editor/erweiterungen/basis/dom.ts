/** Kleine DOM-Helfer für die NodeViews der Basis-Bausteine. */
import { beimAbbau } from '../../abbau';
import { danebenGetippt } from '../../menues/ebene';

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  klasse?: string,
  ...kinder: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (klasse) el.className = klasse;
  el.append(...kinder);
  return el;
}

/** Font-Awesome-Symbol, etwa `symbol('fa-solid fa-circle-info')`. */
export function symbol(klassen: string): HTMLElement {
  const i = element('i', klassen);
  i.setAttribute('aria-hidden', 'true');
  return i;
}

/** Knopf, der den Fokus nicht aus dem Editor nimmt. */
export function symbolKnopf(klassen: string, beschriftung: string, klasse = 'kt-symbolknopf'): HTMLButtonElement {
  const knopf = element('button', klasse, symbol(klassen));
  knopf.type = 'button';
  knopf.title = beschriftung;
  knopf.setAttribute('aria-label', beschriftung);
  knopf.contentEditable = 'false';
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  return knopf;
}

/**
 * Schließt ein schwebendes Element bei Klick außerhalb oder Escape, solange `signal` läuft. Klicks auf
 * `ausloeser` (der Knopf, der das Element öffnet und schließt) zählen nicht als außerhalb.
 */
export function schliessenBeiAussenklick(schwebend: HTMLElement, schliessen: () => void, signal: AbortSignal, ausloeser?: HTMLElement): void {
  const beiKlick = (e: MouseEvent) => {
    if (danebenGetippt(e, schwebend, ausloeser)) schliessen();
  };
  const beiTaste = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      schliessen();
    }
  };
  const zeitgeber = setTimeout(() => document.addEventListener('mousedown', beiKlick, { capture: true, signal }));
  document.addEventListener('keydown', beiTaste, { capture: true, signal });
  beimAbbau(signal, () => clearTimeout(zeitgeber));
}
