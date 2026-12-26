/**
 * Formen in der `.handschrift.svg` (docs/FORMAT.md, Abschnitt Handschrift, "Formen"): je Form eine Zeile in
 * der Gruppe `<g id="formen">` direkt vor der Tinte, neue Formen hinten angehängt (der Sync-Dienst führt zeilenweise
 * zusammen). Jede Form ist eine echte SVG-Form (`line`, `path`, `rect`, `ellipse`, `polygon`), die jedes Programm
 * zeigt; was MarkdownCraft liest, steht in den `kt:`-Angaben:
 *
 * - `kt:form` Art, `kt:f` Farbe als Name der Palette, `kt:s` Stärke, `kt:t` Entstehung in ms seit 1970,
 * - Linie und Pfeil `kt:von` und `kt:bis` ("x y"), sonst `kt:mitte` ("x y"), `kt:groesse` ("breite hoehe") und
 *   `kt:drehung` (Grad im Uhrzeigersinn), beim Dreieck `kt:ecken` (drei Punkte im Einheitsrahmen),
 * - `kt:fuellung="ja"` bei gefüllten Formen (fehlt sonst),
 * - `kt:stand` der Stand der letzten Änderung (`stand.ts`; fehlt bei nie geänderten Formen).
 *
 * Eine Form, deren Element genau die Angaben trägt, die MarkdownCraft schreibt, entsteht beim Schreiben neu aus den Werten.
 * Trägt es mehr (eine neuere Version), bleibt seine Zeile Zeichen für Zeichen, solange die Form sich nicht ändert.
 * Elemente der Gruppe ohne lesbare Form (unbekannte Art) bleiben wörtlich erhalten.
 */
import { pfeilSpitze, welt } from '../formen/geometrie';
import { DREIECK_VORGABE, formGestuft, istFormArt, istOffen, type Form, type Ende, type MassVersatz, type Ort, type Verbindung } from '../formen/modell';
import { kachelKennung } from '../buchseite';
import { farbName } from '../modell';
import { standAus } from '../stand';
import { VORGABEN } from '../vorgaben';
import { farbWert, KT_NAMENSRAUM, xml, zahl } from './werte';

export const FORMEN_GRUPPE = 'formen';

type Angaben = [name: string, wert: string][];

const paar = (p: Ort) => `${zahl(p.x)} ${zahl(p.y)}`;

/** Element und Angaben der sichtbaren Form, wie fremde Programme sie zeigen (Farben des Schemas Hell). */
function sichtbar(f: Form): { tag: string; angaben: Angaben } {
  const farbe = farbWert(f.farbe);
  const gefuellt = !istOffen(f) && f.fuellung;
  const stil: Angaben = [
    ['fill', gefuellt ? farbe : 'none'],
    ...(gefuellt ? [['fill-opacity', zahl(VORGABEN.formen.fuellDeckung)] as [string, string]] : []),
    ['stroke', farbe],
    ['stroke-width', zahl(f.staerke)],
    ['stroke-linecap', 'round'],
    ['stroke-linejoin', 'round'],
  ];
  if (istOffen(f)) {
    if (f.art === 'linie') return { tag: 'line', angaben: [['x1', zahl(f.a.x)], ['y1', zahl(f.a.y)], ['x2', zahl(f.b.x)], ['y2', zahl(f.b.y)], ...stil] };
    const [k1, k2] = pfeilSpitze(f);
    return { tag: 'path', angaben: [['d', `M${paar(f.a)}L${paar(f.b)}M${paar(k1)}L${paar(f.b)}L${paar(k2)}`], ...stil] };
  }
  const k = f.kasten;
  const drehen: Angaben = k.drehung ? [['transform', `rotate(${zahl(k.drehung)} ${zahl(k.cx)} ${zahl(k.cy)})`]] : [];
  if (f.art === 'rechteck') {
    return { tag: 'rect', angaben: [['x', zahl(k.cx - k.breite / 2)], ['y', zahl(k.cy - k.hoehe / 2)], ['width', zahl(k.breite)], ['height', zahl(k.hoehe)], ...drehen, ...stil] };
  }
  if (f.art === 'ellipse') {
    return { tag: 'ellipse', angaben: [['cx', zahl(k.cx)], ['cy', zahl(k.cy)], ['rx', zahl(k.breite / 2)], ['ry', zahl(k.hoehe / 2)], ...drehen, ...stil] };
  }
  const punkte = (f.ecken ?? DREIECK_VORGABE).map((e) => welt(k, { x: e.x * k.breite, y: e.y * k.hoehe }));
  return { tag: 'polygon', angaben: [['points', punkte.map((p) => `${zahl(p.x)},${zahl(p.y)}`).join(' ')], ...stil] };
}

/** Angaben, die MarkdownCraft liest. */
function eigene(f: Form): Angaben {
  const lage: Angaben = istOffen(f)
    ? [['kt:von', paar(f.a)], ['kt:bis', paar(f.b)]]
    : [
        ['kt:mitte', `${zahl(f.kasten.cx)} ${zahl(f.kasten.cy)}`],
        ['kt:groesse', `${zahl(f.kasten.breite)} ${zahl(f.kasten.hoehe)}`],
        ['kt:drehung', zahl(f.kasten.drehung)],
        ...(f.art === 'dreieck' ? [['kt:ecken', (f.ecken ?? DREIECK_VORGABE).map((e) => `${e.x} ${e.y}`).join(' ')] as [string, string]] : []),
      ];
  return [
    ['kt:form', f.art],
    ...lage,
    ['kt:f', f.farbe],
    ['kt:s', zahl(f.staerke)],
    ...(istOffen(f) && f.mass ? [['kt:mass', 'ja'] as [string, string]] : []),
    ...(istOffen(f) && f.mass && f.massVersatz
      ? [['kt:mass-lage', `${zahl(f.massVersatz.entlang)} ${zahl(f.massVersatz.quer)}${f.massVersatz.hand ? ' hand' : ''}`] as [string, string]]
      : []),
    ...(istOffen(f) && f.enden && Object.keys(f.enden).length
      ? [['kt:enden', (['a', 'b'] as const).flatMap((e) => (f.enden?.[e] ? [`${e}:${f.enden[e].id}:${f.enden[e].ende}`] : [])).join(' ')] as [string, string]]
      : []),
    ...(!istOffen(f) && f.fuellung ? [['kt:fuellung', 'ja'] as [string, string]] : []),
    ['kt:t', String(Math.round(f.beginn))],
    ...(f.zettel !== undefined ? [['kt:zettel', f.zettel] as [string, string]] : []),
    ...(f.stand !== undefined ? [['kt:stand', String(Math.round(f.stand))] as [string, string]] : []),
  ];
}

function alleAngaben(f: Form): { tag: string; angaben: Angaben } {
  const s = sichtbar(f);
  return { tag: s.tag, angaben: [['id', f.id], ...s.angaben, ...eigene(f)] };
}

/** Form-Objekte ändern sich nie, eine wörtlich gelesene Zeile gilt darum, solange es das Objekt gibt. */
const woertlich = new WeakMap<Form, string>();

/** Die Zeile einer Form in der Datei. */
export function formZeile(f: Form): string {
  const z = woertlich.get(f);
  if (z !== undefined) return z;
  const { tag, angaben } = alleAngaben(f);
  return `<${tag} ${angaben.map(([n, w]) => `${n}="${xml(w)}"`).join(' ')}/>`;
}

/**
 * Alles, was eine Form in der Datei ausmacht, außer Kennung und Stand: für abgeleitete Kennungen (`kennungen.ts`) und
 * den Gleichstand beim Zusammenführen (`stand.ts`).
 */
export function formInhalt(f: Form): string {
  return formZeile({ ...f, id: '', stand: undefined });
}

// ---------- Lesen ----------

function zahlen(text: string | null, anzahl: number): number[] | null {
  if (text === null) return null;
  const werte = text.trim().split(/[\s,]+/).map(Number);
  return werte.length === anzahl && werte.every(Number.isFinite) ? werte : null;
}

/** Lage der Längenangabe aus `kt:mass-lage` ("entlang quer", dahinter "hand"); unlesbar oder fehlend: Grundort. */
function massLageAus(text: string | null): { massVersatz?: MassVersatz } {
  if (text === null) return {};
  const teile = text.trim().split(/\s+/);
  const hand = teile.at(-1) === 'hand';
  const werte = zahlen((hand ? teile.slice(0, -1) : teile).join(' '), 2);
  return werte ? { massVersatz: { entlang: werte[0], quer: werte[1], ...(hand ? { hand: true as const } : {}) } } : {};
}

/** Verbundene Enden aus `kt:enden` ("a:f-...:b b:f-...:a"); Unlesbares fällt weg. */
function endenAus(text: string | null): { enden?: Partial<Record<Ende, Verbindung>> } {
  if (text === null) return {};
  const enden: Partial<Record<Ende, Verbindung>> = {};
  for (const teil of text.trim().split(/\s+/)) {
    const m = /^([ab]):(\S+):([ab])$/.exec(teil);
    if (m) enden[m[1] as Ende] = { id: m[2], ende: m[3] as Ende };
  }
  return Object.keys(enden).length ? { enden } : {};
}

function positiv(text: string | null, ersatz: number): number {
  const n = Number(text);
  return text !== null && Number.isFinite(n) && n > 0 ? n : ersatz;
}

/**
 * Form aus einem Element der Formengruppe, null ohne lesbare Form (dann bleibt das Element wörtlich erhalten).
 * `zeile` ist das Element als Zeile: Trägt es mehr oder andere Angaben, als MarkdownCraft schreibt, bleibt sie die Zeile der Form.
 */
export function formAusElement(el: Element, zeile: () => string): Form | null {
  const kt = (name: string) => el.getAttributeNS(KT_NAMENSRAUM, name);
  const art = kt('form');
  if (!istFormArt(art)) return null;
  const basis = {
    id: el.getAttribute('id') ?? '',
    farbe: farbName(kt('f')),
    staerke: positiv(kt('s'), VORGABEN.stift.staerke),
    beginn: Math.round(Number(kt('t')) || 0),
    ...zettelFeld(kachelKennung(kt('zettel'))),
    ...standFeld(standAus(kt('stand'))),
  };
  let f: Form;
  if (art === 'linie' || art === 'pfeil') {
    const a = zahlen(kt('von'), 2);
    const b = zahlen(kt('bis'), 2);
    if (!a || !b) return null;
    const mass = art === 'linie' && kt('mass') === 'ja';
    f = { ...basis, art, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, ...(mass ? { mass: true as const, ...massLageAus(kt('mass-lage')) } : {}), ...endenAus(kt('enden')) };
  } else {
    const mitte = zahlen(kt('mitte'), 2);
    const groesse = zahlen(kt('groesse'), 2);
    if (!mitte || !groesse || groesse[0] <= 0 || groesse[1] <= 0) return null;
    const drehung = Number(kt('drehung'));
    const kasten = { cx: mitte[0], cy: mitte[1], breite: groesse[0], hoehe: groesse[1], drehung: Number.isFinite(drehung) ? drehung : 0 };
    const roh = art === 'dreieck' ? zahlen(kt('ecken'), 6) : null;
    // Ecken, die sich nicht lesen lassen, sind keine Form dieser Version: Das Element bleibt wörtlich (fehlen sie, gilt die Vorgabe).
    if (art === 'dreieck' && !roh && kt('ecken') !== null) return null;
    const ecken = roh ? [0, 2, 4].map((i) => ({ x: roh[i], y: roh[i + 1] })) : DREIECK_VORGABE.map((e) => ({ ...e }));
    f = { ...basis, art, kasten, fuellung: kt('fuellung') === 'ja', ...(art === 'dreieck' ? { ecken } : {}) };
  }
  f = formGestuft(f);
  if (!wieGeschrieben(el, f)) woertlich.set(f, zeile());
  return f;
}

function zettelFeld(zettel: string | undefined): { zettel?: string } {
  return zettel === undefined ? {} : { zettel };
}

/** Der Stand als Angabe des Modells; ohne Stand fehlt sie. */
function standFeld(stand: number | undefined): { stand?: number } {
  return stand === undefined ? {} : { stand };
}

/** Trägt das Element genau die Angaben, die MarkdownCraft für diese Form schreibt? */
function wieGeschrieben(el: Element, f: Form): boolean {
  const { tag, angaben } = alleAngaben(f);
  if (el.localName !== tag || el.attributes.length !== angaben.length) return false;
  const erwartet = new Map(angaben);
  for (const a of [...el.attributes]) {
    const name = a.namespaceURI === KT_NAMENSRAUM ? `kt:${a.localName}` : a.namespaceURI ? null : a.localName;
    if (name === null || erwartet.get(name) !== a.value) return false;
  }
  return true;
}
