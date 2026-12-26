/**
 * Was beim Übersetzen einer Seite übersetzt wird und was wörtlich bleibt.
 *
 * Eine Seite wird Zeile für Zeile in Stücke zerlegt: Überschriften, Absätze, Listenpunkte, Zitate, Zellen von Tabellen
 * und Bildbeschreibungen werden übersetzt. Vorspann (Eigenschaften), Code, Formelblöcke, HTML, Linkdefinitionen und
 * Trennlinien bleiben, wie sie sind. In einem Stück ersetzt `schuetzen` alles, was wörtlich bleiben muss (Code, Formeln,
 * Adressen, Seitenverweise, HTML, Fußnoten, Schlagworte), durch Platzhalter `⟦1⟧`, `⟦2⟧`, ...; das Modell lässt sie
 * stehen, der Sync-Dienst prüft das.
 *
 * Das Gerüst der Seite (Einrückung, Listenzeichen, Zitatzeichen, Zeilenenden, Leerzeilen) bleibt Zeichen für Zeichen:
 * `zusammensetzen` mit den Originalen ergibt genau den Ausgangstext. Ein übersetztes Stück mit mehreren Zeilen bekommt
 * vor jeder Folgezeile das Zeichen seiner Zeilen (`folge`), etwa `> ` in einem Zitat.
 */

/** Platzhalter für Geschütztes: ⟦1⟧, ⟦2⟧, ... (dasselbe Muster prüft der Sync-Dienst). */
export const PLATZHALTER = /⟦(\d{1,4})⟧/g;

export type StueckArt = 'ueberschrift' | 'absatz' | 'liste' | 'zitat' | 'tabelle' | 'bild';
export type BleibtArt = 'eigenschaften' | 'code' | 'formel' | 'html' | 'verweis';

/** Ein Stück, das übersetzt wird: Text mit Platzhaltern, das Geschützte dazu und das Zeichen vor Folgezeilen. */
export interface Stueck {
  art: StueckArt;
  /** Text mit Platzhaltern, so geht er an den Übersetzer. */
  text: string;
  /** Das Geschützte; `schutz[0]` steht für ⟦1⟧. */
  schutz: string[];
  /** Was vor jeder Folgezeile steht (Einrückung, Zitatzeichen), wenn das übersetzte Stück mehrere Zeilen hat. */
  folge: string;
  /** Nummer des Blocks, zu dem das Stück gehört (für den Vergleich im Dialog). */
  block: number;
}

/** Ein Block der Seite für den Vergleich: übersetzte Stücke oder etwas, das bleibt. */
export interface Block {
  art: StueckArt | BleibtArt;
  /** Wortlaut im Original (Markdown). */
  quelle: string;
  /** Nummern der Stücke in `Zerlegung.stuecke`; leer bei Blöcken, die bleiben. */
  stuecke: number[];
}

export interface Zerlegung {
  /** Das Gerüst: wörtliche Teile und Verweise auf Stücke. */
  teile: (string | { stueck: number })[];
  stuecke: Stueck[];
  bloecke: Block[];
}

// ---- Schützen ----

/**
 * Was in einem Stück wörtlich bleibt. Reihenfolge zählt: Code zuerst (darin ist nichts anderes), dann Formeln, dann
 * Verweise und Adressen. Bei Bildern und Links bleibt nur der Rahmen geschützt, ihr Text wird übersetzt.
 */
const SCHUTZ = new RegExp(
  [
    /(`+)[^`]*?(?:`(?!\1)[^`]*?)*\1/.source, // Code in der Zeile
    /\$\$[^$]+?\$\$/.source, // Formel, abgesetzt in der Zeile
    /\$(?![\s$])[^$\n]*?[^\s\\$]\$(?!\d)|\$[^\s$\\]\$(?!\d)/.source, // Formel in der Zeile, nicht "5 $ und 6 $"
    /!?\[\[(?:\\.|[^\]\n])*\]\]/.source, // Seitenverweis und eingebettete Seite
    /!?\[(?=[^\]\n]*\]\()/.source, // Anfang von Bild oder Link mit Ziel: "![" oder "["
    /\]\((?:<[^>\n]*>|[^()\s\n]*(?:\([^()\s\n]*\)[^()\s\n]*)*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?\)/.source, // "](ziel "titel")"
    /\[\^[^\]\n]+\]/.source, // Fußnote
    /<(?:https?|mailto):[^>\s]+>/.source, // Adresse in spitzen Klammern
    /\bhttps?:\/\/[^\s<>()\]]+[^\s<>()\].,;:!?"']/.source, // Adresse im Text
    /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>\n]*)?\/?>/.source, // HTML-Marke
    /&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]{1,30});/.source, // HTML-Zeichen
    /(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_][\p{L}\p{N}_/-]*/u.source, // Schlagwort
    /:[a-z0-9_+-]{2,40}:/.source, // Emoji-Kurzname
    /\{#[^}\n]+\}/.source, // eigener Anker einer Überschrift
    / {2,}(?=\n)|\\(?=\n)/.source, // harter Zeilenumbruch
  ].join('|'),
  'gu',
);

export interface Geschuetzt {
  text: string;
  schutz: string[];
}

/** Ersetzt, was wörtlich bleiben muss, durch Platzhalter ⟦1⟧, ⟦2⟧, ... */
export function schuetzen(text: string): Geschuetzt {
  const schutz: string[] = [];
  const geschuetzt = text.replace(SCHUTZ, (treffer) => {
    schutz.push(treffer);
    return `⟦${schutz.length}⟧`;
  });
  return { text: geschuetzt, schutz };
}

/** Setzt das Geschützte wieder ein; null, wenn ein Platzhalter fehlt, doppelt oder unbekannt ist. */
export function einsetzen(text: string, schutz: readonly string[]): string | null {
  const gesehen = new Set<number>();
  let gut = true;
  const aus = text.replace(PLATZHALTER, (_, n: string) => {
    const i = Number(n) - 1;
    if (i < 0 || i >= schutz.length || gesehen.has(i)) gut = false;
    gesehen.add(i);
    return schutz[i] ?? '';
  });
  return gut && gesehen.size === schutz.length ? aus : null;
}

/** Hat ein Stück außer Platzhaltern etwas zu übersetzen (Buchstaben)? */
export function hatText(text: string): boolean {
  return /\p{L}/u.test(text.replace(PLATZHALTER, ''));
}

// ---- Zerlegen ----

const ZAUN = /^( {0,3})(`{3,}|~{3,})/;
const FORMELBLOCK = /^ {0,3}\$\$/;
const HTMLBLOCK = /^ {0,3}<(?:!--|\/?(?:address|article|aside|blockquote|details|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|iframe|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul|video|audio|picture|source|svg|style|script)\b)/i;
const TRENNLINIE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const UEBERSCHRIFT = /^(#{1,6}[ \t]+)(.*?)((?:[ \t]+#+)?[ \t]*)$/;
const LISTENPUNKT = /^([-*+]|\d{1,9}[.)])([ \t]+)(\[[ xX]\][ \t]+)?/;
const FUSSNOTE = /^\[\^[^\]\n]+\]:[ \t]*/;
const LINKDEFINITION = /^ {0,3}\[[^\]\n]+\]:[ \t]*\S/;
const ZITAT = /^(?: {0,3}>[ \t]?)+/;
const HINWEISKOPF = /^\[![A-Za-z-]+\][+-]?[ \t]*/;
const TRENNZEILE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const NUR_BILD = /^!\[/;

/** Beginnt hier ein eigener Block (dann ist die Zeile keine Folgezeile)? */
function beginntBlock(rest: string): boolean {
  return [LISTENPUNKT, FUSSNOTE, UEBERSCHRIFT, ZITAT, ZAUN, TRENNLINIE, HTMLBLOCK, FORMELBLOCK].some((re) => re.test(rest));
}

interface Zeile {
  inhalt: string;
  ende: string;
}

function zeilen(text: string): Zeile[] {
  const aus: Zeile[] = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[0] === '') break;
    aus.push({ inhalt: m[1], ende: m[2] });
  }
  return aus;
}

/** Zerlegt Markdown in Gerüst, Stücke und Blöcke. */
export function zerlegen(markdown: string): Zerlegung {
  const z: Zerlegung = { teile: [], stuecke: [], bloecke: [] };
  const liste = zeilen(markdown);
  /** Ein offenes Stück, an das die nächste Zeile mit gleichem Zeichen davor angehängt werden kann. */
  let offen: { stueck: number; folge: string; art: StueckArt; ende: string } | null = null;
  /** Zuletzt ein Listenpunkt (eingerückte Zeilen danach gehören zu ihm, sind kein Code). */
  let inListe = false;
  let leerDavor = true;

  const wort = (s: string) => {
    if (s) z.teile.push(s);
  };
  const block = (art: Block['art'], quelle: string): number => {
    z.bloecke.push({ art, quelle, stuecke: [] });
    return z.bloecke.length - 1;
  };
  const bleibt = (art: BleibtArt, von: number, bis: number) => {
    const text = liste.slice(von, bis).map((l) => l.inhalt + l.ende).join('');
    wort(text);
    block(art, text.replace(/\r?\n$/, ''));
    offen = null;
  };
  /** Legt ein Stück an (oder schreibt den Text wörtlich, wenn nichts zu übersetzen ist). */
  const stueck = (art: StueckArt, text: string, folge: string, nummer?: number): number | null => {
    const g = schuetzen(text);
    if (!hatText(g.text)) {
      wort(text);
      if (nummer === undefined) block(art, text);
      return null;
    }
    const b = nummer ?? block(art, text);
    z.stuecke.push({ art, text: g.text, schutz: g.schutz, folge, block: b });
    z.bloecke[b].stuecke.push(z.stuecke.length - 1);
    z.teile.push({ stueck: z.stuecke.length - 1 });
    return z.stuecke.length - 1;
  };
  /** Hängt eine Folgezeile an das offene Stück an (gleiches Zeichen davor). */
  const anhaengen = (inhalt: string, ende: string): boolean => {
    const o = offen;
    if (!o || !inhalt.startsWith(o.folge)) return false;
    const rest = inhalt.slice(o.folge.length);
    if (!rest.trim() || /^[ \t]/.test(rest) || beginntBlock(rest)) return false;
    // Das Zeilenende der vorigen Zeile steht als letztes im Gerüst; es wandert in das Stück, dieses kommt dahinter.
    if (z.teile[z.teile.length - 1] !== o.ende) return false;
    z.teile.pop();
    const s = z.stuecke[o.stueck];
    const g = schuetzen(rest);
    const versatz = s.schutz.length;
    s.text += o.ende + g.text.replace(PLATZHALTER, (_, n: string) => `⟦${Number(n) + versatz}⟧`);
    s.schutz.push(...g.schutz);
    z.bloecke[s.block].quelle += '\n' + inhalt;
    z.teile.push(ende);
    o.ende = ende;
    return true;
  };

  for (let i = 0; i < liste.length; i++) {
    const { inhalt, ende } = liste[i];

    // Vorspann (Eigenschaften): nur ganz am Anfang
    if (i === 0 && /^---[ \t]*$/.test(inhalt)) {
      let j = 1;
      while (j < liste.length && !/^(---|\.\.\.)[ \t]*$/.test(liste[j].inhalt)) j++;
      if (j < liste.length) {
        bleibt('eigenschaften', 0, j + 1);
        i = j;
        leerDavor = false;
        continue;
      }
    }

    if (!inhalt.trim()) {
      wort(inhalt + ende);
      offen = null;
      leerDavor = true;
      continue;
    }

    // Code mit Zaun
    const zaun = ZAUN.exec(inhalt);
    if (zaun) {
      const zeichen = zaun[2][0];
      const laenge = zaun[2].length;
      let j = i + 1;
      while (j < liste.length && !new RegExp(`^ {0,3}\\${zeichen}{${laenge},}[ \\t]*$`).test(liste[j].inhalt)) j++;
      const art = /^(?:math|latex|katex)\b/i.test(inhalt.slice(zaun[0].length).trim()) ? 'formel' : 'code';
      bleibt(art, i, Math.min(j + 1, liste.length));
      i = j;
      inListe = false;
      leerDavor = false;
      continue;
    }

    // Formelblock
    if (FORMELBLOCK.test(inhalt)) {
      let j = i;
      const einzeilig = /^ {0,3}\$\$.*\S.*\$\$[ \t]*$/.test(inhalt) && inhalt.trim().length > 4;
      if (!einzeilig) {
        j = i + 1;
        while (j < liste.length && !/\$\$[ \t]*$/.test(liste[j].inhalt)) j++;
      }
      bleibt('formel', i, Math.min(j + 1, liste.length));
      i = j;
      leerDavor = false;
      continue;
    }

    // HTML-Block: bis zur nächsten Leerzeile
    if (HTMLBLOCK.test(inhalt)) {
      let j = i;
      while (j + 1 < liste.length && liste[j + 1].inhalt.trim()) j++;
      bleibt('html', i, j + 1);
      i = j;
      leerDavor = false;
      continue;
    }

    // Eingerückter Code: nach einer Leerzeile, nicht in einer Liste
    if (leerDavor && !inListe && /^(?: {4}|\t)/.test(inhalt)) {
      let j = i;
      while (j + 1 < liste.length && (/^(?: {4}|\t)/.test(liste[j + 1].inhalt) || !liste[j + 1].inhalt.trim())) j++;
      while (j > i && !liste[j].inhalt.trim()) j--;
      bleibt('code', i, j + 1);
      i = j;
      leerDavor = false;
      continue;
    }

    if (LINKDEFINITION.test(inhalt) || TRENNLINIE.test(inhalt)) {
      wort(inhalt + ende);
      if (LINKDEFINITION.test(inhalt)) block('verweis', inhalt);
      offen = null;
      leerDavor = false;
      continue;
    }

    // Tabelle: Kopfzeile mit Trennzeile darunter
    if (inhalt.includes('|') && i + 1 < liste.length && TRENNZEILE.test(liste[i + 1].inhalt) && liste[i + 1].inhalt.includes('-')) {
      const nummer = block('tabelle', '');
      let j = i;
      const zeilenDerTabelle: string[] = [];
      while (j < liste.length && liste[j].inhalt.includes('|') && liste[j].inhalt.trim()) {
        const l = liste[j];
        zeilenDerTabelle.push(l.inhalt);
        if (j === i + 1) wort(l.inhalt + l.ende);
        else {
          tabellenZeile(l.inhalt, (s) => stueck('tabelle', s, '', nummer), wort);
          wort(l.ende);
        }
        j++;
      }
      z.bloecke[nummer].quelle = zeilenDerTabelle.join('\n');
      i = j - 1;
      offen = null;
      inListe = false;
      leerDavor = false;
      continue;
    }

    // Folgezeile eines offenen Absatzes, Listenpunkts oder Zitats
    if (anhaengen(inhalt, ende)) {
      leerDavor = false;
      continue;
    }

    // Zitatzeichen und Einrückung davor gehören zum Gerüst
    const zitat = ZITAT.exec(inhalt)?.[0] ?? '';
    const einzug = /^[ \t]*/.exec(inhalt.slice(zitat.length))![0];
    const davor = zitat + einzug;
    let rest = inhalt.slice(davor.length);
    const imZitat = zitat !== '';

    if (!rest.trim()) {
      wort(inhalt + ende);
      offen = null;
      leerDavor = true;
      continue;
    }

    const kopf = UEBERSCHRIFT.exec(rest);
    if (kopf && einzug.length <= 3) {
      wort(davor + kopf[1]);
      stueck('ueberschrift', kopf[2], '');
      wort(kopf[3] + ende);
      offen = null;
      inListe = false;
      leerDavor = false;
      continue;
    }

    if (TRENNLINIE.test(rest)) {
      wort(inhalt + ende);
      offen = null;
      leerDavor = false;
      continue;
    }

    const punkt = LISTENPUNKT.exec(rest) ?? FUSSNOTE.exec(rest);
    if (punkt) {
      const zeichen = punkt[0];
      wort(davor + zeichen);
      rest = rest.slice(zeichen.length);
      const folge = zitat + einzug + ' '.repeat(zeichen.length);
      const n = stueck(imZitat ? 'zitat' : 'liste', rest, folge);
      wort(ende);
      offen = n === null || !ende ? null : { stueck: n, folge, art: 'liste', ende };
      inListe = true;
      leerDavor = false;
      continue;
    }

    // Kopf eines Hinweises: "[!note] Titel"
    const hinweis = imZitat ? HINWEISKOPF.exec(rest) : null;
    if (hinweis) {
      wort(davor + hinweis[0]);
      if (rest.slice(hinweis[0].length).trim()) stueck('zitat', rest.slice(hinweis[0].length), '');
      wort(ende);
      offen = null;
      leerDavor = false;
      continue;
    }

    // Absatz (auch ein Bild allein in der Zeile: übersetzt wird seine Beschreibung)
    wort(davor);
    const art: StueckArt = imZitat ? 'zitat' : NUR_BILD.test(rest) ? 'bild' : 'absatz';
    const n = stueck(art, rest, davor);
    wort(ende);
    offen = n === null || !ende ? null : { stueck: n, folge: davor, art, ende };
    if (!einzug) inListe = inListe && imZitat;
    leerDavor = false;
  }
  return z;
}

/** Zellen einer Tabellenzeile: Trennstriche und Ränder bleiben, der Inhalt jeder Zelle ist ein Stück. */
function tabellenZeile(zeile: string, zelle: (text: string) => void, wort: (s: string) => void): void {
  // Trennstriche, nicht in Code und nicht maskiert
  const teile: string[] = [];
  let aktuell = '';
  let code = 0;
  for (let i = 0; i < zeile.length; i++) {
    const c = zeile[i];
    if (c === '\\' && i + 1 < zeile.length) {
      aktuell += c + zeile[++i];
      continue;
    }
    if (c === '`') code = code ? 0 : 1;
    if (c === '|' && !code) {
      teile.push(aktuell, '|');
      aktuell = '';
      continue;
    }
    aktuell += c;
  }
  teile.push(aktuell);
  for (const t of teile) {
    if (t === '|') {
      wort(t);
      continue;
    }
    const vorn = /^\s*/.exec(t)![0];
    const hinten = /\s*$/.exec(t.slice(vorn.length))![0];
    const kern = t.slice(vorn.length, t.length - hinten.length);
    wort(vorn);
    if (kern) zelle(kern);
    wort(hinten);
  }
}

/**
 * Setzt die Seite wieder zusammen; `uebersetzt[i]` ist die Übersetzung von Stück i mit Platzhaltern, null hält das
 * Original. Ein Stück, dessen Platzhalter nicht stimmen, bleibt ebenfalls im Original.
 */
export function zusammensetzen(z: Zerlegung, uebersetzt: readonly (string | null | undefined)[] = []): string {
  return z.teile
    .map((t) => {
      if (typeof t === 'string') return t;
      const s = z.stuecke[t.stueck];
      const original = einsetzen(s.text, s.schutz) ?? '';
      const neu = uebersetzt[t.stueck];
      const text = neu == null ? null : einsetzen(neu.trim(), s.schutz);
      return (text ?? original).replace(/\r?\n/g, (umbruch) => umbruch + s.folge);
    })
    .join('');
}

/** Ein einzelnes Stück übersetzt mit eingesetztem Geschütztem (für den Vergleich); null, wenn die Platzhalter nicht stimmen. */
export function stueckText(s: Stueck, uebersetzt?: string | null): string | null {
  return einsetzen((uebersetzt ?? s.text).trim(), s.schutz);
}
