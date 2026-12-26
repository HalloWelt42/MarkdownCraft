/**
 * Links setzen, ändern, entfernen und Seitenlinks einfügen. Reine Editor-Operationen ohne Oberfläche.
 * Interne Links sind immer Wiki-Links `[[Ziel]]` bzw. `[[Ziel|Text]]`; aufgelöst wird beim Anzeigen
 * und Klicken (docs/FORMAT.md).
 */
import { getMarkRange, type Editor, type Range } from '@tiptap/core';
import type { EditorKontext, LinkOeffnen, SeitenTreffer } from '../vertrag';
import { istAdresse } from '../../kern/begriffe/aufloesung';
import type { LinkZiel as AufgeloestesZiel } from '../../kern/vertrag';
import { wikiZielZerlegen } from '../../markdown/dialekt';
import { seitenAnlegbar, seitenLink } from '../erweiterungen/basis/links';
import { T } from '../../texte/editor-menues';
import { falten, punkte } from './suche';

/** Überschrift einer Seite (für `[[Seite#`). */
export interface Abschnitt {
  text: string;
  anker: string;
  ebene: number;
}

/**
 * Eintrag einer Seiten- oder Linkliste. `text` ist der eigene sichtbare Text nach `|`;
 * ohne ihn steht der Titel (Seite, Begriff) bzw. die Überschrift (Abschnitt) im Text.
 */
export type LinkVorschlag =
  | { art: 'adresse'; href: string }
  | { art: 'seite'; treffer: SeitenTreffer; text?: string }
  /** `treffer` null: Abschnitt der aktuellen Seite (`[[#`). */
  | { art: 'abschnitt'; treffer: SeitenTreffer | null; abschnitt: Abschnitt; text?: string }
  | { art: 'begriff'; name: string; ort: string; text?: string }
  | { art: 'anlegen'; titel: string; text?: string };

const SCHEMA_ADRESSE = /^(https?:\/\/|mailto:|tel:|ftp:\/\/)\S+$/i;
const RELATIV_ODER_ANKER = /^(#|\.{1,2}\/|\/)\S*$/;
const DOMAIN = /^(www\.)?[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/iu;

/** Wird der Text als Adresse verstanden? Liefert die Adresse (mit https:// ergänzt) oder null. */
export function adresseAus(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  if (SCHEMA_ADRESSE.test(t) || RELATIV_ODER_ANKER.test(t)) return t;
  if (/\.md(#\S*)?$/i.test(t)) return t;
  if (DOMAIN.test(t)) return `https://${t}`;
  return null;
}

/** Eingabe der Seitensuche: Ziel, optional Abschnitt nach `#` und eigener Text nach `|`. */
export interface Anfrage {
  ziel: string;
  /** Gesetzt, sobald ein `#` getippt ist: Seite davor, Suche im Abschnitt danach. */
  abschnitt?: { seite: string; suche: string };
  text?: string;
}

export function anfrageZerlegen(roh: string): Anfrage {
  const strich = roh.indexOf('|');
  const links = (strich < 0 ? roh : roh.slice(0, strich)).trim();
  const text = strich < 0 ? undefined : roh.slice(strich + 1).trim() || undefined;
  const raute = links.indexOf('#');
  // "https://x.de/#a" ist eine Adresse, kein Abschnitt; "#anker" allein ist ein Abschnitt der eigenen Seite.
  if (raute < 0 || (raute > 0 && adresseAus(links))) return { ziel: links, text };
  return { ziel: links, text, abschnitt: { seite: links.slice(0, raute).trim(), suche: links.slice(raute + 1).trim() } };
}

const gleich = (a: string, b: string) => falten(a) === falten(b);

function sicher<E>(f: () => E, ersatz: E): E {
  try {
    return f();
  } catch (fehler) {
    console.error(fehler);
    return ersatz;
  }
}

function seitenSuchen(kontext: EditorKontext, anfrage: string): SeitenTreffer[] {
  return sicher(() => kontext.seitenSuchen(anfrage), []);
}

function aufloesen(kontext: EditorKontext, ziel: string): AufgeloestesZiel | null {
  if (!kontext.linkAufloesen) return null;
  return sicher(() => kontext.linkAufloesen!(ziel), null);
}

/** Beste Treffer zuerst: die Hülle sucht unscharf, hier zählt die Nähe zum getippten Titel. */
function seitenOrdnen(seiten: SeitenTreffer[], anfrage: string): SeitenTreffer[] {
  return seiten
    .map((s, i) => ({ s, i, p: gleich(s.titel, anfrage) ? Infinity : punkte({ titel: s.titel, suchwoerter: [], beschreibung: '' }, anfrage) }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.s);
}

/** Wohin ein aufgelöstes Ziel führt, kurz für die Liste. */
function zielBeschreibung(ziel: AufgeloestesZiel): string {
  if (ziel.art === 'extern') return ziel.adresse;
  if (ziel.art === 'fehlt') return ziel.ziel;
  return ziel.pfad.replace(/\.md$/i, '').replace(/\//g, ' / ');
}

function abschnittVorschlaege(a: NonNullable<Anfrage['abschnitt']>, text: string | undefined, kontext: EditorKontext, grenze: number): LinkVorschlag[] {
  let treffer: SeitenTreffer | null = null;
  let pfad = kontext.seitenPfad();
  if (a.seite) {
    const seiten = seitenSuchen(kontext, a.seite);
    treffer = seiten.find((s) => gleich(s.titel, a.seite)) ?? seiten[0] ?? null;
    pfad = treffer?.pfad;
  }
  if (!pfad || !kontext.abschnitte) return [];
  const alle = sicher(() => kontext.abschnitte!(pfad), []);
  const passend = a.suche ? alle.filter((x) => punkte({ titel: x.text, suchwoerter: [x.anker], beschreibung: '' }, a.suche) > 0) : alle;
  return passend.slice(0, grenze).map((abschnitt) => ({ art: 'abschnitt' as const, treffer, abschnitt, text }));
}

/**
 * Vorschläge für die Seitensuche (`[[`, `@`, Link-Fenster). Reihenfolge: Adresse, "Neue Seite anlegen"
 * (nur ohne genauen Treffer und wo sich Seiten anlegen lassen), Begriff, Seiten. Ohne Eingabe liefert die Hülle ihre Auswahl
 * (zuletzt geöffnete Seiten).
 */
export function linkVorschlaege(roh: string, kontext: EditorKontext, grenze = 8, mitAdresse = true): LinkVorschlag[] {
  const anfrage = anfrageZerlegen(roh);
  const { ziel, text } = anfrage;
  if (anfrage.abschnitt) return abschnittVorschlaege(anfrage.abschnitt, text, kontext, grenze);
  const adresse = mitAdresse ? adresseAus(ziel) : null;
  if (adresse) return [{ art: 'adresse', href: adresse }];
  const seiten = (ziel ? seitenOrdnen(seitenSuchen(kontext, ziel), ziel) : seitenSuchen(kontext, '')).slice(0, grenze);
  const liste: LinkVorschlag[] = [];
  const aufgeloest = ziel ? aufloesen(kontext, ziel) : null;
  const begriff = aufgeloest && aufgeloest.art !== 'fehlt' && aufgeloest.ueber ? aufgeloest.ueber.name : null;
  const genau = seiten.some((s) => gleich(s.titel, ziel)) || (aufgeloest !== null && aufgeloest.art !== 'fehlt');
  if (ziel && !genau && seitenAnlegbar(kontext)) liste.push({ art: 'anlegen', titel: ziel, text });
  if (begriff && aufgeloest) liste.push({ art: 'begriff', name: begriff, ort: zielBeschreibung(aufgeloest), text });
  liste.push(...seiten.map((treffer) => ({ art: 'seite' as const, treffer, text })));
  return liste;
}

/** Vorauswahl: der erste Treffer; "Neue Seite anlegen" nur, wenn nichts anderes passt. Enter legt so nie ungewollt eine Datei an. */
export function vorwahl(liste: LinkVorschlag[]): number {
  const i = liste.findIndex((v) => v.art !== 'anlegen');
  return i < 0 ? 0 : i;
}

/** Bereich des Links an der Auswahl, sonst die Auswahl selbst (leer: null). */
export function linkBereich(editor: Editor): Range | null {
  const typ = editor.schema.marks.link;
  const { from, to, empty, $from } = editor.state.selection;
  if (typ) {
    const bereich = getMarkRange($from, typ);
    if (bereich && bereich.from <= from && bereich.to >= to) return bereich;
  }
  return empty ? null : { from, to };
}

/** Ziel eines Links: Adresse und Schreibweise in der Datei (`wiki` für `[[...]]`, sonst null). */
export interface LinkZiel {
  href: string;
  schreibweise: 'wiki' | null;
}

const wikiZiel = (href: string): LinkZiel => ({ href, schreibweise: 'wiki' });
const adressZiel = (href: string): LinkZiel => ({ href, schreibweise: null });

/** Ziel und sichtbarer Text eines Vorschlags (ohne "anlegen", das erst nach dem Anlegen feststeht). */
export function vorschlagsZiel(kontext: EditorKontext, v: Exclude<LinkVorschlag, { art: 'anlegen' }>): { ziel: LinkZiel; text: string } {
  switch (v.art) {
    case 'adresse':
      return { ziel: adressZiel(v.href), text: v.href };
    case 'seite':
      return { ziel: seitenLink(kontext, v.treffer), text: v.text ?? v.treffer.titel };
    case 'abschnitt':
      return { ziel: v.treffer ? seitenLink(kontext, v.treffer, v.abschnitt.anker) : wikiZiel(`#${v.abschnitt.anker}`), text: v.text ?? v.abschnitt.text };
    case 'begriff':
      return { ziel: wikiZiel(v.name), text: v.text ?? v.name };
  }
}

/** Wohin ein Wiki-Ziel führt: Adresse für `kontext.linkOeffnen` oder eine Meldung, wenn es fehlt. */
function wikiAdresse(kontext: EditorKontext, href: string): string | null {
  const { seite, anker } = wikiZielZerlegen(href);
  if (!seite) return `#${anker ?? ''}`;
  const ziel = aufloesen(kontext, href);
  if (ziel) {
    if (ziel.art === 'extern') return ziel.adresse;
    if (ziel.art === 'seite') return kontext.linkAufSeite(ziel.pfad, ziel.anker);
    if (ziel.art === 'handschrift') return kontext.linkAufSeite(ziel.pfad);
    return null;
  }
  const treffer = seitenSuchen(kontext, seite);
  const passend = treffer.find((t) => gleich(t.titel, seite)) ?? treffer[0];
  return passend ? kontext.linkAufSeite(passend.pfad, anker) : null;
}

/** Öffnet einen Link über die Hülle; Wiki-Ziele löst `kontext.linkAufloesen` auf, sonst die Seitensuche. */
export function linkOeffnen(kontext: EditorKontext, ziel: LinkZiel, optionen?: LinkOeffnen): void {
  if (!ziel.href) return;
  const oeffnen = (href: string) => (optionen ? kontext.linkOeffnen(href, optionen) : kontext.linkOeffnen(href));
  if (ziel.schreibweise !== 'wiki') return oeffnen(ziel.href);
  const adresse = wikiAdresse(kontext, ziel.href);
  if (adresse === null) return kontext.melden(T.link.seiteFehlt(wikiZielZerlegen(ziel.href).seite), 'fehler');
  oeffnen(adresse);
}

/** Führt der Link in den Bereich (Seite, Notiz), so dass er in einem neuen Tab öffnen kann? */
export function linkInNeuemTabMoeglich(kontext: EditorKontext, ziel: LinkZiel): boolean {
  if (!ziel.href || !kontext.neuerTabMoeglich?.()) return false;
  const adresse = ziel.schreibweise === 'wiki' ? wikiAdresse(kontext, ziel.href) : ziel.href;
  return adresse !== null && !istAdresse(adresse) && !adresse.startsWith('#');
}

/** Ziel des Links an der Auswahl. */
export function linkZielAnAuswahl(editor: Editor): LinkZiel {
  const attrs = editor.getAttributes('link');
  return { href: typeof attrs.href === 'string' ? attrs.href : '', schreibweise: attrs.schreibweise === 'wiki' ? 'wiki' : null };
}

/** Setzt den Link auf den Bereich; ein vorhandener Link verliert dabei seine alte Schreibweise. */
export function linkSetzen(editor: Editor, bereich: Range, ziel: LinkZiel): void {
  editor.chain().focus().setTextSelection(bereich).unsetMark('link').setMark('link', { ...ziel }).setTextSelection(bereich.to).run();
}

export function linkEntfernen(editor: Editor, bereich: Range): void {
  editor.chain().focus().setTextSelection(bereich).unsetLink().setTextSelection(bereich.to).run();
}

/** Ersetzt den Bereich durch den verlinkten Text und ein Leerzeichen dahinter. */
export function verlinktenTextEinfuegen(editor: Editor, bereich: Range, text: string, ziel: LinkZiel): void {
  editor
    .chain()
    .focus()
    .insertContentAt(bereich, [
      { type: 'text', text, marks: [{ type: 'link', attrs: { ...ziel } }] },
      { type: 'text', text: ' ' },
    ])
    .run();
}

/**
 * Führt einen Vorschlag aus. Bei `ersetzen` wird der Bereich durch den sichtbaren Text ersetzt (Eingabe "[[", "@"),
 * sonst bekommt der vorhandene Text den Link (Link-Fenster).
 */
export async function vorschlagAnwenden(editor: Editor, bereich: Range, vorschlag: LinkVorschlag, kontext: EditorKontext, ersetzen: boolean): Promise<void> {
  if (vorschlag.art === 'anlegen') return seiteAnlegenUndVerlinken(editor, bereich, vorschlag, kontext, ersetzen);
  const { ziel, text } = vorschlagsZiel(kontext, vorschlag);
  if (ersetzen) verlinktenTextEinfuegen(editor, bereich, text, ziel);
  else linkSetzen(editor, bereich, ziel);
}

/**
 * Setzt erst den Text, damit Weiterschreiben nicht auf eine langsame Hülle wartet, und hängt den Link an,
 * sobald `anlegen` Erfolg meldet und der Text noch dasteht. Gemeinsam für "Seite anlegen" und "Als Begriff anlegen".
 */
export async function anlegenUndVerlinken(
  editor: Editor,
  bereich: Range,
  text: string,
  ersetzen: boolean,
  anlegen: () => Promise<string | null>,
  /** `fehler` fehlt, wenn ein Nein der Hülle kein Fehler ist (Abbruch der Zielwahl beim Begriff). */
  meldungen: { fehler?: string; textGeaendert: string },
  kontext: EditorKontext,
): Promise<boolean> {
  let ziel = bereich;
  if (ersetzen) {
    // Als Textknoten, nicht als Zeichenkette: die würde als HTML gelesen ("<b>" im Titel).
    editor.chain().focus().insertContentAt(bereich, { type: 'text', text: `${text} ` }).run();
    ziel = { from: bereich.from, to: bereich.from + text.length };
  }
  const href = await anlegen().catch((fehler: unknown) => {
    console.error(fehler);
    return null;
  });
  if (!href) {
    if (meldungen.fehler) kontext.melden(meldungen.fehler, 'fehler');
    return false;
  }
  const typ = editor.schema.marks.link;
  const doc = editor.state.doc;
  const steht = ziel.to <= doc.content.size && doc.textBetween(ziel.from, ziel.to) === text;
  if (editor.isDestroyed || !typ || !steht) {
    kontext.melden(meldungen.textGeaendert, 'info');
    return false;
  }
  // Ohne Sprung der Schreibmarke, falls inzwischen weitergeschrieben wurde.
  editor.view.dispatch(editor.state.tr.removeMark(ziel.from, ziel.to, typ).addMark(ziel.from, ziel.to, typ.create({ ...wikiZiel(href) })));
  return true;
}

/**
 * Wiki-Ziel einer eben angelegten Seite: ihr Titel, außer er führt woandershin (gleichnamiger Begriff,
 * andere Seite, von der Hülle angepasster Name); dann der Pfad ohne Endung.
 */
export function zielNachAnlegen(kontext: EditorKontext, titel: string, pfad: string): string {
  const z = aufloesen(kontext, titel);
  if (!z || z.art === 'fehlt' || (z.art === 'seite' && z.pfad === pfad && !z.anker)) return titel;
  return pfad.replace(/\.md$/i, '');
}

async function seiteAnlegenUndVerlinken(editor: Editor, bereich: Range, v: { titel: string; text?: string }, kontext: EditorKontext, ersetzen: boolean): Promise<void> {
  const text = ersetzen ? (v.text ?? v.titel) : editor.state.doc.textBetween(bereich.from, bereich.to);
  const anlegen = async () => {
    const pfad = await kontext.seiteAnlegen(v.titel);
    return pfad ? zielNachAnlegen(kontext, v.titel, pfad) : null;
  };
  await anlegenUndVerlinken(editor, bereich, text, ersetzen, anlegen, {
    fehler: T.link.anlegenFehler,
    textGeaendert: T.link.textGeaendert,
  }, kontext);
}

/** Kann die Auswahl als Begriff angelegt werden? Einzeilig, nicht leer, mit Link-Marke und Hülle, die Begriffe kennt. */
export function begriffMoeglich(editor: Editor): boolean {
  const kontext = editor.storage.ktLinks?.kontext;
  const { from, to, empty } = editor.state.selection;
  if (!kontext?.begriffAnlegen || empty || !editor.isEditable || !editor.schema.marks.link) return false;
  const text = editor.state.doc.textBetween(from, to, '\n');
  return text.trim().length > 0 && !text.includes('\n');
}

/** Legt die Auswahl als Begriff an (die Hülle fragt das Ziel) und verlinkt sie danach mit `[[Begriff]]`. */
export async function alsBegriffAnlegen(editor: Editor): Promise<boolean> {
  const kontext = editor.storage.ktLinks?.kontext;
  if (!kontext?.begriffAnlegen || !begriffMoeglich(editor)) return false;
  const { from, to } = editor.state.selection;
  const text = editor.state.doc.textBetween(from, to);
  const name = text.trim();
  const anlegen = kontext.begriffAnlegen.bind(kontext);
  // Die Hülle meldet eigene Fehler; ein Nein heißt hier meist "Zielwahl abgebrochen".
  return anlegenUndVerlinken(editor, { from, to }, text, false, async () => ((await anlegen(name)) ? name : null), {
    textGeaendert: T.link.begriffTextGeaendert,
  }, kontext);
}
