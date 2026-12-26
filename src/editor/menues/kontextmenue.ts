/**
 * Eigenes Kontextmenü des Editors: Rechtsklick (oder die Kontextmenü-Taste, Umschalt+F10) zeigt statt des
 * Browsermenüs MarkdownCrafts Menü je nach Stelle: Zwischenablage, Format, Kommentar, Sprache (Übersetzen und Vorlesen,
 *), Link, die Beiträge der Pakete (Tabellenzelle, Bild und andere Medien, kontextbeitrag.ts) und den Block. Umschalt und Rechtsklick öffnen das Menü des Browsers,
 * etwa für Rechtschreibvorschläge, die eine Webseite nicht abfragen kann.
 *
 * Mit dem Finger bleibt langes Drücken auf Text beim Gerät (Textauswahl, Kopieren, Einsetzen). MarkdownCrafts Menü öffnet
 * langes Drücken nur dort, wo kein Text zu markieren ist: auf dem Rand links neben einem Block und auf einem Block ohne
 * Text (Bild, Diagramm, Formelblock, Trennlinie) und auf einem Knoten im Text (Formel, Status, Bild im Text). Dann steht
 * auch der Griff an dem Block, außer am Telefon an einer Überschrift mit Pfeil: Dort läge er auf ihrem Text,
 * das Menü hängt unter ihr. Weiterziehen ohne loszulassen verschiebt Block oder Knoten.
 */
import { Extension, isTextSelection, type Editor } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { CellSelection } from '@tiptap/pm/tables';
import type { EditorKontext } from '../vertrag';
import { T } from '../../texte/editor-menues';
import { kuerzelText } from '../../kern/befehle';
import { kontextBeitraege, type KontextStelle } from '../kontextbeitrag';
import { langdruckAnbinden, type LangdruckZiehen } from '../langdruck';
import { ziehbarerBlock } from '../ziehen';
import { menueZeigen, type MenueTeil, type Schwebend } from '../erweiterungen/bloecke/gemeinsam/schwebend';
import { beimAbbau } from '../abbau';
import { FORMATE, HAUPTFORMATE, formatierungEntfernen, formelAusAuswahl, formelMoeglich } from './aktionen';
import { blockAn, blockTeile, obersterBlock, type BlockOrt } from './blockoperationen';
import { adresseKopieren, linkFensterOeffnen, linkMoeglich } from './link';
import { alsBegriffAnlegen, begriffMoeglich, linkBereich, linkEntfernen, linkInNeuemTabMoeglich, linkOeffnen, linkZielAnAuswahl } from './links';
import { imCodeblock } from './schema';
import { kommentarBeginnen, kommentarMoeglich } from '../erweiterungen/basis/kommentare';
import { abHierBereich, karteOeffnen, textAuswahl as sprachAuswahl, uebersetzenMoeglich } from './sprache';

export interface KontextmenueOptionen {
  kontext: EditorKontext | null;
}

export interface KontextmenueSpeicher {
  /** Öffnet das Menü an der Schreibmarke (Befehl der Hülle); false, wenn es dort nichts anzubieten gibt. */
  oeffnen: (() => boolean) | null;
}

declare module '@tiptap/core' {
  interface Storage {
    ktKontextmenue: KontextmenueSpeicher;
  }
}

/** Hier behält das Element sein eigenes Menü: Eingabefelder, Codefelder, eingebettete Seiten. */
const EIGENES_MENUE = 'input, textarea, select, iframe, .cm-editor, math-field, [data-eigenes-kontextmenue]';
/** Bedienelemente in Blöcken: Langes Drücken darauf ist kein Griff nach dem Block. */
const BEDIENUNG = 'button, a, input, textarea, select, label, iframe, [role="button"], .kt-medien-leiste';
/** Klasse am Body, solange ein Finger auf dem Rand oder einem Block ohne Text liegt (sperrt die Textauswahl). */
const KLASSE_LANGDRUCK = 'kt-block-langdruck';
/** Breite des Rands links neben dem Text, auf dem langes Drücken den Block meint (Pixel). */
const RAND_PX = 64;
/** So lange ist ein Block getönt, wenn langes Drücken sein Menü öffnet. */
const TOENUNG_MS = 300;

// ---------- Zwischenablage ----------

/** Darf das Menü die Zwischenablage lesen, ohne dass der Browser nachfragt? Nur dann gibt es "Einfügen" als Taste. */
let lesenFrei = false;
let lesenGeprueft = false;

function lesenPruefen(): void {
  if (lesenGeprueft || typeof navigator === 'undefined') return;
  lesenGeprueft = true;
  const abfrage = navigator.permissions?.query?.({ name: 'clipboard-read' as PermissionName });
  void abfrage
    ?.then((stand) => {
      lesenFrei = stand.state === 'granted';
      stand.addEventListener?.('change', () => (lesenFrei = stand.state === 'granted'));
    })
    .catch(() => (lesenFrei = false));
}

/** Für Prüfungen: Freigabe der Zwischenablage setzen. */
export function zwischenablageFreigabeSetzen(frei: boolean): void {
  lesenGeprueft = true;
  lesenFrei = frei;
}

function befehlAusfuehren(art: 'copy' | 'cut'): boolean {
  try {
    return document.execCommand(art);
  } catch {
    return false;
  }
}

/** Name einer Datei aus der Zwischenablage (dort hat sie keinen), etwa "Bild.png". */
function dateiname(typ: string): string {
  const endung = typ.split('/')[1]?.split(/[+;]/)[0] || 'bin';
  return `${typ.startsWith('image/') ? T.kontext.bildName : T.kontext.dateiName}.${endung}`;
}

/**
 * Einfügen über das Menü wie mit Mod+V: Der Inhalt der Zwischenablage (Text, HTML, Bilder) geht als Einfügen-Ereignis
 * an den Editor, so greifen dieselben Wege (Bilder als Anhang, Adresse als Link oder Einbettung).
 */
async function einfuegen(view: EditorView, kontext: EditorKontext | null): Promise<void> {
  try {
    const daten = new DataTransfer();
    for (const teil of await navigator.clipboard.read()) {
      for (const typ of teil.types) {
        const inhalt = await teil.getType(typ);
        if (typ.startsWith('text/')) daten.setData(typ, await inhalt.text());
        else daten.items.add(new File([inhalt], dateiname(typ), { type: typ }));
      }
    }
    view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: daten, bubbles: true, cancelable: true }));
  } catch {
    kontext?.melden(T.kontext.nichtEingefuegt(kuerzelText('Mod+V')), 'fehler');
  }
}

function zwischenablageTeile(editor: Editor, kontext: EditorKontext | null): MenueTeil[] {
  const leer = editor.state.selection.empty;
  const teile: MenueTeil[] = [];
  const melden = (text: string) => kontext?.melden(text, 'fehler');
  if (!leer && editor.isEditable) {
    teile.push({
      art: 'eintrag', titel: T.kontext.ausschneiden, symbol: 'fa-solid fa-scissors', kuerzel: kuerzelText('Mod+X'),
      aktion: () => { if (!befehlAusfuehren('cut')) melden(T.kontext.nichtAusgeschnitten(kuerzelText('Mod+X'))); },
    });
  }
  if (!leer) {
    teile.push({
      art: 'eintrag', titel: T.kontext.kopieren, symbol: 'fa-regular fa-copy', kuerzel: kuerzelText('Mod+C'),
      aktion: () => { if (!befehlAusfuehren('copy')) melden(T.kontext.nichtKopiert(kuerzelText('Mod+C'))); },
    });
  }
  if (editor.isEditable) {
    const taste = kuerzelText('Mod+V');
    teile.push({
      art: 'eintrag', titel: T.kontext.einfuegen, symbol: 'fa-regular fa-paste', kuerzel: taste,
      // Ohne Freigabe fragte der Browser mit einem eigenen Fenster nach; dann sagt der Eintrag, wie es geht.
      aktion: lesenFrei ? () => void einfuegen(editor.view, kontext) : () => kontext?.melden(T.kontext.einfuegenTaste(taste), 'info'),
    });
  }
  return teile;
}

// ---------- Format und Link ----------

function textAuswahl(editor: Editor): boolean {
  const { selection, doc } = editor.state;
  return !selection.empty && isTextSelection(selection) && doc.textBetween(selection.from, selection.to, ' ').trim().length > 0;
}

function formatTeile(editor: Editor): MenueTeil[] {
  if (!editor.isEditable || !textAuswahl(editor) || imCodeblock(editor.state)) return [];
  const formate = FORMATE.filter((f) => HAUPTFORMATE.includes(f.id) && f.verfuegbar(editor));
  const teile: MenueTeil[] = [];
  if (formate.length) {
    teile.push({ art: 'knoepfe', knoepfe: formate.map((f) => ({ titel: f.titel, symbol: f.symbol, aktiv: f.aktiv(editor), aktion: () => f.umschalten(editor) })) });
  }
  if (!editor.isActive('link') && linkMoeglich(editor)) {
    teile.push({ art: 'eintrag', titel: T.kontext.linkSetzen, symbol: 'fa-solid fa-link', kuerzel: kuerzelText('Mod+K'), aktion: () => linkFensterOeffnen(editor) });
  }
  if (formelMoeglich(editor)) teile.push({ art: 'eintrag', titel: T.format.formel, symbol: 'fa-solid fa-square-root-variable', aktion: () => formelAusAuswahl(editor) });
  if (begriffMoeglich(editor)) teile.push({ art: 'eintrag', titel: T.link.alsBegriff, symbol: 'fa-solid fa-tag', aktion: () => void alsBegriffAnlegen(editor) });
  teile.push({ art: 'eintrag', titel: T.format.entfernen, symbol: 'fa-solid fa-text-slash', aktion: () => formatierungEntfernen(editor) });
  return teile;
}

/** "Kommentar" zur Auswahl, auch mit dem Finger und im Code. */
function kommentarTeile(editor: Editor): MenueTeil[] {
  // Ein gewählter ganzer Block bekommt "Kommentieren" im Blockteil, hier nur die Textauswahl.
  if (!kommentarMoeglich(editor) || editor.state.selection instanceof NodeSelection) return [];
  return [{ art: 'eintrag', titel: T.format.kommentar, symbol: 'fa-regular fa-comment', kuerzel: kuerzelText('Mod+Alt+M'), aktion: () => kommentarBeginnen(editor) }];
}

/**
 * Übersetzen der Auswahl und Vorlesen (Auswahl oder ab dem Absatz an der Stelle). Antwortet ein Dienst
 * gerade nicht, steht sein Eintrag gesperrt mit dem Grund da, statt zu verschwinden.
 */
function sprachTeile(editor: Editor, stelle: KontextStelle): MenueTeil[] {
  const sprache = editor.storage.ktSprache?.kontext?.sprache;
  if (!sprache) return [];
  const teile: MenueTeil[] = [];
  const auswahl = sprachAuswahl(editor);
  const uebersetzenSperre = sprache.uebersetzenGesperrt();
  if (auswahl && (uebersetzenMoeglich(editor) || (uebersetzenSperre && editor.isEditable))) {
    teile.push({ art: 'eintrag', titel: T.sprache.uebersetzen, symbol: 'fa-solid fa-language', gesperrt: !!uebersetzenSperre,
      hinweis: uebersetzenSperre ?? undefined, aktion: () => karteOeffnen(editor) });
  }
  const vorlesenSperre = sprache.vorlesenGesperrt();
  const bereich = auswahl ?? abHierBereich(editor, stelle.pos);
  if (bereich && (sprache.vorlesenMoeglich() || vorlesenSperre)) {
    teile.push({ art: 'eintrag', titel: auswahl ? T.kontext.auswahlVorlesen : T.kontext.abHierVorlesen, symbol: 'fa-solid fa-volume-high',
      gesperrt: !!vorlesenSperre, hinweis: vorlesenSperre ?? undefined, aktion: () => sprache.vorlesen(bereich.from, bereich.to) });
  }
  return teile;
}

function linkTeile(editor: Editor, kontext: EditorKontext | null): MenueTeil[] {
  if (!kontext || !editor.isActive('link')) return [];
  const ziel = linkZielAnAuswahl(editor);
  if (!ziel.href) return [];
  const teile: MenueTeil[] = [
    { art: 'eintrag', titel: T.kontext.linkOeffnen, symbol: 'fa-solid fa-arrow-up-right-from-square', aktion: () => linkOeffnen(kontext, ziel) },
  ];
  // Tabs der Hülle: eine Seite daneben öffnen.
  if (linkInNeuemTabMoeglich(kontext, ziel)) {
    teile.push({ art: 'eintrag', titel: T.kontext.linkNeuerTab, symbol: 'fa-regular fa-window-restore', aktion: () => linkOeffnen(kontext, ziel, { neuerTab: true }) });
  }
  if (editor.isEditable) teile.push({ art: 'eintrag', titel: T.kontext.linkBearbeiten, symbol: 'fa-solid fa-pen', kuerzel: kuerzelText('Mod+K'), aktion: () => linkFensterOeffnen(editor) });
  // Eine Adresse hat nur ein Link nach draußen; ein Wiki-Link oder Begriff nennt eine Seite (wie die Vorschaukarte).
  if (ziel.schreibweise !== 'wiki') {
    teile.push({ art: 'eintrag', titel: T.kontext.linkKopieren, symbol: 'fa-regular fa-clipboard', aktion: () => void adresseKopieren(ziel.href, kontext) });
  }
  const bereich = linkBereich(editor);
  if (editor.isEditable && bereich) teile.push({ art: 'eintrag', titel: T.kontext.linkEntfernen, symbol: 'fa-solid fa-link-slash', aktion: () => linkEntfernen(editor, bereich) });
  return teile;
}

// ---------- Aufbau ----------

/**
 * Teile des Menüs für die Stelle. Mit dem Finger ohne Zwischenablage und Format (das macht das Gerät bei der
 * Textauswahl selbst). Gibt es eigene Abschnitte (Zelle, Medium, Link, Format), steht der Block als aufklappbare
 * Gruppe am Ende, sonst stehen seine Einträge direkt da.
 */
export function kontextTeile(editor: Editor, kontext: EditorKontext | null, stelle: KontextStelle): MenueTeil[] {
  const abschnitte: { titel: string | null; teile: MenueTeil[] }[] = [];
  if (!stelle.finger) {
    abschnitte.push({ titel: null, teile: zwischenablageTeile(editor, kontext) });
    abschnitte.push({ titel: T.kontext.format, teile: formatTeile(editor) });
  }
  abschnitte.push({ titel: null, teile: kommentarTeile(editor) });
  abschnitte.push({ titel: T.kontext.sprache, teile: sprachTeile(editor, stelle) });
  abschnitte.push({ titel: T.kontext.link, teile: linkTeile(editor, kontext) });
  const beitraege = kontextBeitraege(editor, stelle);
  for (const a of beitraege) abschnitte.push({ titel: a.titel, teile: a.teile });
  const ort = editor.isEditable ? (stelle.block ?? obersterBlock(editor, stelle.pos)) : null;
  const eigene = abschnitte.some((a) => a.titel !== null && a.teile.length > 0);
  if (ort) {
    // Löscht ein Abschnitt schon genau diesen Block (Bild, Tabelle), steht "Löschen" nur dort.
    const block = blockTeile(editor, ort, kontext, { ohneLoeschen: beitraege.some((a) => a.loescht === ort.pos) });
    abschnitte.push(eigene
      ? { titel: null, teile: [{ art: 'gruppe', titel: T.kontext.block, symbol: 'fa-solid fa-grip-vertical', klasse: 'kt-kontext-block', teile: block }] }
      : { titel: T.kontext.block, teile: block });
  }
  const teile: MenueTeil[] = [];
  for (const a of abschnitte) {
    if (!a.teile.length) continue;
    if (teile.length) teile.push({ art: 'trenner' });
    if (a.titel) teile.push({ art: 'kopf', titel: a.titel });
    teile.push(...a.teile);
  }
  return teile;
}

/** Liegt `pos` in der aktuellen Auswahl (dann bleibt sie, wie bei jedem Kontextmenü)? */
function inAuswahl(editor: Editor, pos: number): boolean {
  const auswahl = editor.state.selection;
  if (auswahl instanceof CellSelection) {
    let drin = false;
    auswahl.forEachCell((zelle, zellePos) => (drin ||= pos > zellePos && pos < zellePos + zelle.nodeSize));
    return drin;
  }
  return !auswahl.empty && pos >= auswahl.from && pos <= auswahl.to;
}

/** Position eines Knotens ohne Text (Bild, Diagramm) unter dem Element, sonst null. */
function atomUnter(view: EditorView, ziel: Element | null): number | null {
  const insel = ziel?.closest('[contenteditable="false"]');
  if (!insel || !view.dom.contains(insel) || insel === view.dom) return null;
  try {
    const pos = view.posAtDOM(insel, 0);
    const $pos = view.state.doc.resolve(pos);
    for (const kandidat of [pos, pos - 1, $pos.depth > 0 ? $pos.before() : -1]) {
      if (kandidat < 0) continue;
      const knoten = view.state.doc.nodeAt(kandidat);
      if (knoten?.isAtom && view.nodeDOM(kandidat)?.contains(insel)) return kandidat;
    }
  } catch {
    return null;
  }
  return null;
}

/** Setzt die Auswahl an die Stelle des Klicks, außer er liegt in der Auswahl; liefert die Position. */
function auswahlAnStelle(editor: Editor, x: number, y: number, ziel: Element | null): number {
  const { view } = editor;
  const atom = atomUnter(view, ziel);
  if (atom !== null) {
    if (!inAuswahl(editor, atom + 1)) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, atom)));
    return atom;
  }
  let treffer: { pos: number } | null = null;
  try {
    treffer = view.posAtCoords({ left: x, top: y });
  } catch {
    treffer = null;
  }
  if (!treffer) return view.state.selection.from;
  if (!inAuswahl(editor, treffer.pos)) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(treffer.pos))));
  return treffer.pos;
}

/** Block ohne Text, auf den langes Drücken das Menü öffnet: oberster Block, kein Textblock, Finger auf einer Insel. */
function blockOhneText(editor: Editor, ziel: Element): BlockOrt | null {
  const { view } = editor;
  if (!view.dom.contains(ziel) || ziel.closest(BEDIENUNG)) return null;
  let oben: Element | null = ziel;
  while (oben && oben.parentElement !== view.dom) oben = oben.parentElement;
  if (!oben) return null;
  let ort: BlockOrt | null;
  try {
    ort = obersterBlock(editor, view.posAtDOM(oben, 0));
  } catch {
    return null;
  }
  if (!ort || ort.node.isTextblock) return null;
  const insel = ziel.closest('[contenteditable="false"]');
  return ort.node.isAtom || (insel && insel !== view.dom && oben.contains(insel)) ? ort : null;
}

/** Knoten im Text unter dem Finger, der sich ziehen lässt (Formel, Status, Bild im Text), sonst null. */
function knotenImText(editor: Editor, ziel: Element): BlockOrt | null {
  const { view } = editor;
  const dom = ziel.closest('[draggable="true"]');
  if (!dom || !view.dom.contains(dom) || dom === view.dom || ziel.closest(BEDIENUNG)) return null;
  let pos: number;
  try {
    pos = view.posAtDOM(dom, 0);
  } catch {
    return null;
  }
  for (const p of [pos, pos - 1]) {
    const node = p >= 0 ? view.state.doc.nodeAt(p) : null;
    if (node?.isInline && node.isAtom && node.type.spec.draggable && view.nodeDOM(p) === dom) return { pos: p, node };
  }
  return null;
}

/**
 * Überschrift, deren Klapp-Pfeil unter dem Finger liegt, oben wie in einem Aufklapper, einer Spalte oder
 * einer Hinweisbox; am Telefon füllt sein Tippziel den Rand neben ihr. Tippen klappt, langes Drücken meint genau diese
 * Überschrift, nicht den Block um sie herum.
 */
function ueberschriftAmPfeil(editor: Editor, ziel: Element): BlockOrt | null {
  const { view } = editor;
  const pfeil = ziel.closest('.kt-klapp');
  if (!pfeil || !view.dom.contains(pfeil)) return null;
  try {
    const $pos = view.state.doc.resolve(view.posAtDOM(pfeil, 0));
    return $pos.depth > 0 && $pos.parent.isTextblock ? blockAn(editor, $pos.before()) : null;
  } catch {
    return null;
  }
}

/** Block auf der Höhe eines Punkts auf dem Rand links neben dem Text. */
function blockAmRand(editor: Editor, e: PointerEvent): BlockOrt | null {
  const { view } = editor;
  const ziel = e.target as Element | null;
  // Der Rand gehört zu einem Element, das den Editor enthält (Spalte, Rollbereich), nicht zu einem Menü darüber.
  if (!ziel || !(ziel instanceof Element) || !ziel.contains(view.dom) || ziel === view.dom) return null;
  const r = view.dom.getBoundingClientRect();
  if (e.clientY < r.top || e.clientY > r.bottom || e.clientX >= r.left || e.clientX < r.left - RAND_PX) return null;
  const treffer = view.posAtCoords({ left: r.left + 1, top: e.clientY });
  return treffer ? obersterBlock(editor, treffer.inside >= 0 ? treffer.inside : treffer.pos) : null;
}

class KontextSteuerung {
  private menue: Schwebend | null = null;
  /** Kam die letzte Berührung des Editors vom Finger? Dann gehört langes Drücken auf Text dem Gerät. */
  private fingerZuletzt = false;
  private readonly toenung = document.createElement('div');
  private toenungAus: ReturnType<typeof setTimeout> | undefined;
  /** Menü, Tönung und Listener hängen hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();

  constructor(private readonly editor: Editor, private readonly kontext: EditorKontext | null) {
    const { signal } = this.abbau;
    lesenPruefen();
    this.toenung.className = 'kt-block-toenung kt-nicht-drucken';
    this.toenung.hidden = true;
    this.toenung.setAttribute('aria-hidden', 'true');
    document.body.append(this.toenung);
    beimAbbau(signal, () => {
      clearTimeout(this.toenungAus);
      this.toenung.remove();
      document.body.classList.remove(KLASSE_LANGDRUCK);
    });
    const zeiger = (e: PointerEvent) => (this.fingerZuletzt = e.pointerType === 'touch');
    document.addEventListener('pointerdown', zeiger, { capture: true, signal });
    beimAbbau(
      signal,
      // Auf dem Dokument: Der Rand links liegt außerhalb des Editors (Spalte der Seite).
      langdruckAnbinden(document.documentElement, (ziel) => this.amFinger(ziel), {
        ziel: (e) => this.fingerZiel(e),
        druecken: (an) => document.body.classList.toggle(KLASSE_LANGDRUCK, an),
        rollenSperren: false,
        ziehen: this.ziehen,
      }),
    );
  }

  /** Gemerkter Block je Langdruck (das Ziel ist sein DOM, der Rand liefert den Block über die Höhe). */
  private fingerOrt: BlockOrt | null = null;

  /**
   * Was Weiterziehen nach dem langen Drücken verschiebt: der Knoten im Text, die Überschrift am Pfeil, sonst der
   * innerste greifbare Block unter dem Finger (auf dem Rand der auf seiner Höhe). Das Menü gilt dem gedrückten Block
   * (`fingerOrt`): dem obersten, an einem Pfeil der Überschrift.
   */
  private ziehOrt: BlockOrt | null = null;

  private fingerZiel(e: PointerEvent): HTMLElement | null {
    this.fingerOrt = null;
    this.ziehOrt = null;
    const { editor } = this;
    if (editor.isDestroyed || !editor.isEditable || !(e.target instanceof Element) || this.menue) return null;
    const imText = knotenImText(editor, e.target);
    const amPfeil = ueberschriftAmPfeil(editor, e.target);
    const ort = imText ?? amPfeil ?? blockOhneText(editor, e.target) ?? blockAmRand(editor, e);
    const dom = ort ? editor.view.nodeDOM(ort.pos) : null;
    if (!ort || !(dom instanceof HTMLElement)) return null;
    this.fingerOrt = ort;
    this.ziehOrt = imText ?? amPfeil ?? ziehbarerBlock(editor.view, { x: e.clientX, y: e.clientY });
    return dom;
  }

  /** Weiterziehen nach dem langen Drücken verschiebt den gedrückten Block oder Knoten; das Menü geht dabei zu. */
  private readonly ziehen: LangdruckZiehen = {
    beginnen: () => {
      const ort = this.ziehOrt;
      const zug = this.editor.storage.ktAblage?.zug;
      if (!ort || !zug || this.editor.isDestroyed || this.editor.state.doc.nodeAt(ort.pos) !== ort.node) return false;
      this.menue?.schliessen();
      return zug.beginnen(NodeSelection.create(this.editor.state.doc, ort.pos));
    },
    bewegen: (x, y) => this.editor.storage.ktAblage?.zug?.bewegen(x, y),
    ende: (ablegen) => this.editor.storage.ktAblage?.zug?.beenden(ablegen),
  };

  private amFinger(dom: HTMLElement): void {
    const ort = this.fingerOrt;
    if (!ort || !dom.isConnected || this.editor.isDestroyed) return;
    const { view } = this.editor;
    // Auswahl an den Block, ohne Fokus: Die Bildschirmtastatur bleibt zu.
    const auswahl = ort.node.isAtom ? NodeSelection.create(view.state.doc, ort.pos) : TextSelection.near(view.state.doc.resolve(ort.pos + 1));
    view.dispatch(view.state.tr.setSelection(auswahl));
    this.toenen(dom);
    // Ein Knoten im Text hat keinen Griff; sein Menü steht an seiner Ecke. Ein Block ohne Griff (am Telefon eine
    // Überschrift mit Pfeil) bekommt das Menü unter sich, er bleibt lesbar.
    const griff = ort.node.isInline ? null : (this.editor.storage.ktGriff?.abruf ?? null);
    const anker = griff?.zeigen(ort.pos) ?? (ort.node.isInline ? null : dom);
    const r = dom.getBoundingClientRect();
    // Stelle im Block: bei einem Block mit Inhalt gleich nach seinem Anfang; ein Block ohne Inhalt (Bild, Formel,
    // Linie) hat kein Inneres, dort zählt die Stelle direkt davor. Dahinter läge schon der nächste Block.
    // Das Menü eines Blocks lässt den Block frei, auch wenn es am Griff hängt.
    this.zeigen(
      { pos: ort.node.isAtom ? ort.pos : ort.pos + 1, ziel: dom, finger: true, block: ort.node.isBlock ? ort : undefined },
      anker ? () => anker.getBoundingClientRect() : () => new DOMRect(r.left, r.top, 0, 0),
      () => griff?.freigeben(),
      false,
      ort.node.isInline ? undefined : () => (dom.isConnected ? dom.getBoundingClientRect() : null),
    );
  }

  private toenen(dom: HTMLElement): void {
    const r = dom.getBoundingClientRect();
    Object.assign(this.toenung.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.toenung.hidden = false;
    clearTimeout(this.toenungAus);
    this.toenungAus = setTimeout(() => (this.toenung.hidden = true), TOENUNG_MS);
  }

  private zeigen(stelle: KontextStelle, anker: () => DOMRect, danach?: () => void, fokus = false, freilassen?: () => DOMRect | null): boolean {
    const teile = kontextTeile(this.editor, this.kontext, stelle);
    if (!teile.length) {
      danach?.();
      return false;
    }
    this.menue = menueZeigen(anker, teile, {
      freilassen,
      titel: T.kontext.titel,
      klasse: 'kt-kontextmenue',
      fokus,
      signal: this.abbau.signal,
      beimSchliessen: (grund) => {
        this.menue = null;
        if (grund === 'abbau') return;
        danach?.();
        if (grund === 'escape' && !this.editor.isDestroyed && !this.editor.view.hasFocus()) this.editor.view.focus();
      },
    });
    return true;
  }

  /** Rechtsklick und Kontextmenü-Taste; false lässt das Menü des Browsers zu. */
  beiKontextmenue(e: MouseEvent): boolean {
    const ziel = e.target instanceof Element ? e.target : null;
    // Rechte Taste oder Control und Klick (Mac); sonst kam das Ereignis von der Tastatur.
    const maus = e.button === 2 || e.ctrlKey;
    if (maus && e.shiftKey) return false;
    if ((e as PointerEvent).pointerType === 'touch' || (maus && this.fingerZuletzt)) return false;
    if (ziel?.closest(EIGENES_MENUE)) return false;
    let offen: boolean;
    if (maus) {
      const pos = auswahlAnStelle(this.editor, e.clientX, e.clientY, ziel);
      const punkt = new DOMRect(e.clientX, e.clientY, 0, 0);
      offen = this.zeigen({ pos, ziel, finger: false }, () => punkt);
    } else {
      offen = this.anSchreibmarke();
    }
    if (offen) e.preventDefault();
    return offen;
  }

  /** Menü an der Schreibmarke (Tastatur, Befehl der Hülle); der Fokus geht auf den ersten Eintrag. */
  anSchreibmarke(): boolean {
    if (this.editor.isDestroyed || this.menue) return false;
    const { view } = this.editor;
    const { from, to } = view.state.selection;
    let kasten: DOMRect;
    try {
      const a = view.coordsAtPos(from);
      const b = view.coordsAtPos(to);
      kasten = new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), 0, Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top));
    } catch {
      // Ohne Lage der Schreibmarke (etwa ein verborgener Block) steht das Menü am Anfang des Textes.
      const r = view.dom.getBoundingClientRect();
      kasten = new DOMRect(r.left, r.top, 0, 0);
    }
    const ziel = view.domAtPos(from).node;
    return this.zeigen({ pos: from, ziel: ziel instanceof Element ? ziel : ziel.parentElement, finger: false }, () => kasten, undefined, true);
  }

  destroy(): void {
    this.abbau.abort();
  }
}

const SCHLUESSEL = new PluginKey('ktKontextmenue');

export const Kontextmenue = Extension.create<KontextmenueOptionen, KontextmenueSpeicher>({
  name: 'ktKontextmenue',

  addOptions() {
    return { kontext: null };
  },

  addStorage() {
    return { oeffnen: null };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const speicher = this.storage;
    const kontext = this.options.kontext;
    let steuerung: KontextSteuerung | null = null;
    return [
      new Plugin({
        key: SCHLUESSEL,
        view: () => {
          steuerung = new KontextSteuerung(editor, kontext);
          speicher.oeffnen = () => steuerung?.anSchreibmarke() ?? false;
          return {
            destroy: () => {
              steuerung?.destroy();
              steuerung = null;
              speicher.oeffnen = null;
            },
          };
        },
        props: {
          handleDOMEvents: {
            contextmenu: (_view, e) => steuerung?.beiKontextmenue(e) ?? false,
          },
        },
      }),
    ];
  },
});
