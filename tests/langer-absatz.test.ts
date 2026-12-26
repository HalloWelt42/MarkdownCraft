/**
 * Datei mit einem sehr langen Absatz: 2 MB in einer Zeile mit vielen Auszeichnungen brauchten Minuten zum
 * Öffnen, weil marked bei jedem Begrenzer den ganzen Rest der Zeile neu verdecken ließ und die Ansicht jedes Kind des
 * Absatzes vom Anfang an suchte. Geprüft wird, dass Zerlegen und Aufbau mit der Länge gleichmäßig wachsen, und dass das
 * einmal je Zeile verdeckte Ende dasselbe ist wie der Rest für sich verdeckt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Lexer } from 'marked';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern } from '../src/markdown';
import { suchtextVerdeckt } from '../src/markdown/marked';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

const STUECK = 'Wort **fett** und *kursiv* mit `code` und [Link](https://x.test) sowie ~~weg~~ noch $a+b$ dazu. ';
const absatz = (kb: number) => STUECK.repeat(Math.ceil((kb * 1024) / STUECK.length));

/** Kleinste von drei Messungen in Millisekunden. */
function dauer(arbeit: () => void): number {
  let beste = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = performance.now();
    arbeit();
    beste = Math.min(beste, performance.now() - a);
  }
  return beste;
}

describe('Langer Absatz', () => {
  it('Zerlegen wächst gleichmäßig mit der Länge', () => {
    const kern = erstelleMarkedKern();
    const klein = absatz(64);
    const gross = absatz(512);
    kern.bloecke(klein);
    // Achtfache Länge: gleichmäßig etwa achtfache Zeit, quadratisch das Vierundsechzigfache.
    expect(dauer(() => kern.bloecke(gross)) / Math.max(dauer(() => kern.bloecke(klein)), 1)).toBeLessThan(24);
  });

  it('Aufbau der Ansicht wächst gleichmäßig mit der Länge', () => {
    const aufbauen = (text: string) => offen.push(erstelleEditor(document.createElement('div'), text, kontext));
    const klein = absatz(32);
    const gross = absatz(256);
    aufbauen(klein);
    expect(dauer(() => aufbauen(gross)) / Math.max(dauer(() => aufbauen(klein)), 1)).toBeLessThan(24);
  }, 120000);

  it('liest den langen Absatz vollständig: ein Absatz mit allen Auszeichnungen', () => {
    const tokens = erstelleMarkedKern().bloecke(absatz(64));
    expect(tokens.filter((t) => t.type === 'paragraph')).toHaveLength(1);
    const arten = new Set<string>();
    const sammeln = (liste: { type: string; tokens?: unknown[] }[] = []) =>
      liste.forEach((t) => (arten.add(t.type), sammeln(t.tokens as { type: string; tokens?: unknown[] }[])));
    sammeln((tokens[0] as { tokens?: { type: string }[] }).tokens);
    expect([...arten]).toEqual(expect.arrayContaining(['strong', 'em', 'codespan', 'link', 'del']));
  });
});

describe('Suchtext der Begrenzer: einmal je Zeile wie für jeden Rest', () => {
  const regeln = Lexer.rules.inline.gfm;
  const TEILE = ['*', '_', '~~', '`', '``', '\\*', '\\`', '[a](b)', '[x]', '<i>', ' ', 'w', '$', '\\'];
  /** Gleichmäßig verteilte, aber feste Folge, damit ein Fehlschlag wiederholbar ist. */
  function zeile(saat: number, laenge: number): string {
    let x = saat;
    let text = '';
    for (let i = 0; i < laenge; i++) {
      x = (x * 1103515245 + 12345) % 2147483648;
      text += TEILE[x % TEILE.length];
    }
    return text;
  }

  it('für jeden Begrenzer, der im ganzen Text frei steht', () => {
    let geprueft = 0;
    for (let saat = 1; saat <= 400; saat++) {
      const text = zeile(saat, 30);
      const verweise = saat % 3 === 0 ? ['x'] : [];
      const ganz = suchtextVerdeckt(regeln, verweise, text);
      expect(ganz).toHaveLength(text.length);
      for (let ab = 0; ab < text.length; ab++) {
        if (!'*_~'.includes(text[ab]) || ganz[ab] !== text[ab]) continue;
        expect(ganz.slice(ab), `${JSON.stringify(text)} ab ${ab}`).toBe(suchtextVerdeckt(regeln, verweise, text.slice(ab)));
        geprueft++;
      }
    }
    expect(geprueft).toBeGreaterThan(1000);
  });
});
