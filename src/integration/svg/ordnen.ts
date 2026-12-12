/**
 * "Code ordnen" für SVG: jedes Element auf eine eigene Zeile, eingerückt nach Tiefe; lange Tags bekommen je Attribut
 * eine Zeile. Attributwerte, Kommentare und Text (etwa in <text> oder <style>) bleiben Zeichen für Zeichen, wie sie
 * waren; es ändert sich nur der Leerraum zwischen Elementen und zwischen Attributen, der für SVG nichts bedeutet.
 * Mit Fehlern in der Schreibweise ordnet es nicht (null), damit nichts verrutscht. Reine Logik ohne Editor.
 */
import { parser } from '@lezer/xml';
import type { SyntaxNode } from '@lezer/common';

export interface OrdnenOptionen {
  /** Längste Zeile, bis zu der ein Tag in einer Zeile bleibt. */
  breite: number;
  einzug: string;
}

export const ORDNEN_STANDARD: OrdnenOptionen = { breite: 80, einzug: '  ' };

/** Elemente, deren Inhalt Text ist: der Inhalt bleibt genau so stehen. */
const TEXT_ELEMENTE = new Set(['text', 'tspan', 'textPath', 'title', 'desc', 'style', 'script']);

function hatFehler(code: string): boolean {
  let fehler = false;
  parser.parse(code).iterate({
    enter: (k) => {
      if (k.type.isError || k.name === 'MissingCloseTag' || k.name === 'MismatchedCloseTag') fehler = true;
      return !fehler;
    },
  });
  return fehler;
}

class Ordner {
  private readonly zeilen: string[] = [];

  constructor(private readonly code: string, private readonly o: OrdnenOptionen) {}

  private text(k: SyntaxNode): string {
    return this.code.slice(k.from, k.to);
  }

  private zeile(tiefe: number, inhalt: string): void {
    this.zeilen.push(this.o.einzug.repeat(tiefe) + inhalt);
  }

  /** Attribut als `name="wert"`; der Wert bleibt, wie er war. */
  private attribut(a: SyntaxNode): string {
    const name = a.getChild('AttributeName');
    const wert = a.getChild('AttributeValue');
    return name && wert ? `${this.text(name)}=${this.text(wert)}` : this.text(a).trim();
  }

  /** Öffnendes Tag, in einer Zeile oder je Attribut eine Zeile. */
  private tag(tiefe: number, tag: SyntaxNode, ende: string): string[] {
    const name = this.text(tag.getChild('TagName')!);
    const attribute = tag.getChildren('Attribute').map((a) => this.attribut(a));
    const einzeilig = `<${[name, ...attribute].join(' ')}${ende}`;
    const einzug = this.o.einzug.repeat(tiefe);
    if (attribute.length <= 1 || (einzug + einzeilig).length <= this.o.breite || attribute.some((a) => a.includes('\n'))) return [einzeilig];
    return [`<${name}`, ...attribute.map((a) => this.o.einzug + a), ende.trim()];
  }

  private element(tiefe: number, e: SyntaxNode): void {
    const selbst = e.getChild('SelfClosingTag');
    if (selbst) {
      this.tag(tiefe, selbst, '/>').forEach((z) => this.zeile(tiefe, z));
      return;
    }
    const offen = e.getChild('OpenTag')!;
    const zu = e.getChild('CloseTag')!;
    const name = this.text(offen.getChild('TagName')!);
    const kopf = this.tag(tiefe, offen, '>');
    const kinder: SyntaxNode[] = [];
    for (let k = offen.nextSibling; k && k.from < zu.from; k = k.nextSibling) kinder.push(k);
    const mitText = TEXT_ELEMENTE.has(name) || kinder.some((k) => (k.name === 'Text' && /\S/.test(this.text(k))) || k.name === 'Cdata' || k.name === 'EntityReference' || k.name === 'CharacterReference');
    const schluss = this.text(zu);
    if (mitText || kinder.every((k) => k.name === 'Text')) {
      // Inhalt unverändert: Leerraum in Text zählt.
      const inhalt = this.code.slice(offen.to, zu.from);
      const zeilen = [...kopf.slice(0, -1), `${kopf[kopf.length - 1]}${mitText ? inhalt : ''}${schluss}`];
      zeilen.forEach((z) => this.zeile(tiefe, z));
      return;
    }
    kopf.forEach((z) => this.zeile(tiefe, z));
    for (const k of kinder) this.knoten(tiefe + 1, k);
    this.zeile(tiefe, schluss);
  }

  knoten(tiefe: number, k: SyntaxNode): void {
    if (k.name === 'Element') this.element(tiefe, k);
    else if (k.name === 'Text') {
      if (/\S/.test(this.text(k))) this.zeile(tiefe, this.text(k).trim());
    } else this.zeile(tiefe, this.text(k).trim());
  }

  ergebnis(): string {
    return this.zeilen.join('\n');
  }
}

/** Geordneter Quelltext oder null, wenn er Fehler hat. */
export function svgOrdnen(code: string, optionen: OrdnenOptionen = ORDNEN_STANDARD): string | null {
  if (!code.trim() || hatFehler(code)) return null;
  const baum = parser.parse(code);
  const ordner = new Ordner(code, optionen);
  for (let k = baum.topNode.firstChild; k; k = k.nextSibling) ordner.knoten(0, k);
  return ordner.ergebnis() + (code.endsWith('\n') ? '\n' : '');
}
