/**
 * Generator für Kombinationen aus Behälter x Inhalt x Verschachtelungstiefe. Jeder Behälter und jeder
 * Inhalt steht in der Schreibweise, die MarkdownCraft selbst schreibt (docs/FORMAT.md); so lässt sich je Kombination
 * prüfen, ob Lesen und Neuschreiben genau die Eingabe ergibt. Dazu je Kombination die flache Form ohne Einrückung der
 * HTML-Tags (FORMAT.md, "HTML-Blöcke"), die andere Programme genauso zeigen müssen. Seit stehen Auszeichnungen,
 * die Markdown nicht kennt, als Notizen und Aufklapper und Spalten als Behälter aus `:::`-Zäunen (FORMAT.md, "Notizen",
 * "Behälter"); HTML schreibt MarkdownCraft dort nicht mehr. Tiefe 1 und 2 sind vollständig,
 * Tiefe 3 zieht ein fester Seed, damit jeder Lauf dieselben Fälle prüft und ein Fehlschlag wiederholbar bleibt.
 */
import type { JSONContent } from '@tiptap/core';

export interface Inhalt {
  name: string;
  /** Markdown an Spalte 0, ohne Leerzeile am Rand; leer für "leerer Inhalt". */
  markdown: string;
  /** Ein einzelner Absatz ohne Zeilenumbruch, also auch in einer GFM-Tabellenzelle möglich. */
  zeile?: boolean;
  /** Nicht in Listenpunkten und Tabellenzellen (FORMAT.md: Linkvorschau-Marke, Ausrichtung). */
  nichtInPunktOderZelle?: boolean;
}

export interface Behaelter {
  name: string;
  /** Umhüllt Markdown an Spalte 0 (leer erlaubt) und liefert den Block wieder an Spalte 0; `flach`: Tags ohne Einzug. */
  huellen(inneres: string, flach: boolean): string;
  /** Nimmt nur einzeilige Inhalte auf (GFM-Tabellenzelle) und kann selbst nichts weiter enthalten. */
  nurZeile?: boolean;
  /** Listenpunkte und Tabellenzellen: dort entfallen Linkvorschau-Marke und Ausrichtung (FORMAT.md). */
  punktOderZelle?: boolean;
  /** Die Knoten im Behälter, die aus `inneres` stammen; `knoten` ist der Knoten des Behälters im Dokument. */
  auspacken(knoten: JSONContent): JSONContent[] | undefined;
}

export interface Kombination {
  name: string;
  /** Behälter von außen nach innen. */
  behaelter: Behaelter[];
  inhalt: Inhalt;
  markdown: string;
  /** Dieselbe Kombination mit allen HTML-Tags an Spalte 0 (ältere Form). */
  flach: string;
}

const Z = (...zeilen: string[]) => zeilen.join('\n');

/** Rückt jede nicht leere Zeile um `n` Leerzeichen ein. */
function einruecken(text: string, n: number): string {
  return text
    .split('\n')
    .map((z) => (z ? ' '.repeat(n) + z : z))
    .join('\n');
}

/** Setzt `> ` vor jede Zeile; leere Zeilen bekommen `>` ohne Leerzeichen am Ende. */
function zitieren(text: string): string {
  return text
    .split('\n')
    .map((z) => (z ? `> ${z}` : '>'))
    .join('\n');
}

/** Rückt die Tags eines HTML-Blocks an Spalte 0 (flache Form eines Inhalts). */
const tagsAusruecken = (markdown: string) => markdown.replace(/^ +(?=<)/gm, '');

/** Markdown zwischen Leerzeilen an Spalte 0; leer ergibt genau eine Leerzeile (htmlBlockSchreiben). */
function zwischenLeerzeilen(inneres: string): string[] {
  return inneres ? ['', inneres, ''] : [''];
}

/** Zaun eines Behälters um `inneres`: ein Doppelpunkt mehr als der längste Zaun darin, mindestens drei (FORMAT.md). */
function zaun(inneres: string): string {
  const laengste = Math.max(0, ...[...inneres.matchAll(/^[ \t>]*(:{3,})/gm)].map((t) => t[1].length));
  return ':'.repeat(Math.max(3, laengste + 1));
}

/** Behälter `:::name angabe`, Inhalt zwischen Leerzeilen, Endzaun. */
function behaelter(kopf: string, inneres: string): string {
  const z = zaun(inneres);
  return Z(`${z}${kopf}`, ...zwischenLeerzeilen(inneres), z);
}

// ---------- Inhalte ----------

const ABSATZ_AUSZEICHNUNG =
  '**fett** *kursiv* ~~durch~~ `code` <!-- kt:u -->unter<!-- /kt:u --> ==gelb== ==blau==<!-- kt:mark blau --> <!-- kt:farbe rot -->rot<!-- /kt:farbe --> x^2^ H~2~O';

const CODE_IN_AUSZEICHNUNG =
  '**`fett`** *a `kursiv`* ~~`durch`~~ ==`gelb`== ==`blau`==<!-- kt:mark blau --> <!-- kt:u -->`unter`<!-- /kt:u --> <!-- kt:farbe rot -->`rot`<!-- /kt:farbe --> x^`2`^ H~`2`~O [`code`](https://beispiel.de) [a **``b`c``**](https://beispiel.de)';

export const INHALTE: Inhalt[] = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ name: `Überschrift ${n}`, markdown: `${'#'.repeat(n)} Kapitel ${n}` })),
  { name: 'Absatz mit allen Auszeichnungen', markdown: ABSATZ_AUSZEICHNUNG, zeile: true },
  // Code im Text in anderer Auszeichnung; sie steht außen, der Code innen.
  { name: 'Code in Auszeichnung', markdown: CODE_IN_AUSZEICHNUNG, zeile: true },
  { name: 'zwei Absätze mit Umbruch', markdown: 'erste\\\nzweite Zeile\n\nNoch ein Absatz' },
  // Eine Spanne am Zeilenanfang steht hinter dem Schutz, sonst begänne ein HTML-Block.
  { name: 'Spanne am Zeilenanfang', markdown: '&#8288;<!-- kt:farbe gruen -->vorn<!-- /kt:farbe --> und hinten', zeile: true },
  { name: 'Liste verschachtelt', markdown: '- eins\n  - zwei\n    - drei\n- vier' },
  { name: 'nummerierte Liste verschachtelt', markdown: '1. eins\n   1. zwei\n2. drei' },
  { name: 'Aufgaben', markdown: '- [ ] offen\n- [x] erledigt\n  - [ ] unter' },
  { name: 'Tabelle leer', markdown: '|     |     |\n| --- | --- |\n|     |     |' },
  {
    name: 'Tabelle voll',
    markdown: Z('| Links | Mitte | Rechts |', '| :---- | :---: | -----: |', '| **1** | $x$   | [[S]]  |', '| a     | b     | c      |'),
  },
  // Was GFM nicht fasst, steht in der Notiz unter der Tabelle.
  {
    name: 'Tabelle verbunden und farbig',
    markdown: Z(
      '| Name  | Notizen |      |',
      '| ----- | ------- | ---: |',
      '| Alpha | eins    | 1,50 |',
      '|       | b       | c    |',
      '',
      '<!-- kt:tabelle {"farben":[[],[null,"gelb"],[null,"blau"]],"verbunden":[[0,1,1,2],[1,0,2,1]]} -->',
    ),
  },
  { name: 'Code mit Sprache', markdown: '```python\nprint("hallo")\n```' },
  // Codeblöcke, die seitlich rollen (`wrap=off` hinter der Sprache, ohne Sprache allein, mit weiterem Rest).
  { name: 'Code ohne Umbruch', markdown: '```js wrap=off\nconst lang = "eine sehr lange Zeile";\n```' },
  { name: 'Code ohne Sprache ohne Umbruch', markdown: '```wrap=off\nfreier Text\n```' },
  { name: 'Code ohne Umbruch mit Rest der Infozeile', markdown: '```ts wrap=off title="a b" {1}\nlet x = 1;\n```' },
  { name: 'Formel im Text', markdown: 'Es gilt $a^2 + b^2 = c^2$ immer', zeile: true },
  { name: 'Formelblock', markdown: '$$\nE = mc^2\n$$' },
  { name: 'Mermaid', markdown: '```mermaid\nflowchart LR\n  A --> B\n```' },
  { name: 'Bild', markdown: '![Alt](assets/bild.png "width=60; align=right; caption=Text")' },
  { name: 'Link extern', markdown: 'Siehe [Bericht](https://beispiel.de/bericht) und <https://beispiel.org>', zeile: true },
  { name: 'Wiki-Links mit Text und Anker', markdown: 'Zu [[Seite]], [[Seite|Text]], [[Seite#Anker]] und [[Seite#Anker|Text]]', zeile: true },
  { name: 'Absatz', markdown: 'Ein schlichter Absatz', zeile: true },
  { name: 'Begriffe', markdown: 'Das [[Projekt Alpha]] und das [[Handbuch]]', zeile: true },
  { name: 'Linkvorschau-Marke', markdown: '[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->', nichtInPunktOderZelle: true },
  { name: 'Linkvorschau-Marke Wiki', markdown: '[[Projekt Alpha]] <!-- kt:vorschau -->', nichtInPunktOderZelle: true },
  { name: 'Fußnote', markdown: 'Text mit Fußnote[^1].\n\n[^1]: Die Fußnote.' },
  { name: 'Statusmarke', markdown: 'Stand **FERTIG**<!-- kt:status gruen --> und **A\\*B**<!-- kt:status gelb -->', zeile: true },
  { name: 'Seitenumbruch', markdown: '<!-- kt:seitenumbruch -->' },
  { name: 'Inhaltsverzeichnis', markdown: '[TOC]' },
  { name: 'Trennlinie', markdown: 'Davor\n\n---\n\nDanach' },
  { name: 'Ausrichtung', markdown: '<!-- kt:mitte -->\nMittig', nichtInPunktOderZelle: true },
  { name: 'Ausrichtung Überschrift', markdown: '<!-- kt:rechts -->\n## Rechts', nichtInPunktOderZelle: true },
  { name: 'leerer Inhalt', markdown: '' },
  // Text mit Blockzeichen am Zeilenanfang, maskiert, wie MarkdownCraft ihn schreibt. In GFM-Zellen gilt nur Text
  // (dort wird nichts maskiert), daher keine Zeile.
  { name: 'Absatz beginnt mit Blockzeichen', markdown: '\\# Raute' },
  {
    name: 'Absatz mit Blockzeichen nach jedem Umbruch',
    markdown: Z(
      '\\- Strich\\',
      '1\\. Nummer\\',
      '2\\) Klammer\\',
      '\\+ Plus\\',
      '\\---\\',
      '\\===\\',
      '\\| --- |\\',
      '\\:::details kein Behälter\\',
      '\\: keine Erklärung einer Definitionsliste\\',
      '&#32;   vier Leerzeichen\\',
      '\\',
      '\\###### Raute',
    ),
  },
  { name: 'Listen gleicher Art hintereinander', markdown: Z('- a', '', '<!-- -->', '', '- b', '', '1. c', '', '<!-- -->', '', '1. d', '', '- [ ] e', '', '<!-- -->', '', '- [ ] f') },
  { name: 'Aufgaben und Punkte gemischt', markdown: '- [ ] a\n- b\n- [x] c' },
  { name: 'Code mit Leerzeichen am Rand', markdown: 'Code `## ` und `  x  ` und ` ` hier', zeile: true },
  //, Gegenprüfung: Notizen verschachtelt und neben Zeichen, die selbst wie Notizen, Zäune oder Markierungen
  // aussehen. Ein Wiki-Link mit Auszeichnung steht innen, die Auszeichnung außen.
  {
    name: 'Farbe über Fett, Link und Wiki-Link',
    markdown:
      'Ein <!-- kt:farbe rot -->**fett** und [Link](https://beispiel.de)<!-- /kt:farbe --> <!-- kt:farbe blau -->[[Seite]]<!-- /kt:farbe --> **[[Seite|fett]]** <!-- kt:u -->[[Seite#Anker|Text]]<!-- /kt:u --> ==[[Seite]]==<!-- kt:mark gruen -->',
    zeile: true,
  },
  { name: 'Spanne über Zeilenumbruch', markdown: 'Vorn <!-- kt:farbe rot -->eins<!-- /kt:farbe -->\\\n&#8288;<!-- kt:farbe rot -->zwei<!-- /kt:farbe --> hinten' },
  { name: 'Status und Markierung nebeneinander', markdown: '**IN ARBEIT**<!-- kt:status gelb -->==x==<!-- kt:mark lila -->**fett**', zeile: true },
  { name: 'Wörtliche Notizzeichen', markdown: 'Wörtlich \\=\\=x== und ::: und &lt;!-- kt:farbe rot --> und `<!-- kt:u -->`', zeile: true },
  { name: 'Code mit Zaun und Notiz', markdown: '```\n:::\n<!-- kt:mitte -->\n==x==\n```' },
  { name: 'Formeln mit == und <!--', markdown: 'Es gilt $a==b$ und $<!--$\n\n$$\na == b <!-- c -->\n$$' },
  // `&`, `<`, `>` wörtlich; als Zeichenreferenz nur vor einer Referenz, vor HTML oder einem Autolink.
  {
    name: 'Zeichen < > & im Text',
    markdown: 'Lokal > Papierkorb, A & B, a < b, R&D, x<y, &amp;copy;, &lt;div>, &lt;/p>, &lt;!-- kt:u -->, &lt;irc://beispiel.de>, 1<2 am Ende',
    zeile: true,
  },
  { name: 'Zitat und HTML am Zeilenanfang', markdown: Z('\\> kein Zitat\\', '&lt;div kein Block\\', '&lt;? auch nicht\\', 'Ende > da') },
  // Auszeichnung um ein Bild, eine Formel und einen Status im Text.
  {
    name: 'Auszeichnung um Bild, Formel und Status',
    markdown:
      'Ein **![Fett](assets/bild.png)** und *a ![Kursiv](assets/bild.png) b* und [![Link](assets/bild.png)](https://beispiel.de) und ==$x^2$== und <!-- kt:farbe rot -->**OK**<!-- kt:status gruen --><!-- /kt:farbe --> hier',
    zeile: true,
  },
];

// ---------- Behälter ----------

const HINWEIS_TYPEN = ['note', 'info', 'tip', 'important', 'success', 'warning', 'caution', 'error', 'neutral'] as const;

const kinder = (k: JSONContent | undefined) => k?.content;

function spalten(anzahl: number): Behaelter {
  return {
    name: `Spalten ${anzahl}`,
    auspacken: (k) => (k.type === 'spalten' ? kinder(k.content?.[0]) : undefined),
    huellen: (inneres) => {
      const alle = [behaelter('spalte', inneres), ...Array.from({ length: anzahl - 1 }, (_, i) => behaelter('spalte', `Spalte ${i + 2}`))];
      return behaelter('spalten gleich', alle.join('\n\n'));
    },
  };
}

/** Beginnt das Markdown mit einer Liste, die einen Absatz unterbricht (Aufzählung, Aufgabe, nummeriert ab 1)? */
const unterbricht = (markdown: string) => /^(?:[-*+] |1\. )/.test(markdown);

/**
 * Listenpunkt mit Text und Inhalt darunter, eingerückt bis hinter die Marke. MarkdownCraft schreibt den Inhalt nach einer
 * Leerzeile, nur eine Unterliste folgt dem Text direkt.
 */
function listenpunkt(name: string, marke: string, liste: string, folgepunkt = false): Behaelter {
  // Ein weiterer Punkt danach steht direkt unter dem Inhalt (Punkte einer Liste trennt MarkdownCraft ohne Leerzeile).
  const danach = folgepunkt ? `\n${marke.replace('1.', '2.')}Danach` : '';
  return {
    name,
    punktOderZelle: true,
    auspacken: (k) => (k.type === liste ? kinder(k.content?.[0])?.slice(1) : undefined),
    huellen: (inneres) => {
      if (!inneres) return `${marke}Punkt${danach}`;
      const einzug = marke.startsWith('- [') ? 2 : marke.length;
      return `${marke}Punkt\n${unterbricht(inneres) ? '' : '\n'}${einruecken(inneres, einzug)}${danach}`;
    },
  };
}

function aufklapper(name: string, kopf: string): Behaelter {
  return {
    name,
    auspacken: aufklapperInhalt,
    huellen: (inneres) => behaelter(kopf, inneres),
  };
}

function aufklapperInhalt(k: JSONContent): JSONContent[] | undefined {
  return k.type === 'details' ? kinder(k.content?.find((t) => t.type === 'detailsContent')) : undefined;
}

export const BEHAELTER: Behaelter[] = [
  aufklapper('Aufklapper', 'details Titel'),
  aufklapper('Aufklapper mit Überschrift', 'details ### Titel'),
  aufklapper('Aufklapper offen mit Auszeichnung', 'details **Wichtig:** siehe [[Seite#Ziele]] <!-- kt:offen -->'),
  ...HINWEIS_TYPEN.map((typ) => ({
    name: `Hinweisbox ${typ}`,
    auspacken: (k: JSONContent) => (k.type === 'hinweisbox' ? kinder(k) : undefined),
    huellen: (inneres: string) => zitieren(inneres ? `[!${typ}] Titel\n${inneres}` : `[!${typ}] Titel`),
  })),
  { name: 'Zitat', auspacken: (k) => (k.type === 'blockquote' ? kinder(k) : undefined), huellen: (inneres) => zitieren(inneres || 'Zitat') },
  spalten(2),
  spalten(3),
  spalten(4),
  listenpunkt('Listenpunkt', '- ', 'bulletList'),
  listenpunkt('nummerierter Punkt', '1. ', 'orderedList'),
  listenpunkt('Aufgabe', '- [ ] ', 'taskList'),
  listenpunkt('Listenpunkt mit Folgepunkt', '- ', 'bulletList', true),
  listenpunkt('nummerierter Punkt mit Folgepunkt', '1. ', 'orderedList', true),
  {
    name: 'GFM-Zelle',
    nurZeile: true,
    punktOderZelle: true,
    auspacken: (k) => (k.type === 'table' ? kinder(k.content?.[1]?.content?.[0]) : undefined),
    huellen: (inneres) => {
      // Der Trenner eines Wiki-Links steht in GFM-Tabellen maskiert (FORMAT.md); eine Zelle beginnt mit `|`, eine Spanne
      // vorn braucht dort keinen Schutz.
      const zelle = inneres.replace(/\|/g, '\\|').replace(/^&#8288;(?=<!--)/, '');
      const breite = Math.max(4, zelle.length);
      return Z(`| ${'Kopf'.padEnd(breite)} | B   |`, `| ${'-'.repeat(breite)} | --- |`, `| ${zelle.padEnd(breite)} | x   |`);
    },
  },
];

// ---------- Auswahl ----------

/** Kleiner, fester Zufallsgenerator (mulberry32): gleicher Seed, gleiche Folge. */
export function zufall(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Passt der Inhalt in die innerste Hülle? GFM-Zellen nehmen nur Zeilen auf. */
function passt(behaelter: Behaelter[], inhalt: Inhalt): boolean {
  if (behaelter.slice(0, -1).some((b) => b.nurZeile)) return false;
  const innen = behaelter[behaelter.length - 1];
  if (innen?.nurZeile && !inhalt.zeile) return false;
  if (inhalt.nichtInPunktOderZelle && innen?.punktOderZelle) return false;
  return true;
}

export function kombination(behaelter: Behaelter[], inhalt: Inhalt): Kombination {
  const bauen = (flach: boolean) => behaelter.reduceRight((inneres, b) => b.huellen(inneres, flach), flach ? tagsAusruecken(inhalt.markdown) : inhalt.markdown);
  return { name: `${behaelter.map((b) => b.name).join(' > ')} > ${inhalt.name}`, behaelter, inhalt, markdown: bauen(false), flach: bauen(true) };
}

/** Alle Kombinationen der Tiefe 1. */
export function tiefeEins(): Kombination[] {
  return BEHAELTER.flatMap((b) => INHALTE.filter((i) => passt([b], i)).map((i) => kombination([b], i)));
}

/** Alle Kombinationen der Tiefe 2. */
export function tiefeZwei(): Kombination[] {
  return BEHAELTER.filter((b) => !b.nurZeile).flatMap((aussen) =>
    BEHAELTER.flatMap((innen) => INHALTE.filter((i) => passt([aussen, innen], i)).map((i) => kombination([aussen, innen], i))),
  );
}

/**
 * `anzahl` Kombinationen der Tiefe `tiefe` (2 oder 3), gezogen mit festem Seed. Doppelte entfallen; die GFM-Zelle
 * kann nur innen stehen.
 */
export function gezogen(tiefe: number, anzahl: number, seed: number): Kombination[] {
  const r = zufall(seed);
  const waehle = <T>(liste: readonly T[]): T => liste[Math.floor(r() * liste.length)];
  const aussen = BEHAELTER.filter((b) => !b.nurZeile);
  const gesehen = new Set<string>();
  const ergebnis: Kombination[] = [];
  for (let versuch = 0; ergebnis.length < anzahl && versuch < anzahl * 20; versuch++) {
    const kette = [...Array.from({ length: tiefe - 1 }, () => waehle(aussen)), waehle(BEHAELTER)];
    const inhalt = waehle(INHALTE);
    if (!passt(kette, inhalt)) continue;
    const k = kombination(kette, inhalt);
    if (gesehen.has(k.name)) continue;
    gesehen.add(k.name);
    ergebnis.push(k);
  }
  return ergebnis;
}
