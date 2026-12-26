/**
 * Brücke Datei <-> Dokument.
 *
 * Laden: BOM und Zeilenenden merken, Vorspann abtrennen, den Rumpf in Blöcke der obersten Ebene zerlegen
 * und jeden Block einzeln in Knoten übersetzen. Zu jedem Block bleibt sein Originaltext samt Abstand
 * zum nächsten Block erhalten.
 *
 * Schreiben: Knoten, die unverändert aus einem Block stammen (gleiche Knoten, ProseMirror teilt
 * unveränderte Teilbäume), bekommen ihren Originaltext zurück; nur neue oder geänderte Knoten werden neu
 * erzeugt. Ein unverändertes Dokument ergibt so Byte für Byte die gelesene Datei.
 *
 * Den Vorspann hält das Dokument wörtlich im Attribut `VORSPANN_ATTRIBUT` seines Wurzelknotens: Geschrieben
 * wird der Vorspann des Dokuments, so ist eine Änderung daran ein Schritt im Verlauf wie jede andere.
 */
import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';
import type { Node as PMKnoten, Schema } from '@tiptap/pm/model';
import type { MarkedKern, Verweise } from './marked';
import { blockFuge, bloeckeVerbinden } from './blockfolge';
import { codeRandErhalten } from './codespanne';
import { LISTEN_TRENNER_TOKEN } from './dialekt';
import { inlineAuszeichnungErhalten } from './inlinemarken';
import { dialektMaskierungEinsetzen, type EigeneKodierung } from './maskierung';
import { auszeichnungenSchachteln } from './schachtelung';
import { formelUmfeldEinsetzen, type KnotenAlsText } from './umfeld';
import { htmlMitSchemaLesen } from './htmlschema';
import { mitBom, mitZeilenende, zerlegeText, type Zeilenende } from './textform';
import { VORSPANN_ATTRIBUT, vorspannLaenge } from './vorspann';

export interface BrueckenTeile {
  manager: MarkdownManager;
  kern: MarkedKern;
  schema: Schema;
  /**
   * Name des Knotens für wörtlich erhaltenen Quelltext; Attribut `quelle`. Der Wurzelknoten des Schemas braucht das
   * Attribut `VORSPANN_ATTRIBUT` (Text, Standard leer).
   */
  rohblock: string;
  /**
   * Knoten, deren Inhalt aus dem Umfeld kommt (etwa die Unterseiten-Liste aus dem Ordner), je mit der Prüfung,
   * ob ihr Originaltext (Zeilenenden LF) inhaltlich noch stimmt. Ist das Dokument anderswo geändert, wird ihr
   * Block neu geschrieben, außer die Prüfung bestätigt ihn; ein unverändertes Dokument bleibt byte-genau.
   */
  erneuern?: Readonly<Record<string, ErneuernPruefung>>;
  /** Eigene Kodierung bestimmter Textknoten (siehe `dialektMaskierungEinsetzen`). */
  textKodierung?: EigeneKodierung;
  /** Knoten im Text, die als Text geschrieben und wieder gelesen werden (etwa ein Emoji als sein Zeichen). */
  knotenAlsText?: KnotenAlsText;
}

/** Stimmt der Originaltext eines `erneuern`-Knotens noch? Dann bleibt er wörtlich stehen. */
export type ErneuernPruefung = (original: string) => boolean;

/** Ein Block der Datei mit seinen Knoten. Texte stehen so da, wie sie in der Datei stehen. */
interface QuellBlock {
  text: string;
  knoten: PMKnoten[];
  /** Leerraum bis zum nächsten Block (beim letzten Block leer, der Rest steht in `ende`). */
  abstand: string;
}

interface Herkunft {
  bom: boolean;
  zeilenende: Zeilenende;
  vorspann: string;
  /** Leerraum vor dem ersten Block. */
  anfang: string;
  bloecke: QuellBlock[];
  /** Leerraum nach dem letzten Block, samt abschließendem Zeilenumbruch. */
  ende: string;
}

interface Zuordnung {
  block: number;
  teil: number;
}

/** Ein Stück der zu schreibenden Datei: ein Block (unverändert oder neu) und seine Knoten. */
interface Stueck {
  text: string;
  knoten: PMKnoten[];
  /** Index des unveränderten Quellblocks, sonst undefined. */
  block?: number;
}

export interface Schreibplan {
  readonly text: string;
  readonly herkunft: Herkunft;
}

/** Abschnitt des einheitlichen Rumpfs: ein Token der obersten Ebene oder eine Lücke ohne Token. */
interface Abschnitt {
  start: number;
  ende: number;
  /** Tokenart von marked; undefined für Text, den kein Token abdeckt. */
  art?: string;
}

const LEERE_HERKUNFT: Herkunft = { bom: false, zeilenende: '\n', vorspann: '', anfang: '', bloecke: [], ende: '' };

export class MarkdownBruecke {
  private herkunft: Herkunft = LEERE_HERKUNFT;
  private zuordnung = new Map<PMKnoten, Zuordnung>();

  constructor(private readonly teile: BrueckenTeile) {
    if (!(VORSPANN_ATTRIBUT in (teile.schema.topNodeType.spec.attrs ?? {}))) {
      throw new Error(`Das Schema hält den Vorspann nicht (Attribut "${VORSPANN_ATTRIBUT}" am Wurzelknoten fehlt)`);
    }
    dialektMaskierungEinsetzen(teile.manager, teile.textKodierung);
    auszeichnungenSchachteln(teile.manager, teile.knotenAlsText);
    codeRandErhalten(teile.manager);
    inlineAuszeichnungErhalten(teile.manager, teile.schema, teile.textKodierung);
    formelUmfeldEinsetzen(teile.manager, teile.knotenAlsText);
    htmlMitSchemaLesen(teile.manager, teile.schema);
  }

  /** Liest den Dateitext und liefert das Dokument; merkt sich die Herkunft jedes Blocks. */
  laden(text: string): PMKnoten {
    const { doc, herkunft } = this.einlesen(text);
    this.herkunftSetzen(herkunft);
    return doc;
  }

  /**
   * Liest Markdown wie `laden`, ohne den Originaltext der Datei zu ersetzen: für Text, der in ein Dokument eingesetzt
   * wird (Übersetzung). Unveränderte Blöcke der Datei bleiben so beim Speichern wörtlich.
   */
  lesen(text: string): PMKnoten {
    return this.einlesen(text).doc;
  }

  private einlesen(text: string): { doc: PMKnoten; herkunft: Herkunft } {
    const zerlegt = zerlegeText(text);
    const laenge = vorspannLaenge(zerlegt.einheitlich);
    const rumpf = zerlegt.einheitlich.slice(laenge);
    const original = (von: number, bis: number) =>
      zerlegt.original.slice(zerlegt.originalStelle(laenge + von), zerlegt.originalStelle(laenge + bis));
    const tokens = this.teile.kern.bloecke(rumpf);
    const abschnitte = abschnitteBilden(rumpf, tokens);

    const bloecke: QuellBlock[] = abschnitte.map((abschnitt, i) => ({
      text: original(abschnitt.start, abschnitt.ende),
      knoten: this.abschnittLesen(rumpf.slice(abschnitt.start, abschnitt.ende), abschnitt.art, tokens.links),
      abstand: i + 1 < abschnitte.length ? original(abschnitt.ende, abschnitte[i + 1].start) : '',
    }));
    const herkunft: Herkunft = {
      bom: zerlegt.bom,
      zeilenende: zerlegt.zeilenende,
      vorspann: zerlegt.original.slice(0, zerlegt.originalStelle(laenge)),
      anfang: abschnitte.length ? original(0, abschnitte[0].start) : '',
      bloecke,
      ende: abschnitte.length ? original(abschnitte[abschnitte.length - 1].ende, rumpf.length) : original(0, rumpf.length),
    };
    const inhalt = bloecke.flatMap((block) => block.knoten);
    // Ein leeres Dokument bekommt den Absatz, den das Schema verlangt.
    const typ = this.teile.schema.topNodeType;
    const attribute = { [VORSPANN_ATTRIBUT]: herkunft.vorspann };
    return { doc: typ.createAndFill(attribute, inhalt) ?? typ.create(attribute, inhalt), herkunft };
  }

  /** Datei für das Dokument; unveränderte Blöcke stehen wörtlich darin. */
  schreiben(doc: PMKnoten): string {
    return this.planen(doc).text;
  }

  /** Wie `schreiben`, liefert zusätzlich die Herkunft, die nach dem Speichern gilt. */
  planen(doc: PMKnoten): Schreibplan {
    const h = this.herkunft;
    const stuecke = this.lebendeErneuern(this.stueckeBilden(doc));
    const vorhanden = new Set(stuecke.map((s) => s.block).filter((b): b is number => b !== undefined));
    const bloecke: QuellBlock[] = stuecke.map((stueck, i) => ({
      text: stueck.text,
      knoten: stueck.knoten,
      abstand: i + 1 < stuecke.length ? this.abstandZwischen(stueck, stuecke[i + 1], vorhanden) : '',
    }));
    const vorspann = doc.attrs[VORSPANN_ATTRIBUT] as string;
    const herkunft: Herkunft = { ...h, vorspann, bloecke, ende: endeFuer(h, bloecke.length > 0) };
    return { text: herkunftAlsText(herkunft), herkunft };
  }

  /** Nach dem Speichern: der geschriebene Stand gilt als neuer Originaltext. */
  uebernehmen(plan: Schreibplan): void {
    this.herkunftSetzen(plan.herkunft);
  }

  /** Markdown ohne Rückgriff auf Originaltexte (für Prüfungen der Schreibweisen). */
  frischSchreiben(doc: PMKnoten): string {
    const teile: { typ: string; text: string }[] = [];
    doc.forEach((knoten) => teile.push({ typ: knoten.type.name, text: this.knotenSchreiben(knoten) }));
    const text = bloeckeVerbinden(teile);
    return text ? `${text}\n` : '';
  }

  /** Markdown eines einzelnen Knotens der obersten Ebene, ohne abschließende Leerzeilen. */
  knotenSchreiben(knoten: PMKnoten): string {
    const json = knoten.toJSON() as JSONContent;
    return this.teile.manager.renderNodes(json, { type: 'doc', content: [json] }, '', 0, 0).replace(/\n+$/, '');
  }

  /**
   * Markdown eines Knotens der obersten Ebene: der Originaltext, wenn der Knoten allein und unverändert aus einem
   * Block stammt, sonst neu geschrieben (Zeilenenden wie in der Datei).
   */
  blockText(knoten: PMKnoten): string {
    const zuordnung = this.zuordnung.get(knoten);
    const block = zuordnung ? this.herkunft.bloecke[zuordnung.block] : undefined;
    if (block && block.knoten.length === 1 && block.knoten[0] === knoten) return block.text;
    return mitZeilenende(this.knotenSchreiben(knoten), this.herkunft.zeilenende);
  }

  private herkunftSetzen(herkunft: Herkunft): void {
    this.herkunft = herkunft;
    this.zuordnung = new Map();
    herkunft.bloecke.forEach((block, i) => block.knoten.forEach((knoten, teil) => this.zuordnung.set(knoten, { block: i, teil })));
  }

  private abschnittLesen(quelle: string, art: string | undefined, verweise: Verweise): PMKnoten[] {
    // Lücken und Linkdefinitionen (auch Fußnoten `[^1]: ...`) bleiben wörtlich.
    if (art === undefined || art === 'def') return [this.rohblock(quelle)];
    const json = this.teile.kern.mitVerweisen(verweise, () => this.teile.manager.parse(quelle));
    const inhalt = json.content ?? [];
    if (!inhalt.length) return [this.rohblock(quelle)];
    // HTML, das nur als Absätze ankäme, verlöre seine Auszeichnung.
    if (art === 'html' && inhalt.every((k) => k.type === 'paragraph')) return [this.rohblock(quelle)];
    try {
      return inhalt.map((k) => {
        const knoten = this.teile.schema.nodeFromJSON(k);
        knoten.check();
        return knoten;
      });
    } catch {
      return [this.rohblock(quelle)];
    }
  }

  private rohblock(quelle: string): PMKnoten {
    return this.teile.schema.nodes[this.teile.rohblock].create({ quelle });
  }

  private stueckeBilden(doc: PMKnoten): Stueck[] {
    const kinder: PMKnoten[] = [];
    doc.forEach((k) => kinder.push(k));
    const stuecke: Stueck[] = [];
    let naechsterBlock = 0;
    for (let i = 0; i < kinder.length; ) {
      const block = this.unveraendertAb(kinder, i, naechsterBlock);
      if (block !== undefined) {
        const quelle = this.herkunft.bloecke[block];
        stuecke.push({ text: quelle.text, knoten: kinder.slice(i, i + quelle.knoten.length), block });
        i += quelle.knoten.length;
        naechsterBlock = block + 1;
        continue;
      }
      const text = this.knotenSchreiben(kinder[i]);
      if (text.trim()) stuecke.push({ text: mitZeilenende(text, this.herkunft.zeilenende), knoten: [kinder[i]] });
      i++;
    }
    return stuecke;
  }

  /**
   * Ist das Dokument geändert (neuer, geänderter oder fehlender Block), werden unveränderte Blöcke aus
   * `erneuern`-Knoten neu geschrieben, sofern ihre Prüfung den Originaltext nicht bestätigt. Sie behalten ihren
   * Quellblock, damit die Abstände bleiben.
   */
  private lebendeErneuern(stuecke: Stueck[]): Stueck[] {
    const pruefungen = new Map(Object.entries(this.teile.erneuern ?? {}));
    if (!pruefungen.size) return stuecke;
    const unveraendert = stuecke.filter((s) => s.block !== undefined).length;
    if (unveraendert === stuecke.length && unveraendert === this.herkunft.bloecke.length) return stuecke;
    return stuecke.map((stueck) => {
      if (stueck.block === undefined || !stueck.knoten.every((k) => pruefungen.has(k.type.name))) return stueck;
      const original = stueck.text.replace(/\r\n?/g, '\n');
      if (stueck.knoten.length === 1 && pruefungen.get(stueck.knoten[0].type.name)?.(original)) return stueck;
      const text = bloeckeVerbinden(stueck.knoten.map((k) => ({ typ: k.type.name, text: this.knotenSchreiben(k) })));
      return { ...stueck, text: mitZeilenende(text, this.herkunft.zeilenende) };
    });
  }

  /** Index des Quellblocks, dessen Knoten ab `i` vollständig und unverändert folgen. */
  private unveraendertAb(kinder: PMKnoten[], i: number, erwartet: number): number | undefined {
    const zuordnung = this.zuordnung.get(kinder[i]);
    const block = zuordnung ? (zuordnung.teil === 0 ? zuordnung.block : undefined) : this.gleichMitBlock(kinder[i], erwartet);
    if (block === undefined) return undefined;
    const quelle = this.herkunft.bloecke[block].knoten;
    for (let teil = 0; teil < quelle.length; teil++) {
      const kind = kinder[i + teil];
      if (!kind || (kind !== quelle[teil] && !kind.eq(quelle[teil]))) return undefined;
    }
    return block;
  }

  /** Ersatz, falls ein Knoten neu erzeugt, aber inhaltlich gleich ist: Vergleich mit dem erwarteten Block. */
  private gleichMitBlock(knoten: PMKnoten, erwartet: number): number | undefined {
    const quelle = this.herkunft.bloecke[erwartet];
    return quelle && quelle.knoten[0]?.eq(knoten) ? erwartet : undefined;
  }

  /**
   * Abstand zwischen zwei Stücken: zwischen ursprünglich benachbarten Blöcken der Originalabstand; an der Stelle eines
   * geänderten Blocks der Abstand, den er hatte, sofern er dieselbe Fuge ist (blockfolge.ts: Leerzeile, Listentrenner
   * oder direkt); sonst die Fuge.
   */
  private abstandZwischen(vorher: Stueck, nachher: Stueck, vorhanden: Set<number>): string {
    const bloecke = this.herkunft.bloecke;
    if (vorher.block !== undefined && nachher.block === vorher.block + 1) return bloecke[vorher.block].abstand;
    const fuge = blockFuge(vorher.knoten[vorher.knoten.length - 1]?.type.name, nachher.knoten[0]?.type.name);
    let ersetzt: string | undefined;
    if (vorher.block !== undefined && nachher.block === undefined && !vorhanden.has(vorher.block + 1)) {
      ersetzt = bloecke[vorher.block + 1] ? bloecke[vorher.block].abstand : undefined;
    } else if (vorher.block === undefined && nachher.block !== undefined && nachher.block > 0 && !vorhanden.has(nachher.block - 1)) {
      ersetzt = bloecke[nachher.block - 1].abstand;
    }
    return ersetzt !== undefined && fugenArt(ersetzt) === fugenArt(fuge) ? ersetzt : mitZeilenende(fuge, this.herkunft.zeilenende);
  }
}

/** Art einer Fuge zwischen zwei Blöcken: mit Listentrenner, mit Leerzeile oder direkt in der nächsten Zeile. */
function fugenArt(abstand: string): 'trenner' | 'leerzeile' | 'direkt' {
  if (abstand.includes('<!--')) return 'trenner';
  return /\n[ \t]*\r?\n/.test(abstand) ? 'leerzeile' : 'direkt';
}

/** Eine bisher leere Datei bekommt mit dem ersten Inhalt einen abschließenden Zeilenumbruch. */
function endeFuer(h: Herkunft, mitInhalt: boolean): string {
  if (h.bloecke.length || !mitInhalt || h.ende.includes('\n')) return h.ende;
  return h.zeilenende;
}

function herkunftAlsText(h: Herkunft): string {
  let text = h.vorspann + h.anfang;
  h.bloecke.forEach((block) => (text += block.text + block.abstand));
  return mitBom(text + h.ende, h.bom);
}

/**
 * Text eines Tokens ohne Leerzeilen am Rand; sie gehören zum Abstand. Abschließende Zeilenumbrüche lässt marked am
 * Token, vorangehende Leerzeilen nimmt etwa der Tokenizer der Aufgabenliste mit, wenn das Token davor sie nicht
 * verbraucht hat (die nummerierte Liste von Tiptap endet vor ihnen). Am Block blieben sie stehen, während die
 * Fuge davor bei einer Änderung neu entsteht; die Leerzeilen wüchsen mit jeder Änderung.
 */
function ohneRandLeerzeilen(raw: string): string {
  return raw.replace(/^(?:[ \t]*\n)+/, '').replace(/\n+$/, '');
}

/**
 * Zerlegt den Rumpf entlang der Tokens der obersten Ebene. Leerzeilen am Rand eines Tokens gehören zum Abstand, ebenso
 * ein Listentrenner zwischen zwei Listen. Text, den kein Token abdeckt (marked lässt doppelte Linkdefinitionen aus),
 * wird eine Lücke.
 */
function abschnitteBilden(rumpf: string, tokens: { type: string; raw: string }[]): Abschnitt[] {
  const abschnitte: Abschnitt[] = [];
  let stelle = 0;
  const lueckeAnfuegen = (bis: number) => {
    const stueck = rumpf.slice(stelle, bis);
    if (!stueck.trim()) return;
    const vorne = /^(?:[ \t]*\n)*/.exec(stueck)![0].length;
    const hinten = /\s*$/.exec(stueck)![0].length;
    abschnitte.push({ start: stelle + vorne, ende: bis - hinten });
  };
  for (const token of tokens) {
    if (token.type === 'space') continue;
    const raw = ohneRandLeerzeilen(token.raw);
    if (!raw.trim()) continue;
    const fund = rumpf.startsWith(raw, stelle) ? stelle : rumpf.indexOf(raw, stelle);
    if (fund < 0) continue;
    lueckeAnfuegen(fund);
    if (token.type !== LISTEN_TRENNER_TOKEN) abschnitte.push({ start: fund, ende: fund + raw.length, art: token.type });
    stelle = fund + raw.length;
  }
  lueckeAnfuegen(rumpf.length);
  return abschnitte;
}
