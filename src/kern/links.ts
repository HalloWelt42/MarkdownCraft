/**
 * Links in Markdown finden, auflösen und nach Umbenennen oder Verschieben anpassen.
 * Erkannt werden `[t](ziel)`, `![a](ziel)`, Linkdefinitionen `[id]: ziel`, `src`/`href` in HTML und `[[Wiki]]`.
 * Anpassen betrifft nur Links mit Pfad (relative Markdown- und HTML-Links, dazu Wiki-Links auf Handschrift
 * `[[~handschrift/...]]`, die einen Pfad im Ordner `Handschrift/` nennen); andere Wiki-Links lösen über Titel
 * und Begriffe auf und bleiben beim Umzug, wie sie sind (FORMAT.md). Anpassen ist reine Textersetzung des
 * Zielteils; alles andere bleibt byte-genau.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import { aufloesen, dateiName, endung, HANDSCHRIFT_ENDUNG, HANDSCHRIFT_ORDNER, istHandschrift, istSeitenDatei, ohneEndung, relativerPfad } from './pfade';
import { vorspannFinden } from './seitenbaum';
import { findeWikiLink } from '../markdown/dialekt';

export type LinkArt = 'markdown' | 'bild' | 'definition' | 'html' | 'wiki';

export interface LinkFund {
  art: LinkArt;
  /** Zielteil im Text, [start, ende). Bei Wiki-Links nur der Teil vor `|`, ohne Rand-Leerraum. */
  start: number;
  ende: number;
  /** Ziel wie geschrieben; bei Wiki-Links ohne Maskierung. */
  ziel: string;
}

/** Ein `[[Wiki]]`-Link mit seiner ganzen Spanne im Text. */
export interface WikiFund extends LinkFund {
  art: 'wiki';
  /** Ganzer Link `[[...]]` als [von, bis). */
  von: number;
  bis: number;
  /** Sichtbarer Text (eigener Text oder das Ziel). */
  text: string;
  mitText: boolean;
  /** Steht in einer GFM-Tabellenzeile; dort trennt `\|` Ziel und Text (siehe `wikiLinkSchreiben`). */
  inTabelle: boolean;
}

export interface LinkZiel {
  pfad: RelPfad;
  anker?: string;
}

// ---- Code-Bereiche ausnehmen ----

export type Bereich = [number, number];

/** Vorspann, Code-Zäune und Code im Text: dort gibt es keine Links. */
export function codeBereiche(text: string): Bereich[] {
  const bereiche: Bereich[] = [];
  const vorspannLaenge = vorspannFinden(text)?.laenge ?? 0;
  if (vorspannLaenge) bereiche.push([0, vorspannLaenge]);
  const zaun = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm;
  for (let m; (m = zaun.exec(text)); ) {
    if (m.index < vorspannLaenge) continue;
    bereiche.push([m.index, m.index + m[0].length]);
  }
  bereiche.push(...inlineCode(text, bereiche));
  return bereiche.sort((a, b) => a[0] - b[0]);
}

function inlineCode(text: string, ausgenommen: Bereich[]): Bereich[] {
  const ergebnis: Bereich[] = [];
  const lauf = /`+/g;
  for (let m; (m = lauf.exec(text)); ) {
    if (liegtInBereich(m.index, ausgenommen)) continue;
    const zaun = m[0];
    const schluss = new RegExp(`(?<!\`)${zaun}(?!\`)`, 'g');
    schluss.lastIndex = m.index + zaun.length;
    const ende = schluss.exec(text);
    if (!ende) continue;
    ergebnis.push([m.index, ende.index + zaun.length]);
    lauf.lastIndex = ende.index + zaun.length;
  }
  return ergebnis;
}

export function liegtInBereich(pos: number, bereiche: Bereich[]): boolean {
  return bereiche.some(([a, b]) => pos >= a && pos < b);
}

// ---- Finden ----

export function findeLinks(text: string): LinkFund[] {
  const code = codeBereiche(text);
  const funde: LinkFund[] = [...inlineLinks(text), ...definitionen(text), ...htmlLinks(text), ...wikiLinks(text)];
  return funde.filter((f) => !liegtInBereich(f.start, code)).sort((a, b) => a.start - b.start);
}

function inlineLinks(text: string): LinkFund[] {
  const funde: LinkFund[] = [];
  for (let i = text.indexOf(']('); i >= 0; i = text.indexOf('](', i + 2)) {
    if (text[i - 1] === '\\') continue;
    const auf = oeffnendeKlammer(text, i);
    if (auf < 0 || text[auf - 1] === '[') continue; // ohne Anfang, oder [[Wiki]](...)
    const ziel = zielTeil(text, i + 2);
    if (!ziel) continue;
    funde.push({ art: text[auf - 1] === '!' ? 'bild' : 'markdown', ...ziel });
  }
  return funde;
}

/** Sucht rückwärts die passende `[` zu der `]` an Stelle `zu` (innerhalb eines Absatzes). */
function oeffnendeKlammer(text: string, zu: number): number {
  let tiefe = 0;
  for (let i = zu - 1; i >= 0; i--) {
    const z = text[i];
    if (z === '\n' && text[i - 1] === '\n') return -1;
    if (text[i - 1] === '\\') continue;
    if (z === ']') tiefe++;
    else if (z === '[') {
      if (tiefe === 0) return i;
      tiefe--;
    }
  }
  return -1;
}

/** Zielteil nach `(`: `<...>` oder bis Leerraum bzw. schließender Klammer. */
function zielTeil(text: string, start: number): { start: number; ende: number; ziel: string } | null {
  let i = start;
  while (text[i] === ' ' || text[i] === '\t') i++;
  if (text[i] === '<') {
    const ende = text.indexOf('>', i);
    if (ende < 0 || text.slice(i, ende).includes('\n')) return null;
    return { start: i, ende: ende + 1, ziel: text.slice(i, ende + 1) };
  }
  let tiefe = 0;
  let j = i;
  for (; j < text.length; j++) {
    const z = text[j];
    if (z === '\\') {
      j++;
      continue;
    }
    if (/\s/.test(z)) break;
    if (z === '(') tiefe++;
    if (z === ')') {
      if (tiefe === 0) break;
      tiefe--;
    }
  }
  if (j === i) return null;
  return { start: i, ende: j, ziel: text.slice(i, j) };
}

function definitionen(text: string): LinkFund[] {
  const funde: LinkFund[] = [];
  const muster = /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(<[^>\n]*>|\S+)/gm;
  for (let m; (m = muster.exec(text)); ) {
    const start = m.index + m[0].length - m[1].length;
    funde.push({ art: 'definition', start, ende: start + m[1].length, ziel: m[1] });
  }
  return funde;
}

function htmlLinks(text: string): LinkFund[] {
  const funde: LinkFund[] = [];
  const muster = /<(?:img|a|source|video|audio|iframe|embed|object)\b[^>]*?\s(?:src|href|data)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  for (let m; (m = muster.exec(text)); ) {
    const wert = m[1] ?? m[2] ?? '';
    const start = m.index + m[0].length - wert.length - 1;
    funde.push({ art: 'html', start, ende: start + wert.length, ziel: wert });
  }
  return funde;
}

function wikiLinks(text: string): WikiFund[] {
  const funde: WikiFund[] = [];
  const tabellen = tabellenBereiche(text);
  for (let i = text.indexOf('[['); i >= 0; ) {
    const inTabelle = liegtInBereich(i, tabellen);
    const treffer = istMaskiertBei(text, i) ? null : findeWikiLink(text.slice(i), inTabelle);
    if (!treffer) {
      i = text.indexOf('[[', i + 1);
      continue;
    }
    funde.push({
      art: 'wiki',
      start: i + treffer.zielStart,
      ende: i + treffer.zielEnde,
      ziel: treffer.ziel,
      von: i,
      bis: i + treffer.raw.length,
      text: treffer.text,
      mitText: treffer.mitText,
      inTabelle,
    });
    i = text.indexOf('[[', i + treffer.raw.length);
  }
  return funde;
}

const TABELLEN_TRENNER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/**
 * Zeilen von GFM-Tabellen: Kopfzeile mit `|`, Trennzeile, dann jede Zeile bis zur nächsten Leerzeile (wie GFM).
 * Nur außerhalb von Zitaten und Listen; dort bleiben Wiki-Links in der einfachen Form.
 */
export function tabellenBereiche(text: string): Bereich[] {
  const bereiche: Bereich[] = [];
  const zeilen = text.split('\n');
  const anfang: number[] = [];
  let pos = 0;
  for (const z of zeilen) {
    anfang.push(pos);
    pos += z.length + 1;
  }
  const leer = (z: string) => z.trim() === '';
  for (let i = 0; i + 1 < zeilen.length; i++) {
    const kopf = zeilen[i].replace(/\r$/, '');
    const trenner = zeilen[i + 1].replace(/\r$/, '');
    // Ohne `|` in der Trennzeile wäre es eine Überschrift mit Unterstrich, keine Tabelle.
    if (!kopf.includes('|') || !/^ {0,3}\S/.test(kopf) || !trenner.includes('|') || !TABELLEN_TRENNER.test(trenner)) continue;
    let bis = i + 2;
    while (bis < zeilen.length && !leer(zeilen[bis])) bis++;
    bereiche.push([anfang[i], anfang[bis - 1] + zeilen[bis - 1].length]);
    i = bis - 1;
  }
  return bereiche;
}

function istMaskiertBei(text: string, stelle: number): boolean {
  let anzahl = 0;
  for (let i = stelle - 1; i >= 0 && text[i] === '\\'; i--) anzahl++;
  return anzahl % 2 === 1;
}

/** Alle `[[Wiki]]`-Links außerhalb von Code und Vorspann. */
export function findeWikiLinks(text: string): WikiFund[] {
  const code = codeBereiche(text);
  return wikiLinks(text).filter((f) => !liegtInBereich(f.von, code));
}

// ---- Auflösen ----

/** Verweis auf eine Tonnotiz (FORMAT.md): Er nennt eine Kennung, keinen Pfad im Bereich. */
export const TONNOTIZ_VORSILBE = '~tonnotizen/';

export function istExtern(ziel: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(ziel) || ziel.startsWith('//') || ziel.startsWith('#') || ziel === '';
}

function ohneSpitzklammern(ziel: string): string {
  return ziel.startsWith('<') && ziel.endsWith('>') ? ziel.slice(1, -1) : ziel;
}

function entschluesseln(teil: string): string {
  try {
    return decodeURIComponent(teil.replace(/\\(.)/g, '$1'));
  } catch {
    return teil;
  }
}

function zerlege(ziel: string): { pfad: string; anker?: string } {
  const i = ziel.indexOf('#');
  return i < 0 ? { pfad: ziel } : { pfad: ziel.slice(0, i), anker: ziel.slice(i + 1) };
}

/** Relatives Ziel eines Markdown-, Bild-, Definitions- oder HTML-Links von der Datei `basis` aus. */
export function zielAufloesen(basis: RelPfad, roh: string): LinkZiel | null {
  const ziel = ohneSpitzklammern(roh);
  if (istExtern(ziel) || ziel.startsWith(TONNOTIZ_VORSILBE)) return null;
  const { pfad, anker } = zerlege(ziel);
  const aufgeloest = aufloesen(basis, entschluesseln(pfad.split('?')[0]));
  if (!aufgeloest) return null;
  return { pfad: aufgeloest, anker: anker === undefined ? undefined : entschluesseln(anker) };
}

/**
 * Einfache Auflösung ohne Begriffe und Titel: `[[Ordner/Seite]]` als Pfad ab der Wurzel, sonst nach Dateiname.
 * Die volle Regel (Begriffe, Titel, Pfad) steht in `kern/begriffe/aufloesung.ts`.
 */
export function wikiAufloesen(roh: string, seiten: readonly RelPfad[]): LinkZiel | null {
  const { pfad, anker } = zerlege(roh.trim());
  if (!pfad) return null;
  const gesucht = pfad.toLowerCase();
  const mitEndung = istSeitenDatei(pfad);
  const treffer =
    seiten.find((s) => s.toLowerCase() === gesucht || (!mitEndung && ohneEndungPfad(s).toLowerCase() === gesucht)) ??
    (pfad.includes('/')
      ? undefined
      : seiten.find((s) => (mitEndung ? dateiName(s) : ohneEndung(s)).toLowerCase() === gesucht));
  return treffer ? { pfad: treffer, anker } : null;
}

function ohneEndungPfad(pfad: RelPfad): string {
  const e = endung(pfad);
  return e ? pfad.slice(0, -e.length) : pfad;
}

/**
 * Löst ein Wiki-Ziel zu einem Pfad im Bereich auf (Seite oder Handschrift), sonst null. `von` ist die Seite, auf der
 * der Link steht: Ihre Mappen bestimmen, welche Begriffe gelten.
 */
export type WikiAufloeser = (ziel: string, von: RelPfad) => LinkZiel | null;

/** Ziel eines Fundes aus Sicht der Datei `basis`. */
export function fundAufloesen(fund: LinkFund, basis: RelPfad, wiki: WikiAufloeser): LinkZiel | null {
  return fund.art === 'wiki' ? wiki(fund.ziel, basis) : zielAufloesen(basis, fund.ziel);
}

// ---- Anpassen ----

export interface LinkAnpassung {
  /** Pfad der Datei vor dem Umzug (für das Auflösen der alten Links). */
  altBasis: RelPfad;
  /** Pfad der Datei nach dem Umzug. */
  neuBasis: RelPfad;
  /** Neuer Pfad eines Ziels, oder null, wenn es bleibt. */
  umzug: (pfad: RelPfad) => RelPfad | null;
}

export interface AnpassungsErgebnis {
  text: string;
  anzahl: number;
}

/** Vorsilbe der Wiki-Links auf Handschrift (FORMAT.md, Abschnitt Handschrift). */
export const HANDSCHRIFT_VORSILBE = '~handschrift/';

/**
 * Wörter für "Seite" im Anker eines Links auf Handschrift, in jeder Sprache der Oberfläche: Ein Link gilt
 * unabhängig davon, in welcher Sprache er geschrieben wurde und in welcher er gelesen wird.
 */
const SEITEN_WOERTER = ['Seite', 'Page'] as const;
const SEITEN_ANKER = new RegExp(`^\\s*(?:(?:${SEITEN_WOERTER.join('|')})[\\s_-]*)?(\\d+)\\s*$`, 'i');

/** Anker auf Seite `n` (ab 1) einer Notiz, in der Schreibweise der Formatbeschreibung: "Seite 3". */
export function seitenAnker(n: number): string {
  return `${SEITEN_WOERTER[0]} ${n}`;
}

/**
 * Seitennummer (ab 1) aus dem Anker eines Links auf Handschrift: "Seite 3", "seite-3", "Page 3" oder "3" (FORMAT.md,
 * `[[~handschrift/Heft#Seite 3]]`, beim Blatt). Ein anderer Anker, auch mit Zahl darin ("Notiz 2024"), ist
 * keine Seite.
 */
export function seiteAusAnker(anker: string | number | undefined): number | undefined {
  if (typeof anker === 'number') return Number.isInteger(anker) && anker > 0 ? anker : undefined;
  const treffer = SEITEN_ANKER.exec(anker ?? '');
  const n = Number(treffer?.[1]);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/**
 * Wiki-Ziel einer Notiz im Ordner Handschrift (FORMAT.md): ein Blatt ohne Endung (`~handschrift/Stapel/Blatt`), ein
 * Stapel oder Heft mit seinem Ordner (`~handschrift/Heft`). Null außerhalb des Ordners; dort löst eine Notiz wie eine
 * Seite auf.
 */
export function handschriftWikiZiel(pfad: RelPfad): string | null {
  const innen = `${HANDSCHRIFT_ORDNER}/`;
  if (!pfad.startsWith(innen)) return null;
  const rest = pfad.slice(innen.length, istHandschrift(pfad) ? -HANDSCHRIFT_ENDUNG.length : undefined);
  return rest ? `${HANDSCHRIFT_VORSILBE}${rest}` : null;
}

/** Zeigt ein Wiki-Ziel (oder das Ziel eines Begriffs) auf Handschrift (`~handschrift/...`)? */
export function istHandschriftZiel(ziel: string): boolean {
  return ziel.trim().toLowerCase().startsWith(HANDSCHRIFT_VORSILBE);
}

/**
 * Neues Ziel `~handschrift/...` nach einem Umzug (Stufe 6), oder null, wenn es nicht betroffen ist. Das Ziel
 * nennt ein Blatt (`Stapel/Blatt`, Datei mit Endung `.handschrift.svg`) oder einen Ordner (Stapel, Heft, mit Anker der
 * Seite); der Anker bleibt. Landet ein Blatt außerhalb von `Handschrift/` (etwa unter einer Seite), wird es ein
 * Wiki-Link auf seinen Pfad, denn eine Notiz löst wie eine Seite auf; ein Ordner außerhalb bleibt, wie er ist.
 */
export function handschriftZielNachUmzug(ziel: string, umzug: (pfad: RelPfad) => RelPfad | null): string | null {
  const t = ziel.trim();
  if (!istHandschriftZiel(t)) return null;
  const raute = t.indexOf('#');
  const teil = raute < 0 ? t : t.slice(0, raute);
  const anker = raute < 0 ? '' : t.slice(raute);
  const vorsilbe = teil.slice(0, HANDSCHRIFT_VORSILBE.length);
  const rest = teil.slice(HANDSCHRIFT_VORSILBE.length).trim().replace(/^\/+|\/+$/g, '');
  if (!rest) return null;
  const basis = `${HANDSCHRIFT_ORDNER}/${rest}`;
  const innen = `${HANDSCHRIFT_ORDNER}/`;
  const blatt = umzug(basis + HANDSCHRIFT_ENDUNG);
  if (blatt !== null) {
    if (!blatt.toLowerCase().endsWith(HANDSCHRIFT_ENDUNG)) return null;
    const ohne = blatt.slice(0, -HANDSCHRIFT_ENDUNG.length);
    return ohne.startsWith(innen) ? `${vorsilbe}${ohne.slice(innen.length)}${anker}` : `${ohne}${anker}`;
  }
  const ordner = umzug(basis);
  if (ordner === null || !ordner.startsWith(innen)) return null;
  return `${vorsilbe}${ordner.slice(innen.length)}${anker}`;
}

/** Ersatz für das Ziel eines Wiki-Links auf Handschrift; nur ohne Maskierung im Text und ohne Zeichen, die sie bräuchten. */
function wikiZielNeu(text: string, fund: LinkFund, umzug: (pfad: RelPfad) => RelPfad | null): string | null {
  if (text.slice(fund.start, fund.ende) !== fund.ziel) return null;
  const neu = handschriftZielNachUmzug(fund.ziel, umzug);
  return neu !== null && !/[[\]|\\]/.test(neu) ? neu : null;
}

/** Passt Links mit Pfad an einen Umzug an; Wiki-Links nur, wenn sie auf Handschrift zeigen. */
export function linksAnpassen(text: string, a: LinkAnpassung): AnpassungsErgebnis {
  const ersetzungen: { start: number; ende: number; neu: string }[] = [];
  for (const fund of findeLinks(text)) {
    if (fund.art === 'wiki') {
      const neu = wikiZielNeu(text, fund, a.umzug);
      if (neu !== null && neu !== fund.ziel) ersetzungen.push({ start: fund.start, ende: fund.ende, neu });
      continue;
    }
    const neu = neuesRelativesZiel(fund.ziel, a);
    if (neu !== null && neu !== fund.ziel) ersetzungen.push({ start: fund.start, ende: fund.ende, neu });
  }
  return { text: ersetzen(text, ersetzungen), anzahl: ersetzungen.length };
}

/** Setzt Ersetzungen (nicht überlappend) in den Text ein; der Rest bleibt byte-genau. */
export function ersetzen(text: string, ersetzungen: readonly { start: number; ende: number; neu: string }[]): string {
  let ergebnis = text;
  for (const e of [...ersetzungen].sort((a, b) => b.start - a.start)) ergebnis = ergebnis.slice(0, e.start) + e.neu + ergebnis.slice(e.ende);
  return ergebnis;
}

/** Zählt Links in `text`, die auf einen der Pfade (oder in einen der Ordner) zeigen. */
export function zaehleLinksAuf(text: string, basis: RelPfad, trifft: (pfad: RelPfad) => boolean, wiki: WikiAufloeser): number {
  let anzahl = 0;
  for (const fund of findeLinks(text)) {
    const ziel = fundAufloesen(fund, basis, wiki);
    if (ziel && trifft(ziel.pfad)) anzahl++;
  }
  return anzahl;
}

function neuesRelativesZiel(roh: string, a: LinkAnpassung): string | null {
  const alt = zielAufloesen(a.altBasis, roh);
  if (!alt) return null;
  const zielNeu = a.umzug(alt.pfad) ?? alt.pfad;
  const innen = ohneSpitzklammern(roh);
  const { pfad: pfadTeil, anker } = zerlege(innen);
  if (aufloesen(a.neuBasis, entschluesseln(pfadTeil)) === zielNeu) return null;
  const spitz = roh !== innen;
  const relativ = relativerPfad(a.neuBasis, zielNeu);
  const kodiert = spitz ? relativ : pfadKodieren(relativ);
  const mitAnker = anker === undefined ? kodiert : `${kodiert}#${anker}`;
  return spitz ? `<${mitAnker}>` : mitAnker;
}

/** Nur was in einem Markdown-Ziel stört: Leerzeichen, Klammern, Prozent. Umlaute bleiben lesbar. */
export function pfadKodieren(pfad: string): string {
  return pfad.replace(/%/g, '%25').replace(/#/g, '%23').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}
