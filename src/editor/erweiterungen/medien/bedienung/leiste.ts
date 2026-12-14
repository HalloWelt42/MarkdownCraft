/**
 * Schwebende Objektleiste einer Knotenansicht (Bild, Video, Einbettung, Spalten) und ein kurzes Eingabefeld
 * darunter (Alt-Text, Bildunterschrift, Adresse). Sichtbar ist die Leiste nur bei ausgewähltem Knoten (CSS).
 * Ein Knopf mit `wahl` öffnet ein kleines Menü an sich (etwa die Größe); das Kontextmenü zeigt dieselbe Wahl als Gruppe.
 * Ein gesperrter Knopf bleibt stehen, sieht blass aus und nennt als Hinweis, warum er gerade nicht geht; im Kontextmenü
 * ist er gesperrt mit demselben Hinweis.
 */
import { tastaturSetzen } from '../../../../kern/tastaturart';
import { BEDIENUNG, element, knopfMit, symbol, symbolKnopf, trenner } from './dom';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { menueZeigen } from '../../bloecke/gemeinsam/schwebend';

/** Ein Eintrag im Menü eines Knopfs mit Wahl. */
export interface WahlEintrag {
  titel: string;
  /** Die geltende Wahl trägt das Häkchen. */
  aktiv: boolean;
  aktion: () => void;
}

export interface LeistenKnopf {
  /** Font-Awesome-Klassen; alternativ eigener Inhalt über `inhalt`. */
  symbol: string;
  inhalt?: () => HTMLElement;
  titel: string;
  aktion: () => void;
  /** Statt `aktion` ein Menü mit diesen Einträgen am Knopf. */
  wahl?: () => WahlEintrag[];
  /** Hervorgehoben (etwa die gewählte Ausrichtung). */
  aktiv?: () => boolean;
  /** Ausgeblendet, wenn die Funktion hier nicht passt. */
  sichtbar?: () => boolean;
  /**
   * Warum der Knopf gerade nicht geht, als Satz (Hinweis statt Titel); null, wenn er geht. Die Aktion läuft trotzdem,
   * damit sie den Grund melden kann (am Telefon gibt es keinen Hinweis beim Überfahren).
   */
  gesperrt?: () => string | null;
  gefahr?: boolean;
  /** Ändert nichts am Dokument (Vollbild, Herunterladen, Öffnen): Nur solche Knöpfe bietet das Kontextmenü im Lesemodus an. */
  liest?: boolean;
}

/** Knopf der Leiste: entweder mit Aktion oder mit Wahl (dann öffnet die Aktion das Menü). */
export type LeistenAngabe = Omit<LeistenKnopf, 'aktion'> & ({ aktion: () => void } | { wahl: () => WahlEintrag[] });

export type LeistenEintrag = LeistenAngabe | 'trenner' | HTMLElement;

export interface Leiste {
  element: HTMLElement;
  /** Hervorhebung und Sichtbarkeit nach einer Änderung des Knotens neu setzen. */
  aktualisieren(): void;
}

/** Knöpfe je gebauter Leiste, damit das Kontextmenü dieselben Aktionen anbietet. */
const LEISTEN = new WeakMap<HTMLElement, LeistenKnopf[]>();

/**
 * Aktionen der Leiste eines Mediums: das Element, in dem die Leiste unmittelbar steht (`ziel` oder sein nächster
 * Vorfahr mit Leiste bis vor `grenze`), und die sichtbaren Knöpfe der Leiste. null, wenn dort keine Leiste steht.
 */
export function leistenAktionen(ziel: Node, grenze: Element): { medium: Element; knoepfe: LeistenKnopf[] } | null {
  for (let el: Element | null = ziel instanceof Element ? ziel : ziel.parentElement; el && el !== grenze; el = el.parentElement) {
    const leiste = Array.from(el.children).find((k): k is HTMLElement => k instanceof HTMLElement && LEISTEN.has(k));
    if (leiste) return { medium: el, knoepfe: (LEISTEN.get(leiste) ?? []).filter((k) => !k.sichtbar || k.sichtbar()) };
  }
  return null;
}

/** Merkmal der Leiste, solange eines ihrer Menüs offen ist: Dann bleibt sie stehen, obwohl der Fokus im Menü liegt. */
export const MENUE_OFFEN = 'data-menue-offen';

/** Menü einer Wahl am Knopf; die gewählte Stufe trägt das Häkchen. Es schließt, wenn `signal` abbricht. */
function wahlZeigen(anker: HTMLElement, titel: string, eintraege: WahlEintrag[], signal: AbortSignal): void {
  const leiste = anker.closest('.kt-medien-leiste');
  leiste?.setAttribute(MENUE_OFFEN, '');
  menueZeigen(anker, eintraege.map((e) => ({ art: 'eintrag' as const, titel: e.titel, aktiv: e.aktiv, aktion: e.aktion })), {
    titel,
    signal,
    beimSchliessen: () => leiste?.removeAttribute(MENUE_OFFEN),
  });
}

/** Vervollständigt eine Angabe: Ein Knopf mit Wahl bekommt als Aktion das Öffnen seines Menüs. */
function knopfAngabe(eintrag: LeistenAngabe, knopf: () => HTMLElement, signal: AbortSignal): LeistenKnopf {
  if ('aktion' in eintrag) return eintrag;
  return { ...eintrag, aktion: () => wahlZeigen(knopf(), eintrag.titel, eintrag.wahl(), signal) };
}

/** Leiste eines Mediums; `signal` ist das der Ansicht, mit ihm schließen die Menüs der Wahlknöpfe. */
export function leisteBauen(eintraege: LeistenEintrag[], signal: AbortSignal): Leiste {
  const element_ = element('div', { klasse: `kt-schwebend kt-leiste kt-medien-leiste kt-nicht-drucken ${BEDIENUNG}`, attribute: { contenteditable: 'false', role: 'toolbar' } });
  const knoepfe: { knopf: HTMLButtonElement; angabe: LeistenKnopf }[] = [];
  for (const eintrag of eintraege) {
    if (eintrag === 'trenner') {
      element_.append(trenner());
    } else if (eintrag instanceof HTMLElement) {
      element_.append(eintrag);
    } else {
      const angabe = knopfAngabe(eintrag, () => knopf, signal);
      const knopf = knopfMit(eintrag.inhalt ? eintrag.inhalt() : symbol(eintrag.symbol), eintrag.titel, angabe.aktion);
      if (eintrag.gefahr) knopf.classList.add('kt-medien-gefahr');
      if (angabe.wahl) knopf.setAttribute('aria-haspopup', 'menu');
      knoepfe.push({ knopf, angabe });
      element_.append(knopf);
    }
  }
  const aktualisieren = () => {
    for (const { knopf, angabe } of knoepfe) {
      knopf.classList.toggle('aktiv', angabe.aktiv?.() ?? false);
      knopf.hidden = angabe.sichtbar ? !angabe.sichtbar() : false;
      if (!angabe.gesperrt) continue;
      const grund = angabe.gesperrt();
      knopf.classList.toggle('gesperrt', grund !== null);
      knopf.setAttribute('aria-disabled', String(grund !== null));
      knopf.title = grund ?? angabe.titel;
    }
  };
  aktualisieren();
  LEISTEN.set(element_, knoepfe.map((k) => k.angabe));
  return { element: element_, aktualisieren };
}

export interface EingabeAngaben {
  wert: string;
  platzhalter: string;
  /** Mehrzeilig (Alt-Text) statt einzeilig. */
  mehrzeilig?: boolean;
  uebernehmen(wert: string): void;
  abbrechen(): void;
}

/** Eingabefeld unter der Leiste; Enter übernimmt (bei mehrzeilig Mod+Enter), Escape bricht ab. */
export function eingabeBauen(angaben: EingabeAngaben): HTMLElement {
  const feld = angaben.mehrzeilig
    ? element('textarea', { klasse: 'kt-eingabe kt-medien-textfeld', attribute: { rows: '3', placeholder: angaben.platzhalter } })
    : element('input', { klasse: 'kt-eingabe', attribute: { type: 'text', placeholder: angaben.platzhalter } });
  tastaturSetzen(feld, angaben.mehrzeilig ? 'fliesstext' : 'zeile');
  feld.value = angaben.wert;
  feld.setAttribute('aria-label', angaben.platzhalter);
  const uebernehmen = () => angaben.uebernehmen(feld.value.trim());
  feld.addEventListener('keydown', (ereignis) => {
    const ke = ereignis as KeyboardEvent;
    if (ke.key === 'Escape') {
      ke.preventDefault();
      angaben.abbrechen();
    } else if (ke.key === 'Enter' && (!angaben.mehrzeilig || ke.metaKey || ke.ctrlKey)) {
      ke.preventDefault();
      uebernehmen();
    }
  });
  const ok = symbolKnopf('fa-solid fa-check', TEXTE_MEDIEN.eingabe.uebernehmen, uebernehmen);
  const zu = symbolKnopf('fa-solid fa-xmark', TEXTE_MEDIEN.eingabe.abbrechen, angaben.abbrechen);
  const huelle = element('div', { klasse: `kt-schwebend kt-medien-eingabe ${BEDIENUNG}`, attribute: { contenteditable: 'false' } }, [feld, ok, zu]);
  queueMicrotask(() => {
    feld.focus();
    feld.select();
  });
  return huelle;
}
