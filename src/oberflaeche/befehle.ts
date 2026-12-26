/**
 * Befehle der Hülle für das Befehlsregister: Kürzel, Befehlspalette, Menüs und später das native Menü.
 */
import { findNext, findPrevious, openSearchPanel } from '@codemirror/search';
import type { Editor } from '@tiptap/core';
import type { Befehl } from '../kern/befehle';
import { BEARBEITEN_AKTIONEN, FORMAT_AKTIONEN, alsBefehl } from '../editor/menues/befehle';
import { arbeitsbereich } from '../kern/arbeitsbereich.svelte';
import { dokumente } from '../kern/dokument.svelte';
import { einstellungen, schriftAendern, schriftZuruecksetzen } from '../kern/einstellungen.svelte';
import { machbar } from '../kern/netz.svelte';
import { schreibzustand } from './schreibseite/zustand.svelte';
import { SCHEMATA } from '../themen/schemata';
import type { Dichte, Schriftart, Textbreite } from '../themen/darstellung';
import { T } from '../texte/huelle';
import type { PaletteModus } from './logik/palette';
import { dialogOeffnen } from './zustand/dialoge.svelte';
import { gliederungMoeglich, gliederungSichtbar, gliederungUmschalten, kommentareMoeglich, kommentareSichtbar, kommentareUmschalten, leisteMoeglich, leisteSichtbar, leisteUmschalten, leisteZeigen } from './zustand/flaechen';
import { SPRACHDIENSTE_MOEGLICH } from './dienste/sprachdienst.svelte';
import { vorleser } from './dienste/vorleser.svelte';
import { schreibmaschineUmschalten, textSeiteZuSehen } from './zustand/schreibansicht';
import { abschreibenAktiv, abschreibenMoeglich, abschreibenUmschalten } from './zustand/abschreiben.svelte';
import { tabsMoeglich } from './dienste/tabs.svelte';
import { kommentarGeht, kommentarZurAuswahl } from './kommentare/kommentare.svelte';
import { sitzung } from './zustand/sitzung.svelte';
import { UEBERSETZEN, VORLESEN, anbindungen, type AnbindungLage } from '../kern/anbindungen.svelte';
import { seitenbreite } from './zustand/seitenbreite.svelte';
import type { BreitenArt } from '../kern/seitenbreite';
import { tastatur, tastaturWeg } from './zustand/tastatur.svelte';
import { schreibfeldMoeglich, schreibfeldUmschalten } from './zustand/schreibfeld.svelte';
import { einzelModus } from './zustand/modus';
import { ablage } from './dienste/ablage';
import * as aktion from './dienste/aktionen';
import { hilfeOeffnen } from './hilfe/zustand.svelte';
import { HILFE_KUERZEL } from '../inhalte/hilfe/index';
import { MALBUCH } from '../inhalte/malbuch/index';
import { kannVor, kannZurueck } from './dienste/adresse.svelte';
import { dateiHerunterladen, drucken, htmlExportieren, htmlExportMoeglich, ordnerZipExportieren, pdfExportieren, pngExportieren, zipExportMoeglich } from './dienste/export';
import { ansichtMoeglich, ansichtWaehlbar } from './kopf/ansichten';
import { speichern, speichernUnterAngeboten, speichernUnterOeffnen } from './start/oeffnen';
import { inkmlExportieren } from './schreibseite/dienst';
import { istTelefon } from './schreibseite/geraet';
import { SPRACH_NAMEN, SPRACH_SUCHWORT, SPRACHEN } from '../sprachen/sprachen';
import { spracheWaehlen } from './dienste/sprache';

const bereichOffen = () => !!arbeitsbereich.zustand.bereich;
/** Ordner und Dateien auf dem Gerät öffnen geht nur, wo die Ablage echte Dateien kennt (wie auf der Startseite). */
const echteDateien = () => ablage.echteDateien;
const seiteOffen = () => !!dokumente.zustand.aktuell;
const schreibbar = () => !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben;
const mitOrdner = () => schreibbar() && !!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner;
/** Umbenennen, Kopie, Papierkorb; ohne Netz merkt ein zentraler Bereich sie vor. */
const umbau = schreibbar;
const markdownOffen = () => seiteOffen() && dokumente.zustand.aktuell?.art === 'markdown';
/** Eine Seite aus Text (Markdown oder wörtlich), keine Handschrift: Drucken, PDF, Breite. */
const textSeiteOffen = () => seiteOffen() && dokumente.zustand.aktuell?.art !== 'handschrift';
const handschriftOffen = () => seiteOffen() && dokumente.zustand.aktuell?.art === 'handschrift';
/** PDF und Bilder: jede Textseite und jedes lesbare Blatt der Handschrift (je Blattseite eine Seite). */
const pdfQuelleOffen = () => textSeiteOffen() || (handschriftOffen() && !schreibzustand.unlesbar);
const textOffen = () => seiteOffen() && dokumente.zustand.aktuell?.art === 'text';
const ansichtGeht = (id: 'bearbeiten' | 'lesen' | 'quelltext') => () => ansichtMoeglich(dokumente.zustand.aktuell, id);
/** Gibt es auf der offenen Seite etwas zu durchsuchen (Editor oder Quelltext)? */
const sucheGeht = () => seiteOffen() && (!!sitzung.editor || !!sitzung.quelltext);
const seiteImBaum = () => seiteOffen() && !!aktion.offeneSeitenId() && !!dokumente.zustand.aktuell?.pfad;
/** Liest den Editor so, dass Svelte bei jedem Zustandswechsel des Editors neu fragt (Menü der App, Palette). */
function editorLesen<W>(lesen: (editor: NonNullable<typeof sitzung.editor>) => W): W | undefined {
  void sitzung.editorStand;
  return sitzung.editor ? lesen(sitzung.editor) : undefined;
}
/** Steht die Schreibmarke in einem Absatz nur mit einem Link, dessen Vorschau sich schalten lässt? */
const linkVorschauGeht = () => sitzung.ansicht === 'bearbeiten' && !!editorLesen((e) => e.linkVorschau?.()?.moeglich);
/** Steht der Fokus im Editor der offenen Seite (Kontextmenü an der Schreibmarke)? */
const kontextmenueGeht = () => sitzung.ansicht !== 'quelltext' && !!editorLesen((e) => e.tiptap.view.hasFocus());
/** Gibt es im Editor (nicht im Quelltext) Überschriften oder Aufklapper, die offen bzw. zu sind? */
const klappStand = () => (sitzung.ansicht !== 'quelltext' ? editorLesen((e) => e.klappStand?.()) : undefined);
export const alleAufklappenGeht = () => (klappStand()?.zu ?? 0) > 0;
export const alleZuklappenGeht = () => (klappStand()?.offen ?? 0) > 0;
export const alleKlappen = (zu: boolean) => sitzung.editor?.alleKlappen?.(zu);

/** Hat der Editor der Seite gerade den Fokus? */
function editorHatFokus(): boolean {
  return !!editorLesen((e) => e.tiptap.view.hasFocus());
}

/**
 * Ziel der Befehle des Editors (Format, Einfügen): der Editor der Seite beim Bearbeiten, solange er den Fokus
 * hat oder die Schnellsuche aus ihm heraus offen ist (sie gibt ihm den Fokus zurück, bevor der Befehl läuft). So
 * ändert ein Befehl aus Menü oder Schnellsuche nie den Text, während jemand in einem anderen Feld schreibt.
 */
/** Eine Textseite im Editor ist offen: nur dort gibt es Übersetzen und Vorlesen der Seite. */
function textSeiteImEditor(): boolean {
  return SPRACHDIENSTE_MOEGLICH && textSeiteZuSehen() && !!sitzung.editor;
}

/**
 * Übersetzen der offenen Seite für Menüs: bereit, gesperrt mit Grund, solange der Dienst nicht
 * antwortet, oder fehlt (keine Textseite, nicht eingerichtet).
 */
export function uebersetzenLage(): AnbindungLage {
  return textSeiteImEditor() ? anbindungen.lage(UEBERSETZEN) : { art: 'fehlt' };
}

export function uebersetzenGeht(): boolean {
  return uebersetzenLage().art === 'bereit';
}

/** Vorlesen für Menüs: läuft es, beendet der Befehl es; sonst die Lage der Vertonung für die Textseite. */
export function vorlesenLage(): AnbindungLage {
  if (SPRACHDIENSTE_MOEGLICH && vorleser.offen) return { art: 'bereit' };
  return textSeiteImEditor() ? anbindungen.lage(VORLESEN) : { art: 'fehlt' };
}

export function vorlesenGeht(): boolean {
  return vorlesenLage().art === 'bereit';
}

export function vorlesenUmschalten(): void {
  if (vorleser.offen) vorleser.beenden();
  else vorleser.seiteVorlesen();
}

export function editorZiel(): Editor | null {
  if (sitzung.ansicht !== 'bearbeiten') return null;
  const fokus = editorHatFokus() || !!sitzung.palette?.ausEditor;
  return (fokus && editorLesen((e) => e.tiptap)) || null;
}

export function paletteOeffnen(modus: PaletteModus, text = ''): void {
  sitzung.palette = { modus, text, ausEditor: editorHatFokus() };
}

export { leisteUmschalten };

export function suchenAufSeite(): void {
  if (sitzung.ansicht === 'quelltext' && sitzung.quelltext) {
    openSearchPanel(sitzung.quelltext);
    return;
  }
  // Schon offen: neu aufbauen, damit das Feld wieder den Fokus und die aktuelle Auswahl bekommt.
  if (sitzung.suchenOffen) {
    sitzung.suchenOffen = false;
    queueMicrotask(() => (sitzung.suchenOffen = true));
    return;
  }
  sitzung.suchenOffen = true;
}

/**
 * Weiter- oder Zurücksuchen (Mod+G, Mod+Shift+G): zum nächsten bzw. vorigen Treffer der Suche auf der Seite. Ohne
 * offene Suche mit Treffern öffnet sich die Suche, wie mit Mod+F.
 */
export function weitersuchen(schritt: 1 | -1): void {
  if (sitzung.ansicht === 'quelltext' && sitzung.quelltext) {
    (schritt === 1 ? findNext : findPrevious)(sitzung.quelltext);
    return;
  }
  if (sitzung.suchenOffen && sitzung.editor?.weitersuchen?.(schritt)) return;
  suchenAufSeite();
}

/** Titel zum Umbenennen fokussieren; im Lesemodus vorher zum Bearbeiten wechseln. */
export async function titelUmbenennen(): Promise<void> {
  // Handschrift hat kein Titelfeld: umbenannt wird in der Zeile des Baums.
  if (dokumente.zustand.aktuell?.art === 'handschrift') {
    const id = aktion.offeneSeitenId();
    if (id) {
      leisteZeigen(true);
      sitzung.umbenennenId = id;
    }
    return;
  }
  if (sitzung.ansicht === 'lesen' && !(await aktion.ansichtSetzen('bearbeiten'))) return;
  sitzung.titelFokus = true;
}

/** Breite der offenen Seite im Seitenmenü: Textbreite der Darstellung (`grund`), Voll oder angepasst. */
export type { BreitenArt };

/** Textbreite, für die "Normal" im Seitenmenü steht. */
export function grundBreite(): Exclude<Textbreite, 'voll'> {
  return seitenbreite.grundBreite;
}

export function breitenArt(): BreitenArt {
  return seitenbreite.art;
}

/** Wählt die Breite der offenen Seite; jede Seite merkt sie sich, die Textbreite der Darstellung bleibt die Vorgabe. */
export function breiteWaehlen(art: BreitenArt): void {
  seitenbreite.waehlen(art);
}

/** Schaltet die offene Seite zwischen Voll und der Textbreite der Darstellung. */
export function volleBreiteUmschalten(): void {
  breiteWaehlen(breitenArt() === 'voll' ? 'grund' : 'voll');
}

export function angepassteBreiteUmschalten(): void {
  breiteWaehlen(breitenArt() === 'angepasst' ? 'grund' : 'angepasst');
}

function seitenId(): string | undefined {
  return aktion.offeneSeitenId();
}

function darstellungsBefehle(): Befehl[] {
  const schemata: Befehl[] = SCHEMATA.map((s) => ({
    id: `ansicht.schema.${s.id}`, titel: T.befehle.schema(s.name), gruppe: 'ansicht', symbol: s.art === 'dunkel' ? 'fa-solid fa-moon' : 'fa-solid fa-sun',
    suchwoerter: [...T.befehle.suche.schema, ...(s.art === 'dunkel' ? T.befehle.suche.schemaDunkel : T.befehle.suche.schemaHell)], ausfuehren: () => { einstellungen.farbschema = s.id; },
  }));
  const dichten: Befehl[] = (['dicht', 'standard', 'sparsam'] as Dichte[]).map((d) => ({
    id: `ansicht.dichte.${d}`, titel: T.befehle.dichte(T.darstellung.dichten[d]), gruppe: 'ansicht', symbol: 'fa-solid fa-table-list',
    suchwoerter: T.befehle.suche.dichte, ausfuehren: () => { einstellungen.dichte = d; },
  }));
  const schriften: Befehl[] = (['sans', 'serif', 'mono'] as Schriftart[]).map((s) => ({
    id: `ansicht.schrift.${s}`, titel: T.befehle.schrift(T.darstellung.schriften[s]), gruppe: 'ansicht', symbol: 'fa-solid fa-font',
    suchwoerter: T.befehle.suche.schriftart, ausfuehren: () => { einstellungen.schriftart = s; },
  }));
  const breiten: Befehl[] = (['schmal', 'normal', 'breit', 'voll'] as Textbreite[]).map((b) => ({
    id: `ansicht.breite.${b}`, titel: T.befehle.textbreite(T.darstellung.breiten[b]), gruppe: 'ansicht', symbol: 'fa-solid fa-arrows-left-right',
    suchwoerter: T.befehle.suche.textbreite, ausfuehren: () => { einstellungen.textbreite = b; },
  }));
  // Sprache: je Sprache in ihrem eigenen Namen, mit Haken im Menü; der Wechsel lädt neu.
  const sprachen: Befehl[] = SPRACHEN.map((s) => ({
    id: `ansicht.sprache.${s}`, titel: T.befehle.sprache(SPRACH_NAMEN[s]), kurz: SPRACH_NAMEN[s], gruppe: 'ansicht', symbol: 'fa-solid fa-language',
    suchwoerter: [...Object.values(SPRACH_SUCHWORT), s], an: () => einstellungen.sprache === s, ausfuehren: () => spracheWaehlen(s),
  }));
  return [
    ...schemata,
    { id: 'ansicht.sprache.system', titel: T.befehle.spracheSystem, kurz: T.darstellung.system, gruppe: 'ansicht', symbol: 'fa-solid fa-language',
      suchwoerter: Object.values(SPRACH_SUCHWORT), an: () => einstellungen.sprache === 'system', ausfuehren: () => spracheWaehlen('system') },
    ...sprachen,
    { id: 'ansicht.schema.system', titel: T.befehle.schemaSystem, gruppe: 'ansicht', symbol: 'fa-solid fa-circle-half-stroke',
      suchwoerter: T.befehle.suche.ansichtSchemaSystem, ausfuehren: () => { einstellungen.farbschema = 'system'; } },
    ...dichten,
    ...schriften,
    ...breiten,
  ];
}

export function huellenBefehle(): Befehl[] {
  return [
    // Navigation
    { id: 'navigation.palette', titel: T.befehle.palette, gruppe: 'navigation', symbol: 'fa-solid fa-magnifying-glass',
      kuerzel: { alle: 'Mod+K' }, ueberall: true, suchwoerter: T.befehle.suche.navigationPalette, ausfuehren: () => paletteOeffnen('alles') },
    { id: 'navigation.seiteOeffnen', titel: T.befehle.seiteOeffnen, gruppe: 'navigation', symbol: 'fa-regular fa-file-lines',
      kuerzel: { alle: 'Mod+P' }, ueberall: true, verfuegbar: bereichOffen, ausfuehren: () => paletteOeffnen('seiten') },
    { id: 'navigation.befehle', titel: T.befehle.befehlspalette, gruppe: 'navigation', symbol: 'fa-solid fa-terminal',
      kuerzel: { alle: 'Mod+Shift+P' }, ueberall: true, ausfuehren: () => paletteOeffnen('befehle') },
    { id: 'navigation.suchenOrdner', titel: T.befehle.suchenOrdner, gruppe: 'navigation', symbol: 'fa-solid fa-folder-tree',
      kuerzel: { alle: 'Mod+Shift+F' }, ueberall: true, verfuegbar: bereichOffen, suchwoerter: T.befehle.suche.navigationSuchenOrdner, ausfuehren: () => paletteOeffnen('inhalte') },
    { id: 'navigation.zurueck', titel: T.befehle.zurueck, gruppe: 'navigation', symbol: 'fa-solid fa-arrow-left',
      kuerzel: { alle: 'Mod+[' }, verfuegbar: kannZurueck, ausfuehren: aktion.zurueck },
    { id: 'navigation.vor', titel: T.befehle.vor, gruppe: 'navigation', symbol: 'fa-solid fa-arrow-right',
      kuerzel: { alle: 'Mod+]' }, verfuegbar: kannVor, ausfuehren: aktion.vor },
    { id: 'navigation.begriffe', titel: T.befehle.begriffe, gruppe: 'navigation', symbol: 'fa-solid fa-book-bookmark',
      verfuegbar: () => bereichOffen() && !einzelModus(), suchwoerter: T.befehle.suche.navigationBegriffe, ausfuehren: aktion.begriffeOeffnen },

    // Datei
    { id: 'datei.neueSeite', titel: T.befehle.neueSeite, gruppe: 'datei', symbol: 'fa-solid fa-plus',
      kuerzel: { alle: 'Mod+N', web: 'Mod+Alt+N' }, ueberall: true, verfuegbar: mitOrdner, suchwoerter: T.befehle.suche.dateiNeueSeite,
      ausfuehren: () => void aktion.neueSeite(null) },
    // Erscheint im Menü Ablage der App unter "Neue Seite" (Präfix datei.neu); am Telefon wird nichts gezeichnet.
    { id: 'datei.neuHandschrift', titel: T.schreibseite.neuAnlegen, gruppe: 'datei', symbol: 'fa-solid fa-signature',
      verfuegbar: () => mitOrdner() && !istTelefon(), suchwoerter: T.befehle.suche.dateiNeuHandschrift,
      ausfuehren: () => void aktion.neueHandschrift(null) },
    { id: 'datei.speichern', titel: T.befehle.speichern, gruppe: 'datei', symbol: 'fa-solid fa-check',
      kuerzel: { alle: 'Mod+S' }, ueberall: true, verfuegbar: seiteOffen, ausfuehren: () => void speichern() },
    // Nur für ein einzelnes Dokument; im Bereich mit Seitenbaum liegt jede Seite schon an ihrem Ort.
    { id: 'datei.speichernUnter', titel: T.befehle.speichernUnter, gruppe: 'datei', symbol: 'fa-regular fa-floppy-disk',
      kuerzel: { alle: 'Mod+Shift+S' }, ueberall: true, verfuegbar: speichernUnterAngeboten, suchwoerter: T.befehle.suche.dateiSpeichernUnter,
      ausfuehren: speichernUnterOeffnen },
    { id: 'datei.umbenennen', titel: T.befehle.umbenennen, gruppe: 'datei', symbol: 'fa-solid fa-pen',
      kuerzel: { alle: 'F2' }, verfuegbar: () => seiteImBaum() && umbau(), ausfuehren: () => void titelUmbenennen() },
    { id: 'datei.kopie', titel: T.befehle.kopie, gruppe: 'datei', symbol: 'fa-regular fa-copy',
      verfuegbar: () => seiteImBaum() && mitOrdner() && umbau(), suchwoerter: T.befehle.suche.dateiKopie, ausfuehren: () => { const id = seitenId(); if (id) void aktion.duplizieren(id); } },
    { id: 'datei.linkKopieren', titel: T.befehle.linkKopieren, gruppe: 'datei', symbol: 'fa-solid fa-link',
      verfuegbar: seiteImBaum, ausfuehren: () => { const p = dokumente.zustand.aktuell?.pfad; if (p) void aktion.linkKopieren(p); } },
    { id: 'datei.alsMarkdown', titel: T.befehle.alsMarkdown, gruppe: 'datei', symbol: 'fa-regular fa-clipboard',
      verfuegbar: markdownOffen, ausfuehren: () => void aktion.alsMarkdownKopieren() },
    { id: 'datei.favorit', titel: T.befehle.favorit, gruppe: 'datei', symbol: 'fa-regular fa-star',
      verfuegbar: seiteImBaum, suchwoerter: T.befehle.suche.dateiFavorit, ausfuehren: () => { const p = dokumente.zustand.aktuell?.pfad; if (p) aktion.favoritUmschalten(p); } },
    { id: 'datei.exportHtml', titel: T.befehle.exportHtml, gruppe: 'datei', symbol: 'fa-solid fa-file-code',
      verfuegbar: () => seiteOffen() && htmlExportMoeglich(), ausfuehren: () => void htmlExportieren() },
    { id: 'datei.exportPdf', titel: T.befehle.exportPdf, gruppe: 'datei', symbol: 'fa-solid fa-file-pdf',
      verfuegbar: () => pdfQuelleOffen() && machbar('pdf'), ausfuehren: pdfExportieren },
    // Bilder der Seiten entstehen aus dem fertigen PDF, darum dieselbe Bedingung.
    { id: 'datei.exportPng', titel: T.befehle.exportPng, gruppe: 'datei', symbol: 'fa-solid fa-file-image',
      verfuegbar: () => pdfQuelleOffen() && machbar('pdf'), suchwoerter: T.befehle.suche.dateiExportPng, ausfuehren: pngExportieren },
    // Der ganze Bereich; einzelne Ordner im Menü ihrer Zeile im Seitenbaum und im Seitenmenü.
    { id: 'datei.exportZip', titel: T.befehle.exportZip, gruppe: 'datei', symbol: 'fa-solid fa-file-zipper',
      verfuegbar: zipExportMoeglich, suchwoerter: T.befehle.suche.dateiExportZip, ausfuehren: () => ordnerZipExportieren(null) },
    // Je Art genau ein Befehl: Markdown lädt die .md-Datei, Text die Datei mit ihrer Endung, jeweils wie gespeichert.
    { id: 'datei.exportMarkdown', titel: T.befehle.exportMarkdown, gruppe: 'datei', symbol: 'fa-solid fa-file-arrow-down',
      verfuegbar: markdownOffen, suchwoerter: T.befehle.suche.dateiExportMarkdown, ausfuehren: dateiHerunterladen },
    { id: 'datei.exportText', titel: T.befehle.exportText, gruppe: 'datei', symbol: 'fa-solid fa-file-arrow-down',
      verfuegbar: textOffen, suchwoerter: T.befehle.suche.dateiExportText, ausfuehren: dateiHerunterladen },
    { id: 'datei.drucken', titel: T.befehle.drucken, gruppe: 'datei', symbol: 'fa-solid fa-print',
      verfuegbar: textSeiteOffen, ausfuehren: drucken },
    { id: 'datei.exportInkml', titel: T.schreibseite.inkmlExport, gruppe: 'datei', symbol: 'fa-solid fa-file-export',
      verfuegbar: handschriftOffen, suchwoerter: T.befehle.suche.dateiExportInkml, ausfuehren: inkmlExportieren },
    { id: 'datei.papierkorb', titel: T.befehle.papierkorb, gruppe: 'datei', symbol: 'fa-regular fa-trash-can',
      verfuegbar: () => seiteImBaum() && umbau(), suchwoerter: T.befehle.suche.dateiPapierkorb,
      ausfuehren: () => { const id = seitenId(); if (id) void aktion.inPapierkorb(id); } },
    { id: 'datei.ordnerOeffnen', titel: T.befehle.ordnerOeffnen, gruppe: 'datei', symbol: 'fa-regular fa-folder-open',
      kuerzel: { alle: 'Mod+Shift+O' }, ueberall: true, verfuegbar: echteDateien, ausfuehren: () => void aktion.ordnerOeffnen() },
    { id: 'datei.dateiOeffnen', titel: T.befehle.dateiOeffnen, gruppe: 'datei', symbol: 'fa-regular fa-file',
      kuerzel: { alle: 'Mod+O' }, ueberall: true, verfuegbar: echteDateien, ausfuehren: () => void aktion.dateiOeffnen() },
    { id: 'datei.bereichSchliessen', titel: T.befehle.bereichSchliessen, gruppe: 'datei', symbol: 'fa-solid fa-house',
      verfuegbar: bereichOffen, suchwoerter: T.befehle.suche.dateiBereichSchliessen, ausfuehren: () => void aktion.bereichSchliessen() },
    { id: 'datei.uebersicht', titel: T.befehle.uebersicht, gruppe: 'datei', symbol: 'fa-solid fa-layer-group',
      verfuegbar: bereichOffen, suchwoerter: T.befehle.suche.dateiUebersicht, ausfuehren: () => void aktion.uebersichtOeffnen() },
    // Eine Ebene höher: Dokument in einer Mappe -> Mappe -> Übersicht -> Startseite.
    { id: 'datei.hoeher', titel: T.befehle.hoeher, gruppe: 'datei', symbol: 'fa-solid fa-arrow-turn-up',
      kuerzel: { alle: 'Mod+Alt+ArrowUp' }, ueberall: true, verfuegbar: bereichOffen, suchwoerter: T.befehle.suche.dateiHoeher,
      ausfuehren: () => void aktion.ebeneHoeher() },

    // Bearbeiten
    { id: 'bearbeiten.suchen', titel: T.befehle.suchenSeite, gruppe: 'bearbeiten', symbol: 'fa-solid fa-magnifying-glass',
      kuerzel: { alle: 'Mod+F' }, ueberall: true, verfuegbar: sucheGeht,
      suchwoerter: T.befehle.suche.bearbeitenSuchen, ausfuehren: suchenAufSeite },
    { id: 'bearbeiten.weitersuchen', titel: T.befehle.weitersuchen, gruppe: 'bearbeiten', symbol: 'fa-solid fa-angle-down',
      kuerzel: { alle: 'Mod+G' }, ueberall: true, verfuegbar: sucheGeht,
      suchwoerter: T.befehle.suche.bearbeitenWeitersuchen, ausfuehren: () => weitersuchen(1) },
    { id: 'bearbeiten.zuruecksuchen', titel: T.befehle.zuruecksuchen, gruppe: 'bearbeiten', symbol: 'fa-solid fa-angle-up',
      kuerzel: { alle: 'Mod+Shift+G' }, ueberall: true, verfuegbar: sucheGeht,
      suchwoerter: T.befehle.suche.bearbeitenZuruecksuchen, ausfuehren: () => weitersuchen(-1) },
    { id: 'bearbeiten.linkVorschau', titel: T.befehle.linkVorschau, gruppe: 'bearbeiten', symbol: 'fa-regular fa-newspaper',
      verfuegbar: linkVorschauGeht, suchwoerter: T.befehle.suche.bearbeitenLinkVorschau,
      ausfuehren: () => void sitzung.editor?.linkVorschauSchalten?.() },
    // Bildschirmtastatur zu, die Schreibmarke bleibt stehen; auch als Taste in der Leiste über der Tastatur.
    { id: 'bearbeiten.tastaturWeg', titel: T.befehle.tastaturWeg, gruppe: 'bearbeiten', symbol: 'fa-regular fa-keyboard',
      verfuegbar: () => tastatur.offen, suchwoerter: T.befehle.suche.bearbeitenTastaturWeg, ausfuehren: tastaturWeg },
    // Schreibfeld mit dem Stift statt der Tastatur; am Telefon nicht.
    { id: 'bearbeiten.stift', titel: T.befehle.stift, gruppe: 'bearbeiten', symbol: 'fa-solid fa-pen-nib',
      verfuegbar: schreibfeldMoeglich, suchwoerter: T.befehle.suche.bearbeitenStift, ausfuehren: schreibfeldUmschalten },
    // Wie die Kontextmenü-Taste: MarkdownCrafts Menü an der Schreibmarke.
    { id: 'bearbeiten.kontextmenue', titel: T.befehle.kontextmenue, gruppe: 'bearbeiten', symbol: 'fa-solid fa-list-ul',
      kuerzel: { alle: 'Shift+F10' }, ueberall: true, verfuegbar: kontextmenueGeht, suchwoerter: T.befehle.suche.bearbeitenKontextmenue,
      ausfuehren: () => void sitzung.editor?.kontextmenue?.() },
    // Kommentar zur markierten Stelle; die Eingabe steht dann oben in der Kommentarspalte.
    { id: 'bearbeiten.kommentar', titel: T.befehle.kommentar, gruppe: 'bearbeiten', symbol: 'fa-regular fa-comment',
      kuerzel: { alle: 'Mod+Alt+M' }, ueberall: true, verfuegbar: kommentarGeht, suchwoerter: T.befehle.suche.bearbeitenKommentar,
      ausfuehren: kommentarZurAuswahl },
    // Aufgabe abhaken und Codeblock auswählen im Editor der Seite.
    ...BEARBEITEN_AKTIONEN.map((a) => alsBefehl(a, editorZiel)),

    // Ansicht
    { id: 'ansicht.leiste', titel: T.befehle.leiste, gruppe: 'ansicht', symbol: 'fa-solid fa-table-columns',
      kuerzel: { alle: 'Mod+Shift+B' }, ueberall: true, verfuegbar: () => bereichOffen() && leisteMoeglich(), suchwoerter: T.befehle.suche.ansichtLeiste,
      kurz: T.befehle.kurz.leiste, an: leisteSichtbar, ausfuehren: leisteUmschalten },
    { id: 'ansicht.gliederung', titel: T.befehle.gliederung, gruppe: 'ansicht', symbol: 'fa-solid fa-list',
      kuerzel: { alle: 'Mod+Shift+L' }, ueberall: true, verfuegbar: gliederungMoeglich, suchwoerter: T.befehle.suche.ansichtGliederung,
      kurz: T.befehle.kurz.gliederung, an: gliederungSichtbar, ausfuehren: gliederungUmschalten },
    // Übersetzen und Vorlesen über die Anbindungen; Cmd+Shift+L belegt die Gliederung, Cmd+Alt+V ist frei.
    { id: 'sprache.uebersetzen', titel: T.befehle.uebersetzen, gruppe: 'bearbeiten', symbol: 'fa-solid fa-language',
      verfuegbar: uebersetzenGeht, suchwoerter: T.befehle.suche.spracheUebersetzen, ausfuehren: () => dialogOeffnen({ art: 'uebersetzen' }) },
    { id: 'sprache.vorlesen', titel: T.befehle.vorlesen, gruppe: 'ansicht', symbol: 'fa-solid fa-volume-high',
      kuerzel: { alle: 'Mod+Alt+V' }, ueberall: true, verfuegbar: vorlesenGeht, suchwoerter: T.befehle.suche.spracheVorlesen,
      kurz: T.vorlesen.befehl, an: () => vorleser.offen, ausfuehren: vorlesenUmschalten },
    { id: 'ansicht.kommentare', titel: T.befehle.kommentare, gruppe: 'ansicht', symbol: 'fa-regular fa-comments',
      verfuegbar: kommentareMoeglich, suchwoerter: T.befehle.suche.ansichtKommentare,
      kurz: T.befehle.kurz.kommentare, an: kommentareSichtbar, ausfuehren: kommentareUmschalten },
    // Fokus und Schreibmaschine: Cmd+Option+F belegt der Browser am Mac, Return und S sind überall frei.
    { id: 'ansicht.fokus', titel: T.befehle.fokus, gruppe: 'ansicht', symbol: 'fa-solid fa-bullseye',
      kuerzel: { alle: 'Mod+Alt+Enter' }, ueberall: true, verfuegbar: textSeiteZuSehen, suchwoerter: T.befehle.suche.ansichtFokus,
      kurz: T.befehle.kurz.fokus, an: () => einstellungen.fokus, ausfuehren: () => void aktion.fokusUmschalten() },
    { id: 'ansicht.schreibmaschine', titel: T.befehle.schreibmaschine, gruppe: 'ansicht', symbol: 'fa-solid fa-i-cursor',
      kuerzel: { alle: 'Mod+Alt+S' }, ueberall: true, verfuegbar: textSeiteZuSehen, suchwoerter: T.befehle.suche.ansichtSchreibmaschine,
      kurz: T.befehle.kurz.schreibmaschine, an: () => einstellungen.schreibmaschine, ausfuehren: schreibmaschineUmschalten },
    // Abschreiben: Handschrift als Vorlage neben oder über dem Text.
    { id: 'ansicht.abschreiben', titel: T.befehle.abschreiben, gruppe: 'ansicht', symbol: 'fa-solid fa-book-open-reader',
      verfuegbar: abschreibenMoeglich, suchwoerter: T.befehle.suche.ansichtAbschreiben,
      kurz: T.befehle.kurz.abschreiben, an: abschreibenAktiv, ausfuehren: abschreibenUmschalten },
    { id: 'ansicht.wechseln', titel: T.befehle.ansichtWechseln, gruppe: 'ansicht', symbol: 'fa-solid fa-eye',
      kuerzel: { alle: 'Mod+Shift+M' }, ueberall: true, verfuegbar: () => textSeiteOffen() && ansichtWaehlbar(dokumente.zustand.aktuell),
      suchwoerter: T.befehle.suche.ansichtWechseln, ausfuehren: () => void aktion.ansichtWechseln() },
    { id: 'ansicht.bearbeiten', titel: T.befehle.bearbeiten, gruppe: 'ansicht', symbol: 'fa-solid fa-pen',
      verfuegbar: ansichtGeht('bearbeiten'), ausfuehren: () => void aktion.ansichtSetzen('bearbeiten') },
    { id: 'ansicht.lesen', titel: T.befehle.lesen, gruppe: 'ansicht', symbol: 'fa-solid fa-book-open',
      verfuegbar: ansichtGeht('lesen'), ausfuehren: () => void aktion.ansichtSetzen('lesen') },
    { id: 'ansicht.quelltext', titel: T.befehle.quelltext, gruppe: 'ansicht', symbol: 'fa-solid fa-code',
      verfuegbar: ansichtGeht('quelltext'), suchwoerter: T.befehle.suche.ansichtQuelltext, ausfuehren: () => void aktion.ansichtSetzen('quelltext') },
    { id: 'ansicht.schriftGroesser', titel: T.befehle.schriftGroesser, gruppe: 'ansicht', symbol: 'fa-solid fa-plus',
      kuerzel: { alle: 'Mod+=' }, ueberall: true, suchwoerter: T.befehle.suche.ansichtSchriftGroesser, ausfuehren: () => schriftAendern(1) },
    { id: 'ansicht.schriftKleiner', titel: T.befehle.schriftKleiner, gruppe: 'ansicht', symbol: 'fa-solid fa-minus',
      kuerzel: { alle: 'Mod+-' }, ueberall: true, suchwoerter: T.befehle.suche.ansichtSchriftKleiner, ausfuehren: () => schriftAendern(-1) },
    { id: 'ansicht.schriftStandard', titel: T.befehle.schriftStandard, gruppe: 'ansicht', symbol: 'fa-solid fa-text-height',
      kuerzel: { alle: 'Mod+0' }, ueberall: true, suchwoerter: T.befehle.suche.ansichtSchriftStandard, ausfuehren: schriftZuruecksetzen },
    { id: 'ansicht.einstellungen', titel: T.befehle.einstellungen, gruppe: 'ansicht', symbol: 'fa-solid fa-gear',
      kuerzel: { alle: 'Mod+,' }, ueberall: true, suchwoerter: T.befehle.suche.ansichtEinstellungen, ausfuehren: () => dialogOeffnen({ art: 'einstellungen', tab: 'darstellung' }) },
    { id: 'ansicht.darstellung', titel: T.befehle.darstellung, gruppe: 'ansicht', symbol: 'fa-solid fa-palette',
      verfuegbar: bereichOffen, suchwoerter: T.befehle.suche.ansichtDarstellung,
      // Mit Seitenleiste dort, im Einzeldatei-Modus am Kopf der Datei.
      ausfuehren: () => { leisteZeigen(true); sitzung.speichernUnterOffen = false; sitzung.darstellungOffen = true; } },
    { id: 'ansicht.werkzeugleiste', titel: T.befehle.werkzeugleiste, gruppe: 'ansicht', symbol: 'fa-solid fa-screwdriver-wrench',
      kurz: T.befehle.kurz.werkzeugleiste, an: () => einstellungen.werkzeugleiste, ausfuehren: () => { einstellungen.werkzeugleiste = !einstellungen.werkzeugleiste; } },
    { id: 'ansicht.statusleiste', titel: T.befehle.statusleiste, gruppe: 'ansicht', symbol: 'fa-solid fa-grip-lines',
      suchwoerter: T.befehle.suche.ansichtStatusleiste, kurz: T.befehle.kurz.statusleiste, an: () => einstellungen.statusleiste, ausfuehren: () => { einstellungen.statusleiste = !einstellungen.statusleiste; } },
    { id: 'ansicht.tabs', titel: T.befehle.tabs, gruppe: 'ansicht', symbol: 'fa-regular fa-window-restore',
      verfuegbar: tabsMoeglich, suchwoerter: T.befehle.suche.ansichtTabs, kurz: T.befehle.kurz.tabs,
      an: () => einstellungen.tabs, ausfuehren: () => { einstellungen.tabs = !einstellungen.tabs; } },
    { id: 'ansicht.volleBreite', titel: T.befehle.volleBreite, gruppe: 'ansicht', symbol: 'fa-solid fa-arrows-left-right',
      verfuegbar: textSeiteOffen, ausfuehren: volleBreiteUmschalten },
    { id: 'ansicht.breiteAngepasst', titel: T.befehle.breiteAngepasst, gruppe: 'ansicht', symbol: 'fa-solid fa-left-right',
      verfuegbar: () => textSeiteOffen() && seitenbreite.wirkt, suchwoerter: T.befehle.suche.ansichtBreiteAngepasst, ausfuehren: angepassteBreiteUmschalten },
    { id: 'ansicht.alleAufklappen', titel: T.befehle.alleAufklappen, gruppe: 'ansicht', symbol: 'fa-solid fa-angles-down',
      verfuegbar: alleAufklappenGeht, suchwoerter: T.befehle.suche.ansichtAlleAufklappen, ausfuehren: () => alleKlappen(false) },
    { id: 'ansicht.alleZuklappen', titel: T.befehle.alleZuklappen, gruppe: 'ansicht', symbol: 'fa-solid fa-angles-right',
      verfuegbar: alleZuklappenGeht, suchwoerter: T.befehle.suche.ansichtAlleZuklappen, ausfuehren: () => alleKlappen(true) },
    ...darstellungsBefehle(),

    // Format: Zeichen, Link, Block und Ausrichtung im Editor der Seite; Einfügen meldet die Seite an.
    ...FORMAT_AKTIONEN.map((a) => alsBefehl(a, editorZiel)),

    // Hilfe
    { id: 'hilfe.oeffnen', titel: T.befehle.hilfe, gruppe: 'hilfe', symbol: 'fa-solid fa-circle-question',
      kuerzel: { alle: 'F1' }, ueberall: true, suchwoerter: T.befehle.suche.hilfeOeffnen, ausfuehren: () => hilfeOeffnen() },
    { id: 'hilfe.kuerzel', titel: T.befehle.kuerzel, gruppe: 'hilfe', symbol: 'fa-regular fa-keyboard',
      suchwoerter: T.befehle.suche.hilfeKuerzel, ausfuehren: () => hilfeOeffnen(HILFE_KUERZEL) },
    { id: 'hilfe.malbuch', titel: T.malbuch.titel, gruppe: 'hilfe', symbol: 'fa-solid fa-book-open',
      suchwoerter: T.befehle.suche.hilfeMalbuch, ausfuehren: () => hilfeOeffnen(MALBUCH) },
  ];
}
