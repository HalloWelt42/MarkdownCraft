/**
 * Schwebende Menüs und Felder der Blöcke: Aufbau aus beschriebenen Teilen, Lage am Anker,
 * Schließen bei Klick daneben oder Escape. Es ist immer höchstens eines offen. Schließt Escape eines, in dem der Fokus
 * stand, geht er an den Anker zurück, sonst fiele er auf die Seite und Tab begänne oben.
 */
import { beimAbbau } from '../../../abbau';
import { danebenGetippt, ebeneOeffnen } from '../../../menues/ebene';
import { beiSichtbaremBereich, platzieren as lageSetzen, type Kasten } from '../../../menues/lage';
import { element, symbol } from './dom';

export interface MenueEintrag {
  art: 'eintrag';
  titel: string;
  symbol?: string;
  aktiv?: boolean;
  gesperrt?: boolean;
  /** Hinweis beim Überfahren, etwa warum ein Eintrag gesperrt ist. */
  hinweis?: string;
  gefahr?: boolean;
  /** Tastenkürzel zur Anzeige rechts im Eintrag, etwa "⌘C". */
  kuerzel?: string;
  /** Datenattribute des Eintrags (ohne `data-`), etwa für die Farbe seines Symbols. */
  daten?: Record<string, string>;
  aktion: () => void;
}

/**
 * Aufklappbare Gruppe: ein Eintrag mit Pfeil, darunter die Teile der Gruppe (etwa "Umwandeln in" im Blockmenü).
 * Pfeil rechts klappt auf, Pfeil links wieder zu.
 */
export interface MenueGruppe {
  art: 'gruppe';
  titel: string;
  symbol?: string;
  /** Beim Öffnen schon aufgeklappt. */
  offen?: boolean;
  /** Klasse des Gruppenknopfs, etwa für Prüfungen. */
  klasse?: string;
  teile: MenueTeil[];
}

export interface MenueKnopf {
  titel: string;
  symbol: string;
  aktiv?: boolean;
  aktion: () => void;
}

export interface MenueFarbe {
  titel: string;
  /** CSS-Wert der Musterfläche, etwa `var(--kt-mark-blau)`; leer = ohne Farbe. */
  flaeche: string;
  aktiv?: boolean;
  aktion: () => void;
}

export type MenueTeil =
  | MenueEintrag
  | MenueGruppe
  | { art: 'trenner' }
  | { art: 'kopf'; titel: string }
  | { art: 'knoepfe'; knoepfe: MenueKnopf[] }
  | { art: 'farben'; farben: MenueFarbe[] };

/** `abbau`: Das Signal des Besitzers hat abgebrochen (Ansicht oder Editor abgebaut); es wird nichts mehr übernommen. */
export type SchliessGrund = 'escape' | 'daneben' | 'aufruf' | 'abbau';

export interface Schwebend {
  readonly element: HTMLElement;
  schliessen(): void;
}

export type Lage = 'unten' | 'oben' | 'rechts';

interface Offen {
  element: HTMLElement;
  anker: HTMLElement | null;
  schliessen: () => void;
}

let offen: Offen | null = null;

export function schwebendOffen(): boolean {
  return offen !== null;
}

export function schwebendSchliessen(): void {
  offen?.schliessen();
}

/** Setzt das Element an den Anker, ganz im sichtbaren Bereich; die Regeln stehen an einer Stelle (menues/lage.ts). */
function platzieren(el: HTMLElement, anker: DOMRect, lage: Lage, freilassen: Kasten | null): void {
  lageSetzen(el, anker, { seite: lage, freilassen });
}

export interface SchwebendOptionen {
  lage?: Lage;
  /** Fläche, die das Schwebende nicht verdecken soll, etwa der Block, zu dem ein Menü gehört. */
  freilassen?: () => Kasten | null;
  beimSchliessen?: (grund: SchliessGrund) => void;
  /** Escape zuerst im Inhalt, etwa offene Vorschläge schließen; true heißt erledigt, das Fenster bleibt offen. */
  escapeZuerst?: () => boolean;
  /**
   * Signal des Besitzers (Ansicht oder Editor): Bricht es ab, schließt das Schwebende mit Grund `abbau`. Pflicht,
   * damit nichts offen bleibt und über seine Rückrufe einen abgebauten Editor hält.
   */
  signal: AbortSignal;
}

/** Fokus an den Anker, wenn er ein Element im Dokument ist (bei einer Stelle im Text bleibt er, wo er ist). */
function fokusZumAnker(anker: HTMLElement | (() => DOMRect)): void {
  if (typeof anker !== 'function' && anker.isConnected) anker.focus({ preventScroll: true });
}

/** Zeigt `inhalt` schwebend am Anker. `beimSchliessen` läuft genau einmal. */
export function schwebendZeigen(anker: HTMLElement | (() => DOMRect), inhalt: HTMLElement, optionen: SchwebendOptionen): Schwebend {
  offen?.schliessen();
  const el = inhalt;
  el.classList.add('kt-schwebend', 'kt-block-schwebend');
  el.style.position = 'fixed';
  el.style.left = '0';
  el.style.top = '0';
  document.body.append(el);
  const ebeneAb = ebeneOeffnen(el);
  const rechteck = typeof anker === 'function' ? anker : () => anker.getBoundingClientRect();
  const neuPlatzieren = () => platzieren(el, rechteck(), optionen.lage ?? 'unten', optionen.freilassen?.() ?? null);
  neuPlatzieren();

  const beiZeiger = (e: PointerEvent) => {
    if (danebenGetippt(e, el, typeof anker === 'function' ? null : anker)) schliessen('daneben');
  };
  const beiTaste = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (!optionen.escapeZuerst?.()) schliessen('escape');
  };
  // Alles, was das Fenster anmeldet, hängt an `zu`; Schließen heißt abbrechen.
  const zu = new AbortController();
  document.addEventListener('pointerdown', beiZeiger, { capture: true, signal: zu.signal });
  document.addEventListener('keydown', beiTaste, { capture: true, signal: zu.signal });
  window.addEventListener('scroll', neuPlatzieren, { capture: true, signal: zu.signal });
  window.addEventListener('resize', neuPlatzieren, { signal: zu.signal });
  // Geht die Bildschirmtastatur auf oder zu, rückt das Fenster in den sichtbaren Teil.
  beimAbbau(zu.signal, beiSichtbaremBereich(neuPlatzieren));
  // Wächst der Inhalt (aufgeklappte Gruppe), rückt das Fenster wieder ganz ins Bild.
  if (typeof ResizeObserver !== 'undefined') {
    const groesse = new ResizeObserver(neuPlatzieren);
    groesse.observe(el);
    beimAbbau(zu.signal, () => groesse.disconnect());
  }

  function schliessen(grund: SchliessGrund = 'aufruf'): void {
    if (zu.signal.aborted) return;
    zu.abort();
    const fokusDrin = el.contains(document.activeElement);
    el.remove();
    ebeneAb();
    if (offen?.element === el) offen = null;
    // Vor `beimSchliessen`: Wer den Fokus woanders braucht (zurück in den Text), setzt ihn dort.
    if (grund === 'escape' && fokusDrin) fokusZumAnker(anker);
    optionen.beimSchliessen?.(grund);
  }
  offen = { element: el, anker: typeof anker === 'function' ? null : anker, schliessen: () => schliessen() };
  beimAbbau(optionen.signal, () => schliessen('abbau'), zu.signal);
  return { element: el, schliessen: () => schliessen() };
}

/**
 * Menüeintrag als DOM, dieselbe Form wie editor/menues/MenueEintrag.svelte: Symbol, Titel in
 * `.kt-menue-titel`, Zusatz in `.rechts`. Die Regel (Umbruch statt Abschneiden) steht in themen/basis.css.
 */
export function menueEintragElement(angaben: {
  titel: string;
  symbol?: string;
  /** Zusatz rechts (Haken, Kürzel, Pfeil); bekommt die Klasse `rechts`. */
  rechts?: HTMLElement;
  klasse?: string;
}): HTMLButtonElement {
  const knopf = element('button', `kt-menue-eintrag ${angaben.klasse ?? ''}`.trim(), { type: 'button' });
  if (angaben.symbol) knopf.append(symbol(angaben.symbol));
  const titel = element('span', 'kt-menue-titel');
  titel.textContent = angaben.titel;
  knopf.append(titel);
  if (angaben.rechts) {
    angaben.rechts.classList.add('rechts');
    knopf.append(angaben.rechts);
  }
  return knopf;
}

/** Kürzel als Zusatz rechts eines Menüeintrags. */
function kuerzelElement(kuerzel: string): HTMLElement {
  const el = element('span', 'kt-menue-kuerzel');
  el.textContent = kuerzel;
  return el;
}

function eintragBauen(teil: MenueEintrag, schliessen: () => void): HTMLButtonElement {
  const knopf = menueEintragElement({
    titel: teil.titel,
    symbol: teil.symbol,
    rechts: teil.aktiv ? symbol('fa-solid fa-check') : teil.kuerzel ? kuerzelElement(teil.kuerzel) : undefined,
    klasse: [teil.aktiv ? 'aktiv' : '', teil.gefahr ? 'gefahr' : ''].join(' ').trim(),
  });
  if (teil.hinweis) knopf.title = teil.hinweis;
  for (const [name, wert] of Object.entries(teil.daten ?? {})) knopf.dataset[name] = wert;
  knopf.disabled = Boolean(teil.gesperrt);
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', () => {
    schliessen();
    teil.aktion();
  });
  return knopf;
}

function knoepfeBauen(knoepfe: MenueKnopf[], schliessen: () => void): HTMLElement {
  const reihe = element('div', 'kt-block-menue-reihe');
  for (const k of knoepfe) {
    const knopf = element('button', `kt-symbolknopf${k.aktiv ? ' aktiv' : ''}`, { type: 'button', title: k.titel, 'aria-label': k.titel });
    knopf.append(symbol(k.symbol));
    knopf.addEventListener('mousedown', (e) => e.preventDefault());
    knopf.addEventListener('click', () => {
      schliessen();
      k.aktion();
    });
    reihe.append(knopf);
  }
  return reihe;
}

function farbenBauen(farben: MenueFarbe[], schliessen: () => void): HTMLElement {
  const reihe = element('div', 'kt-block-menue-reihe kt-block-farben');
  for (const f of farben) {
    const knopf = element('button', `kt-block-farbknopf${f.aktiv ? ' aktiv' : ''}`, { type: 'button', title: f.titel, 'aria-label': f.titel });
    const muster = element('span', `kt-block-farbmuster${f.flaeche ? '' : ' ohne'}`);
    if (f.flaeche) muster.style.background = f.flaeche;
    knopf.append(muster);
    knopf.addEventListener('mousedown', (e) => e.preventDefault());
    knopf.addEventListener('click', () => {
      schliessen();
      f.aktion();
    });
    reihe.append(knopf);
  }
  return reihe;
}

/** Bedienbare Knöpfe des Menüs, ohne die in zugeklappten Gruppen. */
function bedienbar(menue: HTMLElement): HTMLButtonElement[] {
  return [...menue.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => !b.closest('[hidden]'));
}

function pfeiltasten(menue: HTMLElement): void {
  menue.addEventListener('keydown', (e) => {
    const aktiv = document.activeElement as HTMLElement | null;
    const gruppe = aktiv?.closest<HTMLElement>('.kt-menue-gruppe');
    if (e.key === 'ArrowRight' && aktiv?.getAttribute('aria-expanded') === 'false') {
      e.preventDefault();
      aktiv.click();
      return;
    }
    if (e.key === 'ArrowLeft' && gruppe) {
      const kopf = gruppe.previousElementSibling as HTMLElement | null;
      if (kopf?.getAttribute('aria-expanded') === 'true') {
        e.preventDefault();
        kopf.click();
        kopf.focus();
      }
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const knoepfe = bedienbar(menue);
    if (!knoepfe.length) return;
    e.preventDefault();
    const jetzt = knoepfe.indexOf(document.activeElement as HTMLButtonElement);
    const schritt = e.key === 'ArrowDown' ? 1 : -1;
    knoepfe[(jetzt + schritt + knoepfe.length) % knoepfe.length].focus();
  });
}

/** Baut die Teile in `ziel`; Gruppen enthalten wieder Teile. */
function teileBauen(ziel: HTMLElement, teile: MenueTeil[], schliessen: () => void): void {
  for (const teil of teile) {
    if (teil.art === 'trenner') ziel.append(element('hr', 'kt-trenner'));
    else if (teil.art === 'kopf') {
      const kopf = element('div', 'kt-menue-kopf');
      kopf.textContent = teil.titel;
      ziel.append(kopf);
    } else if (teil.art === 'knoepfe') ziel.append(knoepfeBauen(teil.knoepfe, schliessen));
    else if (teil.art === 'farben') ziel.append(farbenBauen(teil.farben, schliessen));
    else if (teil.art === 'gruppe') gruppeBauen(ziel, teil, schliessen);
    else ziel.append(eintragBauen(teil, schliessen));
  }
}

function gruppeBauen(ziel: HTMLElement, gruppe: MenueGruppe, schliessen: () => void): void {
  const pfeil = element('i', 'fa-solid', { 'aria-hidden': 'true' });
  const knopf = menueEintragElement({ titel: gruppe.titel, symbol: gruppe.symbol, rechts: pfeil, klasse: gruppe.klasse });
  knopf.setAttribute('aria-haspopup', 'menu');
  const inhalt = element('div', 'kt-menue-gruppe', { role: 'group', 'aria-label': gruppe.titel });
  teileBauen(inhalt, gruppe.teile, schliessen);
  const setzen = (offen: boolean) => {
    inhalt.hidden = !offen;
    knopf.setAttribute('aria-expanded', String(offen));
    pfeil.className = `fa-solid ${offen ? 'fa-chevron-down' : 'fa-chevron-right'} rechts`;
  };
  setzen(Boolean(gruppe.offen));
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', () => setzen(inhalt.hidden));
  ziel.append(knopf, inhalt);
}

/** Menü aus Teilen am Anker; jeder Eintrag schließt das Menü vor seiner Aktion. */
export function menueZeigen(
  anker: HTMLElement | (() => DOMRect),
  teile: MenueTeil[],
  optionen: {
    lage?: Lage;
    /** Fläche, die das Menü nicht verdecken soll (siehe `SchwebendOptionen`). */
    freilassen?: () => Kasten | null;
    beimSchliessen?: (grund: SchliessGrund) => void;
    /** Signal des Besitzers; bricht es ab, schließt das Menü (Pflicht wie bei `schwebendZeigen`). */
    signal: AbortSignal;
    titel?: string;
    /** Klasse des Menüs, etwa `blockmenue`. */
    klasse?: string;
    /** Fokus auf den ersten Eintrag (bei Bedienung mit der Tastatur). */
    fokus?: boolean;
  },
): Schwebend {
  const menue = element('div', `kt-menue ${optionen.klasse ?? ''}`.trim(), { role: 'menu' });
  if (optionen.titel) menue.setAttribute('aria-label', optionen.titel);
  let griff: Schwebend | null = null;
  const schliessen = () => griff?.schliessen();
  teileBauen(menue, teile, schliessen);
  pfeiltasten(menue);
  griff = schwebendZeigen(anker, menue, optionen);
  if (optionen.fokus) bedienbar(menue)[0]?.focus({ preventScroll: true });
  return griff;
}
