/**
 * Lage schwebender Elemente, die eine Stelle für alle Menüs und Auswahlen des Editors: an einem Anker,
 * unter ihm, wenn dort Platz ist, sonst darüber, sonst auf der größeren Seite mit begrenzter Höhe (die Liste rollt
 * dann in sich); neben ihm (rechts, sonst links) für Menüs an Griffen. Links und rechts rückt das Element vom Rand
 * ein. Sichtbar heißt auf Telefon und Tablet: über der Bildschirmtastatur (Visual Viewport).
 * Zwischen Anker und Element liegt genau der Abstand, nichts sonst. Reine Rechnung plus ein kleines Anwenden auf das
 * Element (position: fixed, das Element hängt am Seitenkörper, so schneidet es kein Rahmen mit overflow ab).
 */

export interface Kasten {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Groesse {
  breite: number;
  hoehe: number;
}

/** Sichtbarer Bereich in Fensterkoordinaten; ohne Versatz beginnt er links oben. */
export interface Bereich extends Groesse {
  x?: number;
  y?: number;
}

export type Seite = 'unten' | 'oben' | 'rechts';

export interface LageOptionen {
  /** Bevorzugte Seite; `rechts` steht neben dem Anker (am Griff einer Zeile), oben bündig. */
  seite?: Seite;
  ausrichtung?: 'start' | 'ende';
  /** Abstand zum Anker in Pixeln. */
  abstand?: number;
  /** Mindestabstand zum Fensterrand in Pixeln. */
  rand?: number;
}

export interface Lage {
  x: number;
  y: number;
  seite: 'unten' | 'oben' | 'rechts' | 'links';
  /** Verfügbare Höhe auf der gewählten Seite (für Listen, die dann rollen). */
  maxHoehe: number;
}

export function berechneLage(anker: Kasten, element: Groesse, fenster: Bereich, optionen: LageOptionen = {}): Lage {
  const { seite = 'unten', ausrichtung = 'start', abstand = 4, rand = 8 } = optionen;
  const ox = fenster.x ?? 0;
  const oy = fenster.y ?? 0;
  if (seite === 'rechts') return daneben(anker, element, fenster, abstand, rand);
  // Liegt der Anker selbst außerhalb des Bereichs (etwa die Schreibmarke unter den Meldungen), zählt nur der
  // Teil, der im Bereich liegt: Das Element ragt nie über ihn hinaus.
  const platzUnten = oy + fenster.hoehe - Math.max(anker.bottom, oy) - abstand - rand;
  const platzOben = Math.min(anker.top, oy + fenster.hoehe) - oy - abstand - rand;
  const passtUnten = element.hoehe <= platzUnten;
  const passtOben = element.hoehe <= platzOben;
  let gewaehlt: 'unten' | 'oben' = seite;
  if (seite === 'unten' && !passtUnten && (passtOben || platzOben > platzUnten)) gewaehlt = 'oben';
  if (seite === 'oben' && !passtOben && (passtUnten || platzUnten > platzOben)) gewaehlt = 'unten';
  const maxHoehe = Math.max(0, gewaehlt === 'unten' ? platzUnten : platzOben);
  const hoehe = Math.min(element.hoehe, maxHoehe);
  let y = gewaehlt === 'unten' ? anker.bottom + abstand : anker.top - abstand - hoehe;
  y = klemmen(y, oy + rand, oy + fenster.hoehe - rand - hoehe);
  let x = ausrichtung === 'start' ? anker.left : anker.right - element.breite;
  x = klemmen(x, ox + rand, ox + fenster.breite - rand - element.breite);
  return { x: Math.round(x), y: Math.round(y), seite: gewaehlt, maxHoehe: Math.floor(maxHoehe) };
}

/** Neben dem Anker: rechts, wenn es passt, sonst links, sonst am Rand; oben bündig, nach oben geschoben, wo nötig. */
function daneben(anker: Kasten, element: Groesse, fenster: Bereich, abstand: number, rand: number): Lage {
  const ox = fenster.x ?? 0;
  const oy = fenster.y ?? 0;
  const maxHoehe = Math.max(0, fenster.hoehe - 2 * rand);
  const hoehe = Math.min(element.hoehe, maxHoehe);
  const rechts = anker.right + abstand;
  const links = anker.left - abstand - element.breite;
  const passtRechts = rechts + element.breite <= ox + fenster.breite - rand;
  const passtLinks = links >= ox + rand;
  const gewaehlt = passtRechts || !passtLinks ? 'rechts' : 'links';
  const x = klemmen(gewaehlt === 'rechts' ? rechts : links, ox + rand, ox + fenster.breite - rand - element.breite);
  const y = klemmen(anker.top, oy + rand, oy + fenster.hoehe - rand - hoehe);
  return { x: Math.round(x), y: Math.round(y), seite: gewaehlt, maxHoehe: Math.floor(maxHoehe) };
}

function klemmen(wert: number, min: number, max: number): number {
  return max < min ? min : Math.min(Math.max(wert, min), max);
}

/**
 * Streifen am unteren Fensterrand, den schwebende Elemente frei lassen, in px vom unteren Rand des Fensters: der Platz
 * der Meldungen. Der Editor kennt die Meldungen nicht; die Hülle setzt den Wert (`untenFreiSetzen`), hier
 * zählt er zum sichtbaren Bereich, und wer ihn beobachtet, platziert neu.
 */
let untenFrei = 0;
const untenZuhoerer = new Set<() => void>();

/** Setzt den unten freizuhaltenden Streifen; meldet eine Änderung allen, die den sichtbaren Bereich beobachten. */
export function untenFreiSetzen(px: number): void {
  const wert = Math.max(0, px);
  if (wert === untenFrei) return;
  untenFrei = wert;
  for (const f of [...untenZuhoerer]) f();
}

/** Platz der Meldungen am unteren Fensterrand in px (für Flächen, die ihre Lage nicht über `lage.ts` rechnen). */
export function untenFreiLesen(): number {
  return untenFrei;
}

/** Bereich ohne den Streifen am unteren Fensterrand (`fensterHoehe` misst bis zum unteren Rand des Fensters). */
export function bereichOhneUnten(bereich: Bereich, fensterHoehe: number, frei: number): Bereich {
  if (frei <= 0) return bereich;
  const grenze = fensterHoehe - frei - (bereich.y ?? 0);
  return { ...bereich, hoehe: Math.max(0, Math.min(bereich.hoehe, grenze)) };
}

/**
 * Sichtbarer Teil des Fensters: der Visual Viewport (ohne Bildschirmtastatur, beim Zoomen der gezeigte
 * Ausschnitt), sonst das ganze Fenster; ohne den Streifen der Meldungen unten.
 */
export function sichtbarerBereich(): Bereich {
  const v = typeof window !== 'undefined' ? window.visualViewport : null;
  const bereich = v ? { x: v.offsetLeft, y: v.offsetTop, breite: v.width, hoehe: v.height } : { breite: window.innerWidth, hoehe: window.innerHeight };
  return bereichOhneUnten(bereich, window.innerHeight, untenFrei);
}

/**
 * Meldet Größen- und Lageänderungen des sichtbaren Bereichs (Tastatur auf und zu, Zoomen, Meldungen kommen und gehen);
 * liefert die Abmeldung.
 */
export function beiSichtbaremBereich(rueckruf: () => void): () => void {
  untenZuhoerer.add(rueckruf);
  const v = typeof window !== 'undefined' ? window.visualViewport : null;
  v?.addEventListener('resize', rueckruf);
  v?.addEventListener('scroll', rueckruf);
  return () => {
    untenZuhoerer.delete(rueckruf);
    v?.removeEventListener('resize', rueckruf);
    v?.removeEventListener('scroll', rueckruf);
  };
}

/**
 * Natürliche Größe des Elements, ohne eine früher gesetzte Höchsthöhe. Gemessen wird der Rahmen, nicht
 * `scrollHeight`: Dort zählten auch unsichtbare, absolut gesetzte Kinder mit (etwa die Ansage für Bildschirmleser am
 * Ende einer rollenden Liste), und das Menü stünde weit über der Zeile.
 *
 * Höchsthöhe und Rollstand stehen danach wieder wie vorher: Ohne Höchsthöhe rollt die Liste nicht, ihr Rollstand fiele
 * auf 0, und weil jedes Rollen die Lage neu misst, ließe sich eine lange Liste (Einfügen) nie über den unteren Rand
 * hinaus rollen (Gegenprüfung).
 */
export function natuerlicheGroesse(element: HTMLElement): Groesse {
  const hoechst = element.style.maxHeight;
  const rollen = element.scrollTop;
  element.style.maxHeight = '';
  const kasten = element.getBoundingClientRect();
  element.style.maxHeight = hoechst;
  element.scrollTop = rollen;
  return { breite: kasten.width, hoehe: kasten.height };
}

/** Setzt das Element (position: fixed) an den Anker. `maxHoehe` begrenzt rollende Listen. */
export function platzieren(element: HTMLElement, anker: Kasten, optionen: LageOptionen = {}): Lage {
  element.style.position = 'fixed';
  const groesse = natuerlicheGroesse(element);
  const lage = berechneLage(anker, groesse, sichtbarerBereich(), optionen);
  element.style.left = `${lage.x}px`;
  element.style.top = `${lage.y}px`;
  element.style.maxHeight = lage.maxHoehe < groesse.hoehe ? `${lage.maxHoehe}px` : '';
  return lage;
}

/** Anker an der Auswahl bzw. Schreibmarke des Editors. */
export function auswahlKasten(view: { coordsAtPos(pos: number): Kasten }, von: number, bis: number): Kasten {
  const a = view.coordsAtPos(von);
  const b = view.coordsAtPos(bis);
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}
