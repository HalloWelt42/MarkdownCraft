/**
 * Suchbare Sprachwahl eines Codeblocks: Eingabefeld oben, Liste darunter, Pfeiltasten und Enter.
 */
import { tastaturSetzen } from '../../../../kern/tastaturart';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { element } from '../gemeinsam/dom';
import { menueEintragElement, schwebendZeigen, type Schwebend } from '../gemeinsam/schwebend';
import { sprachen, spracheTrifft, type Sprache } from './sprachen';

const T = TEXTE_BLOECKE.code;
/** Sprache ohne Hervorhebung, so steht sie im Code-Zaun. */
const NUR_TEXT = 'text';

/** Was gewählt werden kann: eine Sprache, kein Hervorheben, oder Umwandeln in Diagramm bzw. SVG. */
export type SprachWahl = { art: 'sprache'; id: string | null } | { art: 'diagramm' } | { art: 'svg' };

interface Zeile {
  titel: string;
  wahl: SprachWahl;
  aktiv: boolean;
  passt(anfrage: string): boolean;
}

function zeilenBauen(aktuell: string | null): Zeile[] {
  const sondern: Zeile[] = [
    { titel: T.automatisch, wahl: { art: 'sprache', id: null }, aktiv: !aktuell, passt: (a) => !a || T.automatisch.toLowerCase().includes(a) },
    { titel: T.keineSprache, wahl: { art: 'sprache', id: NUR_TEXT }, aktiv: aktuell === 'plaintext', passt: (a) => !a || T.keineSprache.toLowerCase().includes(a) || 'text'.startsWith(a) },
    { titel: T.diagrammSprache, wahl: { art: 'diagramm' }, aktiv: false, passt: (a) => !a || 'mermaid diagramm'.includes(a) || T.diagrammSprache.toLowerCase().includes(a) },
    { titel: T.svgSprache, wahl: { art: 'svg' }, aktiv: false, passt: (a) => !a || 'svg'.startsWith(a) || T.svgSprache.toLowerCase().includes(a) },
  ];
  const liste = sprachen().map((s: Sprache) => ({
    titel: s.titel,
    wahl: { art: 'sprache', id: s.id } as SprachWahl,
    aktiv: aktuell === s.id,
    passt: (a: string) => spracheTrifft(s, a),
  }));
  return [...sondern.slice(0, 2), ...liste, ...sondern.slice(2)];
}

export function sprachwahlZeigen(
  anker: HTMLElement,
  aktuell: string | null,
  gewaehlt: (wahl: SprachWahl) => void,
  signal: AbortSignal,
): Schwebend {
  const huelle = element('div', 'kt-menue kt-code-sprachwahl');
  const eingabe = element('input', 'kt-eingabe', { type: 'search', placeholder: T.sprachSuche, 'aria-label': T.sprachSuche });
  tastaturSetzen(eingabe, 'suche');
  const liste = element('div', 'kt-code-sprachliste', { role: 'listbox' });
  huelle.append(eingabe, liste);
  const zeilen = zeilenBauen(aktuell);
  let sichtbar: Zeile[] = [];
  let markiert = 0;

  const waehlen = (zeile: Zeile | undefined) => {
    if (!zeile) return;
    schwebend.schliessen();
    gewaehlt(zeile.wahl);
  };

  const zeichnen = () => {
    const anfrage = eingabe.value.trim().toLowerCase();
    sichtbar = zeilen.filter((z) => z.passt(anfrage));
    markiert = Math.min(markiert, Math.max(0, sichtbar.length - 1));
    liste.replaceChildren();
    if (!sichtbar.length) {
      const leer = element('div', 'kt-menue-kopf');
      leer.textContent = T.keinTreffer;
      liste.append(leer);
    }
    sichtbar.forEach((zeile, i) => {
      const knopf = menueEintragElement({ titel: zeile.titel, klasse: `${i === markiert ? 'gewaehlt' : ''} ${zeile.aktiv ? 'aktiv' : ''}`.trim() });
      knopf.setAttribute('role', 'option');
      knopf.tabIndex = -1;
      knopf.addEventListener('mousedown', (e) => e.preventDefault());
      knopf.addEventListener('click', () => waehlen(zeile));
      liste.append(knopf);
    });
    liste.children[markiert]?.scrollIntoView?.({ block: 'nearest' });
  };

  eingabe.addEventListener('input', () => {
    markiert = 0;
    zeichnen();
  });
  eingabe.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!sichtbar.length) return;
      markiert = (markiert + (e.key === 'ArrowDown' ? 1 : -1) + sichtbar.length) % sichtbar.length;
      zeichnen();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      waehlen(sichtbar[markiert]);
    }
  });

  markiert = Math.max(0, zeilen.findIndex((z) => z.aktiv));
  zeichnen();
  const schwebend = schwebendZeigen(anker, huelle, { lage: 'unten', signal });
  eingabe.focus();
  return schwebend;
}
