/**
 * Gemerkte Lesungen (schachtelung.ts, `Lesungen`) ändern nichts am Geschriebenen. Ein Absatz schreibt sich
 * neben anderen und beim zweiten Speichern genau wie allein mit einem frischen Manager, der noch nichts gemerkt hat:
 * - gezielt mit Einheiten gleicher Art, die sich nur im Inhalt unterscheiden (Status, Formel); ihr Platzhalter beim
 *   Schreiben ist derselbe, gelesen wird ihr Markdown;
 * - als Zufallsprobe mit festem Startwert über Absätze gleichen Baus mit anderem Inhalt: Wörter mit und ohne Gestalt,
 *   Auszeichnungen, Links und Einheiten mit wechselndem Inhalt an denselben Stellen.
 * Dazu Schlüssel und Größe: Der Schlüssel wächst mit Quelle und Text, nicht mit Zeichen mal Linkziel, und bleibt
 * eindeutig; ein zu großer Eintrag wird nicht gemerkt, statt die übrigen zu verdrängen.
 */
import { describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { markdownBruecke } from '../src/editor/dateiform';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { erstelleMarkedKern } from '../src/markdown';
import { Lesungen } from '../src/markdown/lesungen';
import { lesungSchluessel, type Zeichen } from '../src/markdown/schachtelung';
import { kontext } from './bloecke-hilfe';
import { zufall } from './kombinationen-generator';

type Marke = NonNullable<JSONContent['marks']>[number];

/** Ein Manager mit eigenen gemerkten Lesungen. */
function modellBauen() {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  const bruecke = markdownBruecke(e, kern);
  const doc = (absaetze: JSONContent[][]) => e.schema.nodeFromJSON({ type: 'doc', content: absaetze.map((content) => ({ type: 'paragraph', content })) });
  return { schreiben: (absaetze: JSONContent[][]) => bruecke.frischSchreiben(doc(absaetze)), laden: (markdown: string) => bruecke.laden(markdown) };
}

/** Markdown jedes Absatzes, allein mit einem frischen Manager geschrieben. */
const allein = (absaetze: JSONContent[][]) => absaetze.map((absatz) => modellBauen().schreiben([absatz]).replace(/\n$/, ''));

/** Markdown jedes Absatzes, alle mit einem Manager geschrieben, und noch einmal (zweites Speichern). */
function zusammen(absaetze: JSONContent[][]): { erstes: string[]; zweites: string[] } {
  const m = modellBauen();
  const teilen = (markdown: string) => markdown.replace(/\n$/, '').split('\n\n');
  return { erstes: teilen(m.schreiben(absaetze)), zweites: teilen(m.schreiben(absaetze)) };
}

const LINK: Marke = { type: 'link', attrs: { href: 'u', title: null, schreibweise: null } };
const text = (t: string, ...marks: Marke[]): JSONContent => ({ type: 'text', text: t, marks });
const status = (t: string, ...marks: Marke[]): JSONContent => ({ type: 'status', attrs: { farbe: 'rot', text: t }, marks });
const formel = (latex: string, ...marks: Marke[]): JSONContent => ({ type: 'inlineMath', attrs: { latex, doppelt: false }, marks });
const bild = (alt: string, ...marks: Marke[]): JSONContent => ({ type: 'bildImText', attrs: { src: 'b.png', alt, titel: '' }, marks });

describe('Einheiten gleicher Art mit anderem Inhalt', () => {
  it('Status fett und verlinkt: "erledigt." hinter "ok" wie allein', () => {
    const absaetze = [
      [text('Stand '), status('ok', { type: 'bold' }, LINK)],
      [text('Stand '), status('erledigt.', { type: 'bold' }, LINK)],
    ];
    const { erstes, zweites } = zusammen(absaetze);
    expect(erstes).toEqual(allein(absaetze));
    expect(zweites).toEqual(erstes);
  });
  it('Formel kursiv und verlinkt: `p_*` hinter `x` wie allein, und so gelesen', () => {
    const absaetze = [
      [text('Wert '), formel('x', { type: 'italic' }, LINK)],
      [text('Wert '), formel('p_*', { type: 'italic' }, LINK)],
    ];
    const { erstes } = zusammen(absaetze);
    expect(erstes).toEqual(allein(absaetze));
    const gelesen = modellBauen().laden(`${erstes[1]}\n`).toJSON().content[0].content as JSONContent[];
    expect(gelesen.find((k) => k.type === 'inlineMath')?.attrs?.latex).toBe('p_*');
  });
});

describe('Zufallsprobe: Absätze gleichen Baus mit anderem Inhalt', () => {
  it('jeder Absatz neben anderen und beim zweiten Speichern wie allein (Startwert 1124)', () => {
    const r = zufall(1124);
    const wahl = <T>(liste: readonly T[]): T => liste[Math.floor(r() * liste.length)];
    const MARKEN: Marke[] = [{ type: 'bold' }, { type: 'italic' }, { type: 'strike' }, { type: 'superscript' }, { type: 'highlight', attrs: { color: null } }, LINK];
    // Wörter mit Gestalt (Buchstaben, Ziffern, Satzzeichen ohne Bedeutung) und ohne (Punkt, Stern, Unterstrich).
    const WOERTER = ['a', 'Wort', 'x1', '42', 'über', '(a)', 'a,', 'a.', 'z.B.', 'a*b', 'x_'];
    const INHALTE = ['x', 'ok', '1', 'a b', 'erledigt.', 'erledigt.', 'p_*', 'p_*', 'a*b', 'a*b'];
    const TRENNER = [' ', ' ', '', ', '];
    /** Bau eines Absatzes: je Stück Art und Marken (an Einheiten öfter fett, kursiv und Link); der Inhalt wechselt je Absatz. */
    const bau = () =>
      Array.from({ length: 2 + Math.floor(r() * 4) }, () => {
        const art = wahl(['text', 'text', 'status', 'formel', 'bild'] as const);
        const marken = art === 'text' ? MARKEN.filter(() => r() < 0.3) : MARKEN.filter((m, i) => r() < (i < 2 || m === LINK ? 0.6 : 0.1));
        return { art, marken, trenner: wahl(TRENNER) };
      });
    const absatz = (stuecke: ReturnType<typeof bau>): JSONContent[] =>
      stuecke.flatMap(({ art, marken, trenner }) => {
        const inhalt = art === 'text' ? text(wahl(WOERTER), ...marken) : { status, formel, bild }[art](wahl(INHALTE), ...marken);
        return trenner ? [inhalt, text(trenner, ...marken.filter(() => r() < 0.5))] : [inhalt];
      });
    let verglichen = 0;
    for (let n = 0; n < 40; n++) {
      const stuecke = bau();
      const absaetze = Array.from({ length: 4 }, () => absatz(stuecke));
      const { erstes, zweites } = zusammen(absaetze);
      expect(erstes, `Fall ${n}`).toEqual(allein(absaetze));
      expect(zweites, `Fall ${n}, zweites Speichern`).toEqual(erstes);
      verglichen += absaetze.length;
    }
    expect(verglichen).toBe(160);
  }, 120_000);
});

describe('Schlüssel und Größe der gemerkten Lesungen', () => {
  /** Soll aus Text, je Zeichen eine eigene Liste mit denselben Marken (wie bei Einheiten oder über Knoten hinweg). */
  const soll = (text: string, marken: (i: number) => string[]): Zeichen => ({ zeichen: [...text], marken: [...text].map((_, i) => marken(i)) });

  it('ein langes Linkziel steht einmal im Schlüssel, nicht je Zeichen', () => {
    const ziel = `link:https://beispiel.de/${'x'.repeat(1900)}`;
    const text = 'a.b '.repeat(2000);
    const quelle = `**[${text}](${ziel.slice(5)})**`;
    const schluessel = lesungSchluessel(quelle, soll(text, () => ['bold', ziel]));
    expect(schluessel.length).toBeLessThan(quelle.length + text.length + ziel.length + 100);
  });
  it('verschiedenes Soll, verschiedener Schlüssel: Marken eines Zeichens, Zeichen aus mehreren Einheiten, Markenlisten', () => {
    const quelle = 'q';
    const schluessel = [
      lesungSchluessel(quelle, soll('ab', () => ['bold'])),
      lesungSchluessel(quelle, soll('ab', (i) => (i ? ['bold'] : []))),
      lesungSchluessel(quelle, soll('ab', (i) => (i ? [] : ['bold']))),
      lesungSchluessel(quelle, soll('ab', () => ['bold', 'italic'])),
      lesungSchluessel(quelle, soll('ab', () => ['bold\u0001italic'])),
      lesungSchluessel(quelle, { zeichen: ['<status>'], marken: [[]] }),
      lesungSchluessel(quelle, soll('<status>', () => [])),
      lesungSchluessel(quelle, { zeichen: ['\u{1F600}', 'a'], marken: [[], []] }),
      lesungSchluessel(quelle, { zeichen: ['\uD83D', '\uDE00a'], marken: [[], []] }),
      lesungSchluessel('q\u0000a', soll('b', () => [])),
      lesungSchluessel('q', soll('\u0000ab', () => [])),
    ];
    expect(new Set(schluessel).size).toBe(schluessel.length);
  });
  it('ein Eintrag über einem Zehntel wird nicht gemerkt und verdrängt nichts; sonst fallen die ältesten heraus', () => {
    const lesungen = new Lesungen<number>((wert) => wert, 10_000);
    lesungen.set('a', 100);
    lesungen.set('zu groß', 1000);
    expect(lesungen.get('zu groß')).toBeUndefined();
    expect(lesungen.get('a')).toBe(100);
    for (let i = 0; i < 100; i++) lesungen.set(`b${i}`, 100);
    expect(lesungen.get('a')).toBeUndefined();
    expect(lesungen.get('b99')).toBe(100);
  });
});
