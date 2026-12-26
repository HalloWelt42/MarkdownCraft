/**
 * Volltextsuche über alle Seiten eines Arbeitsbereichs (MiniSearch), dazu Rückverweise und Schlagwörter.
 * Inkrementell: `setzen` ersetzt eine Seite, `entfernen` nimmt sie heraus.
 * Umlaute werden gefaltet (ä = ae, ß = ss), Suche mit Präfix und unscharf.
 * Nur Markdown wird als Markdown gelesen (Vorspann, Überschriften, Links); wörtlicher Text (`.txt` und andere reine
 * Textdateien) zählt mit seinem ganzen Text, ohne Vorspann und ohne Links. Eine Handschrift-Notiz hat keinen
 * Text: Sie zählt nur mit ihrem Titel; ihr Symbol führt der Arbeitsbereich.
 */
import MiniSearch, { type SearchResult } from 'minisearch';
import type { RelPfad } from '../ablage/schnittstelle';
import type { SuchTreffer } from './vertrag';
import { dateiName, elternPfad, istHandschrift, istMarkdown, istOrdnerSeitenName, natuerlich, ohneEndung } from './pfade';
import { seitenMeta, vorspannFinden, type SeitenMeta } from './seitenbaum';
import { findeLinks, fundAufloesen, wikiAufloesen, type LinkFund, type WikiAufloeser, type WikiFund } from './links';
import { KERN_TEXTE } from '../texte/kern';
import { AnkerVergabe } from '../markdown/anker';
import { aufklapperZaunTitel, htmlZeichenLesen, ueberschriftInZeile } from '../markdown/dialekt';
import { BEHAELTER_NAMEN, findeZaunzeile } from '../markdown/behaelter';
import { HTML_IM_TEXT } from '../markdown/htmlzeichen';

export interface Ueberschrift {
  ebene: number;
  text: string;
  anker: string;
  /** Stelle im Klartext. */
  pos: number;
  /** Stelle im Dateitext. */
  quelle: number;
}

export interface SeitenAnalyse extends SeitenMeta {
  /** Text wie in der Datei (für Linkanpassung und Folgenvorschau). */
  roh: string;
  /** Lesbarer Text ohne Markdown-Zeichen (Suche und Ausschnitte). */
  klartext: string;
  ueberschriften: Ueberschrift[];
  links: LinkFund[];
}

export interface SuchOptionen {
  /** Ort zur Anzeige, etwa "Projekte / Alpha". */
  ortVon: (pfad: RelPfad) => string;
  /** Länge eines Ausschnitts vor und nach dem Treffer. */
  ausschnittVor?: number;
  ausschnittNach?: number;
  /** Auflösung von Wiki-Links (Begriffe, Titel, Pfad); ohne Angabe nur nach Pfad und Dateiname. */
  wikiZiel?: WikiAufloeser;
}

/** Grenzen der Ausschnitte um eine Fundstelle (Rückverweise, Begriffe); keine Einstellung, aber an einem Ort. */
export const AUSSCHNITT_GRENZEN = {
  satzVor: 80,
  satzNach: 100,
} as const;

const WORT = /[\p{L}\p{N}]+/gu;
const UMLAUTE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** Klein, Umlaute ausgeschrieben, übrige Akzente entfernt. */
export function falten(text: string): string {
  return text
    .toLowerCase()
    .replace(/[äöüß]/g, (z) => UMLAUTE[z])
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function woerter(text: string): string[] {
  return text.match(WORT) ?? [];
}

// ---- Seite zerlegen ----

/** HTML-Auszeichnung, die Text trennt (Zellen, Zeilen, Absätze, Umbrüche): wird zum Leerzeichen, alle übrige verschwindet. */
const TRENNENDE_AUSZEICHNUNG = /^<\/?(?:td|th|tr|br|p|div|li|dt|dd|h[1-6]|caption|blockquote)\b/i;

/** Entfernt Inline-Markdown, damit Ausschnitte lesbar sind. */
export function inlineKlartext(zeile: string): string {
  return zeile
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, ziel: string, text?: string) => text ?? ziel)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Nur, was ein Leser als HTML nimmt; `a < b > c` bleibt Text.
    .replace(HTML_IM_TEXT, (form) => (TRENNENDE_AUSZEICHNUNG.test(form) ? ' ' : ''))
    .replace(/\*{1,3}|~~|==|`+/g, '')
    .replace(/(^|[\s(])[_~^]+|[_~^]+(?=[\s).,;:!?]|$)/g, '$1')
    .replace(/&[#\w]+;/g, htmlZeichenLesen);
}

/** Zaunzeile eines Behälters: vom Aufklapper zählt der Titel, sonst nichts; null, wenn es keine ist. */
function zaunText(zeile: string): string | null {
  const zaun = findeZaunzeile(zeile);
  if (!zaun) return null;
  return zaun.name === BEHAELTER_NAMEN.aufklapper ? aufklapperZaunTitel(zaun.angabe).inhalt : '';
}

function blockZeile(zeile: string): string {
  return zeile
    .replace(/^\s*>\s?(\[![^\]]+\][-+]?\s*)?/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    .replace(/^\s*\|/, '')
    // Spaltentrenner einer Tabelle, nicht der Trenner eines Wiki-Links [[Ziel|Text]]
    .replace(/\|(?![^[]*\]\])/g, ' ');
}

/** `mitCode: false` lässt den Inhalt von Code-Zäunen aus dem MarkdownCraft (etwa für einen Namensvorschlag); die Suche nimmt ihn mit. */
export function seiteAnalysieren(roh: string, { mitCode = true }: { mitCode?: boolean } = {}): SeitenAnalyse {
  const meta = seitenMeta(roh);
  const start = vorspannFinden(roh)?.laenge ?? 0;
  const anker = new AnkerVergabe();
  const ueberschriften: Ueberschrift[] = [];
  const zeilen: string[] = [];
  let laenge = 0;
  let quelle = start;
  let imZaun: string | null = null;
  for (const zeile of roh.slice(start).split(/\r?\n/)) {
    const zeilenStart = quelle;
    quelle += zeile.length + (roh.startsWith('\r\n', quelle + zeile.length) ? 2 : 1);
    const zaun = /^ {0,3}(`{3,}|~{3,})/.exec(zeile);
    if (zaun && (imZaun === null || zaun[1].startsWith(imZaun))) {
      imZaun = imZaun === null ? zaun[1] : null;
      continue;
    }
    const ue = imZaun === null ? ueberschriftInZeile(zeile) : null;
    if (imZaun !== null && !mitCode) continue;
    const text = imZaun !== null ? zeile : ue ? inlineKlartext(ue.text) : inlineKlartext(zaunText(zeile) ?? blockZeile(zeile));
    if (ue) ueberschriften.push({ ebene: ue.ebene, text, anker: anker.anker(text), pos: laenge, quelle: zeilenStart });
    zeilen.push(text);
    laenge += text.length + 1;
  }
  return { ...meta, roh, klartext: zeilen.join('\n'), ueberschriften, links: findeLinks(roh) };
}

/** Wörtlicher Text: der ganze Inhalt ist Text, ohne Vorspann, Überschriften und Links (ein BOM zählt nicht mit). */
export function textAnalysieren(roh: string): SeitenAnalyse {
  return { schlagwoerter: [], roh, klartext: roh.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), ueberschriften: [], links: [] };
}

/** Handschrift-Notiz: kein Text für die Suche; die Datei selbst bleibt nicht im Speicher. */
export function handschriftAnalysieren(): SeitenAnalyse {
  return { schlagwoerter: [], roh: '', klartext: '', ueberschriften: [], links: [] };
}

/** Analyse nach der Art der Datei: Markdown als Markdown, Handschrift ohne Text, alles andere wörtlich. */
export function dateiAnalysieren(pfad: RelPfad, roh: string): SeitenAnalyse {
  if (istHandschrift(pfad)) return handschriftAnalysieren();
  return istMarkdown(pfad) ? seiteAnalysieren(roh) : textAnalysieren(roh);
}

/** Titel einer Seite: `title` im Vorspann, sonst Dateiname; bei `index.md`/`README.md` der Ordnername. */
export function seitenTitel(pfad: RelPfad, meta?: SeitenMeta): string {
  if (meta?.titel) return meta.titel;
  const name = dateiName(pfad);
  if (istOrdnerSeitenName(name) && elternPfad(pfad) !== '') return dateiName(elternPfad(pfad));
  return ohneEndung(name);
}

// ---- Index ----

interface IndexDokument {
  pfad: RelPfad;
  titel: string;
  ueberschriften: string;
  text: string;
  schlagwoerter: string;
}

const FELDER = ['titel', 'ueberschriften', 'text', 'schlagwoerter'] as const;

export class SuchIndex {
  private readonly seitenDaten = new Map<RelPfad, SeitenAnalyse>();
  private readonly mini: MiniSearch<IndexDokument>;

  constructor(private readonly o: SuchOptionen) {
    this.mini = new MiniSearch<IndexDokument>({
      idField: 'pfad',
      fields: [...FELDER],
      tokenize: woerter,
      processTerm: (t) => falten(t) || null,
      searchOptions: { prefix: true, fuzzy: 0.2, boost: { titel: 3, schlagwoerter: 2, ueberschriften: 2 } },
    });
  }

  get anzahl(): number {
    return this.seitenDaten.size;
  }

  seiten(): RelPfad[] {
    return [...this.seitenDaten.keys()];
  }

  /** Seiten, deren Links zählen (Markdown); wörtlicher Text hat keine und wird beim Umschreiben nie angefasst. */
  linkSeiten(): RelPfad[] {
    return this.seiten().filter((pfad) => istMarkdown(pfad));
  }

  analyse(pfad: RelPfad): SeitenAnalyse | undefined {
    return this.seitenDaten.get(pfad);
  }

  titel(pfad: RelPfad): string {
    return seitenTitel(pfad, this.seitenDaten.get(pfad));
  }

  /** Fügt eine Seite hinzu oder ersetzt sie. */
  setzen(pfad: RelPfad, roh: string): SeitenAnalyse {
    const analyse = dateiAnalysieren(pfad, roh);
    this.seitenDaten.set(pfad, analyse);
    const dok: IndexDokument = {
      pfad,
      titel: seitenTitel(pfad, analyse),
      ueberschriften: analyse.ueberschriften.map((u) => u.text).join('\n'),
      text: analyse.klartext,
      schlagwoerter: analyse.schlagwoerter.join(' '),
    };
    if (this.mini.has(pfad)) this.mini.replace(dok);
    else this.mini.add(dok);
    return analyse;
  }

  entfernen(pfad: RelPfad): void {
    if (!this.seitenDaten.delete(pfad)) return;
    this.mini.discard(pfad);
  }

  leeren(): void {
    this.seitenDaten.clear();
    this.mini.removeAll();
  }

  suchen(anfrage: string, grenze = 20): SuchTreffer[] {
    if (!anfrage.trim()) return [];
    let ergebnis = this.mini.search(anfrage, { combineWith: 'AND' });
    if (ergebnis.length === 0) ergebnis = this.mini.search(anfrage, { combineWith: 'OR' });
    return ergebnis.slice(0, grenze).map((r) => this.trefferMitAusschnitt(r));
  }

  nachTitel(anfrage: string, grenze = 20): SuchTreffer[] {
    if (!anfrage.trim()) {
      return this.seiten()
        .sort((a, b) => natuerlich.compare(this.titel(a), this.titel(b)))
        .slice(0, grenze)
        .map((pfad) => this.treffer(pfad));
    }
    return this.mini
      .search(anfrage, { fields: ['titel'], combineWith: 'AND' })
      .slice(0, grenze)
      .map((r) => this.treffer(String(r.id)));
  }

  /** Auflösung eines Wiki-Ziels, wie sie Rückverweise und Folgenvorschau nutzen. */
  wikiZiel(ziel: string, von: RelPfad): ReturnType<WikiAufloeser> {
    return this.o.wikiZiel ? this.o.wikiZiel(ziel, von) : wikiAufloesen(ziel, this.seiten());
  }

  /** Seiten mit Links auf `ziel`, mit dem Satz um den ersten Link als Ausschnitt. */
  rueckverweise(ziel: RelPfad): SuchTreffer[] {
    const wiki = (z: string, von: RelPfad) => this.wikiZiel(z, von);
    const treffer: SuchTreffer[] = [];
    for (const [pfad, analyse] of this.seitenDaten) {
      if (pfad === ziel) continue;
      const link = analyse.links.find((l) => fundAufloesen(l, pfad, wiki)?.pfad === ziel);
      if (!link) continue;
      const t = this.treffer(pfad);
      const [von, bis] = linkSpanne(analyse.roh, link);
      const ausschnitt = satzUm(analyse.roh, von, bis);
      if (ausschnitt) t.ausschnitt = ausschnitt;
      const ue = [...analyse.ueberschriften].reverse().find((u) => u.quelle <= von);
      if (ue) t.anker = ue.anker;
      treffer.push(t);
    }
    return treffer.sort((a, b) => natuerlich.compare(a.titel, b.titel));
  }

  schlagwoerter(): { name: string; anzahl: number }[] {
    const zaehler = new Map<string, { name: string; anzahl: number }>();
    for (const analyse of this.seitenDaten.values()) {
      for (const name of new Set(analyse.schlagwoerter)) {
        const schluessel = falten(name);
        const eintrag = zaehler.get(schluessel);
        if (eintrag) eintrag.anzahl++;
        else zaehler.set(schluessel, { name, anzahl: 1 });
      }
    }
    return [...zaehler.values()].sort((a, b) => b.anzahl - a.anzahl || natuerlich.compare(a.name, b.name));
  }

  private treffer(pfad: RelPfad): SuchTreffer {
    return { pfad, titel: this.titel(pfad), ort: this.o.ortVon(pfad) };
  }

  private trefferMitAusschnitt(r: SearchResult): SuchTreffer {
    const pfad = String(r.id);
    const treffer = this.treffer(pfad);
    const analyse = this.seitenDaten.get(pfad);
    if (!analyse) return treffer;
    const begriffe = new Set(r.terms);
    const fund = ersterFund(analyse.klartext, begriffe);
    const vor = this.o.ausschnittVor ?? 60;
    const nach = this.o.ausschnittNach ?? 120;
    const mitte = fund ?? 0;
    let start = Math.max(0, mitte - vor);
    let ende = Math.min(analyse.klartext.length, mitte + nach);
    if (start > 0) start = wortAnfang(analyse.klartext, start);
    if (ende < analyse.klartext.length) ende = wortEnde(analyse.klartext, ende);
    const roh = analyse.klartext.slice(start, ende);
    const ausschnitt = roh.replace(/\s+/g, ' ').trim();
    if (ausschnitt) treffer.ausschnitt = ausschnitt;
    if (fund !== null) {
      treffer.fundstellen = fundstellen(ausschnitt, begriffe);
      const ue = [...analyse.ueberschriften].reverse().find((u) => u.pos <= fund);
      if (ue) treffer.anker = ue.anker;
    }
    return treffer;
  }
}

function ersterFund(text: string, begriffe: Set<string>): number | null {
  for (const m of text.matchAll(WORT)) if (begriffe.has(falten(m[0]))) return m.index ?? 0;
  return null;
}

function fundstellen(text: string, begriffe: Set<string>): [number, number][] {
  const stellen: [number, number][] = [];
  for (const m of text.matchAll(WORT)) {
    if (begriffe.has(falten(m[0]))) stellen.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  return stellen;
}

function wortAnfang(text: string, pos: number): number {
  const naechste = text.slice(pos).search(/\s/);
  return naechste < 0 || naechste > 20 ? pos : pos + naechste + 1;
}

function wortEnde(text: string, pos: number): number {
  const rest = text.slice(0, pos);
  const letzte = rest.search(/\s\S*$/);
  return letzte < 0 || pos - letzte > 20 ? pos : letzte;
}

/** Ganze Spanne eines Links im Text (bei Wiki-Links `[[...]]`, sonst der Zielteil). */
function linkSpanne(roh: string, link: LinkFund): [number, number] {
  if (link.art === 'wiki') return [(link as WikiFund).von, (link as WikiFund).bis];
  const auf = roh.lastIndexOf('[', link.start);
  return [auf >= 0 && roh.lastIndexOf('\n\n', link.start) < auf ? auf : link.start, Math.min(roh.length, link.ende + 1)];
}

/** Satz um eine Stelle als lesbarer Text (ohne Markdown-Zeichen), am Rand gekürzt. */
export function satzUm(text: string, von: number, bis: number): string {
  const zeilenStart = text.lastIndexOf('\n', von - 1) + 1;
  const zeilenEnde = (() => {
    const i = text.indexOf('\n', bis);
    return i < 0 ? text.length : i;
  })();
  let satzStart = 0;
  for (const m of text.slice(zeilenStart, von).matchAll(/[.!?]\s+/g)) satzStart = (m.index ?? 0) + m[0].length;
  const schluss = /[.!?](?=\s|$)/.exec(text.slice(bis, zeilenEnde));
  const satzEnde = schluss ? schluss.index + 1 : zeilenEnde - bis;
  let start = zeilenStart + satzStart;
  let ende = bis + satzEnde;
  let vorne = '';
  let hinten = '';
  if (von - start > AUSSCHNITT_GRENZEN.satzVor) {
    start = von - AUSSCHNITT_GRENZEN.satzVor;
    vorne = KERN_TEXTE.auslassung;
  }
  if (ende - bis > AUSSCHNITT_GRENZEN.satzNach) {
    ende = bis + AUSSCHNITT_GRENZEN.satzNach;
    hinten = KERN_TEXTE.auslassung;
  }
  const roh = text.slice(start, ende).replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '');
  return `${vorne}${inlineKlartext(roh).replace(/\s+/g, ' ').trim()}${hinten}`;
}
