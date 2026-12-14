/**
 * Schachtelung der Auszeichnungen beim Schreiben (src/markdown/schachtelung.ts, docs/FORMAT.md "Text").
 * `**x [*y* z](u)** w` im Block geändert und gespeichert ergab `**x [*y* z**](u) w`: Das schließende `**` stand im
 * Linktext, beim nächsten Lesen standen Sternchen im Text. Geprüft wird:
 * - der Fall aus der Karte: unverändert byte-genau (LF und CRLF), im Editor geändert schließt Fett hinter dem Link;
 * - die Zeichenklassen der Begrenzer gegen den Leser (Buchstaben, Ziffern, Zeichen ohne Breite, Emoji, Tilde, ...);
 * - der Planer allein: Schließen umgekehrt zum Öffnen, Reichweite, Teilen, Leerraum, Wortregeln, Fußnote, Wiki-Link,
 *   die anderen Anordnungen, dazu eine Zufallsprobe auf saubere Schachtelung;
 * - systematisch je eine und je zwei Auszeichnungen aus Fett, Kursiv, Durchgestrichen, Markierung, Code, Hoch- und
 *   Tiefstellung mit einem Link, einem Link mit Titel oder einem Wiki-Link, über vier Wörter in jeder Lage (um, in,
 *   über den Link, Ränder an denselben und an verschiedenen Wörtern), an Wortgrenzen und im Wort, hinter einer Klammer
 *   und mit Satzzeichen an den Rändern;
 * - gezielte Fälle: Leser-Prüfung mit anderen Anordnungen und HTML als letztem Ausweg, Linkziel in spitzen Klammern,
 *   Ausrufezeichen vor einem Link, Ziffern, Leerraum am Rand, verschmelzende Sternchen, Einzug;
 * - eine Zufallsprobe mit festem Startwert über mehr Wörter, Satzzeichen und zwei verschiedene Links.
 * Für jeden Fall gilt: Das Geschriebene liest sich als derselbe Text mit denselben Marken (Leerraum am Rand einer
 * Auszeichnung kann eine verlieren, nie eine gewinnen), neu geschrieben ergibt es sich genau wieder, und unverändert
 * bleibt es byte-genau (LF und CRLF). Wo das Format einen Fall nicht kennt (`grenze`), gilt nur das Letzte.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { markdownBruecke } from '../src/editor/dateiform';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { erstelleMarkedKern } from '../src/markdown';
import { BEGRENZER, schliesstZwischen, wirktAmRand, wirktNeben } from '../src/markdown/begrenzer';
import {
  ANORDNUNGEN,
  AUSWEG_ZEICHEN,
  gestalt,
  htmlInhalt,
  laeufeInnen,
  laufTeilen,
  mitVerlustLesen,
  nachVerlust,
  schachtelungPlanen,
  type Anordnung,
  type Befund,
  type PlanRegeln,
  type PlanStueck,
} from '../src/markdown/schachtelung';
import { PRUEFEN_BIS } from '../src/markdown/umfeld';
import { kontext } from './bloecke-hilfe';
import { zufall } from './kombinationen-generator';

function modellBauen() {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern), manager: e.markdown! };
}
const modell = modellBauen();

const laden = (markdown: string) => modell.bruecke.laden(markdown);
const frisch = (markdown: string) => modell.bruecke.frischSchreiben(laden(markdown));
const absatz = (inhalt: JSONContent[]) => modell.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: inhalt }] });
/** Schreibt einen Absatz aus Knoten im JSON des Editors, wie sie im Editor entstehen. */
const schreiben = (...inhalt: JSONContent[]) => modell.bruecke.frischSchreiben(absatz(inhalt));

type Marke = NonNullable<JSONContent['marks']>[number];
const text = (t: string, ...marken: (string | Marke)[]): JSONContent => ({ type: 'text', text: t, marks: marken.map((m) => (typeof m === 'string' ? { type: m } : m)) });

const LINK: Marke = { type: 'link', attrs: { href: 'u', title: null, schreibweise: null } };
const LINK_TITEL: Marke = { type: 'link', attrs: { href: 'u', title: 'Titel', schreibweise: null } };
const WIKI: Marke = { type: 'link', attrs: { href: 'Ziel', title: null, schreibweise: 'wiki' } };
const linkNach = (href: string): Marke => ({ type: 'link', attrs: { href, title: null, schreibweise: null } });

/** Kürzel der Auszeichnungen in den Fällen. */
const MARKEN: Record<string, Marke> = {
  B: { type: 'bold' },
  I: { type: 'italic' },
  S: { type: 'strike' },
  H: { type: 'highlight' },
  C: { type: 'code' },
  P: { type: 'superscript' },
  T: { type: 'subscript' },
  L: LINK,
  V: { type: 'link', attrs: { href: 'https://beispiel.de/v', title: null, schreibweise: null } },
  W: WIKI,
  Y: LINK_TITEL,
};

// ---------- Rundlauf ----------

interface Zeichen {
  zeichen: string[];
  /** Je Zeichen seine Marken, sortiert (Link mit Schreibweise und Ziel). */
  marken: string[][];
}

/** Zeichen des einzigen Absatzes mit ihren Marken; null, wenn das Dokument kein einzelner Absatz ist. */
function zeichen(doc: ReturnType<typeof laden>): Zeichen | null {
  const block = doc.firstChild;
  if (doc.childCount !== 1 || block?.type.name !== 'paragraph') return null;
  const ergebnis: Zeichen = { zeichen: [], marken: [] };
  block.forEach((k) => {
    const marken = k.marks.map((m) => (m.type.name === 'link' ? `${m.attrs.schreibweise ?? 'link'}:${m.attrs.href}` : m.type.name)).sort();
    for (const z of k.isText ? [...(k.text ?? '')] : [`<${k.type.name}>`]) {
      ergebnis.zeichen.push(z);
      ergebnis.marken.push(marken);
    }
  });
  return ergebnis;
}

/** Unverändert bleibt die Datei byte-genau, mit LF und mit CRLF; sonst die Abweichung. */
function byteGenau(markdown: string): string | null {
  for (const datei of [markdown, markdown.replace(/\n/g, '\r\n')]) {
    if (modell.bruecke.schreiben(laden(datei)) !== datei) return `${JSON.stringify(datei)} unverändert nicht byte-genau`;
  }
  return null;
}

/** Rundlauf eines Absatzes aus Knoten (siehe oben): die erste Abweichung oder null. */
function abweichung(inhalt: JSONContent[]): string | null {
  const markdown = schreiben(...inhalt);
  const name = JSON.stringify(markdown);
  const soll = zeichen(absatz(inhalt))!;
  const ist = zeichen(laden(markdown));
  if (!ist || ist.zeichen.join('') !== soll.zeichen.join('')) return `${name} liest sich als anderer Text`;
  for (const [i, z] of soll.zeichen.entries()) {
    const erwartet = soll.marken[i];
    if (erwartet.join() === ist.marken[i].join()) continue;
    if (z.trim()) return `${name}: "${z}" an Stelle ${i} hat ${ist.marken[i].join('+') || 'keine Marke'} statt ${erwartet.join('+')}`;
    if (!ist.marken[i].every((m) => erwartet.includes(m))) return `${name}: Leerraum an Stelle ${i} gewinnt eine Marke`;
  }
  const wieder = frisch(markdown);
  if (wieder !== markdown) return `${name} neu geschrieben ${JSON.stringify(wieder)}`;
  return byteGenau(markdown);
}

// ---------- Fälle aus Wörtern ----------

/** Auszeichnung `art` über die Wörter `von` bis vor `bis`, samt den Trennern dazwischen. */
type Spanne = readonly [art: string, von: number, bis: number];

/**
 * Absatz aus Wörtern und Trennern mit Spannen; Spannen derselben Art fallen zusammen, Nachbarn mit gleichen Marken sind
 * ein Textknoten (wie im Editor).
 */
function bauen(woerter: readonly string[], trenner: readonly string[], spannen: readonly Spanne[]): JSONContent[] {
  const marken = (drin: (von: number, bis: number) => boolean) => [...new Set(spannen.filter(([, von, bis]) => drin(von, bis)).map(([art]) => art))];
  const stuecke = woerter.flatMap((wort, i) => [
    { text: wort, marken: marken((von, bis) => von <= i && i < bis) },
    { text: trenner[i] ?? '', marken: marken((von, bis) => von <= i && i + 1 < bis) },
  ]);
  const knoten: { text: string; marken: string[] }[] = [];
  for (const stueck of stuecke.filter((s) => s.text)) {
    const vorher = knoten.at(-1);
    if (vorher?.marken.join() === stueck.marken.join()) vorher.text += stueck.text;
    else knoten.push({ ...stueck });
  }
  return knoten.map((k) => ({ type: 'text', text: k.text, marks: k.marken.map((art) => MARKEN[art]) }));
}

const name = (spannen: readonly Spanne[]) => spannen.map(([art, von, bis]) => `${art}${von}${bis}`).join(' ');

/**
 * Grenzen des Formats: Fälle, die es nicht kennt, und Fälle, die MarkdownCraft dokumentiert anders schreibt; der Grund oder
 * null. `rand`: Was an den Rändern der Spannen steht, Leerraum, auch Satzzeichen oder auch Buchstaben (im Wort).
 * - Durchgestrichen und tiefgestellt an derselben Stelle ergeben `~~~`, das sich anders liest.
 * - Hoch- und Tiefstellung haben keinen Leerraum; um einen Link mit Titel (`^[a](u "Titel")^`) gibt es sie nicht, und
 *   im Link (`[^a^](u "Titel")`) wäre es eine Fußnote.
 * - Im Text eines Wiki-Links wird Code zu Text (FORMAT.md, "Code in anderer Auszeichnung"); ohne Leerraum dazwischen
 *   stehen dann zwei Wiki-Links auf dasselbe Ziel nebeneinander (`[[Ziel|a]][[Ziel|b]]`), die sich als einer lesen.
 * - Ohne Leerraum an den Rändern stoßen zwei von fett, kursiv und durchgestrichen aneinander (`**a*b****c*d`,
 *   `~~a**b**~~cd`, `*[[Ziel|a]]*[[Ziel|b]]**` in fettem Text): Sternchen verschmelzen, und marked liest eine Folge
 *   zwischen zwei Satzzeichen (oder Tilden) in einer zweiten nicht als Schluss.
 * - Im Wort wirken Begrenzer nach CommonMark nur neben Satzzeichen, die nicht selbst Begrenzer sind: Fett, kursiv
 *   oder durchgestrichen um einen Wiki-Link (`**[[Ziel|a]]**b`, sein Text ist wörtlich) liest sich als Text. Code im
 *   Wort verliert fett, kursiv und durchgestrichen (FORMAT.md, "Code in anderer Auszeichnung").
 */
function grenze(spannen: readonly Spanne[], rand: 'leerraum' | 'satzzeichen' | 'wort' | 'satzzeichen im wort'): string | null {
  const arten = new Set(spannen.map(([art]) => art));
  const begrenzer = ['B', 'I', 'S'].filter((art) => arten.has(art)).length;
  if (arten.has('S') && arten.has('T')) return '~~~';
  if (ueberlappen(spannen, 'P', 'Y') || ueberlappen(spannen, 'T', 'Y')) return 'Hoch- oder Tiefstellung um einen Link mit Titel';
  if (ueberlappen(spannen, 'C', 'W')) return 'Code im Wiki-Link';
  if (rand !== 'leerraum' && begrenzer >= 2) return 'zwei Begrenzer ohne Leerraum';
  if (rand !== 'wort') return null;
  if (begrenzer && arten.has('W')) return 'Begrenzer um Wiki-Link im Wort';
  if (begrenzer && arten.has('C')) return 'Code im Wort';
  return null;
}

/** Überlappen sich Spannen der Arten `a` und `b`? */
const ueberlappen = (spannen: readonly Spanne[], a: string, b: string) =>
  spannen.some(([x, von, bis]) => x === a && spannen.some(([y, v, b2]) => y === b && v < bis && von < b2));

/** Hoch- und Tiefstellung haben keinen Leerraum (`^a b^` ist keine). */
const ohneLeerraum = (spannen: readonly Spanne[], trenner: string) => !trenner.trim() && trenner !== '' && spannen.some(([art, von, bis]) => 'PT'.includes(art) && bis - von > 1);

// ---------- Fall aus der Karte ----------

describe('Fall aus der Karte', () => {
  const DATEI = '**x [*y* z](u)** w\n';

  it('unverändert byte-genau (LF und CRLF), neu geschrieben gleich', () => {
    expect(byteGenau(DATEI)).toBeNull();
    expect(frisch(DATEI)).toBe(DATEI);
  });

  it('wie im Editor entstanden: Fett schließt hinter dem Link', () => {
    const inhalt = [text('x ', 'bold'), text('y', 'bold', LINK, 'italic'), text(' z', 'bold', LINK), text(' w')];
    expect(schreiben(...inhalt)).toBe(DATEI);
    expect(abweichung(inhalt)).toBeNull();
  });

  describe('im Editor geändert und gespeichert', () => {
    const offen: MarkdownCraftEditor[] = [];
    afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

    /** Fügt `neu` im zweiten Block an `stelle` ein (vom Anfang seines Inhalts) und liefert die Datei. */
    function aendern(datei: string, stelle: number, neu: string): { geschrieben: string; doc: string } {
      const e = erstelleEditor(document.createElement('div'), datei, kontext);
      offen.push(e);
      expect(e.markdown()).toBe(datei);
      let anfang = 0;
      e.tiptap.state.doc.forEach((_k, pos, i) => {
        if (i === 1) anfang = pos;
      });
      e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(neu, anfang + 1 + stelle));
      return { geschrieben: e.markdown(), doc: JSON.stringify(e.tiptap.state.doc.toJSON()) };
    }

    for (const zeilenende of ['\n', '\r\n']) {
      const datei = ['Davor *a*', '', '**x [*y* z](u)** w', '', 'Danach [b](u)', ''].join(zeilenende);
      const art = zeilenende === '\n' ? 'LF' : 'CRLF';

      it(`${art}, am Anfang des Blocks (fett wie der Text dahinter): nur er ändert sich, wieder gelesen dasselbe`, () => {
        const { geschrieben, doc } = aendern(datei, 0, 'Neu ');
        expect(geschrieben).toBe(datei.replace('**x', '**Neu x'));
        expect(JSON.stringify(laden(geschrieben).toJSON())).toBe(doc);
      });

      it(`${art}, im kursiven Linktext: Fett schließt hinter dem Link`, () => {
        const { geschrieben, doc } = aendern(datei, 3, 'q');
        expect(geschrieben).toBe(datei.replace('*y*', '*yq*'));
        expect(JSON.stringify(laden(geschrieben).toJSON())).toBe(doc);
      });
    }
  });
});

// ---------- Begrenzer ----------

describe('Begrenzer: Zeichenklassen wie beim Leser', () => {
  /**
   * Zeichen neben einem Begrenzer, auf dessen anderer Seite ein Satzzeichen steht: Buchstaben (auch zerlegt, NFD, und
   * außerhalb der Grundebene), Ziffern, Zeichen ohne Breite, Emoji, Satzzeichen, Symbole, Tilde und Unterstrich (auch
   * mehrere und maskiert), Leerraum.
   */
  const ZEICHEN = ['a', 'é', 'e\u0301', '𝐀', '1', '٣', '\u00ad', '\u200b', '\u2060', '😀', '~', '~~', '\\~', '.', ')', '(', '-', '\u00ab', '\u20ac', '+', '_', '__', '(_', '\\_', '\\\\_', '"', '!', ' ', '\u00a0', '\u3000'];
  const ARTEN = [
    ['bold', '**'],
    ['italic', '*'],
    ['strike', '~~'],
  ] as const;

  /** Liest der Leser die Datei als diesen Text, mit `(a)` ausgezeichnet? */
  const wirkt = (datei: string, art: string, text: string) => {
    const absatz = laden(`${datei}\n`).firstChild!;
    let ausgezeichnet = false;
    absatz.forEach((k) => {
      if (k.text?.includes('(a)') && k.marks.some((m) => m.type.name === art)) ausgezeichnet = true;
    });
    return ausgezeichnet && absatz.textContent === text;
  };
  const erster = (text: string) => String.fromCodePoint(text.codePointAt(0)!);
  const gelesen = (z: string) => z.replace(/\\(.)/g, '$1');

  for (const [art, zeichen] of ARTEN) {
    it(`${art}: schließend hinter einem Satzzeichen`, () => {
      const abweichend = ZEICHEN.filter((z) => wirkt(`${zeichen}(a)${zeichen}${z}x`, art, `(a)${gelesen(z)}x`) !== schliesstZwischen(BEGRENZER[art], ')', erster(`${z}x`)));
      expect(abweichend.map((z) => JSON.stringify(z))).toEqual([]);
    });
    it(`${art}: öffnend vor einem Satzzeichen`, () => {
      const abweichend = ZEICHEN.filter((z) => wirkt(`x${z}${zeichen}(a)${zeichen}`, art, `x${gelesen(z)}(a)`) !== wirktNeben(BEGRENZER[art], `x${z}`, 'ende'));
      expect(abweichend.map((z) => JSON.stringify(z))).toEqual([]);
    });
  }
});

describe('Begrenzer am Rand einer Einheit: Regel der Drei', () => {
  // Sternchen am Rand der Einheit verschmelzen mit dem Begrenzer davor oder dahinter. Der Lauf öffnet und schließt
  // zugleich, wo jenseits ein Buchstabe steht; er paart nicht, wo seine Länge und die des anderen Laufs zusammen ein
  // Vielfaches von drei sind, außer beide sind es.
  const STATUS = '**S**<!-- kt:status rot -->';
  it('Kursiv vor einem Status wirkt (`***S**`: 3 und 2, mit dem Schluss 3 und 1)', () => {
    expect(wirktAmRand(BEGRENZER.italic, STATUS, 'anfang')).toBe(true);
  });
  it('Fett vor einem Status nicht (`****S**`: 4 und 2)', () => {
    expect(wirktAmRand(BEGRENZER.bold, STATUS, 'anfang')).toBe(false);
  });
  it('am Ende ebenso: Fett hinter `**S**` nicht, Kursiv schon', () => {
    expect(wirktAmRand(BEGRENZER.bold, 'x**S**', 'ende')).toBe(false);
    expect(wirktAmRand(BEGRENZER.italic, 'x**S**', 'ende')).toBe(true);
  });
  it('gepaart wird mit dem nächsten Lauf in der Einheit und mit dem Gegenstück des Begrenzers', () => {
    // Fett vor `***S*`: 5 und 1 paaren nicht; mit dem Schluss, 5 und 2, schon.
    expect(wirktAmRand(BEGRENZER.bold, '***S*', 'anfang')).toBe(false);
    // Kursiv vor `*S**`: 2 und 2 paaren; mit dem Schluss, 2 und 1, nicht.
    expect(wirktAmRand(BEGRENZER.italic, '*S**', 'anfang')).toBe(false);
    // Fett vor `*S***`: 3 und 3 paaren, beide sind Vielfache von drei; 3 und 2 ebenso.
    expect(wirktAmRand(BEGRENZER.bold, '*S***', 'anfang')).toBe(true);
  });
  it('ohne verschmelzende Zeichen zählt nur der Buchstabe', () => {
    expect(wirktAmRand(BEGRENZER.bold, 'S**', 'anfang')).toBe(true);
    expect(wirktAmRand(BEGRENZER.bold, '**S', 'ende')).toBe(true);
  });
  it('so liest es der Leser', () => {
    // Fett um den Status ergäbe `a****S**...**.`; was der Leser daraus macht, verliert Text.
    expect(zeichen(laden('a****S**<!-- kt:status rot -->**.\n'))!.zeichen.join('')).not.toBe('a<status>.');
    expect(zeichen(laden('a***S**<!-- kt:status rot -->*.\n'))).toEqual({ zeichen: ['a', '<status>', '.'], marken: [[], ['italic'], []] });
  });
});

// ---------- Planer ----------

describe('Planer', () => {
  const ZEICHEN: Record<string, readonly [string, string]> = {
    bold: ['**', '**'],
    italic: ['*', '*'],
    strike: ['~~', '~~'],
    highlight: ['==', '=='],
    superscript: ['^', '^'],
    subscript: ['~', '~'],
    link: ['[', '](u)'],
    wiki: ['', ''],
  };
  const RANG = ['link', 'wiki', 'bold', 'italic', 'strike', 'highlight', 'superscript', 'subscript'];
  const regeln: PlanRegeln = {
    rang: (m) => RANG.indexOf(m.type),
    begrenzer: (m) => BEGRENZER[m.type],
    oeffnung: (m) => ZEICHEN[m.type][0],
    schluss: (m) => ZEICHEN[m.type][1],
    vertraegt: (aussen, innen) => !(ZEICHEN[aussen.type][0] === '[' && ZEICHEN[innen.type][0] === '^'),
  };
  /** Stück mit Marken; Leerraum am Rand steht, wie beim Schreiben, in eigenen Stücken. */
  const s = (markdown: string, ...marken: string[]): PlanStueck => ({ markdown, marken: marken.map((type) => ({ type })) });
  const knoten = (markdown: string): PlanStueck => ({ markdown, marken: null });
  const anordnung = (abweichend: Partial<Anordnung>): Anordnung => ({ ...ANORDNUNGEN[0], ...abweichend });

  /** Schreibt den Plan: Schlüsse vor dem Stück, Öffnungen direkt davor; Leerraum ordnet allein der Planer. */
  function darstellen(stuecke: PlanStueck[], wie?: Anordnung): string {
    const plan = schachtelungPlanen(stuecke, regeln, wie);
    const zeichenVon = (ids: number[], seite: 0 | 1) => ids.map((id) => ZEICHEN[plan.laeufe[id].marke.type][seite]).join('');
    const aus = stuecke.map(({ markdown }, i) => zeichenVon(plan.schritte[i].schliessen, 1) + zeichenVon(plan.schritte[i].oeffnen, 0) + markdown);
    return aus.join('') + zeichenVon(plan.schluss, 1);
  }

  it('was zuletzt öffnet, schließt zuerst, auch über einen Link (Fall aus der Karte)', () => {
    const stuecke = [s('x', 'bold'), s(' ', 'bold'), s('y', 'bold', 'link', 'italic'), s(' ', 'bold', 'link'), s('z', 'bold', 'link'), s(' w')];
    expect(darstellen(stuecke)).toBe('**x [*y* z](u)** w');
    const plan = schachtelungPlanen(stuecke, regeln);
    expect(plan.schritte[3].schliessen.map((id) => plan.laeufe[id].marke.type)).toEqual(['italic']);
    expect(plan.schritte[5].schliessen.map((id) => plan.laeufe[id].marke.type)).toEqual(['link', 'bold']);
  });

  it('die weiter reicht, steht außen; bei gleicher Reichweite entscheidet der Rang', () => {
    expect(darstellen([s('a', 'link', 'bold'), s(' ', 'bold'), s('b', 'bold')])).toBe('**[a](u) b**');
    expect(darstellen([s('a', 'bold', 'link'), s(' b')])).toBe('[**a**](u) b');
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'link'), s(' ', 'bold'), s('c', 'bold'), s(' d')])).toBe('**a [b](u) c** d');
  });

  it('Überlappung wird zu zwei geschachtelten Teilen', () => {
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'italic'), s(' ', 'italic'), s('c', 'italic')])).toBe('**a *b*** *c*');
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'link'), s(' ', 'link'), s('c', 'link')])).toBe('**a [b](u)** [c](u)');
    expect(darstellen([s('a', 'link'), s(' ', 'link'), s('b', 'link', 'italic'), s(' ', 'italic'), s('c', 'italic')])).toBe('[a *b*](u) *c*');
  });

  it('innerhalb geöffnet, reicht eine Marke nur so weit wie die Läufe außen', () => {
    // Markierung bis "c", aber in Fett geöffnet, das mit "b" endet: Sie zählt bis "b", der Link steht nach dem Rang außen.
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'highlight', 'link'), s(' ', 'highlight'), s('c', 'highlight'), s(' d')])).toBe(
      '**a [==b==](u)** ==c== d',
    );
  });

  it('Leerraum: öffnet allein nichts, und was an ihm oder direkt hinter ihm schließt, schließt vor ihm', () => {
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'highlight'), s(' ', 'highlight'), s('c', 'highlight', 'link'), s(' d')])).toBe(
      '**a ==b==** [==c==](u) d',
    );
    // Teilung am Link hinter Leerraum, der Fett behielt: Der Schluss rückt vor den Leerraum.
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'link'), s('c')])).toBe('**a** [**b**](u)c');
    // Folge aus Leerraum vor einem Knoten, der kein Text ist, und am Ende.
    expect(darstellen([s('a', 'bold'), s(' ', 'bold'), s(' ', 'bold'), knoten('$x$')])).toBe('**a**  $x$');
    expect(darstellen([s('a', 'bold'), s(' ', 'bold')])).toBe('**a** ');
    const plan = schachtelungPlanen([s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'link'), s('c')], regeln);
    expect(plan.laeufe.map(({ marke, von, bis }) => `${marke.type} ${von}-${bis}`)).toEqual(['bold 0-0', 'link 2-2', 'bold 2-2']);
  });

  it('ein Knoten, der kein Text ist, schließt alle Marken', () => {
    expect(darstellen([s('a', 'bold'), knoten('$x$'), s('b', 'bold')])).toBe('**a**$x$**b**');
  });

  it('im Wort steht eine Marke mit eigenen Zeichen außen um einen Begrenzer', () => {
    expect(darstellen([s('x'), s('a', 'bold', 'highlight'), s('y')])).toBe('x==**a**==y');
    expect(darstellen([s('x '), s('a', 'bold', 'highlight'), s(' y')])).toBe('x **==a==** y');
    expect(darstellen([s('x'), s('a', 'bold', 'link'), s('y')])).toBe('x[**a**](u)y');
  });

  it('endet ein Begrenzer im Wort zugleich mit einem Link in ihm, teilt er sich am Link', () => {
    expect(darstellen([s('a', 'bold'), s('b', 'bold', 'link'), s('c')])).toBe('**a**[**b**](u)c');
    expect(darstellen([s('a', 'bold'), s('b', 'bold', 'link'), s(' c')])).toBe('**a[b](u)** c');
    expect(darstellen([s('a', 'bold', 'italic'), s('b', 'bold', 'italic', 'link'), s('c')])).toBe('***a***[***b***](u)c');
    // Läuft der Link weiter als der Begrenzer, endet er nicht zugleich mit ihm: Geteilt wird erst in einer anderen Anordnung.
    const weiter = [s('a', 'bold'), s('b', 'bold', 'link'), s('c', 'link', 'subscript'), s('d', 'subscript')];
    expect(darstellen(weiter)).toBe('**a[b](u)**~[c](u)d~');
    expect(darstellen(weiter, anordnung({ teilen: 'immer' }))).toBe('**a**[**b**~c~](u)~d~');
  });

  it('Öffnungen, die zusammen etwas anderes ergäben, stehen umgekehrt (`[^` wäre eine Fußnote)', () => {
    expect(darstellen([s('a', 'link', 'superscript'), s(' b')])).toBe('^[a](u)^ b');
    expect(darstellen([s('a', 'link', 'superscript'), s('b', 'link')])).toBe('^[a](u)^[b](u)');
    expect(darstellen([s('a', 'link'), s('b', 'link', 'superscript')])).toBe('[a^b^](u)');
    // Erst innen getauscht, dann wie sie kommen: `^[` ergibt nichts anderes.
    expect(darstellen([s('a', 'bold'), s('b', 'bold', 'superscript', 'link'), s('c', 'superscript', 'link'), s('d', 'superscript')])).toBe(
      '**a^[b](u)^**^[c](u)d^',
    );
  });

  it('andere Anordnungen: ohne Teilen, Begrenzer außen um Rahmen, ohne Tausch', () => {
    expect(darstellen([s('a', 'bold'), s('b', 'bold', 'link'), s('c')], anordnung({ teilen: 'nie' }))).toBe('**a[b](u)**c');
    const r2 = [s('a', 'bold'), s(' ', 'bold'), s('b', 'bold', 'strike', 'link'), s(') c', 'strike')];
    // Hinter dem Schluss von Fett öffnet Durchgestrichen neu (`**~~`), dort schlösse Fett nicht: Fett teilt sich am Link.
    expect(darstellen(r2)).toBe('**a** ~~[**b**](u)) c~~');
    expect(darstellen(r2, anordnung({ rahmen: 'innen', teilen: 'nie' }))).toBe('**a ~~[b](u)~~**~~) c~~');
    const zwei = [s('a', 'bold'), s('b', 'bold', 'subscript', 'link'), s('c', 'subscript', 'link'), s('d', 'subscript')];
    expect(darstellen(zwei, anordnung({ rahmen: 'innen' }))).toBe('**a[~b~](u)**~[c](u)d~');
    expect(darstellen(zwei, anordnung({ rahmen: 'umgekehrt' }))).toBe('**a~[b](u)~**~[c](u)d~');
    expect(darstellen([s('a', 'link', 'superscript'), s(' ', 'link'), s('b', 'link')], anordnung({ tauschen: false }))).toBe('[^a^ b](u)');
  });

  it('ein Wiki-Link öffnet und schließt nichts (seine Klammern stehen im Text)', () => {
    expect(darstellen([s('a', 'wiki'), s('b', 'wiki', 'subscript'), s('c', 'subscript')])).toBe('a~bc~');
    expect(schachtelungPlanen([s('a', 'wiki')], regeln).laeufe).toEqual([]);
  });

  it('Zufallsprobe: jede Marke genau einmal je Stück, Läufe sauber geschachtelt', () => {
    const r = zufall(1120);
    const arten = ['bold', 'italic', 'strike', 'highlight', 'superscript', 'link'];
    for (let n = 0; n < 2000; n++) {
      const stuecke = Array.from({ length: 2 + Math.floor(r() * 8) }, (_, i) =>
        r() < 0.1 ? knoten(`<${i}>`) : s(r() < 0.2 ? ' ' : `w${i}`, ...arten.filter(() => r() < 0.4)),
      );
      const plan = schachtelungPlanen(stuecke, regeln, ANORDNUNGEN[n % ANORDNUNGEN.length]);
      // Jede Marke eines Stücks, das nicht nur Leerraum ist, liegt in genau einem Lauf; jeder Lauf nur über Stücke mit ihr.
      stuecke.forEach(({ markdown, marken }, i) => {
        for (const m of marken ?? []) {
          const laeufe = plan.laeufe.filter((l) => l.marke.type === m.type && l.von <= i && i <= l.bis);
          expect(laeufe.length, `${n}: ${m.type} an ${i}`).toBe(markdown.trim() ? 1 : laeufe.length && 1);
        }
      });
      for (const l of plan.laeufe) {
        for (let i = l.von; i <= l.bis; i++) expect(stuecke[i].marken?.some((m) => m.type === l.marke.type), `${n}`).toBe(true);
      }
      // Was zuletzt geöffnet wurde, schließt zuerst.
      const stapel: number[] = [];
      plan.schritte.forEach(({ schliessen, oeffnen }, i) => {
        for (const id of schliessen) expect(stapel.pop(), `${n}: Schluss an ${i}`).toBe(id);
        stapel.push(...oeffnen);
      });
      expect(plan.schluss).toEqual(stapel.reverse());
    }
  });

  it('ein Lauf teilt sich für den HTML-Ausweg um einen Teil ohne Lauf innen; alles andere bleibt, wie es war', () => {
    const r = zufall(1125);
    const arten = ['bold', 'italic', 'strike', 'highlight', 'superscript', 'link'];
    /** Marken je Stück, wie der Plan sie öffnet. */
    const markenJe = (plan: ReturnType<typeof schachtelungPlanen>, anzahl: number) =>
      Array.from({ length: anzahl }, (_, i) => plan.laeufe.filter((l) => l.von <= i && i <= l.bis).map((l) => l.marke.type).sort().join('+'));
    let geteilt = 0;
    for (let n = 0; n < 1000; n++) {
      const stuecke = Array.from({ length: 2 + Math.floor(r() * 8) }, (_, i) => s(r() < 0.2 ? ' ' : `w${i}`, ...arten.filter(() => r() < 0.4)));
      const plan = schachtelungPlanen(stuecke, regeln, ANORDNUNGEN[n % ANORDNUNGEN.length]);
      const vorher = markenJe(plan, stuecke.length);
      plan.laeufe.forEach((lauf, id) => {
        const innen = laeufeInnen(plan, id);
        const frei = (j: number) => !innen.some((l) => l.von <= j && j <= l.bis);
        const leer = (j: number) => !stuecke[j].markdown.trim();
        for (let j = lauf.von; j <= lauf.bis; j++) {
          if (!frei(j)) continue;
          let ende = j;
          while (ende < lauf.bis && frei(ende + 1)) ende++;
          let [von, bis] = [j, ende];
          while (von <= bis && leer(von)) von++;
          while (bis >= von && leer(bis)) bis--;
          if (von <= bis) {
            const neu = laufTeilen(plan, id, von, bis, { davor: von - j, dahinter: ende - bis });
            geteilt++;
            expect(neu.plan.laeufe[neu.id], `${n}`).toEqual({ marke: lauf.marke, von, bis });
            // Was zuletzt geöffnet wurde, schließt zuerst.
            const stapel: number[] = [];
            neu.plan.schritte.forEach(({ schliessen, oeffnen }, i) => {
              for (const k of schliessen) expect(stapel.pop(), `${n}: Schluss an ${i}`).toBe(k);
              stapel.push(...oeffnen);
            });
            expect(neu.plan.schluss, `${n}`).toEqual(stapel.reverse());
            // Jedes Stück hat seine Marken, nur Leerraum am Rand des Teils verliert die geteilte.
            const ohne = (marken: string) => marken.split('+').filter((m, k, alle) => m !== lauf.marke.type || alle.indexOf(m) !== k).join('+');
            const erwartet = vorher.map((marken, i) => ((i >= j && i < von) || (i > bis && i <= ende) ? ohne(marken) : marken));
            expect(markenJe(neu.plan, stuecke.length), `${n}`).toEqual(erwartet);
          }
          j = ende;
        }
      });
      expect(markenJe(plan, stuecke.length), `${n}: der alte Plan bleibt`).toEqual(vorher);
    }
    expect(geteilt).toBeGreaterThan(1000);
  });

  it('ein Plan nennt, wonach er gefragt hat: Anordnungen, die darin übereinstimmen, planen gleich', () => {
    expect([...schachtelungPlanen([s('a', 'bold'), s(' b')], regeln).gefragt]).toEqual([]);
    expect([...schachtelungPlanen([s('a', 'link', 'superscript'), s(' ', 'link'), s('b', 'link')], regeln).gefragt]).toEqual(['tauschen']);
    const r = zufall(1121);
    const arten = ['bold', 'italic', 'strike', 'highlight', 'superscript', 'link'];
    let gleich = 0;
    for (let n = 0; n < 1000; n++) {
      const stuecke = Array.from({ length: 2 + Math.floor(r() * 8) }, (_, i) =>
        s(r() < 0.2 ? ' ' : r() < 0.2 ? `(${i})` : `w${i}`, ...arten.filter(() => r() < 0.4)),
      );
      const plaene = ANORDNUNGEN.map((wie) => schachtelungPlanen(stuecke, regeln, wie));
      plaene.forEach((plan, i) =>
        plaene.slice(i + 1).forEach((anderer, j) => {
          const [a, b] = [ANORDNUNGEN[i], ANORDNUNGEN[i + 1 + j]];
          if (![...plan.gefragt].every((frage) => a[frage] === b[frage])) return;
          gleich++;
          expect({ ...anderer, gefragt: [...anderer.gefragt] }, `${n}: ${i} und ${i + 1 + j}`).toEqual({ ...plan, gefragt: [...plan.gefragt] });
        }),
      );
    }
    expect(gleich).toBeGreaterThan(1000);
  });
});

// ---------- Systematisch ----------

describe('Wahl unter Anordnungen mit Leerraumverlust', () => {
  const besserAls = (a: Befund, b: Befund) => a.text - b.text || a.marken - b.marken || a.leerraum - b.leerraum;
  /** Bester Entwurf unter diesen: nach Befund, bei Gleichstand der frühere Rang. */
  const bester = <E extends { rang: number; befund: Befund }>(liste: readonly E[]) =>
    liste.reduce<E | null>((b, e) => (!b || besserAls(e.befund, b.befund) < 0 || (besserAls(e.befund, b.befund) === 0 && e.rang < b.rang) ? e : b), null);

  it('wählt wie beim Lesen aller, solange kein Befund dem Verlust widerspricht, der erst hinter dem Abbruch käme', () => {
    const r = zufall(1126);
    const zahl = (bis: number) => Math.floor(r() * (bis + 1));
    let mitWiderspruch = 0;
    let verschiedeneVerluste = 0;
    for (let n = 0; n < 5000; n++) {
      // Entwürfe mit Verlust, Rang gemischt; ihr Befund weicht meist mindestens um den Verlust ab, manchmal weniger.
      const entwuerfe = Array.from({ length: 1 + zahl(6) }, (_, rang) => {
        const verlust = 1 + zahl(2);
        const text = r() < 0.7 ? 0 : 1 + zahl(2);
        const leerraum = r() < 0.85 ? verlust + (r() < 0.6 ? 0 : 1 + zahl(1)) : zahl(verlust - 1);
        return { rang, verlust, befund: { text, marken: r() < 0.7 ? 0 : 1 + zahl(1), leerraum, stelle: -1 } };
      }).sort(() => r() - 0.5);
      const gelesen: typeof entwuerfe = [];
      expect(mitVerlustLesen(entwuerfe, (e) => (gelesen.push(e), e.befund))).toBeNull();
      const reihe = nachVerlust(entwuerfe);
      const widerspricht = (e: (typeof entwuerfe)[number]) => !e.befund.text && e.befund.leerraum < e.verlust;
      const genau = reihe.findIndex((e) => !e.befund.text && !e.befund.marken && e.befund.leerraum === e.verlust);
      const widerspruch = reihe.findIndex(widerspricht);
      if (widerspruch >= 0 && (genau < 0 || widerspruch > genau)) continue;
      if (widerspruch >= 0) mitWiderspruch++;
      if (genau >= 0 && reihe.some((e, i) => i > genau && e.verlust > reihe[genau].verlust) && reihe.slice(0, genau).every((e) => e.verlust === reihe[0].verlust)) verschiedeneVerluste++;
      expect(bester(gelesen), `${n}`).toBe(bester(entwuerfe));
    }
    expect(mitWiderspruch).toBeGreaterThan(200);
    expect(verschiedeneVerluste).toBeGreaterThan(200);
  });
  it('liest nichts nach einem Entwurf, den der Leser nicht lesen kann, und keine Ausgabe zweimal', () => {
    const entwuerfe = [1, 2, 3].map((rang) => ({ rang, verlust: rang }));
    const gelesen: number[] = [];
    expect(mitVerlustLesen(entwuerfe, (e) => (gelesen.push(e.rang), e.rang === 2 ? 'ungelesen' : null))).toBe(entwuerfe[1]);
    expect(gelesen).toEqual([1, 2]);
  });
});

describe('systematisch: je eine und je zwei Auszeichnungen mit einem Link, über vier Wörter in jeder Lage', () => {
  const ARTEN = ['B', 'I', 'S', 'H', 'C', 'P', 'T'];
  const PAARE = ARTEN.flatMap((a, i) => ARTEN.slice(i + 1).map((b) => [a, b] as const));
  const LAGEN = [0, 1, 2, 3].flatMap((von) => [1, 2, 3, 4].filter((bis) => bis > von).map((bis) => [von, bis] as const));
  const WOERTER = ['a', 'b', 'c', 'd'];

  function* faelle(link: string): Generator<Spanne[]> {
    for (const a of ARTEN) for (const x of LAGEN) for (const l of LAGEN) yield [[a, ...x], [link, ...l]];
    for (const [a, b] of PAARE) for (const x of LAGEN) for (const y of LAGEN) for (const l of LAGEN) yield [[a, ...x], [b, ...y], [link, ...l]];
  }

  /**
   * Satzzeichen an den Rändern der Wörter: Läufe beginnen und enden an ihnen, im Wort und an Wortgrenzen. Im Wort stehen
   * zwei Satzzeichen nebeneinander; zwischen Satzzeichen und Buchstabe wirken Begrenzer nicht, dort hilft nur HTML
   * (gezielte Fälle unten).
   */
  const SATZWOERTER = ['(a)', '.b.', '"c"', '!d!'];
  const LAGEN_JE_LINK: Record<string, readonly (readonly [trenner: string, lage: string, woerter: readonly string[]])[]> = {
    L: [
      [' ', 'Ränder an Wortgrenzen', WOERTER],
      ['', 'Ränder im Wort', WOERTER],
      [')', 'Öffnungen hinter einer Klammer', WOERTER],
      ['', 'Satzzeichen an den Rändern, im Wort', SATZWOERTER],
      [' ', 'Satzzeichen an den Rändern, an Wortgrenzen', SATZWOERTER],
    ],
    Y: [
      [' ', 'Ränder an Wortgrenzen', WOERTER],
      ['', 'Ränder im Wort', WOERTER],
    ],
    W: [
      [' ', 'Ränder an Wortgrenzen', WOERTER],
      ['', 'Ränder im Wort', WOERTER],
    ],
  };

  for (const [link, linkName] of [
    ['L', 'Link'],
    ['Y', 'Link mit Titel'],
    ['W', 'Wiki-Link'],
  ] as const) {
    for (const [trenner, lage, woerter] of LAGEN_JE_LINK[link]) {
      it(`${linkName}, ${lage}`, () => {
        const fehler: string[] = [];
        let geprueft = 0;
        for (const spannen of faelle(link)) {
          if (ohneLeerraum(spannen, trenner)) continue;
          const inhalt = bauen(woerter, woerter.map(() => trenner), spannen);
          const satz = woerter === SATZWOERTER;
          const grund = grenze(spannen, trenner === ' ' ? (satz ? 'satzzeichen' : 'leerraum') : satz ? 'satzzeichen im wort' : 'wort');
          const ergebnis = grund ? byteGenau(schreiben(...inhalt)) : abweichung(inhalt);
          geprueft++;
          if (ergebnis) fehler.push(`${name(spannen)}: ${ergebnis}`);
        }
        expect(fehler.slice(0, 10)).toEqual([]);
        expect(geprueft).toBeGreaterThan(10000);
      }, 60_000);
    }
  }
});

describe('gezielte Fälle im Absatz', () => {
  const FAELLE: [string, JSONContent[], string][] = [
    ['Teilen am Link im Wort', [text('a', 'bold'), text('b', 'bold', LINK), text('c')], '**a**[**b**](u)c\n'],
    ['Teilen am Link hinter Leerraum: der Schluss steht vor ihm', [text('a ', 'bold'), text('b', 'bold', LINK), text('c')], '**a** [**b**](u)c\n'],
    ['Markierung außen im Wort', [text('x'), text('a', 'bold', 'highlight'), text('y')], 'x==**a**==y\n'],
    ['Hochstellung außen um den Link', [text('a', LINK, 'superscript'), text(' b')], '^[a](u)^ b\n'],
    ['Link geteilt an der Hochstellung', [text('a', LINK, 'superscript'), text('b', LINK)], '^[a](u)^[b](u)\n'],
    [
      'Markierung in Fett geöffnet reicht nur so weit wie Fett',
      [text('a ', 'bold'), text('b', 'bold', 'highlight', LINK), text(' c', 'highlight'), text(' d')],
      '**a [==b==](u)** ==c== d\n',
    ],
    // Gegenprobe: Was die Regeln allein falsch schrieben, liest der Leser beim Schreiben nach (Anordnungen, HTML).
    ['ein Link reicht über das Ende von Fett hinaus', [text('neue ', 'bold'), text('MarkdownCraft-', 'bold', LINK), text('App', LINK), text(' ist da')], '**neue [MarkdownCraft-](u)**[App](u) ist da\n'],
    ['Durchgestrichen außen um den Link, vor einer Klammer', [text('a ', 'bold'), text('b', 'bold', 'strike', LINK), text(') c', 'strike')], '**a ~~[b](u)~~**~~) c~~\n'],
    ['Leerraum in Fett, Durchgestrichen läuft weiter', [text('a ', 'bold'), text('b', 'bold', 'strike', LINK), text('c', 'strike')], '**a ~~[b](u)~~**~~c~~\n'],
    ['Leerraum in Fett, der Link läuft weiter', [text('a ', 'bold'), text('b', 'bold', LINK), text('c', LINK)], '**a [b](u)**[c](u)\n'],
    ['Hochstellung im Link mit Titel ist keine Fußnote', [text('a', LINK_TITEL, 'superscript'), text(' b', LINK_TITEL), text(' c')], '[^a^ b](u "Titel") c\n'],
    ['Fett als HTML, wo Sternchen nicht wirken', [text('Wort ', 'italic'), text('a', 'italic', 'bold'), text('a.x1', 'bold')], '*Wort **a***<strong>a.x1</strong>\n'],
    ['Satzzeichen am Ende von Fett vor einem Buchstaben', [text('Hinweis:', 'bold'), text('Text')], '<strong>Hinweis:</strong>Text\n'],
    ['Satzzeichen an beiden Rändern von Fett hinter einem Buchstaben', [text('x'), text('(a)', 'bold'), text(' y')], 'x<strong>(a)</strong> y\n'],
    ['Kursiv im Link ab einem Satzzeichen', [text('MarkdownCraft', LINK), text('-App', LINK, 'italic'), text(' '), text('neu', 'italic')], '[MarkdownCraft<em>-App</em>](u) *neu*\n'],
    // HTML nur um Text: Hat die Auszeichnung anderes Markdown innen, steht nur der Teil ohne es als HTML.
    ['Kursiv mit Link im Wort hinter einem Punkt', [text('w '), text('(w', 'italic', LINK), text('(w) w.', 'italic'), text('w')], 'w *[(w](u)*<em>(w) w.</em>w\n'],
    ['Fett mit Link vor einer Tiefstellung', [text('x '), text('(a)', 'bold', LINK), text('.b.', 'bold'), text('"c"', 'subscript')], 'x **[(a)](u)**<strong>.b.</strong>~"c"~\n'],
    ['Kursiv mit Code und maskiertem Linktext', [text('w '), text('(w', 'italic', 'code'), text('a*b', 'italic', LINK), text('(w) w.', 'italic'), text('w')], 'w *`(w`[a\\*b](u)*<em>(w) w.</em>w\n'],
    // Jede Anordnung verliert Leerraum; Fett außen um die Markierung verliert weniger (nur Tiefstellung am Doppelraum).
    [
      'Zwei Anordnungen mit Verlust, die mit dem kleineren gilt',
      [text('('), text('w', 'bold', 'highlight'), text(' (w) - ', 'bold'), text('w,', 'bold', 'subscript'), text('  ', 'subscript'), text("w'(w)", 'subscript', 'superscript')],
      "(**==w== (w) - ~w,~**  ^~w'(w)~^\n",
    ],
    // Leerraum am Rand des HTML-Teils steht außerhalb (der Leser liest jedes Tag-Paar für sich) und verliert Fett.
    ['Fett mit Link im Wort hinter einer Klammer', [text('w, '), text('w) (w', 'bold'), text('w,', 'bold', LINK), text(' w)', 'bold'), text('w')], 'w, **w) (w[w,](u)** <strong>w)</strong>w\n'],
    // HTML samt Fett oder Kursiv darin, wo innen nur Text steht.
    ['Fett und kursiv als HTML zwischen Buchstaben', [text('Wort'), text('(Hinweis)', 'bold', 'italic'), text('ende')], 'Wort<strong><em>(Hinweis)</em></strong>ende\n'],
    ['Fett und kursiv als HTML hinter einer Ziffer am Ende', [text('w) (w(ww. x1'), text('(w', 'bold', 'italic')], 'w) (w(ww. x1<strong><em>(w</em></strong>\n'],
    // Erst der zweite Teil, den der letzte Ausweg versucht, liest sich richtig (Kursiv samt Fett darin).
    ['Fett und kursiv in Durchgestrichen, kursiv weiter', [text('w, w, ww', 'strike'), text('w,', 'strike', 'bold', 'italic'), text('w w)', 'strike', 'italic')], '~~w, w, ww<em><strong>w,</strong>w w)</em>~~\n'],
    // Maskierter Text steht in HTML als Zeichenreferenz (ein Rückstrich bliebe dort ein Zeichen).
    ['Fett um ein maskiertes Zeichen als HTML', [text('a '), text('<', 'bold'), text('b')], 'a <strong>&lt;</strong>b\n'],
    ['Fett um eine maskierte Klammer im Linktext', [text('a ', LINK), text('[', 'bold', LINK), text('b', LINK)], '[a <strong>&#91;</strong>b](u)\n'],
    // Ebenso ein Zeichen, mit dem die Auszeichnung außen um das HTML endete.
    ['Kursiv in Hochstellung um ein Dach', [text('x'), text('(^', 'italic', 'superscript'), text('b', 'superscript')], 'x^<em>(&#94;</em>b^\n'],
    ['Kursiv in Tiefstellung um eine Tilde', [text('x'), text('(~', 'italic', 'subscript'), text('b', 'subscript')], 'x~<em>(&#126;</em>b~\n'],
    // Zeichen, die erst in HTML etwas bedeuten, ebenso: `<` begänne dort ein Tag, `&` auch ohne Semikolon eine Referenz.
    ['Fett und kursiv um "<" vor einem Buchstaben', [text('Wert'), text('(a <max)', 'bold', 'italic'), text('ende')], 'Wert<strong><em>(a &#60;max)</em></strong>ende\n'],
    ['Fett und kursiv um "<" vor einem Attribut', [text('Wert'), text('(a <b c)', 'bold', 'italic'), text('ende')], 'Wert<strong><em>(a &#60;b c)</em></strong>ende\n'],
    ['Fett und kursiv um "&" ohne Semikolon', [text('Wort'), text('(&para x)', 'bold', 'italic'), text('ende')], 'Wort<strong><em>(&#38;para x)</em></strong>ende\n'],
    ['Fett und kursiv um ">" und Anführungszeichen: in HTML Zeichen', [text('Wert'), text('(a > "b" \'c\')', 'bold', 'italic'), text('ende')], 'Wert<strong><em>(a > "b" \'c\')</em></strong>ende\n'],
    // Eine Einheit und eine Marke, deren Schreibweise im Text steht, stehen nie in HTML; dort blieben sie Text.
    ['Fett als HTML vor einer fetten Formel', [text('a'), text("('", 'bold'), { type: 'inlineMath', attrs: { latex: 'x', doppelt: false }, marks: [{ type: 'bold' }] }], "a<strong>('</strong>**$x$**\n"],
    ['Kursiv als HTML hinter einem kursiven Wiki-Link', [text('x '), text('a', 'italic', WIKI), text('(a)', 'italic'), text('www')], 'x *[[Ziel|a]]*<em>(a)</em>www\n'],
    ['Linkziel mit Leerraum in spitzen Klammern', [text('a', linkNach('u v')), text(' b')], '[a](<u v>) b\n'],
    ['Linkziel mit offener Klammer in spitzen Klammern', [text('a', linkNach('u(v')), text(' b')], '[a](<u(v>) b\n'],
    ['Ausrufezeichen vor einem Link', [text('x!'), text('b', LINK)], 'x\\![b](u)\n'],
    ['Ausrufezeichen vor einem fetten Link', [text('x!'), text('b', LINK, 'bold')], 'x\\![**b**](u)\n'],
    ['Ausrufezeichen in Fett vor einem Link', [text('x!', 'bold'), text('b', LINK)], '**x!**[b](u)\n'],
    ['Ziffer hinter einem fetten Link', [text('a', 'bold'), text('b', 'bold', LINK), text('1')], '**a**[**b**](u)1\n'],
    ['Ziffer vor einem fetten Link', [text('1'), text('b', 'bold', LINK), text('c', 'bold')], '1[**b**](u)**c**\n'],
    ['Ziffer hinter einem durchgestrichenen Link', [text('a', 'strike'), text('b', 'strike', LINK), text('1')], '~~a~~[~~b~~](u)1\n'],
    ['Leerraum am Ende von Fett steht dahinter', [text('a ', 'bold'), text('b')], '**a** b\n'],
    ['Leerraum am Anfang von Fett steht davor', [text('a'), text(' b', 'bold')], 'a **b**\n'],
    ['Leerraum an beiden Rändern von Durchgestrichen', [text('x'), text(' a ', 'strike'), text('y')], 'x ~~a~~ y\n'],
    ['Leerraum am Ende von Kursiv vor einem Link', [text('a ', 'italic'), text('b', LINK)], '*a* [b](u)\n'],
    ['Sternchen verschmelzen: kursiver Code, dann fetter Code', [text('a', 'code', 'italic'), text('b', 'code', 'bold')], '*`a`***`b`**\n'],
    ['Einzug vor Fett', [text('    '), text('a', 'bold')], '&#32;   **a**\n'],
    ['Tabulator vor einem Link', [text('\t'), text('a', LINK)], '&#9;[a](u)\n'],
  ];
  for (const [fall, inhalt, datei] of FAELLE) {
    it(`${fall}: ${datei.trim()}`, () => {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(abweichung(inhalt)).toBeNull();
    });
  }

  it('Begrenzer neben einer Einheit prüft der Plan an ihrem Markdown, nicht an ihrem Platzhalter', () => {
    // Hochgestellt entfällt am Code mit Leerraum; vor dem Platzhalter wirkte Kursiv nicht, und Hochgestellt stand
    // außen. Gelesen ist es Code ohne Auszeichnung, vor dessen `` ` `` Kursiv wirkt: Neu geschrieben stand Kursiv außen.
    const datei = schreiben(text('x '), text(' ', 'code', 'superscript'), text('a', 'code', 'italic', 'superscript'));
    expect(datei).toBe('x ` `*^`a`^*\n');
    expect(frisch(datei)).toBe(datei);
  });
});

// ---------- Letzter Ausweg: Stücke ohne Marke ----------

const status = (...marken: (string | Marke)[]): JSONContent => ({ type: 'status', attrs: { farbe: 'rot', text: 'S' }, marks: marken.map((m) => (typeof m === 'string' ? { type: m } : m)) });
const formel = (...marken: string[]): JSONContent => ({ type: 'inlineMath', attrs: { latex: 'x', doppelt: false }, marks: marken.map((type) => ({ type })) });
/** Kursiver Absatz mit `n` Paaren aus Code, durchgestrichen und kursiv, das zweite tiefgestellt; dahinter `danach`. */
const codeReihe = (n: number, ...danach: JSONContent[]) => [
  text('x ', 'italic'),
  ...Array.from({ length: n }, () => [text('a!, ', 'code', 'strike', 'italic'), text('Wort', 'code', 'strike', 'subscript', 'italic'), text(' b ', 'italic')]).flat(),
  ...danach,
];
/** Kursiver Absatz mit `n` Paaren aus `w,` (auch durchgestrichen) und `w` mit `klammern(i)` schließenden Klammern. */
const klammerReihe = (n: number, klammern: (i: number) => number) => [
  text('x ', 'italic'),
  ...Array.from({ length: n }, (_, i) => [text('w,', 'strike', 'italic'), text(`w${')'.repeat(klammern(i))} `, 'italic')]).flat(),
];
/** Kursiver Absatz mit `n` Status, kursiv und durchgestrichen, je hinter `1) `. */
const statusReihe = (n: number) => [text('x ', 'italic'), ...Array.from({ length: n }, () => [text('1) ', 'italic'), status('italic', 'strike'), text(' b ', 'italic')]).flat()];

describe('Letzter Ausweg: Marken, die der Leser an einem Stück nicht liest, entfallen', () => {
  /** Schreibt den Absatz als `datei`, liest ihn mit allem Text wieder und schreibt ihn gleich. */
  const pruefen = (inhalt: JSONContent[], datei: string) => {
    expect(schreiben(...inhalt)).toBe(datei);
    expect(laden(datei).textContent).toBe(absatz(inhalt).textContent);
    expect(frisch(datei)).toBe(datei);
  };
  // Fälle aus Zufallsproben.
  it('erst die zweite versuchte Marke hilft: Durchgestrichen am Status, nicht Kursiv', () => {
    pruefen([text('1) ', 'italic'), status('italic', 'strike'), text('  é')], '*1) **S**<!-- kt:status rot -->*  é\n');
  });
  it('eine Marke, ohne die der Leser nur gleich gut liest, entfällt nicht', () => {
    const inhalt = [text("?'1'"), text("1-'", 'strike'), formel('strike'), formel('strike'), text('\'"q"', 'strike')];
    // Seit trennt `&#8288;` die beiden Formeln (`$x$$x$` wäre Text): Durchgestrichen bleibt ganz.
    pruefen(inhalt, '?\'1\'~~1-\'$x$&#8288;$x$\'"q"~~\n');
  });
  it('jeder Versuch beginnt mit allen Marken: Durchgestrichen an beiden Codes', () => {
    pruefen([text('a!, ', 'code', 'strike'), text('Wort', 'code', 'strike', 'subscript')], '`a!, `~`Wort`~\n');
  });
  it('auch an Text: Eine verlorene Marke ist besser als verlorener Text', () => {
    // `~~w,~~w)`: Hinter dem Komma vor `w` schließt `~~` nicht, und HTML gibt es für Durchgestrichen nicht.
    pruefen([text('w,', 'strike'), text('w)')], 'w,w)\n');
    pruefen([text('x1w. '), text('w.', 'strike'), text('w')], 'x1w. w.w\n');
    // Tiefgestellt bleibt, Durchgestrichen entfällt (`~~~(~~~` läse sich als Text).
    pruefen([text('(', 'strike', 'subscript'), text(') é')], '~(~) é\n');
  });
  // Gleiche Einheiten verlieren die Marke in einer Runde; das Budget der Runden reichte sonst nicht für alle.
  it('an allen Einheiten gleicher Art auf einmal', () => {
    const paar = '~~`a!, `*~`Wort`~*~~';
    pruefen(codeReihe(6), `*x* ${Array(6).fill(paar).join(' *b* ')} *b* \n`);
    const s = '~~**S**<!-- kt:status rot -->~~';
    pruefen(statusReihe(3), `*x 1)* ${Array(3).fill(s).join(' *b 1)* ')} *b* \n`);
  });
  it('HTML an allen Teilen gleicher Art auf einmal', () => {
    // `~~w,~~w)`: Durchgestrichen schließt hinter dem Komma vor `w` nicht; Kursiv um `w)` steht als HTML. Je Teil eine
    // Runde erschöpfte das Budget der Auswege (`AUSWEG_ZEICHEN`).
    pruefen(klammerReihe(40, () => 1), `*x ${Array(40).fill('~~w,~~*<em>w)</em> ').join('*')}\n`);
  });
  it('gleiche Art heißt gleiche Marke, gleiches Markdown und gleiche Marken der Einheit', () => {
    const paar = '~~`a!, `*~`Wort`~*~~';
    const reihe = `*x* ${Array(6).fill(paar).join(' *b* ')}`;
    // Anderer Code mit denselben Marken, an dem Kursiv wirkt, behält es.
    pruefen(codeReihe(6, text(' c ', 'italic'), text('zz', 'code', 'strike', 'italic'), text(' d', 'italic')), `${reihe} *b  c ~~\`zz\`~~ d*\n`);
    // Derselbe Code ohne Durchgestrichen behält Kursiv.
    const ohne = [text('a!, ', 'code', 'italic'), text('Wort', 'code', 'strike', 'subscript', 'italic'), text(' c ', 'italic')];
    pruefen(codeReihe(6, ...ohne, text('b!, ', 'code', 'strike', 'italic'), text('Wort', 'code', 'strike', 'subscript', 'italic'), text(' c', 'italic')), `${reihe} *b \`a!, \`~\`Wort\`~ c* ~~\`b!, \`*~\`Wort\`~*~~ *c*\n`);
  });
});

describe('Laufzeit: was der Leser beim Schreiben liest', () => {
  /** Quellen, die der Leser je geschriebenem Absatz liest; mit einem eigenen Manager, ohne Gelesenes anderer Tests. */
  const gelesen = (...absaetze: JSONContent[][]): string[][] => gelesenUndGeschrieben(...absaetze).map(({ quellen }) => quellen);
  /** Wie `gelesen`, dazu das geschriebene Markdown je Absatz. */
  function gelesenUndGeschrieben(...absaetze: JSONContent[][]): { quellen: string[]; markdown: string }[] {
    const eigenes = modellBauen();
    const manager = eigenes.manager as unknown as { createLexer(): { inlineTokens(q: string): unknown[] } };
    const vorher = manager.createLexer;
    let quellen: string[] = [];
    manager.createLexer = function (this: unknown) {
      const lexer = vorher.call(this);
      const lesen = lexer.inlineTokens.bind(lexer);
      // Je Lesen ein Lexer; was er darin für Inhalte liest (Linktext, ...), zählt nicht.
      let erstes = true;
      lexer.inlineTokens = (quelle: string) => (erstes && quellen.push(quelle), (erstes = false), lesen(quelle));
      return lexer;
    };
    try {
      return absaetze.map((inhalt) => {
        quellen = [];
        const markdown = eigenes.bruecke.frischSchreiben(eigenes.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: inhalt }] }));
        return { quellen, markdown };
      });
    } finally {
      manager.createLexer = vorher;
    }
  }
  const laengen = (inhalt: JSONContent[]) => gelesen(inhalt)[0].map((q) => q.length);
  // Fett über alle Wörter, jedes zweite ein Link: ein einziger Abschnitt.
  const fettUeberLinks = (n: number) => Array.from({ length: n }, (_, i) => text(`w${i} `, 'bold', ...(i % 2 ? [LINK] : [])));

  it('ein kurzer Abschnitt wird gelesen', () => {
    expect(gelesen(fettUeberLinks(10))[0].filter((q) => q.startsWith('**') && q.endsWith('**') && q.length > 40)).toHaveLength(1);
  });
  it(`ein langer (über PRUEFEN_BIS Zeichen) nicht: Lesen wächst mit der Länge stärker als linear`, () => {
    const inhalt = fettUeberLinks(2500);
    expect(schreiben(...inhalt).length).toBeGreaterThan(PRUEFEN_BIS);
    expect(Math.max(0, ...laengen(inhalt))).toBeLessThanOrEqual(PRUEFEN_BIS);
  }, 60_000);
  it('jede Ausgabe eines Abschnitts höchstens einmal, auch wo jede Anordnung Leerraum außerhalb seiner Marke schreibt', () => {
    // Fett endet im Link: Er teilt sich, der Leerraum dazwischen steht außerhalb von ihm.
    const inhalt = [text('w19 ', 'bold'), text('w20', 'bold', 'italic', LINK), text(' w21 ', LINK), text('w22', 'bold', 'italic', LINK), text(' w23', 'bold')];
    expect(schreiben(...inhalt)).toBe('**w19 [*w20*](u)** [w21 ***w22***](u) **w23**\n');
    const [quellen] = gelesen(inhalt);
    expect(quellen.length).toBeGreaterThan(0);
    expect(new Set(quellen).size).toBe(quellen.length);
  });
  it('Abschnitte gleicher Gestalt einmal: Wörter und Ziffern zählen nicht', () => {
    const inhalt = Array.from({ length: 100 }, (_, i) => [text(`Wort${i}`, 'bold', 'italic'), text(i % 2 ? ', ' : ' ')]).flat();
    const [quellen] = gelesen(inhalt);
    // Zwei Gestalten; dazu fragt der Planer einmal, ob `***x***` beide Marken ergibt, und die Sicherung am Textblock
    // (src/markdown/umfeld.ts, `textgleich`) liest ihn einmal ganz.
    expect(quellen.filter((q) => !q.includes('x'))).toEqual(['***a***', '***a***, ', expect.stringMatching(/^\*\*\*Wort0\*\*\* .*\*\*\*Wort99\*\*\*, $/)]);
  });
  it('ein Abschnitt mit einem Knoten, der kein Text ist, hat keine Gestalt: Sein Markdown liest auch den Text daneben', () => {
    const formel = { type: 'inlineMath', attrs: { latex: 'x', doppelt: false } };
    const [quellen] = gelesen([text('a', 'bold'), formel, text('b')]);
    expect(quellen).toContain('**a**$x$b');
    expect(quellen.filter((q) => q.includes('$x$a'))).toEqual([]);
  });
  it('gemerkt über Speichervorgänge: Derselbe Absatz noch einmal geschrieben liest nichts', () => {
    // Mit `.` hat der Text keine Gestalt (`www.a.de` wäre ein Autolink), gemerkt ist das Markdown selbst.
    const inhalt = [text('a.b', 'bold'), text(' c.d '), text('e.f', 'italic', LINK)];
    const [erstes, zweites] = gelesen(inhalt, inhalt);
    expect(erstes.length).toBeGreaterThan(0);
    expect(zweites).toEqual([]);
  });

  describe('linear in der Zahl der Einheiten, deren Marke der Leser nicht liest', () => {
    /** Zeichen, die der Leser für den Absatz liest. */
    const zeichenGelesen = (inhalt: JSONContent[]) => gelesen(inhalt)[0].reduce((summe, quelle) => summe + quelle.length, 0);
    const REIHEN: [string, (n: number) => JSONContent[]][] = [
      // Fett vor dem Status ergäbe `a****S**`: Nach der Regel der Drei entfällt es schon beim Vermuten (`wirktAmRand`).
      ['fetter Status zwischen Buchstabe und Punkt', (n) => [text('a'), ...Array.from({ length: n }, () => [status('bold'), text('. a')]).flat()]],
      ['fetter Status zwischen Buchstabe und Punkt im Link', (n) => [text('x a', LINK), ...Array.from({ length: n }, () => [status('bold', LINK), text('. a', LINK)]).flat()]],
      // Gleiche Einheiten verlieren die Marke im letzten Ausweg in einer Runde.
      ['gleicher Code, an dem Kursiv nicht wirkt', (n) => codeReihe(n)],
      // Verschiedene: Die Auswege lesen höchstens `AUSWEG_ZEICHEN` Zeichen.
      [
        'verschiedener Code, an dem Kursiv nicht wirkt',
        (n) => [text('x ', 'italic'), ...Array.from({ length: n }, (_, i) => [text(`${i}!, `, 'code', 'strike', 'italic'), text('Wort', 'code', 'strike', 'subscript', 'italic'), text(' b ', 'italic')]).flat()],
      ],
    ];
    it('verschiedene Teile, an denen Begrenzer nicht wirken: höchstens `AUSWEG_ZEICHEN` für die letzten Auswege', () => {
      // Jeder Teil braucht eine eigene Runde HTML, jeder Versuch ohne Marke schreibt den Abschnitt samt HTML. Doppelt so
      // viele Teile (und mehr als doppelt so viele Zeichen) lesen kaum mehr: Das Budget ist erschöpft.
      const [wenige, viele] = [40, 80].map((n) => klammerReihe(n, (i) => i + 1));
      const gelesen = zeichenGelesen(wenige);
      expect(gelesen).toBeGreaterThan(AUSWEG_ZEICHEN);
      expect(gelesen).toBeLessThan(AUSWEG_ZEICHEN + 20 * schreiben(...wenige).length);
      expect(zeichenGelesen(viele)).toBeLessThan(1.5 * gelesen);
    }, 60_000);
    it('das Budget gilt je Abschnitt: Abschnitte eines Absatzes schreiben sich zusammen wie einzeln', () => {
      // Vier kursive Abschnitte verschiedener Gestalt (verschieden viele Klammern), zwischen ihnen ein Leerzeichen ohne
      // Marke. Jeder braucht die Auswege und liest einzeln weniger als `AUSWEG_ZEICHEN`, zusammen mehr: Ein Budget je
      // Absatz ließe den letzten ohne Auswege.
      const summe = (quellen: string[]) => quellen.reduce((s, quelle) => s + quelle.length, 0);
      const teile = [0, 1, 2, 3].map((k) => klammerReihe(8, (i) => 1 + i + 8 * k));
      const einzeln = teile.map((inhalt) => gelesenUndGeschrieben(inhalt)[0]);
      for (const { quellen, markdown } of einzeln) {
        expect(summe(quellen)).toBeLessThan(AUSWEG_ZEICHEN);
        expect(markdown).toContain('<em>');
      }
      const [zusammen] = gelesenUndGeschrieben(teile.flatMap((inhalt, k) => (k ? [text(' '), ...inhalt] : inhalt)));
      expect(summe(zusammen.quellen)).toBeGreaterThan(AUSWEG_ZEICHEN);
      expect(zusammen.markdown).toBe(`${einzeln.map(({ markdown }) => markdown.replace(/\n$/, '')).join(' ')}\n`);
    }, 120_000);
    for (const [name, reihe] of REIHEN) {
      it(name, () => {
        // Linear wäre das Achtfache; den ganzen Abschnitt je Einheit neu zu lesen, wüchse mit dem Quadrat (64fach).
        const [wenige, viele] = [zeichenGelesen(reihe(10)), zeichenGelesen(reihe(80))];
        expect(viele).toBeLessThanOrEqual(16 * wenige);
      }, 60_000);
    }
  });
});

describe('Gestalt eines Texts für den Leser', () => {
  it('Läufe aus Buchstaben und Ziffern werden `a`, Leerzeichen und Satzzeichen ohne Bedeutung bleiben', () => {
    expect(gestalt('Wort 42, über (Ja)!')).toBe('a a, a (a)!');
    expect(gestalt('x1-y2; "z" \'q\'?')).toBe('a-a; "a" \'a\'?');
    expect(gestalt('')).toBe('');
  });
  it('keine bei Zeichen, an denen eine Schreibweise hängen kann', () => {
    const mitBedeutung = ['www.beispiel.de', 'https://a', 'a@b', '&amp;', 'a\\*b', 'a_b', 'a*b', '[a]', '==a==', 'a^b', 'a~b', '`a`', '<a>', '$a$', 'a|b', '#a', 'a\tb', 'a\u00a0b'];
    for (const text of mitBedeutung) expect(gestalt(text), text).toBeNull();
  });
  it('keine außerhalb der Grundebene: marked sieht dort einzelne UTF-16-Einheiten', () => {
    expect(gestalt('\u{1D400}b')).toBeNull();
    expect(gestalt('a\u{1F600}')).toBeNull();
  });
});

describe('Text in HTML', () => {
  it('ein maskiertes Zeichen wird seine Zeichenreferenz, Zeichenreferenzen der Maskierung bleiben', () => {
    expect(htmlInhalt('a\\*b\\\\c \\[x\\] &lt;d &amp;e')).toBe('a&#42;b&#92;c &#91;x&#93; &lt;d &amp;e');
    expect(htmlInhalt('Wort, (a) 1.')).toBe('Wort, (a) 1.');
  });
  it('"<" und "&" ohne vollständige Zeichenreferenz werden eine, ">" und Anführungszeichen bleiben', () => {
    expect(htmlInhalt('(a <max) &para x &copy &amp &amp; &#49; &lt;b &notit; R&D')).toBe('(a &#60;max) &#38;para x &#38;copy &#38;amp &amp; &#49; &lt;b &#38;notit; R&#38;D');
    expect(htmlInhalt('a > b "c" \'d\'')).toBe('a > b "c" \'d\'');
  });
  it('Text mit Leerraum, den HTML zusammenfasst, steht nicht als HTML: Kein Zeichen geht verloren', () => {
    for (const leerraum of ['  ', '\t']) {
      const markdown = schreiben(text('x'), text(`(a)${leerraum}b`, 'bold'), text('y'));
      expect(markdown, JSON.stringify(leerraum)).not.toContain('<strong>');
      expect(laden(markdown).firstChild!.textContent, JSON.stringify(leerraum)).toContain(`(a)${leerraum}b`);
    }
    expect(schreiben(text('x'), text('(a) b', 'bold'), text('y'))).toBe('x<strong>(a) b</strong>y\n');
  });
});

describe('Ziffer direkt hinter einer Formel', () => {
  const formel = (...marks: string[]): JSONContent => ({ type: 'inlineMath', attrs: { latex: 'x', doppelt: false }, marks: marks.map((type) => ({ type })) });
  const FAELLE: [string, JSONContent[], string][] = [
    ['ohne Auszeichnung', [text('a '), formel(), text('1')], 'a $x$&#49;\n'],
    ['hinter Fett', [text('a', 'bold'), formel(), text('12 b')], '**a**$x$&#49;2 b\n'],
    ['beide fett', [text('a '), formel('bold'), text('1', 'bold')], 'a **$x$&#49;**\n'],
    ['beide fett, Leerraum dahinter', [text('a '), formel('bold'), text('1 ', 'bold'), text('b')], 'a **$x$&#49;** b\n'],
    // Wo eine Marke dazwischen öffnet, steht die Ziffer nicht direkt hinter der Formel und bleibt, wie sie ist.
    ['Ziffer fett', [text('a '), formel(), text('1', 'bold'), text('b')], 'a $x$**1**b\n'],
    ['doppelte Formel', [text('a '), { type: 'inlineMath', attrs: { latex: 'x', doppelt: true } }, text('1')], 'a $$x$$1\n'],
  ];
  for (const [fall, inhalt, datei] of FAELLE) {
    it(`${fall}: ${datei.trim()}, gelesen als Formel und Ziffer`, () => {
      expect(schreiben(...inhalt)).toBe(datei);
      expect(abweichung(inhalt)).toBeNull();
    });
  }

  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));
  it('eine Datei mit `$x$&#49;` behält die Formel, wenn der Absatz bearbeitet wird', () => {
    const datei = 'Davor\n\nWert $x$&#49; Meter\n';
    const e = erstelleEditor(document.createElement('div'), datei, kontext);
    offen.push(e);
    expect(e.markdown()).toBe(datei);
    let ende = 0;
    e.tiptap.state.doc.forEach((k, pos, i) => {
      if (i === 1) ende = pos + k.nodeSize - 1;
    });
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(' mehr', ende));
    expect(e.markdown()).toBe('Davor\n\nWert $x$&#49; Meter mehr\n');
    const zweiter = e.tiptap.state.doc.child(1);
    expect(zweiter.child(1).type.name).toBe('inlineMath');
    expect(zweiter.child(2).text).toBe('1 Meter mehr');
  });
});

describe('Linkziel in spitzen Klammern, im Editor geändert', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

  for (const ziel of ['<Ordner/Mein Bericht.md>', '<u(v>', '<a\\<b>']) {
    it(`[a](${ziel}): bleibt beim Schreiben des geänderten Absatzes`, () => {
      const datei = `Davor\n\n[a](${ziel}) b\n`;
      const e = erstelleEditor(document.createElement('div'), datei, kontext);
      offen.push(e);
      let anfang = 0;
      e.tiptap.state.doc.forEach((_k, pos, i) => {
        if (i === 1) anfang = pos;
      });
      e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('Q ', anfang + 1));
      // Am Anfang des Links Getipptes gehört zum Link.
      expect(e.markdown()).toBe(`Davor\n\n[Q a](${ziel}) b\n`);
    });
  }
});

// ---------- Zufallsprobe ----------

describe('Zufallsprobe mit festem Startwert', () => {
  it('Absätze aus Wörtern und Satzzeichen mit je einer oder zwei Auszeichnungen und bis zu drei Links', () => {
    const r = zufall(112);
    const waehle = <T>(liste: readonly T[]): T => liste[Math.floor(r() * liste.length)];
    const WORTE = ['a', 'Wort', 'x1', 'über', 'B', 'zwei', '42'];
    const TRENNER = [' ', ' ', ' ', ', ', '. ', ' - ', ': ', ' ('];
    const spanne = (art: string, anzahl: number): Spanne => {
      const von = Math.floor(r() * anzahl);
      return [art, von, 'PT'.includes(art) ? von + 1 : von + 1 + Math.floor(r() * (anzahl - von))];
    };
    const fehler: string[] = [];
    let geprueft = 0;
    for (let n = 0; geprueft < 3000; n++) {
      const anzahl = 3 + Math.floor(r() * 5);
      const woerter = Array.from({ length: anzahl }, () => waehle(WORTE));
      const trenner = woerter.slice(1).map(() => waehle(TRENNER));
      const spannen = [
        ...Array.from({ length: 1 + Math.floor(r() * 2) }, () => spanne(waehle(['B', 'I', 'S', 'H', 'C', 'P', 'T']), anzahl)),
        ...Array.from({ length: 1 + Math.floor(r() * 3) }, () => spanne(waehle(['L', 'V', 'W']), anzahl)),
      ];
      // Ein Zeichen hat höchstens einen Link; Grenzen des Formats siehe `grenze`.
      const links = spannen.filter(([art]) => 'LVW'.includes(art));
      if (links.some(([, von, bis], i) => links.slice(i + 1).some(([, v, b]) => v < bis && von < b)) || grenze(spannen, trenner.every((t) => t === ' ') ? 'leerraum' : 'satzzeichen')) continue;
      geprueft++;
      const ergebnis = abweichung(bauen(woerter, trenner, spannen));
      if (ergebnis) fehler.push(`${n} ${JSON.stringify(woerter)} ${JSON.stringify(trenner)} ${name(spannen)}: ${ergebnis}`);
    }
    expect(fehler.slice(0, 10)).toEqual([]);
  }, 60_000);
});

describe('Zeilenanfang nach einem Umbruch (Gegenprüfung)', () => {
  it('ein "<" und ein ">" am nächsten Zeilenanfang sind kein HTML-Tag: das Fett bleibt', () => {
    const md = schreiben(text('a <=b '), text('fett', 'bold'), { type: 'hardBreak' }, text('> Zitat'));
    expect(md).toBe('a <=b **fett**\\\n\\> Zitat\n');
    expect(zeichen(laden(md))!.marken.some((m) => m.includes('bold'))).toBe(true);
  });

  it('auch in fremder Schreibweise mit Rückstrich davor bleibt das Fett beim Speichern', () => {
    const md = '**<\\_=**\\\n\\>**1**\n';
    const neu = frisch(md);
    expect(zeichen(laden(neu))!.marken.filter((m) => m.includes('bold')).length).toBe(zeichen(laden(md))!.marken.filter((m) => m.includes('bold')).length);
  });
});
