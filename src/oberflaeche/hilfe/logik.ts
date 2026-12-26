/**
 * Hilfe als reine Logik ohne Browser und Zustand: liest die Hilfe-Dateien (Vorspann, Abschnitte,
 * Abdeckung), bereitet sie für die Anzeige auf, durchsucht die Abschnitte und löst Ziele von Links auf.
 *
 * Aufbereitung: Jeder Code-Zaun mit der Sprache `beispiel` wird zu echtem Markdown zwischen zwei Marken,
 * darunter ein Aufklapper "Schreibweise" (Behälter `:::details`) mit demselben Inhalt als Code. Die Marken sind HTML-Kommentare, die
 * der Editor als Rohblock liest; die Anzeige macht daraus den Beispielkasten. Kommentare der Abdeckung
 * (`<!-- deckt: ... -->`) entfallen in der Anzeige. Ein Bildvermerk (`<!-- bild: <kennung> | <Beschreibung> -->`,
 * bilder.ts) wird zur Bildmarke in einem eigenen Block, ein Vermerk ohne Kennung entfällt.
 *
 * Kapitel: Eine Seite mit `kapitel: <datei>` im Vorspann steht unter dieser Kapitelseite, eine Ebene tief
 * (`hilfeKapitel`); Navigation und die Unterseiten-Liste der Kapitelseite lesen dieselbe Gliederung.
 *
 * Jede Seite nennt ihre Beispiele in der Reihenfolge der Kästen (`beispiele`), mit genau dem Markdown aus dem Zaun
 * und dem Abschnitt, in dem es steht; "Ausprobieren" (ausprobieren.ts) öffnet daraus einen Entwurf.
 */
import { HILFE_KUERZEL, HILFE_START, type HilfeQuelle } from '../../inhalte/hilfe/index';
import { AnkerVergabe, ankerAusText } from '../../markdown/anker';
import { behaelterSchreiben, BEHAELTER_NAMEN, findeZaunzeile } from '../../markdown/behaelter';
import { ueberschriftInZeile } from '../../markdown/dialekt';
import { eigenschaftenLesen, einzeiligerText, seitenFelderLesen } from '../../markdown/eigenschaften';
import { vorspannLaenge } from '../../markdown/vorspann';
import { T } from '../../texte/huelle';
import { bildMarke, bildVermerkLesen } from './bilder';
import { sprache } from '../../sprachen/sprachen';

export const BEISPIEL_SPRACHE = 'beispiel';
export const BEISPIEL_ANFANG = '<!-- hilfe:beispiel -->';
export const BEISPIEL_ENDE = '<!-- /hilfe:beispiel -->';

/** Arten in einem deckt-Kommentar: Slash-Eintrag, Befehl im Register, Zeile einer Tabelle in FORMAT.md. */
export const ABDECKUNGS_ARTEN = ['slash', 'befehl', 'format'] as const;
export type AbdeckungsArt = (typeof ABDECKUNGS_ARTEN)[number];

export interface HilfeAbschnitt {
  titel: string;
  anker: string;
  ebene: number;
  /** Lesbarer Text des Abschnitts (für die Suche), ohne Schreibweise und Marken. */
  text: string;
  /** Kennungen aus den deckt-Kommentaren, etwa `slash:tabelle`. */
  deckt: string[];
  /**
   * Fester Anker aus `<!-- anker: name -->` unter der Überschrift: hängt nicht vom Wortlaut ab und ist in
   * jeder Sprache gleich; Ziel für Verweise aus dem Code.
   */
  fest?: string;
}

/** Ein Beispiel der Hilfe: das Markdown aus dem Zaun `beispiel` und der Titel seines Abschnitts. */
export interface HilfeBeispiel {
  markdown: string;
  /** Überschrift, unter der das Beispiel steht; vor der ersten Überschrift der Titel der Seite. */
  abschnitt: string;
}

export interface HilfeSeite {
  datei: string;
  titel: string;
  icon: string;
  reihenfolge: number;
  /** Datei der Kapitelseite (Vorspann `kapitel: <datei>`), unter der diese Seite steht; null für eine Seite oben. */
  kapitel: string | null;
  /** Markdown für den Editor: ohne Vorspann und Vermerke, Beispiele aufbereitet. */
  inhalt: string;
  abschnitte: HilfeAbschnitt[];
  /** Beispiele in der Reihenfolge ihrer Kästen. */
  beispiele: HilfeBeispiel[];
  /** Teil des Malbuchs, unter dem die Seite in der Navigation steht. */
  teil?: string;
  /** Der Text ist noch nicht geladen, nur Titel und Überschriften stehen da. */
  ausstehend?: boolean;
}

// ---------- Code-Zäune ----------

interface Zaun {
  zeichen: string;
  laenge: number;
  sprache: string;
}

function zaunAnfang(zeile: string): Zaun | null {
  const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(zeile);
  if (!m || (m[1][0] === '`' && m[2].includes('`'))) return null;
  return { zeichen: m[1][0], laenge: m[1].length, sprache: m[2].trim().split(/\s+/)[0] ?? '' };
}

function zaunEnde(zeile: string, zaun: Zaun): boolean {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(zeile);
  return !!m && m[1][0] === zaun.zeichen && m[1].length >= zaun.laenge;
}

/** Index der Zeile, die den Zaun ab `anfang` schließt; ohne Ende die Zeilenzahl (Zaun bis zum Schluss). */
function zaunSchluss(zeilen: string[], anfang: number, zaun: Zaun): number {
  let i = anfang + 1;
  while (i < zeilen.length && !zaunEnde(zeilen[i], zaun)) i++;
  return i;
}

// ---------- Aufbereitung ----------

function ohneRaenderLeer(zeilen: string[]): string[] {
  let von = 0;
  let bis = zeilen.length;
  while (von < bis && !zeilen[von].trim()) von++;
  while (bis > von && !zeilen[bis - 1].trim()) bis--;
  return zeilen.slice(von, bis);
}

/** Zaun für die Schreibweise, der keine Zeile des Inhalts beendet (Tilden, länger als jede im Inhalt). */
function schreibweiseZaun(inhalt: string[]): string {
  const laengste = Math.max(0, ...inhalt.map((z) => /^ {0,3}(~{3,})/.exec(z)?.[1].length ?? 0));
  return '~'.repeat(Math.max(3, laengste + 1));
}

function beispielBlock(roh: string[]): string[] {
  const inhalt = ohneRaenderLeer(roh);
  const zaun = schreibweiseZaun(inhalt);
  // Der Behälter ist länger als jeder Zaun im Beispiel (etwa ein Aufklapper darin), auch im Code.
  const schreibweise = behaelterSchreiben(BEHAELTER_NAMEN.aufklapper, T.hilfe.schreibweise, [`${zaun}markdown`, ...inhalt, zaun].join('\n'));
  return ['', BEISPIEL_ANFANG, '', ...inhalt, '', ...schreibweise.split('\n'), '', BEISPIEL_ENDE, ''];
}

/** Wandelt jeden Zaun `beispiel` in Beispiel und Schreibweise um; alles andere bleibt Zeile für Zeile. */
export function beispieleUmwandeln(text: string): string {
  const zeilen = text.replace(/\r\n?/g, '\n').split('\n');
  const aus: string[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    const zaun = zaunAnfang(zeilen[i]);
    if (!zaun) {
      aus.push(zeilen[i]);
      continue;
    }
    const ende = zaunSchluss(zeilen, i, zaun);
    if (zaun.sprache === BEISPIEL_SPRACHE) aus.push(...beispielBlock(zeilen.slice(i + 1, ende)));
    else aus.push(...zeilen.slice(i, ende + 1));
    i = ende;
  }
  return aus.join('\n');
}

/** Markdown eines Beispiels, wie es im Kasten steht: ohne leere Ränder, mit Zeilenende am Schluss. */
function beispielMarkdown(roh: string[]): string {
  return `${ohneRaenderLeer(roh).join('\n')}\n`;
}

/**
 * Die Beispiele eines Seitenrumpfs (ohne Vorspann) in der Reihenfolge, in der `beispieleUmwandeln` ihre Kästen
 * setzt; `seitenTitel` gilt für Beispiele vor der ersten Überschrift.
 */
export function beispieleLesen(rumpf: string, seitenTitel: string): HilfeBeispiel[] {
  const zeilen = rumpf.replace(/\r\n?/g, '\n').split('\n');
  const liste: HilfeBeispiel[] = [];
  let abschnitt = seitenTitel;
  for (let i = 0; i < zeilen.length; i++) {
    const zaun = zaunAnfang(zeilen[i]);
    if (!zaun) {
      const kopf = UEBERSCHRIFT.exec(zeilen[i]);
      if (kopf) abschnitt = ueberschriftText(kopf[2]);
      continue;
    }
    const ende = zaunSchluss(zeilen, i, zaun);
    if (zaun.sprache === BEISPIEL_SPRACHE) liste.push({ markdown: beispielMarkdown(zeilen.slice(i + 1, ende)), abschnitt });
    i = ende;
  }
  return liste;
}

const VERMERK = /^\s*<!--\s*(deckt|bild|anker)\s*:/;
const FESTER_ANKER = /^\s*<!--\s*anker\s*:\s*([\w-]+)\s*-->\s*$/;

/** Entfernt deckt-Vermerke außerhalb von Code (auch über mehrere Zeilen); Bildvermerke werden zu Bildmarken. */
export function vermerkeEntfernen(text: string): string {
  const zeilen = text.split('\n');
  const aus: string[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    const zaun = zaunAnfang(zeilen[i]);
    if (zaun) {
      const ende = zaunSchluss(zeilen, i, zaun);
      aus.push(...zeilen.slice(i, ende + 1));
      i = ende;
      continue;
    }
    if (VERMERK.test(zeilen[i])) {
      let kommentar = zeilen[i];
      while (i + 1 < zeilen.length && !zeilen[i].includes('-->')) kommentar += `\n${zeilen[++i]}`;
      const bild = /^\s*<!--\s*bild\s*:([\s\S]*?)-->/.exec(kommentar);
      const vermerk = bild ? bildVermerkLesen(bild[1]) : null;
      if (vermerk) aus.push('', bildMarke(vermerk), '');
      continue;
    }
    aus.push(zeilen[i]);
  }
  return aus.join('\n');
}

/** Text unter dem Vorspann, ohne BOM und mit Zeilenende LF. */
function ohneVorspann(text: string): string {
  const einheitlich = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  return einheitlich.slice(vorspannLaenge(einheitlich));
}

/** Markdown für die Anzeige im Editor. */
export function hilfeAufbereiten(text: string): string {
  return vermerkeEntfernen(beispieleUmwandeln(ohneVorspann(text)));
}

// ---------- Abdeckung ----------

/** Kennungen eines deckt-Kommentars; Zeilennamen aus FORMAT.md dürfen selbst Kommas enthalten. */
export function abdeckungLesen(kommentar: string): string[] {
  return kommentar
    .split(new RegExp(`,\\s*(?=(?:${ABDECKUNGS_ARTEN.join('|')}):)`))
    .map((teil) => teil.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

/** Alle Kennungen aus allen deckt-Kommentaren einer Datei. */
export function abdeckungDerDatei(text: string): string[] {
  return [...text.matchAll(/<!--\s*deckt\s*:([\s\S]*?)-->/g)].flatMap((m) => abdeckungLesen(m[1]));
}

// ---------- Abschnitte ----------

const UEBERSCHRIFT = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;

/** Überschriftentext wie in `logik/text.ts`, damit Anker und Editor übereinstimmen. */
function ueberschriftText(roh: string): string {
  return roh.replace(/[*_`~=]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2');
}

/** Lesbarer Text einer Zeile für die Suche: ohne Zeichen der Schreibweise, Tags und Links. */
function lesbar(zeile: string): string {
  return zeile
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:>\s*)*(?:\[![a-z]+\]\s*)?(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/, '')
    .replace(/[*_`~=^$|#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Abschnitte einer aufbereiteten Seite (mit Vermerken): jede Überschrift außerhalb von Beispielen beginnt einen.
 * Anker vergibt dieselbe Regel wie der Editor über alle Überschriften, auch die in Beispielen.
 */
export function abschnitteLesen(aufbereitet: string): HilfeAbschnitt[] {
  const zeilen = aufbereitet.split('\n');
  const vergabe = new AnkerVergabe();
  const liste: HilfeAbschnitt[] = [];
  const texte: string[][] = [];
  let imBeispiel = false;
  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i];
    const zaun = zaunAnfang(zeile);
    if (zaun) {
      i = zaunSchluss(zeilen, i, zaun);
      continue;
    }
    if (zeile.trim() === BEISPIEL_ANFANG) imBeispiel = true;
    else if (zeile.trim() === BEISPIEL_ENDE) imBeispiel = false;
    // Wie im Editor zählen auch Aufklapper mit Überschrift als Titel.
    const kopf = ueberschriftInZeile(zeile);
    if (kopf) {
      const titel = ueberschriftText(kopf.text);
      const anker = vergabe.anker(titel);
      if (!imBeispiel) {
        liste.push({ titel, anker, ebene: kopf.ebene, text: '', deckt: [] });
        texte.push([]);
        continue;
      }
    }
    const aktuell = liste.length - 1;
    if (aktuell < 0) continue;
    const fest = FESTER_ANKER.exec(zeile);
    if (fest) {
      liste[aktuell].fest = fest[1];
      continue;
    }
    if (/^\s*<!--\s*deckt\s*:/.test(zeile)) {
      let kommentar = zeile;
      while (!kommentar.includes('-->') && i + 1 < zeilen.length) kommentar += `\n${zeilen[++i]}`;
      liste[aktuell].deckt.push(...abdeckungDerDatei(kommentar));
      continue;
    }
    // Titel und Zäune des Aufklappers "Schreibweise" (und der Aufklapper im Beispiel) gehören nicht zum Inhalt.
    if (imBeispiel && (/^\s*<summary>/i.test(zeile) || findeZaunzeile(zeile))) continue;
    const text = lesbar(zeile);
    if (text) texte[aktuell].push(text);
  }
  return liste.map((a, i) => ({ ...a, text: texte[i].join(' ') }));
}

// ---------- Seiten ----------

/** Felder des Vorspanns einer Hilfe-Datei, gelesen wie die Eigenschaften jeder Seite. */
function hilfeFelder(text: string): { titel?: string; icon?: string; reihenfolge: number; kapitel: string | null } {
  const lesung = eigenschaftenLesen(text);
  const wert = (schluessel: string) => (lesung.gueltig ? einzeiligerText(lesung.liste.find((e) => e.schluessel === schluessel)?.wert) : undefined);
  const felder = seitenFelderLesen(text);
  return { titel: felder.titel?.text, icon: felder.symbol, reihenfolge: Number(wert('reihenfolge') ?? NaN), kapitel: wert('kapitel') || null };
}

export function hilfeSeiteBauen(quelle: HilfeQuelle): HilfeSeite {
  const rumpf = ohneVorspann(quelle.text);
  const { titel, icon, reihenfolge, kapitel } = hilfeFelder(quelle.text);
  const mitVermerken = beispieleUmwandeln(rumpf);
  return {
    datei: quelle.datei,
    titel: titel || quelle.datei,
    icon: icon ?? '',
    reihenfolge: Number.isFinite(reihenfolge) ? reihenfolge : quelle.datei === HILFE_START ? 0 : 1000,
    kapitel: kapitel && kapitel !== quelle.datei ? kapitel : null,
    inhalt: vermerkeEntfernen(mitVermerken),
    abschnitte: abschnitteLesen(mitVermerken),
    beispiele: beispieleLesen(rumpf, titel || quelle.datei),
  };
}

/** Die Seite der Tastenkürzel gibt es immer: ohne eigene Datei zeigt sie nur die Übersicht. */
function kuerzelSeite(): HilfeSeite {
  return { datei: HILFE_KUERZEL, titel: T.kuerzel.titel, icon: '⌨️', reihenfolge: 900, kapitel: null, inhalt: '', abschnitte: [], beispiele: [] };
}

// ---------- Ausgabe ----------
// Was nur MarkdownCraft Pro kann (Sync-Dienst, zentrale Speicher, Anbindungen, App für den Rechner), steht in der Hilfe
// gekennzeichnet; MarkdownCraft Basic zeigt es nicht, so nennt die Hilfe nie, was fehlt (src/ausgabe).
//   ganze Seite:  `ausgabe: pro` im Vorspann
//   Abschnitt:    Zeilen zwischen `<!-- ausgabe: pro -->` und `<!-- /ausgabe -->`, je auf eigener Zeile
//   Gegenstück:   Zeilen zwischen `<!-- ausgabe: basic -->` und `<!-- /ausgabe -->` gelten nur in Basic, etwa ein
//                 Satz, der in Pro mehr Speicher nennt

const MARKE_ANFANG = /^\s*<!--\s*ausgabe\s*:\s*(pro|basic)\s*-->\s*$/;
const MARKE_ENDE = /^\s*<!--\s*\/ausgabe\s*-->\s*$/;

/** Text für eine Ausgabe: gekennzeichnete Zeilen der eigenen Ausgabe ohne die Marken, die der anderen fallen weg. */
export function ausgabeFiltern(text: string, pro: boolean): string {
  const aus: string[] = [];
  let nur: 'pro' | 'basic' | null = null;
  for (const zeile of text.split('\n')) {
    const anfang = MARKE_ANFANG.exec(zeile);
    if (anfang) nur = anfang[1] as 'pro' | 'basic';
    else if (MARKE_ENDE.test(zeile)) nur = null;
    else if (nur === null || (nur === 'pro') === pro) aus.push(zeile);
  }
  return aus.join('\n');
}

/** Die Hilfe einer Ausgabe: ohne Seiten und Abschnitte, die nur Pro gelten, wenn es kein Pro ist. */
export function hilfeFuerAusgabe(quellen: HilfeQuelle[], pro: boolean): HilfeQuelle[] {
  return quellen
    .filter((q) => {
      if (pro) return true;
      const lesung = eigenschaftenLesen(q.text);
      return !(lesung.gueltig && einzeiligerText(lesung.liste.find((e) => e.schluessel === 'ausgabe')?.wert) === 'pro');
    })
    .map((q) => ({ ...q, text: ausgabeFiltern(q.text, pro) }));
}

/** Alle Seiten der Hilfe nach `reihenfolge`, dann Titel. */
export function hilfeSeitenBauen(quellen: HilfeQuelle[]): HilfeSeite[] {
  const seiten = quellen.map(hilfeSeiteBauen);
  if (!seiten.some((s) => s.datei === HILFE_KUERZEL)) seiten.push(kuerzelSeite());
  return seiten.sort((a, b) => a.reihenfolge - b.reihenfolge || a.titel.localeCompare(b.titel, sprache()));
}

// ---------- Kapitel ----------

/** Eine Seite oben in der Hilfe mit den Seiten ihres Kapitels (leer für eine Seite ohne Unterseiten). */
export interface HilfeKapitel {
  seite: HilfeSeite;
  unterseiten: HilfeSeite[];
}

/**
 * Gliederung der Hilfe in einer Ebene: Eine Seite steht unter ihrem Kapitel, wenn es die Kapitelseite gibt und diese
 * selbst oben steht; sonst steht sie oben. Reihenfolge wie in `seiten` (nach `reihenfolge`, dann Titel).
 */
export function hilfeKapitel(seiten: HilfeSeite[]): HilfeKapitel[] {
  const oben = (s: HilfeSeite) => !s.kapitel || !seiten.some((k) => k.datei === s.kapitel && !k.kapitel);
  return seiten.filter(oben).map((seite) => ({ seite, unterseiten: seiten.filter((s) => !oben(s) && s.kapitel === seite.datei) }));
}

/** Das Kapitel, zu dem `datei` gehört: als Kapitelseite selbst oder als eine seiner Unterseiten. */
export function kapitelVon(kapitel: HilfeKapitel[], datei: string): HilfeKapitel | undefined {
  return kapitel.find((k) => k.seite.datei === datei || k.unterseiten.some((s) => s.datei === datei));
}

// ---------- Suche ----------

export interface HilfeTreffer {
  seite: HilfeSeite;
  /** Fehlt bei Treffern im Seitentitel. */
  abschnitt?: HilfeAbschnitt;
  ausschnitt: string;
  punkte: number;
}

/** Klein, ohne Akzente (ä findet a, ß bleibt), damit "uberschrift" auch "Überschrift" findet. */
export function suchForm(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function ausschnitt(text: string, wort: string, laenge = 110): string {
  const stelle = suchForm(text).indexOf(wort);
  if (stelle < 0 || text.length <= laenge) return text.slice(0, laenge) + (text.length > laenge ? ' ...' : '');
  const von = Math.max(0, stelle - 30);
  const stueck = text.slice(von, von + laenge);
  return `${von > 0 ? '... ' : ''}${stueck}${von + laenge < text.length ? ' ...' : ''}`;
}

/**
 * Sucht in Titeln und Texten aller Abschnitte; jedes Wort der Anfrage muss vorkommen. Treffer im Titel zählen
 * mehr als im Text, Wortanfänge mehr als Stellen mitten im Wort.
 */
export function hilfeSuchen(seiten: HilfeSeite[], anfrage: string, hoechstens = 40): HilfeTreffer[] {
  const woerter = suchForm(anfrage).split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return [];
  const treffer: HilfeTreffer[] = [];
  const bewerten = (titel: string, text: string): number => {
    const t = suchForm(titel);
    const x = suchForm(text);
    let summe = 0;
    for (const wort of woerter) {
      const anfang = new RegExp(`(^|[^\\p{L}\\p{N}])${wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
      const punkte = anfang.test(t) ? 30 : t.includes(wort) ? 15 : anfang.test(x) ? 6 : x.includes(wort) ? 3 : 0;
      if (punkte === 0) return 0;
      summe += punkte;
    }
    return summe;
  };
  for (const seite of seiten) {
    const p = bewerten(seite.titel, '');
    if (p > 0) treffer.push({ seite, ausschnitt: '', punkte: p + 5 });
    for (const abschnitt of seite.abschnitte) {
      const punkte = bewerten(abschnitt.titel, abschnitt.text);
      if (punkte > 0) treffer.push({ seite, abschnitt, ausschnitt: ausschnitt(abschnitt.text, woerter[0]), punkte });
    }
  }
  return treffer.sort((a, b) => b.punkte - a.punkte).slice(0, hoechstens);
}

// ---------- Ziele ----------

export interface HilfeZiel {
  datei: string;
  anker?: string;
}

function entschluesselt(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function seiteFinden(seiten: HilfeSeite[], name: string): HilfeSeite | undefined {
  const gesucht = suchForm(name.trim().replace(/\.md$/i, '').replace(/^\.\//, ''));
  return seiten.find((s) => suchForm(s.datei) === gesucht) ?? seiten.find((s) => suchForm(s.titel) === gesucht);
}

/**
 * Ziel eines Links in der Hilfe: `#anker` (auf der Seite `aktuell`), `datei.md#anker`, `datei`, `/~hilfe/datei#anker`,
 * `/~malbuch/kapitel#anker` oder ein Wiki-Ziel `[[Titel#Anker]]` (Seitentitel oder Dateiname). Null, wenn keine Hilfe-Seite passt.
 */
export function hilfeZielAufloesen(seiten: HilfeSeite[], ziel: string, aktuell: string): HilfeZiel | null {
  const voll = entschluesselt(ziel.trim())
    .replace(/^\/?~malbuch\/(?=[^#])/, '/~hilfe/malbuch-')
    .replace(/^\/?~malbuch(?=\/?(?:$|#))/, '/~hilfe/malbuch');
  const imBereich = /^\/?~hilfe(?:\/|$|#)/.test(voll);
  const roh = imBereich ? voll.replace(/^\/?~hilfe\/?/, '') : voll;
  const raute = roh.indexOf('#');
  const name = raute < 0 ? roh : roh.slice(0, raute);
  const ankerRoh = raute < 0 ? '' : roh.slice(raute + 1);
  const seite = name ? seiteFinden(seiten, name) : seiten.find((s) => s.datei === (imBereich ? HILFE_START : aktuell));
  if (!seite) return null;
  const anker = ankerRoh ? ankerFinden(seite, ankerRoh) : undefined;
  return { datei: seite.datei, ...(anker ? { anker } : {}) };
}

/** Anker wie geschrieben, ein fester Anker, sonst aus dem Überschriftentext gebildet (`[[Seite#Fett und kursiv]]`). */
export function ankerFinden(seite: HilfeSeite, anker: string): string {
  if (seite.abschnitte.some((a) => a.anker === anker)) return anker;
  const fest = seite.abschnitte.find((a) => a.fest === anker);
  if (fest) return fest.anker;
  const gebildet = ankerAusText(anker);
  return seite.abschnitte.find((a) => a.anker === gebildet || suchForm(a.titel) === suchForm(anker))?.anker ?? gebildet;
}
