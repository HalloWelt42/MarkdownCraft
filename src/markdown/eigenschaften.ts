/**
 * Eigenschaften der Seite: die Felder des Vorspanns auf oberster Ebene, je mit Schlüssel und Wert.
 *
 * Gelesen wird die Teilmenge von YAML, die eine Karte zeigen und bearbeiten kann: Text, Zahl, Ja/Nein, Datum, Link und
 * Listen aus einfachen Werten. Objekte, mehrzeilige Werte, Anker, Verweise und Typangaben bleiben Rohzeilen, die die
 * Karte nur zeigt. Ein Vorspann, der kein gültiges YAML ist, wird nie geändert; das Lesen nennt dann Zeile und Grund.
 *
 * Gelesen wird tolerant, geschrieben streng (docs/FORMAT.md): Eine einzelne Zeile `schlüssel: wert` auf
 * oberster Ebene, deren Wert YAML ablehnt (`title: A: B`, `title: "A" B`), gilt als Text, so wie ihn MarkdownCraft immer las.
 * Mehrzeiliges muss gültig sein. Was MarkdownCraft schreibt, ist gültiges YAML: Ändert MarkdownCraft irgendetwas am Vorspann,
 * bringt es dabei alle geduldeten Zeilen in gültiges YAML, mit dem Wert, den es las (`geduldetGueltig`). Danach ist der
 * Vorspann gültig; solange niemand etwas daran ändert, bleibt er, wie er ist.
 *
 * Geschrieben wird nur die Zeile bzw. der Block des geänderten Felds. Alles andere bleibt Zeichen für Zeichen:
 * Kommentare, Anführungszeichen, Reihenfolge, Einzug, Leerzeilen, BOM und Zeilenenden. Neue Felder kommen als letzte
 * Zeilen in den Vorspann, ohne Vorspann entsteht einer. Entfernen nimmt nur die Zeilen des Felds heraus, und ein dann
 * leerer Vorspann entfällt.
 */
import { zerlegeText } from './textform';
import { vorspannFinden, type Vorspann } from './vorspann';

// ---- Werte ----

/** Werte, die die Karte zeigt und bearbeitet. */
export type Wert =
  | { art: 'text'; text: string }
  | { art: 'zahl'; text: string }
  | { art: 'janein'; an: boolean }
  | { art: 'datum'; text: string }
  | { art: 'link'; text: string }
  | { art: 'liste'; eintraege: string[] };

export type WertArt = Wert['art'];

/** Warum ein Wert nur zu sehen ist. */
export type RohGrund = 'objekt' | 'liste' | 'mehrzeilig' | 'anker' | 'typ';

/** Ein Wert, den nur der Quelltext ändert; `text` sind seine Zeilen ohne den gemeinsamen Einzug. */
export interface RohWert {
  art: 'roh';
  grund: RohGrund;
  text: string;
}

export type EigenschaftWert = Wert | RohWert;

export interface Eigenschaft {
  schluessel: string;
  wert: EigenschaftWert;
}

/** Was am Vorspann kein gültiges YAML ist. */
export type YamlFehler = 'anfuehrung' | 'klammer' | 'nachWert' | 'tabulator' | 'einzug' | 'doppelpunkt' | 'zeichen' | 'doppelt' | 'ohneSchluessel';

export type Eigenschaften =
  | { gueltig: true; liste: Eigenschaft[] }
  /** `zeile` zählt in der Datei ab 1 (die erste Zeile ist `---`). */
  | { gueltig: false; fehler: YamlFehler; zeile: number; schluessel?: string };

// ---- Zeilen des Vorspanns ----

interface Zeile {
  inhalt: string;
  /** Zeilenende wie in der Datei (`\n`, `\r\n`, `\r`), leer am Dateiende. */
  ende: string;
}

function zeilenTeilen(text: string): Zeile[] {
  const zeilen: Zeile[] = [];
  const muster = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (let m = muster.exec(text); m && m[0] !== ''; m = muster.exec(text)) {
    zeilen.push({ inhalt: m[1], ende: m[2] });
    if (!m[2]) break;
  }
  return zeilen;
}

/** Vorspann in Kopfzeile, Zeilen dazwischen und Schlusszeile, je wörtlich. */
interface Zerlegt {
  vorspann: Vorspann;
  kopf: Zeile;
  zeilen: Zeile[];
  schluss: Zeile;
}

function zerlegen(text: string): Zerlegt | null {
  const vorspann = vorspannFinden(text);
  if (!vorspann) return null;
  const alle = zeilenTeilen(vorspann.text);
  return { vorspann, kopf: alle[0], zeilen: alle.slice(1, -1), schluss: alle[alle.length - 1] };
}

function zusammensetzen(text: string, z: Zerlegt, zeilen: Zeile[]): string {
  const innen = [z.kopf, ...zeilen, z.schluss].map((zeile) => zeile.inhalt + zeile.ende).join('');
  return text.slice(0, z.vorspann.start) + innen + text.slice(z.vorspann.laenge);
}

// ---- Lesen ----

const LEER = /^[ \t]*$/;
const KOMMENTAR = /^[ \t]*#/;
const EINGERUECKT = /^[ \t]/;
/**
 * `schlüssel:` auf oberster Ebene, danach der Rest der Zeile (Wert, Kommentar oder nichts). Die Muster für Zeilen lesen
 * mit `s`: U+2028 und U+2029 sind in YAML 1.2 Zeichen im Wert, kein Zeilenende.
 */
const SCHLUESSEL = /^(?!-(?:[ \t]|$))([^\s:#][^:]*?)[ \t]*:(?=[ \t]|$)(.*)$/s;
/** Listeneintrag: Einzug, Abstand nach dem Strich, Wert. */
const EINTRAG = /^([ \t]*)-(?:([ \t]+)(.*))?$/s;

const NULL = /^(?:~|null|Null|NULL)?$/;
const JA = /^(?:true|True|TRUE)$/;
const NEIN = /^(?:false|False|FALSE)$/;
const ZAHL = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const DATUM = /^(\d{4})-(\d{2})-(\d{2})$/;
const LINK = /^(?:https?:\/\/|mailto:)\S+$/i;

/**
 * Jeder schlichte Wert, den YAML nicht als Text läse: Null, Wahrheitswert, Zahl und Zeitpunkt, auch nach YAML 1.1 (dort
 * sind `12:30` und `1:20.5` Zahlen zur Basis 60, `=` und `<<` eigene Typen).
 */
const KEIN_TEXT = [
  /^(?:~|null|Null|NULL|true|True|TRUE|false|False|FALSE|yes|Yes|YES|no|No|NO|on|On|ON|off|Off|OFF|y|Y|n|N|=|<<)$/,
  /^[-+]?(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][-+]?\d+)?$/,
  /^[-+]?\d[\d_]*(?::[0-5]?\d)+(?:\.[\d_]*)?$/,
  /^[-+]?0(?:x[0-9a-fA-F_]+|o?[0-7_]+|b[01_]+)$/,
  /^[-+]?\.(?:inf|Inf|INF)$|^\.(?:nan|NaN|NAN)$/,
  /^\d{4}-\d{1,2}-\d{1,2}(?:$|[Tt ])/,
];

/** Ein gelesenes Feld mit allem, was das Schreiben braucht. */
interface Feld {
  schluessel: string;
  /** Erste und letzte Zeile des Felds (einschließlich) unter den Zeilen zwischen den Trennzeilen. */
  von: number;
  bis: number;
  /** Kopfzeile bis einschließlich Doppelpunkt, danach der Rest. */
  vorne: string;
  rest: string;
  wert: EigenschaftWert;
  /** Bei Listen: Form und Lage der Einträge. */
  liste?: ListenLage;
  /** Anführungszeichen eines einzeiligen Werts in der Kopfzeile. */
  anfuehrung?: '' | '"' | "'";
  /** Eine Zeile, deren Wert YAML ablehnt, gelesen als Text (`toleranterText`); jedes Schreiben macht sie gültig (`geduldetGueltig`). */
  tolerant?: true;
  /** Unter der Kopfzeile stehen höchstens Leerzeilen und Kommentare. */
  einzeilig?: true;
}

type ListenLage =
  /**
   * `[a, b]`, auch über mehrere Zeilen: `von` und `bis` grenzen die Klammern im Feldtext ein (Rest der Kopfzeile und
   * Folgezeilen, mit `\n` verbunden, `feldText`), `letzteZeile` ist die Zeile mit der schließenden Klammer.
   */
  | { form: 'fluss'; von: number; bis: number; letzteZeile: number; liste: FlussListe }
  | { form: 'block'; eintraege: { zeile: number; wert: string }[]; einzug: string; abstand: string };

/** Inhalt einer Flussliste Zeichen für Zeichen: Leerraum nach `[` und vor `]`, Einträge mit dem Trenner zum nächsten. */
interface FlussListe {
  vor: string;
  /** Leerraum vor `]`, samt einem Komma am Ende (`[a, b,]`). */
  nach: string;
  /** `trenner` ist Komma samt Leerraum und Zeilenumbrüchen bis zum nächsten Eintrag, beim letzten leer. */
  eintraege: { roh: string; wert: string; trenner: string }[];
}

class Fehler {
  constructor(readonly fehler: YamlFehler, readonly index: number, readonly schluessel?: string) {}
}

type Lesung = { felder: Feld[] } | Fehler;

/** Liest die Eigenschaften aus dem Dateitext; ohne Vorspann ist die Liste leer. */
export function eigenschaftenLesen(text: string): Eigenschaften {
  const z = zerlegen(text);
  if (!z) return { gueltig: true, liste: [] };
  const lesung = felderLesen(z.zeilen);
  if (lesung instanceof Fehler) {
    return { gueltig: false, fehler: lesung.fehler, zeile: lesung.index + 2, ...(lesung.schluessel !== undefined ? { schluessel: lesung.schluessel } : {}) };
  }
  return { gueltig: true, liste: lesung.felder.map(({ schluessel, wert }) => ({ schluessel, wert })) };
}

function felderLesen(zeilen: Zeile[]): Lesung {
  const inhalte = zeilen.map((z) => z.inhalt);
  const felder: Feld[] = [];
  const gesehen = new Set<string>();
  for (let i = 0; i < inhalte.length; ) {
    const zeile = inhalte[i];
    if (LEER.test(zeile) || KOMMENTAR.test(zeile)) {
      i++;
      continue;
    }
    if (EINGERUECKT.test(zeile)) return new Fehler(/^ *\t/.test(zeile) ? 'tabulator' : 'einzug', i);
    const kopf = SCHLUESSEL.exec(zeile);
    if (!kopf) return new Fehler('ohneSchluessel', i);
    const schluessel = schluesselLesen(kopf[1]);
    if (gesehen.has(schluessel)) return new Fehler('doppelt', i, schluessel);
    gesehen.add(schluessel);
    const rest = kopf[2];
    const offen = ohneKommentar(rest) === '';
    const bis = feldEnde(inhalte, i, offen);
    const feld = feldLesen(inhalte, i, bis, schluessel, zeile.slice(0, zeile.length - rest.length), rest);
    if (feld instanceof Fehler) return feld;
    felder.push(feld);
    i = bis + 1;
  }
  return { felder };
}

/**
 * Letzte Zeile eines Felds: eingerückte Zeilen gehören dazu, ohne Wert in der Kopfzeile auch Listeneinträge ganz links
 * (`- a` direkt unter `tags:`). Leerzeilen und Kommentare ganz links zählen nur, wenn danach noch etwas vom Feld kommt.
 */
function feldEnde(inhalte: string[], i: number, offen: boolean): number {
  let letzte = i;
  for (let j = i + 1; j < inhalte.length; j++) {
    const zeile = inhalte[j];
    if (EINGERUECKT.test(zeile) && !LEER.test(zeile)) letzte = j;
    else if (offen && /^-(?:[ \t]|$)/.test(zeile)) letzte = j;
    else if (!LEER.test(zeile) && !KOMMENTAR.test(zeile)) break;
  }
  return letzte;
}

/** Fehler, die eine einzelne Zeile tolerant als Text lesen lässt: Der Wert selbst ist kein YAML. */
const TOLERIERBAR: ReadonlySet<YamlFehler> = new Set(['anfuehrung', 'klammer', 'nachWert', 'doppelpunkt', 'zeichen']);

/**
 * Ein Feld. Lehnt YAML den Wert einer einzelnen Zeile ab (keine Folgezeilen außer Leerzeilen und Kommentaren), gilt er
 * als Text: so las MarkdownCraft Titel wie `title: A: B` immer, und so verliert keine Seite ihren Titel.
 */
function feldLesen(inhalte: string[], i: number, bis: number, schluessel: string, vorne: string, rest: string): Feld | Fehler {
  const folge = inhalte.slice(i + 1, bis + 1);
  const einzeilig = folge.every((z) => LEER.test(z) || KOMMENTAR.test(z));
  const feld = feldStrengLesen(inhalte, i, bis, schluessel, vorne, rest);
  if (!(feld instanceof Fehler)) return einzeilig ? { ...feld, einzeilig } : feld;
  if (feld.index !== i || !TOLERIERBAR.has(feld.fehler) || !einzeilig) return feld;
  return { schluessel, von: i, bis, vorne, rest, wert: { art: 'text', text: toleranterText(rest) }, anfuehrung: '', tolerant: true, einzeilig };
}

/** Der Rest der Zeile ohne Leerraum am Rand; steht er ganz in gleichen Anführungszeichen, ohne diese. */
function toleranterText(rest: string): string {
  const text = rest.replace(/^[ \t]+|[ \t]+$/g, '');
  const m = /^(["'])(.*)\1$/s.exec(text);
  return m ? m[2] : text;
}

function feldStrengLesen(inhalte: string[], i: number, bis: number, schluessel: string, vorne: string, rest: string): Feld | Fehler {
  const folge = inhalte.slice(i + 1, bis + 1);
  const basis = { schluessel, von: i, bis, vorne, rest };
  const wert = rest.replace(/^[ \t]+/, '');
  const ab = rest.length - wert.length;
  if (ohneKommentar(rest) === '') return blockLesen(basis, folge, i);
  // Tabulatoren im Einzug sind nur im Inhalt eines Blocktexts (`|`, `>`) erlaubt.
  if (!/^[|>]/.test(wert)) {
    const tab = folge.findIndex((z) => /^ *\t/.test(z) && !LEER.test(z));
    if (tab >= 0) return new Fehler('tabulator', i + 1 + tab);
  }
  const zeichen = wert[0];
  if (zeichen === '"' || zeichen === "'") return gequotetLesen(basis, wert, folge, i);
  if (zeichen === '[') return flussLesen(basis, wert, ab, folge, i);
  if (zeichen === '{') return klammerRoh(basis, wert, folge, i, 'objekt');
  if (zeichen === '|' || zeichen === '>') return roh(basis, 'mehrzeilig', '', folge);
  if (zeichen === '&' || zeichen === '*') return roh(basis, 'anker', wert, folge);
  if (zeichen === '!') return roh(basis, 'typ', wert, folge);
  if (/^[@`%,\]}]/.test(wert) || /^[-?:](?:[ \t]|$)/.test(wert)) return new Fehler('zeichen', i);
  return schlichtLesen(basis, wert, folge, i);
}

type Basis = Pick<Feld, 'schluessel' | 'von' | 'bis' | 'vorne' | 'rest'>;

function roh(basis: Basis, grund: RohGrund, kopfwert: string, folge: string[]): Feld {
  const anfang = ohneKommentar(kopfwert);
  const text = [...(anfang ? [anfang] : []), ...ausruecken(folge)].join('\n').replace(/^\n+|\n+$/g, '');
  return { ...basis, wert: { art: 'roh', grund, text } };
}

/** Wert in den Folgezeilen: nichts (leer), eine Liste einfacher Werte, sonst ein Objekt oder eine verschachtelte Liste. */
function blockLesen(basis: Basis, folge: string[], i: number): Feld | Fehler {
  const tab = folge.findIndex((z) => /^ *\t/.test(z) && !LEER.test(z));
  if (tab >= 0) return new Fehler('tabulator', i + 1 + tab);
  const inhalt = folge.map((z, k) => ({ z, k })).filter(({ z }) => !LEER.test(z) && !KOMMENTAR.test(z));
  if (inhalt.length === 0) return { ...basis, wert: { art: 'text', text: '' }, anfuehrung: '' };
  const anfuehrung = anfuehrungImBlockPruefen(folge, i);
  if (anfuehrung) return anfuehrung;
  const eintraege = inhalt.map(({ z, k }) => ({ treffer: EINTRAG.exec(z), zeile: i + 1 + k }));
  const erster = eintraege[0].treffer;
  if (!erster) return roh(basis, 'objekt', '', folge);
  const einfach = eintraege.every(({ treffer }) => treffer && treffer[1] === erster[1] && einfacherWert(treffer[3] ?? '') !== null);
  if (!einfach) return roh(basis, 'liste', '', folge);
  const liste = eintraege.map(({ treffer, zeile }) => ({ zeile, wert: einfacherWert(treffer![3] ?? '')! }));
  return {
    ...basis,
    wert: { art: 'liste', eintraege: liste.map((e) => e.wert) },
    liste: { form: 'block', eintraege: liste, einzug: erster[1], abstand: erster[2] ?? ' ' },
  };
}

/**
 * Einträge einer Blockliste in Anführungszeichen (`- "a"`): Hinter dem schließenden Anführungszeichen darf nur ein
 * Kommentar stehen (`- "a" b` lehnt YAML ab), oder ein Doppelpunkt, dann ist es ein Schlüssel. Geprüft werden
 * nur Einträge auf dem Einzug des ersten; was die Liste sonst enthält, zeigt die Karte nur.
 */
function anfuehrungImBlockPruefen(folge: string[], i: number): Fehler | null {
  let einzug: string | null = null;
  for (let k = 0; k < folge.length; k++) {
    if (LEER.test(folge[k]) || KOMMENTAR.test(folge[k])) continue;
    const eintrag = EINTRAG.exec(folge[k]);
    einzug ??= eintrag ? eintrag[1] : '';
    if (!eintrag || eintrag[1] !== einzug) continue;
    const wert = eintrag[3] ?? '';
    const zeichen = wert[0];
    if (zeichen !== '"' && zeichen !== "'") continue;
    const zusammen = [wert, ...folge.slice(k + 1)].join('\n');
    const ende = anfuehrungEnde(zusammen, zeichen);
    if (ende < 0) return new Fehler('anfuehrung', i + 1 + k);
    const zeilen = zusammen.slice(0, ende).split('\n').length - 1;
    const danach = zusammen.slice(ende).split('\n')[0];
    if (!nurKommentarDanach(danach) && !/^[ \t]*:(?:[ \t]|$)/.test(danach)) return new Fehler('nachWert', i + 1 + k + zeilen);
    k += zeilen;
  }
  return null;
}

/** Wert eines Listeneintrags, wenn er einzeilig und einfach ist (Text, Zahl, Ja/Nein, Datum, Link); sonst null. */
function einfacherWert(eintrag: string): string | null {
  const wert = ohneKommentar(eintrag);
  if (wert === '') return null;
  const zeichen = wert[0];
  if (zeichen === '"' || zeichen === "'") {
    const ende = anfuehrungEnde(wert, zeichen);
    return ende === wert.length ? entquoten(wert) : null;
  }
  if (/^[[{&*!|>@`%,\]}]/.test(wert) || /^[-?:](?:[ \t]|$)/.test(wert) || /:(?:[ \t]|$)/.test(wert)) return null;
  // Über mehrere Zeilen (in einer Flussliste) faltet YAML den Wert; das zeigt die Karte nicht.
  if (/[\r\n]/.test(wert)) return null;
  return wert;
}

function gequotetLesen(basis: Basis, wert: string, folge: string[], i: number): Feld | Fehler {
  const zeichen = wert[0] as '"' | "'";
  const ende = anfuehrungEnde(wert, zeichen);
  if (ende < 0) {
    // Über mehrere Zeilen: gültig, wenn eine Folgezeile das Anführungszeichen schließt.
    const zusammen = [wert, ...folge].join('\n');
    return anfuehrungEnde(zusammen, zeichen) < 0 ? new Fehler('anfuehrung', i) : roh(basis, 'mehrzeilig', wert, folge);
  }
  if (!nurKommentarDanach(wert.slice(ende))) return new Fehler('nachWert', i);
  const weiter = folge.findIndex((z) => !LEER.test(z) && !KOMMENTAR.test(z));
  if (weiter >= 0) return new Fehler('einzug', i + 1 + weiter);
  return { ...basis, wert: einordnen(entquoten(wert.slice(0, ende)), false), anfuehrung: zeichen };
}

/** `[a, b]` in der Kopfzeile oder über mehrere Zeilen (`[a,\n  b]`); nach `]` höchstens ein Kommentar. */
function flussLesen(basis: Basis, wert: string, ab: number, folge: string[], i: number): Feld | Fehler {
  const zusammen = [wert, ...folge].join('\n');
  const ende = klammerEnde(zusammen);
  if (ende < 0) return new Fehler('klammer', i);
  const endZeile = zusammen.slice(0, ende).split('\n').length - 1;
  if (!nurKommentarDanach(zusammen.slice(ende).split('\n')[0])) return new Fehler('nachWert', i + endZeile);
  const weiter = folge.slice(endZeile).findIndex((z) => !LEER.test(z) && !KOMMENTAR.test(z));
  if (weiter >= 0) return new Fehler('einzug', i + 1 + endZeile + weiter);
  const liste = flussZerlegen(zusammen.slice(1, ende - 1));
  if (!liste) return roh(basis, 'liste', wert, folge);
  return {
    ...basis,
    wert: { art: 'liste', eintraege: liste.eintraege.map((e) => e.wert) },
    liste: { form: 'fluss', von: ab, bis: ab + ende, letzteZeile: i + endZeile, liste },
  };
}

/** Leerraum, Zeilenumbrüche und Kommentare zwischen den Einträgen einer Flussliste. */
const FLUSS_RAND = /^(?:[ \t\r\n]+|#[^\n]*)*/;

/**
 * Ein Teil einer Flussliste: Rand davor, der Wert, Rand danach (`[a, b # zu b\n  ]`). Null, wenn nach dem Wert noch
 * etwas anderes als Leerraum und Kommentare steht (`b # c\n  d`).
 */
function teilZerlegen(teil: string): { vor: string; kern: string; nach: string } | null {
  const vor = FLUSS_RAND.exec(teil)![0];
  const rest = teil.slice(vor.length);
  const kern = ohneKommentar(rest).replace(/[ \t\r\n]+$/, '');
  const nach = rest.slice(kern.length);
  return FLUSS_RAND.exec(nach)![0] === nach ? { vor, kern, nach } : null;
}

/**
 * Einträge einer Flussliste mit ihren Trennern; Kommentare bleiben im Trenner, also an ihrem Ort. Null, wenn ein
 * Eintrag kein einfacher Wert ist.
 */
function flussZerlegen(innen: string): FlussListe | null {
  const teile = flussTeile(innen).map(teilZerlegen);
  if (teile.some((t) => t === null)) return null;
  const zerlegt = teile as { vor: string; kern: string; nach: string }[];
  if (zerlegt.length === 1 && zerlegt[0].kern === '') return { vor: '', nach: '', eintraege: [] };
  // Ein leerer Teil ist nur als letzter erlaubt (`[a, b,]`), sonst liest YAML ihn nicht.
  const kommaAmEnde = zerlegt.length > 1 && zerlegt[zerlegt.length - 1].kern === '';
  const eintragsTeile = kommaAmEnde ? zerlegt.slice(0, -1) : zerlegt;
  const eintraege: FlussListe['eintraege'] = [];
  for (const [k, teil] of eintragsTeile.entries()) {
    const wert = einfacherWert(teil.kern);
    if (wert === null) return null;
    const naechster = eintragsTeile[k + 1];
    eintraege.push({ roh: teil.kern, wert, trenner: naechster === undefined ? '' : `${teil.nach},${naechster.vor}` });
  }
  const letzter = eintragsTeile[eintragsTeile.length - 1];
  const ende = kommaAmEnde ? `,${zerlegt[zerlegt.length - 1].vor}` : '';
  return { vor: eintragsTeile[0].vor, nach: letzter.nach + ende, eintraege };
}

/** Klammer über mehrere Zeilen oder ein Objekt `{...}`: gültig nur, wenn sie sich schließt. */
function klammerRoh(basis: Basis, wert: string, folge: string[], i: number, grund: RohGrund): Feld | Fehler {
  const zusammen = [wert, ...folge].join('\n');
  const ende = klammerEnde(zusammen);
  if (ende < 0) return new Fehler('klammer', i);
  if (!nurKommentarDanach(zusammen.slice(ende).split('\n')[0])) return new Fehler('nachWert', i);
  return roh(basis, grund, wert, folge);
}

function schlichtLesen(basis: Basis, kopfwert: string, folge: string[], i: number): Feld | Fehler {
  const wert = ohneKommentar(kopfwert);
  if (/:(?:[ \t]|$)/.test(wert)) return new Fehler('doppelpunkt', i);
  const weiter = folge.map((z, k) => ({ z, k })).filter(({ z }) => !LEER.test(z) && !KOMMENTAR.test(z));
  if (weiter.length > 0) {
    // Ein schlichter Wert darf in eingerückten Zeilen weitergehen; ein Schlüssel dort ist falsch eingerückt.
    const schluessel = weiter.find(({ z }) => /:(?:[ \t]|$)/.test(ohneKommentar(z.trim())));
    if (schluessel) return new Fehler('einzug', i + 1 + schluessel.k);
    return roh(basis, 'mehrzeilig', wert, folge);
  }
  return { ...basis, wert: einordnen(wert, true), anfuehrung: '' };
}

/** Art eines einzeiligen Werts; nur schlichte Werte können Zahl, Ja/Nein oder Datum sein. */
function einordnen(wert: string, schlicht: boolean): Wert {
  if (schlicht) {
    if (NULL.test(wert)) return { art: 'text', text: '' };
    if (JA.test(wert)) return { art: 'janein', an: true };
    if (NEIN.test(wert)) return { art: 'janein', an: false };
    if (ZAHL.test(wert)) return { art: 'zahl', text: wert };
    if (datumGueltig(wert)) return { art: 'datum', text: wert };
  }
  if (LINK.test(wert)) return { art: 'link', text: wert };
  return { art: 'text', text: wert };
}

/** Ein Link, wie ihn die Karte erkennt: Adresse mit `https://`, `http://` oder `mailto:`, ohne Leerraum. */
export function linkGueltig(text: string): boolean {
  return LINK.test(text);
}

/** `JJJJ-MM-TT` mit einem Tag, den es gibt. */
export function datumGueltig(wert: string): boolean {
  const m = DATUM.exec(wert);
  if (!m) return false;
  const [j, mo, t] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(j, mo - 1, t));
  return d.getUTCFullYear() === j && d.getUTCMonth() === mo - 1 && d.getUTCDate() === t;
}

// ---- Bausteine des Lesens ----

function schluesselLesen(roh: string): string {
  const zeichen = roh[0];
  if ((zeichen === '"' || zeichen === "'") && anfuehrungEnde(roh, zeichen) === roh.length) return entquoten(roh);
  return roh.trim();
}

/**
 * Text vor einem Kommentar (Leerraum vor `#` oder `#` am Anfang), ohne Leerraum am Rand. In Anführungszeichen und
 * Klammern beginnt kein Kommentar.
 */
function ohneKommentar(roh: string): string {
  const getrimmt = roh.replace(/^[ \t]+/, '');
  if (getrimmt.startsWith('#')) return '';
  const zeichen = getrimmt[0];
  const ende = zeichen === '"' || zeichen === "'" ? anfuehrungEnde(getrimmt, zeichen) : zeichen === '[' || zeichen === '{' ? klammerEnde(getrimmt) : 0;
  const ab = Math.max(0, ende);
  const kommentar = getrimmt.slice(ab).search(/[ \t]#/);
  return (kommentar < 0 ? getrimmt : getrimmt.slice(0, ab + kommentar)).replace(/[ \t]+$/, '');
}

/** Nach einem Wert in Anführungszeichen oder Klammern: nichts, Leerraum oder Leerraum mit Kommentar. */
function nurKommentarDanach(rest: string): boolean {
  return /^(?:[ \t]+(?:#.*)?)?$/s.test(rest);
}

/** Stelle direkt hinter dem schließenden Anführungszeichen; -1, wenn es fehlt. */
function anfuehrungEnde(text: string, zeichen: '"' | "'"): number {
  for (let k = 1; k < text.length; k++) {
    if (zeichen === '"' && text[k] === '\\') k++;
    else if (text[k] === zeichen) {
      if (zeichen === "'" && text[k + 1] === "'") k++;
      else return k + 1;
    }
  }
  return -1;
}

/**
 * Geht durch Text im Flussstil (`[...]`, `{...}`) und meldet jede Klammer und jedes Komma außerhalb von Anführungszeichen
 * und Kommentaren mit ihrer Stelle; `melden` beendet den Gang mit true. Ein Anführungszeichen beginnt nur am Anfang eines
 * Werts einen Wert in Anführungszeichen, mitten im Wert (`it's`, `5"`) ist es ein Zeichen wie jedes andere. Liefert false,
 * wenn ein Anführungszeichen offen bleibt oder etwas steht, wo YAML es nicht erlaubt: ein Zeichen, mit dem kein Wert
 * beginnen darf, Text direkt nach einem Wert in Anführungszeichen oder einer Klammer zu (`["a" b]`) und ein leerer
 * Eintrag vor einem Komma (`[a,, b]`).
 */
function flussDurchgehen(text: string, melden: (zeichen: string, k: number) => boolean | void): boolean {
  // Leerraum ist für YAML nur Leerzeichen, Tabulator und Zeilenende; U+00A0 oder U+3000 gehören zum Wert.
  const leer = (z: string | undefined) => z === ' ' || z === '\t' || z === '\n' || z === '\r';
  /** Hier beginnt ein Wert: am Anfang, nach Klammer auf, Komma und `:` oder `?` als Anzeiger. */
  let wertAnfang = true;
  /** Direkt nach einem Wert in Anführungszeichen oder einer Klammer zu (dort ist `:` ohne Leerraum ein Anzeiger). */
  let nachKnoten = false;
  /** Seit Klammer auf oder Komma steht noch kein Wert. */
  let teilLeer = true;
  for (let k = 0; k < text.length; k++) {
    const zeichen = text[k];
    if (leer(zeichen)) continue;
    if (zeichen === '#' && k > 0 && leer(text[k - 1])) {
      const zeilenende = text.indexOf('\n', k);
      if (zeilenende < 0) return true;
      k = zeilenende;
      continue;
    }
    if (nachKnoten && !',]}:'.includes(zeichen)) return false;
    if (zeichen === ',' && teilLeer) return false;
    teilLeer = zeichen === '[' || zeichen === '{' || zeichen === ',';
    if ((zeichen === '"' || zeichen === "'") && wertAnfang) {
      const ende = anfuehrungEnde(text.slice(k), zeichen);
      if (ende < 0) return false;
      k += ende - 1;
      [wertAnfang, nachKnoten] = [false, true];
      continue;
    }
    // Zeichen, mit denen in YAML kein Wert beginnen darf (`{#if x}`, `[@a]`); ein `#` ohne Leerraum davor gehört dazu.
    if (wertAnfang && '@`%|>#'.includes(zeichen)) return false;
    const struktur = '[]{},'.includes(zeichen);
    if (struktur && melden(zeichen, k)) return true;
    if (zeichen === ':' || zeichen === '?') wertAnfang = nachKnoten || k + 1 === text.length || leer(text[k + 1]) || '[]{},'.includes(text[k + 1]);
    else wertAnfang = struktur && zeichen !== ']' && zeichen !== '}';
    nachKnoten = zeichen === ']' || zeichen === '}';
  }
  return true;
}

/** Stelle direkt hinter der Klammer, die die erste schließt (mit Anführungszeichen und Verschachtelung); sonst -1. */
function klammerEnde(text: string): number {
  let tiefe = 0;
  let ende = -1;
  const geschlossen = flussDurchgehen(text, (zeichen, k) => {
    if (zeichen === '[' || zeichen === '{') tiefe++;
    else if (zeichen === ']' || zeichen === '}') {
      tiefe--;
      if (tiefe === 0) ende = k + 1;
      return tiefe <= 0;
    }
  });
  return geschlossen ? ende : -1;
}

/** Teile einer Flussliste an Kommas auf oberster Ebene, wörtlich mit dem Leerraum drumherum. */
function flussTeile(innen: string): string[] {
  const teile: string[] = [];
  let anfang = 0;
  let tiefe = 0;
  flussDurchgehen(innen, (zeichen, k) => {
    if (zeichen === '[' || zeichen === '{') tiefe++;
    else if (zeichen === ']' || zeichen === '}') tiefe--;
    else if (zeichen === ',' && tiefe === 0) {
      teile.push(innen.slice(anfang, k));
      anfang = k + 1;
    }
  });
  teile.push(innen.slice(anfang));
  return teile;
}

function entquoten(wert: string): string {
  if (wert.startsWith("'")) return wert.slice(1, -1).replace(/''/g, "'");
  return wert.slice(1, -1).replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[^])/g, (ganz, folge: string) => {
    if (folge.length === 1) return ESCAPES[folge] ?? ganz;
    const stelle = parseInt(folge.slice(1), 16);
    return stelle <= 0x10ffff ? String.fromCodePoint(stelle) : ganz;
  });
}

/** Escapes in doppelten Anführungszeichen nach YAML 1.2 (mehr als JSON, etwa `\x41`, `\U0001F600`, `\N`, `\_` und `\e`). */
const ESCAPES: Readonly<Record<string, string>> = {
  '0': '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/',
  '\\': '\\', N: '\u0085', _: '\u00a0', L: '\u2028', P: '\u2029',
};

/** Zeilen ohne den Einzug, den alle mit Inhalt gemeinsam haben; Leerzeilen werden leer. */
function ausruecken(zeilen: string[]): string[] {
  const einzug = Math.min(...zeilen.filter((z) => !LEER.test(z)).map((z) => /^[ \t]*/.exec(z)![0].length));
  return zeilen.map((z) => (LEER.test(z) ? '' : z.slice(Number.isFinite(einzug) ? einzug : 0)));
}

// ---- Titel, Symbol und Schlagwörter ----

/**
 * Felder mit eigener Bedienung auf der Seite (Titel, Symbol, Schlagwörter). Die Karte "Eigenschaften" zeigt sie nicht
 * noch einmal.
 */
export const SEITENFELDER = ['title', 'titel', 'icon', 'tags'] as const;

/** Schlüssel des Titels: `titel` gilt wie `title`, es zählt der erste der beiden im Vorspann. */
export const TITEL_SCHLUESSEL: readonly string[] = ['title', 'titel'];
export const SYMBOL_SCHLUESSEL = 'icon';
export const SCHLAGWORT_SCHLUESSEL = 'tags';

/** Titel, Symbol und Schlagwörter einer Seite. */
export interface SeitenFelder {
  /** Der Titel und der Schlüssel, unter dem er steht; fehlt, wenn der Wert leer ist. */
  titel?: { schluessel: string; text: string };
  symbol?: string;
  schlagwoerter: string[];
}

/** Die Felder des Vorspanns; leer ohne Vorspann, null, wenn er kein gültiges YAML ist. */
function felderVon(text: string): Feld[] | null {
  const z = zerlegen(text);
  if (!z) return [];
  const lesung = felderLesen(z.zeilen);
  return lesung instanceof Fehler ? null : lesung.felder;
}

/**
 * Liest Titel, Symbol und Schlagwörter nach derselben Regel wie alle Eigenschaften. Ist der Vorspann kein
 * gültiges YAML, steht nichts davon fest: Die Seite heißt dann wie ihre Datei, und die Karte "Eigenschaften" nennt den
 * Grund. Titel und Symbol sind einzeilige Werte (`einzeiligerText`). Dieselbe Regel hat der Sync-Dienst
 * (`seiten/vorspann.py`), beide prüft `dienst/tests/gleich_vorspann.json`.
 */
export function seitenFelderLesen(text: string): SeitenFelder {
  const liste = felderVon(text);
  if (!liste) return { schlagwoerter: [] };
  const felder: SeitenFelder = { schlagwoerter: schlagwoerterVon(liste.find((f) => f.schluessel === SCHLAGWORT_SCHLUESSEL)) };
  const titel = titelFeld(liste);
  const titelText = einzeiligerText(titel?.wert);
  if (titel && titelText) felder.titel = { schluessel: titel.schluessel, text: titelText };
  const symbol = einzeiligerText(liste.find((f) => f.schluessel === SYMBOL_SCHLUESSEL)?.wert);
  if (symbol) felder.symbol = symbol;
  return felder;
}

/**
 * Das Feld des Titels (`title` oder `titel`, der erste der beiden). Ist sein Wert in einer Zeile ein Objekt oder eine
 * Liste (`title: {let/const ...}`), taugt er nicht als Titel; er gilt dann wie bei der Toleranzregel als Text der Zeile
 * und wird beim Ändern gültig geschrieben. Nur für den Titel, Symbol und Schlagwörter bleiben, wie sie sind.
 */
function titelFeld(felder: Feld[]): Feld | undefined {
  const feld = felder.find((f) => TITEL_SCHLUESSEL.includes(f.schluessel));
  if (!feld?.einzeilig || !/^[ \t]*[[{]/.test(feld.rest) || (feld.wert.art !== 'liste' && feld.wert.art !== 'roh')) return feld;
  return { ...feld, wert: { art: 'text', text: toleranterText(feld.rest) }, liste: undefined, anfuehrung: '', tolerant: true };
}

/**
 * Setzt den Titel, wo die Seite einen im Vorspann trägt (`seitenFelderLesen`); sonst, und wenn der Vorspann kein gültiges
 * YAML ist, bleibt der Text, wie er ist.
 */
export function titelSetzen(text: string, titel: string): string {
  return vorspannAendern(text, (streng, z, felder) => {
    const feld = titelFeld(felder);
    return feld && einzeiligerText(feld.wert) ? vorhandenesSetzen(streng, z, feld, { art: 'text', text: titel }) : streng;
  });
}

/** Text eines einzeiligen Werts (Text, Zahl, Datum, Link); Ja/Nein, Listen und was nur der Quelltext ändert, haben keinen. */
export function einzeiligerText(wert: EigenschaftWert | undefined): string | undefined {
  if (!wert || wert.art === 'roh' || wert.art === 'janein' || wert.art === 'liste') return undefined;
  return wert.text;
}

/**
 * Schlagwörter aus dem Feld `tags`: eine Liste oder ein einzeiliger Wert. Ein schlichter Wert trennt mit Kommas
 * (`tags: a, b`), einer in Anführungszeichen ist ein Schlagwort (`tags: "a, b"`), wie YAML ihn liest.
 */
function schlagwoerterVon(feld: Feld | undefined): string[] {
  if (feld?.tolerant) return toleranteSchlagwoerter(feld.rest);
  if (feld?.wert.art === 'liste') return feld.wert.eintraege;
  const text = einzeiligerText(feld?.wert);
  if (!text) return [];
  if (feld?.anfuehrung === '"' || feld?.anfuehrung === "'") return [text];
  return text.split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Schlagwörter aus einer Zeile `tags: ...`, die YAML ablehnt, so wie MarkdownCraft sie immer las: ohne `[` und `]` am Rand,
 * an Kommas getrennt, jedes ohne umschließende Anführungszeichen (`tags: [a, "b"` ergibt a und b).
 */
function toleranteSchlagwoerter(rest: string): string[] {
  const ohneKlammern = rest.replace(/^[ \t]+|[ \t]+$/g, '').replace(/^\[|\]$/g, '');
  return ohneKlammern.split(',').map(toleranterText).filter(Boolean);
}

/** Die Schlagwörter einer Seite und ob `schlagwoerterSchreiben` sie ändern kann. */
export interface SchlagwortFeld {
  liste: string[];
  /**
   * Der Vorspann ist gültiges YAML (oder fehlt), und `tags` fehlt, ist eine Liste einfacher Werte oder ein einzelner
   * Wert. Ja/Nein und was nur der Quelltext ändert, sind keine Schlagwörter, die die Seite ändern kann.
   */
  aenderbar: boolean;
}

export function schlagwoerterFeldLesen(text: string): SchlagwortFeld {
  const felder = felderVon(text);
  if (!felder) return { liste: [], aenderbar: false };
  const feld = felder.find((f) => f.schluessel === SCHLAGWORT_SCHLUESSEL);
  return { liste: schlagwoerterVon(feld), aenderbar: feld?.wert.art !== 'janein' && feld?.wert.art !== 'roh' };
}

/**
 * Schreibt die Schlagwörter (ohne leere und doppelte) über `eigenschaftSetzen`, in der Form, die `tags` schon hat:
 * Eine Liste bleibt Liste, ein schlichter Wert mit Kommas bleibt es (`tags: a` wird `tags: a, b` und wieder `tags: a`),
 * solange jedes Schlagwort darin so stehen kann; sonst und bei leerem `tags:` wird es eine Liste. Ohne Schlagwörter entfällt `tags`. Gleiche Schlagwörter ändern nichts.
 */
export function schlagwoerterSchreiben(text: string, werte: readonly string[]): string {
  const felder = felderVon(text);
  if (!felder) return text;
  const feld = felder.find((f) => f.schluessel === SCHLAGWORT_SCHLUESSEL);
  if (feld && (feld.wert.art === 'janein' || feld.wert.art === 'roh')) return text;
  const alt = schlagwoerterVon(feld);
  if (alt.length === werte.length && alt.every((w, k) => w === werte[k])) return text;
  if (werte.length === 0) return eigenschaftEntfernen(text, SCHLAGWORT_SCHLUESSEL);
  // Ein leeres und ein geduldetes `tags:` haben noch keine Form; es wird eine Liste.
  const mitKommas = alt.length > 0 && !feld?.tolerant && feld?.wert.art !== 'liste' && feld?.anfuehrung === '' && werte.every(kommaTauglich);
  return eigenschaftSetzen(text, SCHLAGWORT_SCHLUESSEL, mitKommas ? { art: 'text', text: werte.join(', ') } : { art: 'liste', eintraege: [...werte] });
}

/** Ob ein Schlagwort schlicht zwischen Kommas stehen kann und als genau dieser Text zurückkommt. */
function kommaTauglich(wert: string): boolean {
  return textSchreiben(wert, '', { fluss: true, typtreu: true }) === wert;
}

/** Warum sich ein Feld des Vorspanns nicht ändern lässt. */
export type FeldSperre =
  /** Der Vorspann ist kein gültiges YAML; die Lesung nennt Zeile und Grund. */
  | { grund: 'yaml'; lesung: Extract<Eigenschaften, { gueltig: false }> }
  /** Das Feld hat einen Wert, den nur der Quelltext ändert. */
  | { grund: 'quelltext'; roh: RohGrund };

/** Warum `eigenschaftSetzen` das erste vorhandene Feld unter `schluessel` nicht ändern kann; null, wenn es geht. */
export function feldSperre(text: string, schluessel: readonly string[]): FeldSperre | null {
  const lesung = eigenschaftenLesen(text);
  if (!lesung.gueltig) return { grund: 'yaml', lesung };
  const wert = lesung.liste.find((e) => schluessel.includes(e.schluessel))?.wert;
  return wert?.art === 'roh' ? { grund: 'quelltext', roh: wert.grund } : null;
}

/**
 * Ob im Vorspann eine Zeile auf oberster Ebene mit einem der Schlüssel beginnt, auch wenn er kein gültiges YAML ist (dann
 * steht dort ein Wert, den MarkdownCraft nicht ändern kann).
 */
export function feldZeileVorhanden(text: string, schluessel: readonly string[]): boolean {
  const z = zerlegen(text);
  return !!z && z.zeilen.some((zeile) => {
    const kopf = SCHLUESSEL.exec(zeile.inhalt);
    return !!kopf && schluessel.includes(schluesselLesen(kopf[1]));
  });
}

/**
 * Ob `eigenschaftSetzen` und `eigenschaftEntfernen` das Feld ändern können: Der Vorspann ist gültiges YAML oder fehlt,
 * und das Feld fehlt oder hat einen Wert, den nicht nur der Quelltext ändert.
 */
export function eigenschaftAenderbar(text: string, schluessel: string): boolean {
  const lesung = eigenschaftenLesen(text);
  return lesung.gueltig && lesung.liste.find((e) => e.schluessel === schluessel)?.wert.art !== 'roh';
}

// ---- Schreiben ----

/**
 * Setzt den Wert eines Felds. Ein vorhandenes Feld behält Schlüssel, Abstand, Anführungszeichen und Kommentar, eine
 * Liste ihre Form (`[a, b]` oder Zeilen mit `- `) und die Zeilen unveränderter Einträge. Ein neues Feld kommt ans Ende
 * des Vorspanns, sein Schlüssel muss `schluesselPruefen` bestehen. Ist der Vorspann kein gültiges YAML oder ändert den
 * Wert nur der Quelltext, bleibt der Text, wie er ist.
 */
export function eigenschaftSetzen(text: string, schluessel: string, wert: Wert): string {
  if (!vorspannFinden(text)) return schluesselPruefen(schluessel, []) ? text : vorspannAnlegen(text, neueZeile(schluessel, wert));
  return vorspannAendern(text, (streng, z, felder) => {
    const feld = felder.find((f) => f.schluessel === schluessel);
    if (feld) return vorhandenesSetzen(streng, z, feld, wert);
    if (schluesselPruefen(schluessel, [])) return streng;
    return zusammensetzen(streng, z, [...z.zeilen, { inhalt: neueZeile(schluessel, wert), ende: z.kopf.ende }]);
  });
}

/**
 * Ändert den Vorspann über `aendern`, das ihn schon gültig geschrieben bekommt (`geduldetGueltig`), samt seinen Feldern.
 * Ändert `aendern` nichts, bleibt der Text, wie er war, auch mit seinen geduldeten Zeilen. Ohne Vorspann oder wenn er
 * kein gültiges YAML ist, bleibt der Text ebenso.
 */
function vorspannAendern(text: string, aendern: (streng: string, z: Zerlegt, felder: Feld[]) => string): string {
  const z = zerlegen(text);
  const lesung = z && felderLesen(z.zeilen);
  if (!z || !lesung || lesung instanceof Fehler) return text;
  const streng = geduldetGueltig(text, z, lesung.felder);
  const zStreng = streng === text ? z : zerlegen(streng);
  const strengLesung = streng === text ? lesung : zStreng && felderLesen(zStreng.zeilen);
  if (!zStreng || !strengLesung || strengLesung instanceof Fehler) return text;
  const neu = aendern(streng, zStreng, strengLesung.felder);
  return neu === streng ? text : neu;
}

/**
 * Streng schreiben: jede geduldete Zeile (`Feld.tolerant`, beim Titel auch ein Objekt oder eine Liste in
 * einer Zeile, `titelFeld`) als gültiges YAML mit dem Wert, den MarkdownCraft las. Ein Text steht, wo nötig, in
 * Anführungszeichen, Schlagwörter als Liste in Klammern. Abstand nach dem Doppelpunkt und die Zeilen darunter
 * (Leerzeilen, Kommentare) bleiben.
 */
function geduldetGueltig(text: string, z: Zerlegt, felder: Feld[]): string {
  const titel = titelFeld(felder);
  const geduldet = felder.map((f) => (f.schluessel === titel?.schluessel ? titel : f)).filter((f) => f.tolerant);
  if (geduldet.length === 0) return text;
  const zeilen = [...z.zeilen];
  for (const feld of geduldet) {
    const vor = /^[ \t]*/.exec(feld.rest)![0] || ' ';
    const wert =
      feld.schluessel === SCHLAGWORT_SCHLUESSEL ? flussSchreiben(null, schlagwoerterVon(feld)) : wertSchreiben({ art: 'text', text: toleranterText(feld.rest) }, '', '"');
    zeilen[feld.von] = { inhalt: feld.vorne + vor + wert, ende: zeilen[feld.von].ende };
  }
  return zusammensetzen(text, z, zeilen);
}

/** Schreibt den Wert eines vorhandenen Felds; ein Rohwert und ein gleicher Wert lassen den Text, wie er ist. */
function vorhandenesSetzen(text: string, z: Zerlegt, feld: Feld, wert: Wert): string {
  if (feld.wert.art === 'roh' || gleich(feld.wert, wert)) return text;
  const neu = feldSchreiben(feld, wert, z.zeilen, z.kopf.ende);
  return zusammensetzen(text, z, [...z.zeilen.slice(0, feld.von), ...neu, ...z.zeilen.slice(feld.bis + 1)]);
}

/** Nimmt die Zeilen eines Felds heraus; bleibt der Vorspann ohne Inhalt, entfällt er. Sonst wie `eigenschaftSetzen`. */
export function eigenschaftEntfernen(text: string, schluessel: string): string {
  return vorspannAendern(text, (streng, z, felder) => {
    const feld = felder.find((f) => f.schluessel === schluessel);
    if (!feld || feld.wert.art === 'roh') return streng;
    const zeilen = [...z.zeilen.slice(0, feld.von), ...z.zeilen.slice(feld.bis + 1)];
    if (zeilen.every((zeile) => LEER.test(zeile.inhalt))) return streng.slice(0, z.vorspann.start) + streng.slice(z.vorspann.laenge);
    return zusammensetzen(streng, z, zeilen);
  });
}

function vorspannAnlegen(text: string, zeile: string): string {
  const { bom, zeilenende } = zerlegeText(text);
  const ohneBom = bom ? text.slice(1) : text;
  return `${bom ? '\uFEFF' : ''}---${zeilenende}${zeile}${zeilenende}---${zeilenende}${ohneBom}`;
}

function gleich(alt: EigenschaftWert, neu: Wert): boolean {
  if (alt.art !== neu.art) return false;
  if (alt.art === 'liste' && neu.art === 'liste') return alt.eintraege.length === neu.eintraege.length && alt.eintraege.every((e, k) => e === neu.eintraege[k]);
  if (alt.art === 'janein' && neu.art === 'janein') return alt.an === neu.an;
  return 'text' in alt && 'text' in neu && alt.text === neu.text;
}

/**
 * Wert einer Zeile `schlüssel: wert` als einfacher YAML-Skalar (Symbol): in doppelten oder einfachen
 * Anführungszeichen oder schlicht, danach höchstens Leerraum und ein Kommentar (` # ...`). `von` und `bis` grenzen den
 * Wert samt Anführungszeichen im Rohtext ein, so lässt er sich ersetzen, ohne Abstand und Kommentar anzufassen.
 */
interface YamlSkalar {
  wert: string;
  anfuehrung: '' | '"' | "'";
  von: number;
  bis: number;
}

function yamlSkalar(roh: string): YamlSkalar {
  const von = roh.length - roh.replace(/^[ \t]+/, '').length;
  const zeichen = roh[von];
  if (zeichen === '"' || zeichen === "'") {
    const muster = zeichen === '"' ? /^"((?:[^"\\]|\\.)*)"(?=[ \t]*(?:#|$))/ : /^'((?:[^']|'')*)'(?=[ \t]*(?:#|$))/;
    const treffer = muster.exec(roh.slice(von));
    if (treffer) {
      const innen = treffer[1];
      const wert = zeichen === '"' ? innen.replace(/\\(["\\])/g, '$1') : innen.replace(/''/g, "'");
      return { wert, anfuehrung: zeichen, von, bis: von + treffer[0].length };
    }
  }
  // Schlicht: bis zu einem Kommentar (Leerraum vor `#`, oder `#` gleich am Anfang des Werts)
  const rest = roh.slice(von);
  const kommentar = rest.startsWith('#') ? 0 : rest.search(/[ \t]#/);
  const roherWert = kommentar < 0 ? rest : rest.slice(0, kommentar);
  const wert = roherWert.replace(/[ \t]+$/, '');
  return { wert, anfuehrung: '', von, bis: von + wert.length };
}

/** Neue Zeilen eines vorhandenen Felds. */
function feldSchreiben(feld: Feld, wert: Wert, zeilen: Zeile[], ende: string): Zeile[] {
  const kopfEnde = zeilen[feld.von].ende;
  if (wert.art === 'liste' && feld.liste?.form === 'fluss') {
    const { von, bis, liste } = feld.liste;
    const alt = feldText(feld, zeilen);
    const neu = feld.vorne + alt.slice(0, von) + flussSchreiben(liste, wert.eintraege) + alt.slice(bis);
    return zeilenAus(neu, zeilen.slice(feld.von, feld.bis + 1), ende);
  }
  if (wert.art === 'liste' && feld.liste?.form === 'block' && wert.eintraege.length > 0) {
    return blockSchreiben(feld, feld.liste, wert.eintraege, zeilen, ende);
  }
  // Einzeilig in der Kopfzeile; die Einträge einer Blockliste, die leer wird, entfallen.
  const roh = feld.rest;
  const skalar = yamlSkalar(feld.liste ? '' : roh);
  const kommentar = feld.liste ? kommentarVon(roh) : roh.slice(skalar.bis);
  const vor = (feld.liste ? '' : roh.slice(0, skalar.von)) || ' ';
  const inhalt = wert.art === 'liste' ? flussSchreiben(null, wert.eintraege) : wertSchreiben(wert, skalar.wert, feld.anfuehrung ?? '');
  const nach = kommentar.startsWith('#') ? ` ${kommentar}` : kommentar;
  return [{ inhalt: `${feld.vorne}${vor}${inhalt}${nach}`, ende: kopfEnde }, ...ohneWertZeilen(feld, zeilen)];
}

/** Rest der Kopfzeile und die Folgezeilen des Felds, mit `\n` verbunden (darin liegen `von` und `bis` einer Flussliste). */
function feldText(feld: Feld, zeilen: Zeile[]): string {
  return [feld.rest, ...zeilen.slice(feld.von + 1, feld.bis + 1).map((z) => z.inhalt)].join('\n');
}

/** Zeilen aus neuem Feldtext, mit den Zeilenenden der alten Zeilen; die letzte behält das Ende der letzten alten. */
function zeilenAus(text: string, alte: Zeile[], ende: string): Zeile[] {
  const inhalte = text.split('\n');
  return inhalte.map((inhalt, k) => ({ inhalt, ende: k === inhalte.length - 1 ? alte[alte.length - 1].ende : (alte[k]?.ende ?? ende) }));
}

/**
 * Zeilen unter der Kopfzeile, die nicht zum Wert gehören: eingerückte Kommentare und Leerzeilen dazwischen. Sie bleiben
 * stehen, wenn der Wert in die Kopfzeile kommt.
 */
function ohneWertZeilen(feld: Feld, zeilen: Zeile[]): Zeile[] {
  const lage = feld.liste;
  const eintraege = new Set(lage?.form === 'block' ? lage.eintraege.map((e) => e.zeile) : []);
  const zumWert = (k: number) => eintraege.has(k) || (lage?.form === 'fluss' && k <= lage.letzteZeile);
  return zeilen.slice(feld.von + 1, feld.bis + 1).filter((_, j) => !zumWert(feld.von + 1 + j));
}

/** Kommentar am Ende einer Kopfzeile mit dem Leerraum davor, sonst leer. */
function kommentarVon(rest: string): string {
  const m = /([ \t]*#.*)$/s.exec(rest);
  return m && ohneKommentar(rest) === '' ? m[1] : '';
}

/**
 * Blockliste: Zeilen der Einträge, die bleiben, stehen unverändert da (samt Kommentaren und Leerzeilen dazwischen),
 * herausgenommene entfallen, neue kommen hinter den letzten Eintrag, mit Einzug und Abstand des ersten.
 */
function blockSchreiben(feld: Feld, lage: Extract<ListenLage, { form: 'block' }>, eintraege: string[], zeilen: Zeile[], ende: string): Zeile[] {
  const behalten = new Set<number>();
  let n = 0;
  for (const eintrag of lage.eintraege) {
    if (n < eintraege.length && eintrag.wert === eintraege[n]) {
      behalten.add(eintrag.zeile);
      n++;
    }
  }
  const eintragsZeilen = new Set(lage.eintraege.map((e) => e.zeile));
  const neu = eintraege.slice(n).map((e) => ({ inhalt: `${lage.einzug}-${lage.abstand}${textSchreiben(e, '', { fluss: false, typtreu: true })}`, ende }));
  const letzte = Math.max(feld.von, ...behalten);
  const aus: Zeile[] = [];
  for (let k = feld.von; k <= feld.bis; k++) {
    if (!eintragsZeilen.has(k) || behalten.has(k)) aus.push(zeilen[k]);
    if (k === letzte) aus.push(...neu);
  }
  return aus;
}

/**
 * `[a, b]`: Einträge, die bleiben, stehen wörtlich da, jeder mit seinem Trenner zum nächsten (Abstand, Tabulator,
 * Zeilenumbruch); der Leerraum innen an den Klammern bleibt. Neue Einträge kommen ans Ende, mit `, ` oder `,`, wie die
 * Liste schon trennt, und in Anführungszeichen, wenn YAML sie sonst als Zahl, Ja/Nein oder Null läse.
 */
function flussSchreiben(alt: FlussListe | null, eintraege: string[]): string {
  if (eintraege.length === 0) return '[]';
  const liste = alt ?? { vor: '', nach: '', eintraege: [] };
  const trenner = liste.eintraege.some((e) => e.trenner !== '') && liste.eintraege.every((e) => !/\s/.test(e.trenner)) ? ',' : ', ';
  const teile: { roh: string; trenner: string }[] = [];
  for (const e of liste.eintraege) {
    if (teile.length < eintraege.length && e.wert === eintraege[teile.length]) teile.push({ roh: e.roh, trenner: e.trenner || trenner });
  }
  for (const e of eintraege.slice(teile.length)) teile.push({ roh: textSchreiben(e, '', { fluss: true, typtreu: true }), trenner });
  const innen = teile.map((t, k) => (k < teile.length - 1 ? t.roh + t.trenner : t.roh)).join('');
  return `[${liste.vor}${innen}${liste.nach}]`;
}

/**
 * Zeile eines neuen Felds. Ein Name, den YAML nicht als Text läse (`null`, `1e3`, `2026-01-01`, `on`), steht in
 * Anführungszeichen, sonst hieße der Schlüssel für YAML anders.
 */
function neueZeile(schluessel: string, wert: Wert): string {
  const name = textSchreiben(schluessel, '', { fluss: false, typtreu: true });
  return `${name}: ${wert.art === 'liste' ? flussSchreiben(null, wert.eintraege) : wertSchreiben(wert, '', '')}`;
}

/** Einzeiliger Wert; `vorher` ist der alte Wert, wie er dastand (Ja/Nein behält `true`, `True` oder `TRUE`). */
function wertSchreiben(wert: Exclude<Wert, { art: 'liste' }>, vorher: string, anfuehrung: '' | '"' | "'"): string {
  switch (wert.art) {
    case 'janein':
      return schreibweiseWie(wert.an ? 'true' : 'false', JA.test(vorher) || NEIN.test(vorher) ? vorher : '');
    case 'zahl':
    case 'datum':
      return wert.text;
    default:
      return textSchreiben(wert.text, anfuehrung, { fluss: false, typtreu: true });
  }
}

function schreibweiseWie(neu: string, vorbild: string): string {
  if (vorbild === '' || vorbild === vorbild.toLowerCase()) return neu;
  if (vorbild === vorbild.toUpperCase()) return neu.toUpperCase();
  return neu[0].toUpperCase() + neu.slice(1);
}

/**
 * Text als YAML-Skalar: in den vorgefundenen Anführungszeichen, sonst schlicht, wenn YAML ihn so wörtlich läse, sonst
 * in doppelten. `typtreu`: auch, wenn YAML ihn schlicht als Zahl, Ja/Nein, Null oder Datum läse. In Flusslisten
 * brauchen auch Komma und Klammern Anführungszeichen.
 */
function textSchreiben(text: string, anfuehrung: '' | '"' | "'", regel: { fluss: boolean; typtreu: boolean }): string {
  if (anfuehrung === "'" && !NICHT_DRUCKBAR.test(text)) return `'${text.replace(/'/g, "''")}'`;
  if (anfuehrung !== '' || brauchtAnfuehrung(text, regel)) return doppeltQuoten(text);
  return text;
}

/**
 * Zeichen, die nicht wörtlich im Vorspann stehen dürfen: Steuerzeichen, Zeilentrenner (YAML 1.1 bricht an U+0085, U+2028
 * und U+2029 die Zeile um), U+FFFE, U+FFFF und einzelne Hälften eines Ersatzpaars.
 */
const NICHT_DRUCKBAR = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** In doppelten Anführungszeichen; was nicht wörtlich stehen darf, als `\uXXXX` (JSON schreibt U+007F bis U+009F, U+2028 und U+2029 wörtlich). */
function doppeltQuoten(text: string): string {
  return JSON.stringify(text).replace(/[\u007f-\u009f\u2028\u2029\ufffe\uffff]/g, (z) => `\\u${z.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function brauchtAnfuehrung(text: string, regel: { fluss: boolean; typtreu: boolean }): boolean {
  if (text === '' || /^[ \t]|[ \t]$/.test(text) || NICHT_DRUCKBAR.test(text)) return true;
  if (/^[-?:](?:[ \t]|$)/.test(text) || /^[,[\]{}#&*!|>'"%@`]/.test(text)) return true;
  if (/:(?:[ \t]|$)/.test(text) || /[ \t]#/.test(text)) return true;
  if (regel.fluss && /[,[\]{}]/.test(text)) return true;
  return regel.typtreu && KEIN_TEXT.some((muster) => muster.test(text));
}

/**
 * Was gegen einen neuen Schlüssel spricht, sonst null. Erlaubt sind Namen, die YAML schlicht als Schlüssel liest: vorn ein
 * Buchstabe, eine Ziffer oder `_`, kein Doppelpunkt, kein `#`, kein Leerraum am Rand.
 */
export type SchluesselFehler = 'leer' | 'zeichen' | 'doppelt';

export function schluesselPruefen(name: string, vorhanden: readonly string[]): SchluesselFehler | null {
  if (name.trim() === '') return 'leer';
  if (name !== name.trim() || /[:#\r\n\t]/.test(name) || !/^[\p{L}\p{N}_]/u.test(name)) return 'zeichen';
  return vorhanden.includes(name) ? 'doppelt' : null;
}

/**
 * Zahl aus einer Eingabe (Komma oder Punkt als Dezimalzeichen) in einer Schreibweise, die YAML 1.1 und 1.2 als dieselbe
 * Zahl lesen; sonst null. Führende Nullen entfallen (`010` wäre in YAML 1.1 oktal 8, `08` dort Text), ein Exponent
 * bekommt Punkt und Vorzeichen (`1e3` wird `1.0e+3`, ohne beides liest YAML 1.1 Text).
 */
export function zahlAusEingabe(eingabe: string): string | null {
  const wert = eingabe.trim().replace(/^(-?\d+),(\d+)$/, '$1.$2');
  if (!ZAHL.test(wert)) return null;
  const [, vorzeichen, ganz, bruch = '', e, exponent] = /^([-+]?)(\d*)(\.\d*)?(?:([eE])([-+]?\d+))?$/.exec(wert)!;
  const vorn = vorzeichen + ganz.replace(/^0+(?=\d)/, '');
  if (!e) return vorn + bruch;
  const nachkomma = bruch.length > 1 ? bruch : '.0';
  return `${vorn}${nachkomma}${e}${/^[-+]/.test(exponent) ? '' : '+'}${exponent}`;
}
