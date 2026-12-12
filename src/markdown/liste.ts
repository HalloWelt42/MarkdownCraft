/**
 * Listen lesen wie marked, aber ein Tabulator im Text eines Listenpunkts bleibt ein Tabulator.
 *
 * marked 17 löst beim Einlesen eines Listenpunkts jeden Tabulator seiner Zeilen zu Leerzeichen auf, auch mitten im
 * Text: Aus `- a\tb` wurde der Text `a b`, aus `x\ty` in einem Codeblock im Punkt `x    y`. CommonMark zählt einen
 * Tabulator nur dort als Leerzeichen (Tabstopp 4), wo er den Aufbau bestimmt, also im Einzug am Zeilenanfang; im Text
 * bleibt er (Spezifikation, Abschnitt "Tabs"). Absätze, Zitate und Tabellenzellen las marked schon so. marked selbst
 * hält es ab 18.0.14 ebenso ("preserve internal tabs in list item content"); MarkdownCraft nutzt marked 17 (verlangt von
 * Tiptap). Mit marked 18 entfällt diese Datei.
 *
 * Der Rumpf folgt `Tokenizer.list` aus marked 17.0.6 (src/Tokenizer.ts; MIT-Lizenz, Copyright (c) 2018+, MarkedJS
 * (https://github.com/markedjs/), Copyright (c) 2011-2018, Christopher Jeffrey (https://github.com/chjj/)) mit
 * dessen Namen, damit er sich Zeile für Zeile mit dem Original vergleichen lässt. Anders ist nur, was mit `MARKDOWNCRAFT`
 * markiert ist:
 * - Der Text des Punkts entsteht aus Zeilen, in denen nur der Einzug aufgelöst ist. Alle Entscheidungen über den Aufbau
 *   (Einrückung des Inhalts, Ende des Punkts, Codeblock) fallen wie bisher an ganz aufgelösten Zeilen; der Einzug ist in
 *   beiden Fassungen derselbe, darum schneidet `indent` an derselben Stelle.
 * - Zwischen dem Kästchen einer Aufgabe und ihrem Text darf ein Tabulator stehen (GFM: Leerraum). Bisher stand dort nach
 *   dem Auflösen immer ein Leerzeichen.
 * - Den Modus `pedantic` (MarkdownCraft nutzt ihn nicht) liest weiter marked selbst.
 */
import type { Tokenizer, Tokens } from 'marked';

/**
 * Fassung von marked, deren `Tokenizer.list` diese Datei folgt. Ein Test vergleicht sie mit der installierten Fassung:
 * Nach jeder Aktualisierung von marked ist der Rumpf mit dem neuen Original abzugleichen (ab 18.0.14 entfällt die Datei).
 */
export const MARKED_FASSUNG = '17.0.6';

/** Einzug am Zeilenanfang; nur dort zählt ein Tabulator als Leerzeichen. */
const EINZUG = /^[ \t]+/;
/** Aufgabe: Kästchen am Anfang des Punkts, Leerraum, Text (GFM). */
const AUFGABE = /^\[[ xX]\][ \t]+\S/;
/** Kästchen einer Aufgabe samt Leerraum dahinter, wird aus dem Text entfernt. */
const KAESTCHEN_VORN = /^\[[ xX]\][ \t]+/;

/** Löst Tabulatoren zu Leerzeichen bis zur nächsten Spalte auf, die ein Vielfaches von 4 ist (wie `expandTabs`). */
export function tabsAufloesen(text: string, spalte = 0): string {
  let ergebnis = '';
  for (const zeichen of text) {
    const breite = zeichen === '\t' ? 4 - (spalte % 4) : 1;
    ergebnis += zeichen === '\t' ? ' '.repeat(breite) : zeichen;
    spalte += breite;
  }
  return ergebnis;
}

/** Zeile, deren Einzug `aufloesen` in Leerzeichen umsetzt; Tabulatoren im Text dahinter bleiben. */
export function einzugAufloesen(zeile: string, aufloesen: (einzug: string) => string): string {
  return zeile.replace(EINZUG, aufloesen);
}

/** Tokenizer `list` für `marked.use({ tokenizer })`; `false` lässt marked selbst lesen. */
export function listeMitTabulatoren(this: Tokenizer, src: string): Tokens.List | undefined | false {
  if (this.options.pedantic) return false;
  let cap = this.rules.block.list.exec(src);
  if (cap) {
    let bull = cap[1].trim();
    const isordered = bull.length > 1;

    const list: Tokens.List = {
      type: 'list',
      raw: '',
      ordered: isordered,
      start: isordered ? +bull.slice(0, -1) : '',
      loose: false,
      items: [],
    };

    bull = isordered ? `\\d{1,9}\\${bull.slice(-1)}` : `\\${bull}`;

    // Nächster Punkt
    const itemRegex = this.rules.other.listItemRegex(bull);
    let endsWithBlankLine = false;
    // Kann die aktuelle Marke einen neuen Punkt beginnen?
    while (src) {
      let endEarly = false;
      let raw = '';
      let itemContents = '';
      if (!(cap = itemRegex.exec(src))) {
        break;
      }

      if (this.rules.block.hr.test(src)) { // Liste endet, wenn die Marke eine Trennlinie war
        break;
      }

      raw = cap[0];
      src = src.substring(raw.length);

      const bulletIndent = cap[1].length;
      const firstLine = cap[2].split('\n', 1)[0];
      let line = tabsAufloesen(firstLine, bulletIndent);
      // MARKDOWNCRAFT: Text der ersten Zeile mit aufgelöstem Einzug, Tabulatoren im Text bleiben.
      const lineText = einzugAufloesen(firstLine, (einzug) => tabsAufloesen(einzug, bulletIndent));
      let nextLine = src.split('\n', 1)[0];
      let blankLine = !line.trim();

      let indent = 0;
      if (blankLine) {
        indent = bulletIndent + 1;
      } else {
        indent = line.search(this.rules.other.nonSpaceChar); // erstes Zeichen außer Leerzeichen
        indent = indent > 4 ? 1 : indent; // eingerückter Code (mehr als 4 Leerzeichen) zählt nur 1 Einzug
        itemContents = lineText.slice(indent); // MARKDOWNCRAFT: `lineText` statt `line`
        indent += bulletIndent;
      }

      if (blankLine && this.rules.other.blankLine.test(nextLine)) { // ein Punkt beginnt mit höchstens einer Leerzeile
        raw += nextLine + '\n';
        src = src.substring(nextLine.length + 1);
        endEarly = true;
      }

      if (!endEarly) {
        const nextBulletRegex = this.rules.other.nextBulletRegex(indent);
        const hrRegex = this.rules.other.hrRegex(indent);
        const fencesBeginRegex = this.rules.other.fencesBeginRegex(indent);
        const headingBeginRegex = this.rules.other.headingBeginRegex(indent);
        const htmlBeginRegex = this.rules.other.htmlBeginRegex(indent);
        const blockquoteBeginRegex = this.rules.other.blockquoteBeginRegex(indent);

        // Gehören die folgenden Zeilen zum Punkt?
        while (src) {
          const rawLine = src.split('\n', 1)[0];
          nextLine = rawLine;
          const nextLineWithoutTabs = nextLine.replace(this.rules.other.tabCharGlobal, '    ');
          // MARKDOWNCRAFT: Text der Zeile mit aufgelöstem Einzug, Tabulatoren im Text bleiben.
          const nextLineText = einzugAufloesen(nextLine, (einzug) => einzug.replace(this.rules.other.tabCharGlobal, '    '));

          if (fencesBeginRegex.test(nextLine)) break; // Code-Zaun
          if (headingBeginRegex.test(nextLine)) break; // neue Überschrift
          if (htmlBeginRegex.test(nextLine)) break; // HTML-Block
          if (blockquoteBeginRegex.test(nextLine)) break; // Zitat
          if (nextBulletRegex.test(nextLine)) break; // neue Marke
          if (hrRegex.test(nextLine)) break; // Trennlinie

          if (nextLineWithoutTabs.search(this.rules.other.nonSpaceChar) >= indent || !nextLine.trim()) { // Einzug abziehen
            itemContents += '\n' + nextLineText.slice(indent); // MARKDOWNCRAFT: `nextLineText` statt `nextLineWithoutTabs`
          } else {
            // zu wenig Einzug
            if (blankLine) {
              break;
            }

            // faule Fortsetzung des Absatzes, außer die Zeile davor war ein anderer Block
            if (line.replace(this.rules.other.tabCharGlobal, '    ').search(this.rules.other.nonSpaceChar) >= 4) { // eingerückter Code
              break;
            }
            if (fencesBeginRegex.test(line)) {
              break;
            }
            if (headingBeginRegex.test(line)) {
              break;
            }
            if (hrRegex.test(line)) {
              break;
            }

            itemContents += '\n' + nextLine;
          }

          blankLine = !nextLine.trim();

          raw += rawLine + '\n';
          src = src.substring(rawLine.length + 1);
          line = nextLineWithoutTabs.slice(indent);
        }
      }

      if (!list.loose) {
        // Endete der Punkt davor mit einer Leerzeile, ist die Liste locker
        if (endsWithBlankLine) {
          list.loose = true;
        } else if (this.rules.other.doubleBlankLine.test(raw)) {
          endsWithBlankLine = true;
        }
      }

      list.items.push({
        type: 'list_item',
        raw,
        task: !!this.options.gfm && AUFGABE.test(itemContents), // MARKDOWNCRAFT: `AUFGABE` statt `listIsTask`
        loose: false,
        text: itemContents,
        tokens: [],
      });

      list.raw += raw;
    }

    // Zeilenenden am Ende des letzten Punkts gehören nicht zur Liste
    const lastItem = list.items.at(-1);
    if (lastItem) {
      lastItem.raw = lastItem.raw.trimEnd();
      lastItem.text = lastItem.text.trimEnd();
    } else {
      // keine Liste, es gab keinen Punkt
      return;
    }
    list.raw = list.raw.trimEnd();

    // Blöcke der Punkte erst hier, weil der letzte Punkt vorher gekürzt werden musste
    for (const item of list.items) {
      this.lexer.state.top = false;
      item.tokens = this.lexer.blockTokens(item.text, []);
      if (item.task) {
        // Kästchen aus den Blöcken des Punkts entfernen (MARKDOWNCRAFT: `KAESTCHEN_VORN` statt `listReplaceTask`)
        item.text = item.text.replace(KAESTCHEN_VORN, '');
        const erster = item.tokens[0];
        if (erster?.type === 'text' || erster?.type === 'paragraph') {
          erster.raw = erster.raw.replace(KAESTCHEN_VORN, '');
          erster.text = erster.text.replace(KAESTCHEN_VORN, '');
          for (let i = this.lexer.inlineQueue.length - 1; i >= 0; i--) {
            if (AUFGABE.test(this.lexer.inlineQueue[i].src)) {
              this.lexer.inlineQueue[i].src = this.lexer.inlineQueue[i].src.replace(KAESTCHEN_VORN, '');
              break;
            }
          }
        }

        const taskRaw = this.rules.other.listTaskCheckbox.exec(item.raw);
        if (taskRaw) {
          const checkboxToken: Tokens.Checkbox = {
            type: 'checkbox',
            raw: taskRaw[0] + ' ',
            checked: taskRaw[0] !== '[ ]',
          };
          item.checked = checkboxToken.checked;
          if (list.loose) {
            if (erster && (erster.type === 'paragraph' || erster.type === 'text') && 'tokens' in erster && erster.tokens) {
              erster.raw = checkboxToken.raw + erster.raw;
              erster.text = checkboxToken.raw + erster.text;
              erster.tokens.unshift(checkboxToken);
            } else {
              item.tokens.unshift({
                type: 'paragraph',
                raw: checkboxToken.raw,
                text: checkboxToken.raw,
                tokens: [checkboxToken],
              });
            }
          } else {
            item.tokens.unshift(checkboxToken);
          }
        }
      }

      if (!list.loose) {
        // Ist die Liste locker?
        const spacers = item.tokens.filter((t) => t.type === 'space');
        const hasMultipleLineBreaks = spacers.length > 0 && spacers.some((t) => this.rules.other.anyLine.test(t.raw));

        list.loose = hasMultipleLineBreaks;
      }
    }

    // Ist die Liste locker, sind es alle Punkte
    if (list.loose) {
      for (const item of list.items) {
        item.loose = true;
        for (const token of item.tokens) {
          if (token.type === 'text') {
            token.type = 'paragraph';
          }
        }
      }
    }

    return list;
  }
}
