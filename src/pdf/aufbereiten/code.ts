/**
 * Code mit Hervorhebung: lowlight zerlegt den Code wie im Editor, jede Klasse bekommt die Codefarbe des Schemas
 * (dieselbe Zuordnung wie `bloecke.css`). Ergebnis sind farbige Läufe; gleiche Läufe hintereinander werden einer.
 */
import type { Element, ElementContent, Root } from 'hast';
import { lowlight, sprachId } from '../../editor/erweiterungen/bloecke/code/sprachen';
import type { FarbName } from '../../themen/schemata';
import type { CodeLauf } from '../modell';

interface Stil {
  farbe?: FarbName;
  kursiv?: boolean;
  fett?: boolean;
}

/** Klassen der Hervorhebung und ihre Wirkung; Abbild von `.kt-code .hljs-*` in `bloecke.css`. */
const KLASSEN: Record<string, Stil> = {
  'hljs-comment': { farbe: 'syn-kommentar', kursiv: true },
  'hljs-quote': { farbe: 'syn-kommentar', kursiv: true },
  'hljs-keyword': { farbe: 'syn-schluessel' },
  'hljs-selector-tag': { farbe: 'syn-schluessel' },
  'hljs-literal': { farbe: 'syn-schluessel' },
  'hljs-doctag': { farbe: 'syn-schluessel' },
  'hljs-string': { farbe: 'syn-zeichenkette' },
  'hljs-regexp': { farbe: 'syn-zeichenkette' },
  'hljs-addition': { farbe: 'syn-zeichenkette' },
  'hljs-number': { farbe: 'syn-zahl' },
  'hljs-title': { farbe: 'syn-funktion' },
  'hljs-section': { farbe: 'syn-funktion' },
  'hljs-type': { farbe: 'syn-typ' },
  'hljs-built_in': { farbe: 'syn-typ' },
  'hljs-class': { farbe: 'syn-typ' },
  'hljs-variable': { farbe: 'syn-variable' },
  'hljs-template-variable': { farbe: 'syn-variable' },
  'hljs-params': { farbe: 'syn-variable' },
  'hljs-attr': { farbe: 'syn-attribut' },
  'hljs-attribute': { farbe: 'syn-attribut' },
  'hljs-name': { farbe: 'syn-attribut' },
  'hljs-selector-attr': { farbe: 'syn-attribut' },
  'hljs-selector-class': { farbe: 'syn-attribut' },
  'hljs-selector-id': { farbe: 'syn-attribut' },
  'hljs-property': { farbe: 'syn-attribut' },
  'hljs-operator': { farbe: 'syn-operator' },
  'hljs-punctuation': { farbe: 'syn-operator' },
  'hljs-symbol': { farbe: 'syn-operator' },
  'hljs-bullet': { farbe: 'syn-operator' },
  'hljs-meta': { farbe: 'syn-meta' },
  'hljs-tag': { farbe: 'syn-meta' },
  'hljs-link': { farbe: 'syn-meta' },
  'hljs-deletion': { farbe: 'gefahr' },
  'hljs-emphasis': { kursiv: true },
  'hljs-strong': { fett: true },
};

function klassenStil(element: Element, geerbt: Stil): Stil {
  const klassen = element.properties?.className;
  const liste = Array.isArray(klassen) ? klassen.map(String) : [];
  return liste.reduce<Stil>((stil, klasse) => ({ ...stil, ...KLASSEN[klasse] }), geerbt);
}

function gleich(a: CodeLauf, b: Stil): boolean {
  return a.farbe === b.farbe && !!a.kursiv === !!b.kursiv && !!a.fett === !!b.fett;
}

function anhaengen(laeufe: CodeLauf[], text: string, stil: Stil): void {
  if (!text) return;
  const letzter = laeufe[laeufe.length - 1];
  if (letzter && gleich(letzter, stil)) {
    letzter.text += text;
    return;
  }
  const lauf: CodeLauf = { text };
  if (stil.farbe) lauf.farbe = stil.farbe;
  if (stil.kursiv) lauf.kursiv = true;
  if (stil.fett) lauf.fett = true;
  laeufe.push(lauf);
}

function sammeln(knoten: ElementContent[], stil: Stil, laeufe: CodeLauf[]): void {
  for (const k of knoten) {
    if (k.type === 'text') anhaengen(laeufe, k.value, stil);
    else if (k.type === 'element') sammeln(k.children, klassenStil(k, stil), laeufe);
  }
}

/** Code als farbige Läufe; ohne bekannte Sprache ein Lauf in Textfarbe. */
export function codeLaeufe(code: string, sprache: string | null): CodeLauf[] {
  const id = sprachId(sprache) ?? (sprache && lowlight.registered(sprache) ? sprache : null);
  const laeufe: CodeLauf[] = [];
  if (!id || id === 'plaintext') {
    anhaengen(laeufe, code, {});
    return laeufe;
  }
  try {
    const baum: Root = lowlight.highlight(id, code);
    sammeln(baum.children as ElementContent[], {}, laeufe);
  } catch {
    anhaengen(laeufe, code, {});
  }
  return laeufe;
}
