/**
 * Griffe an Zeilen und Spalten einer Tabelle, dazu ein Zellknopf und je ein Papierkorb an Zeile und Spalte, an der
 * überfahrenen Zelle oder an der Zelle der Schreibmarke. Jeder Griff öffnet ein Menü mit den Aktionen aus
 * `aktionen.ts`; Ziehen am Griff verschiebt die Zeile bzw. Spalte (`verschieben.ts`), den Rand mit Plus-Leisten und
 * Ecke zeigt `rand.ts`. Mit dem Finger gibt es keinen Zellknopf: Langes Drücken auf eine Zelle öffnet ihr Menü
 *, ein kurzes Tippen setzt nur die Schreibmarke. "Zellen auswählen" im Zellmenü am Finger beginnt eine
 * Zellauswahl: Jedes weitere Tippen auf eine Zelle zieht das Rechteck bis dorthin, eine Leiste unten bietet Verbinden,
 * Farbe, Ausrichten und Leeren, "Fertig" beendet sie. Das Kontextmenü bekommt das Zellmenü als Beitrag.
 */
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { CellSelection, columnResizingPluginKey, TableMap } from '@tiptap/pm/tables';
import { FARB_TITEL, TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { langdruckAnbinden } from '../../../langdruck';
import type { KontextBeitrag } from '../../../kontextbeitrag';
import { element, symbol, symbolKnopf, textKnopf } from '../gemeinsam/dom';
import { beiEbene, offeneEbenen } from '../../../menues/ebene';
import { leisteUntenOeffnen } from '../../../menues/randleisten';
import { menueZeigen, schwebendOffen, schwebendSchliessen, type MenueFarbe, type MenueTeil } from '../gemeinsam/schwebend';
import * as aktion from './aktionen';
import { rollBereich, sichtbarerTeil, spaltenGrenzen, zeilenGrenzen } from './geometrie';
import { ZELL_FARBEN, type Ausrichtung, type ZellFarbe } from './markdown';
import { RandAnsicht } from './rand';
import { griffZiehenAnbinden, Verschieben, ziehZiele } from './verschieben';
import { TABELLEN_VORGABEN } from './vorgaben';
import { beimAbbau, spaeter } from '../../../abbau';

const T = TEXTE_BLOECKE.tabelle;
const { ausblendenMs: VERZOEGERUNG_AUSBLENDEN, zellknopfEinzug: ZELLKNOPF_EINZUG } = TABELLEN_VORGABEN;

type Art = 'zeile' | 'spalte' | 'zelle';

/** Fläche, auf die ein Menü der Tabelle wirkt: Zeile, Spalte (über die ganze Tabelle) oder Zelle; null ohne Zelle. */
function wirkflaeche(art: Art, zelle: HTMLElement | null): DOMRect | null {
  if (!zelle?.isConnected) return null;
  const z = zelle.getBoundingClientRect();
  if (art === 'zeile') return zelle.closest('tr')?.getBoundingClientRect() ?? z;
  if (art === 'spalte') {
    const t = zelle.closest('table')?.getBoundingClientRect();
    return t ? new DOMRect(z.left, t.top, z.width, t.height) : z;
  }
  return z;
}

const MENUE_TITEL: Record<Art, string> = { zeile: T.zeilenGriff, spalte: T.spaltenGriff, zelle: T.zellenGriff };

/** Klasse am Body, solange ein Finger auf einer Zelle liegt (sperrt Textauswahl und Menü des Geräts, bloecke.css). */
const KLASSE_LANGDRUCK = 'kt-tabelle-langdruck';

function griffKnopf(klasse: string, symbolKlassen: string, titel: string): HTMLButtonElement {
  const knopf = element('button', `kt-tabelle-griff ${klasse} kt-nicht-drucken`, { type: 'button', title: titel, 'aria-label': titel });
  knopf.append(symbol(symbolKlassen));
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  return knopf;
}

function farbTeile(aktuell: ZellFarbe | null, setzen: (farbe: ZellFarbe | null) => void): MenueTeil {
  const farben: MenueFarbe[] = [
    { titel: T.keineFarbe, flaeche: '', aktiv: aktuell === null, aktion: () => setzen(null) },
    ...ZELL_FARBEN.map((farbe) => ({
      titel: FARB_TITEL[farbe],
      flaeche: `var(--kt-mark-${farbe})`,
      aktiv: aktuell === farbe,
      aktion: () => setzen(farbe),
    })),
  ];
  return { art: 'farben', farben };
}

function ausrichtungsTeile(editor: Editor, ziel: aktion.ZellZiel): MenueTeil {
  const aktuell = aktion.spaltenAusrichtung(ziel);
  const knopf = (wert: Ausrichtung, titel: string, symbolKlassen: string) => ({
    titel,
    symbol: symbolKlassen,
    aktiv: aktuell === wert,
    aktion: () => aktion.ausrichten(editor, ziel, aktuell === wert ? null : wert),
  });
  return {
    art: 'knoepfe',
    knoepfe: [
      knopf('left', T.links, 'fa-solid fa-align-left'),
      knopf('center', T.mitte, 'fa-solid fa-align-center'),
      knopf('right', T.rechts, 'fa-solid fa-align-right'),
    ],
  };
}

function verschiebeEintrag(
  editor: Editor,
  ziel: aktion.ZellZiel,
  art: 'zeile' | 'spalte',
  schritt: -1 | 1,
  titel: string,
  symbolKlassen: string,
): MenueTeil {
  const sperre = aktion.verschiebeSperre(ziel, art, schritt);
  return {
    art: 'eintrag',
    titel,
    symbol: symbolKlassen,
    gesperrt: sperre !== null,
    hinweis: sperre === 'kopf' ? (art === 'zeile' ? T.kopfzeileBleibt : T.kopfspalteBleibt) : undefined,
    aktion: () => aktion.verschieben(editor, ziel, art, schritt),
  };
}

function loeschTeile(editor: Editor, ziel: aktion.ZellZiel, art: 'zeile' | 'spalte'): MenueTeil[] {
  const rueckt = aktion.kopfRueckt(ziel, art);
  // Die letzte Zeile bzw. Spalte lässt sich nicht einzeln löschen: Der Eintrag fehlt dann, "Tabelle löschen" bleibt.
  const linieLoeschen: MenueTeil[] = aktion.kannEntfernen(ziel, art)
    ? [{
      art: 'eintrag',
      titel: art === 'zeile' ? T.zeileLoeschen : T.spalteLoeschen,
      symbol: 'fa-regular fa-trash-can',
      gefahr: true,
      hinweis: rueckt ? (art === 'zeile' ? T.kopfzeileRueckt : T.kopfspalteRueckt) : undefined,
      aktion: () => aktion.loeschen(editor, ziel, art),
    }]
    : [];
  return [
    { art: 'trenner' },
    { art: 'eintrag', titel: T.leeren, symbol: 'fa-solid fa-eraser', aktion: () => aktion.leeren(editor, ziel, art) },
    ...linieLoeschen,
    { art: 'eintrag', titel: T.tabelleLoeschen, symbol: 'fa-solid fa-table-cells-large', gefahr: true, aktion: () => aktion.tabelleLoeschen(editor, ziel) },
  ];
}

export function spaltenMenue(editor: Editor, ziel: aktion.ZellZiel): MenueTeil[] {
  const verbunden = aktion.hatVerbundeneZellen(ziel.tabelle);
  const teile: MenueTeil[] = [];
  if (ziel.spalte === 0) {
    teile.push({ art: 'eintrag', titel: T.kopfspalte, symbol: 'fa-solid fa-table-columns', aktiv: aktion.kopfspalteAn(ziel), aktion: () => aktion.kopfUmschalten(editor, ziel, 'spalte') });
  }
  teile.push(
    { art: 'kopf', titel: T.ausrichtung },
    ausrichtungsTeile(editor, ziel),
    { art: 'kopf', titel: T.farbe },
    farbTeile(aktion.zellFarbe(ziel), (farbe) => aktion.einfaerben(editor, ziel, 'spalte', farbe)),
    { art: 'trenner' },
    { art: 'eintrag', titel: T.spalteLinks, symbol: 'fa-solid fa-arrow-left', aktion: () => aktion.einfuegen(editor, ziel, 'links') },
    { art: 'eintrag', titel: T.spalteRechts, symbol: 'fa-solid fa-arrow-right', aktion: () => aktion.einfuegen(editor, ziel, 'rechts') },
    verschiebeEintrag(editor, ziel, 'spalte', -1, T.nachLinks, 'fa-solid fa-angles-left'),
    verschiebeEintrag(editor, ziel, 'spalte', 1, T.nachRechts, 'fa-solid fa-angles-right'),
    { art: 'eintrag', titel: T.sortierenAuf, symbol: 'fa-solid fa-arrow-down-a-z', gesperrt: verbunden, hinweis: verbunden ? T.nichtBeiVerbunden : undefined, aktion: () => aktion.sortieren(editor, ziel, 'auf') },
    { art: 'eintrag', titel: T.sortierenAb, symbol: 'fa-solid fa-arrow-down-z-a', gesperrt: verbunden, hinweis: verbunden ? T.nichtBeiVerbunden : undefined, aktion: () => aktion.sortieren(editor, ziel, 'ab') },
    ...loeschTeile(editor, ziel, 'spalte'),
  );
  return teile;
}

export function zeilenMenue(editor: Editor, ziel: aktion.ZellZiel): MenueTeil[] {
  const teile: MenueTeil[] = [];
  if (ziel.zeile === 0) {
    teile.push({ art: 'eintrag', titel: T.kopfzeile, symbol: 'fa-solid fa-heading', aktiv: aktion.kopfzeileAn(ziel), aktion: () => aktion.kopfUmschalten(editor, ziel, 'zeile') });
  }
  teile.push(
    { art: 'kopf', titel: T.farbe },
    farbTeile(aktion.zellFarbe(ziel), (farbe) => aktion.einfaerben(editor, ziel, 'zeile', farbe)),
    { art: 'trenner' },
    { art: 'eintrag', titel: T.zeileOben, symbol: 'fa-solid fa-arrow-up', aktion: () => aktion.einfuegen(editor, ziel, 'oben') },
    { art: 'eintrag', titel: T.zeileUnten, symbol: 'fa-solid fa-arrow-down', aktion: () => aktion.einfuegen(editor, ziel, 'unten') },
    verschiebeEintrag(editor, ziel, 'zeile', -1, T.nachOben, 'fa-solid fa-angles-up'),
    verschiebeEintrag(editor, ziel, 'zeile', 1, T.nachUnten, 'fa-solid fa-angles-down'),
    ...loeschTeile(editor, ziel, 'zeile'),
  );
  return teile;
}

/** Zusätze des Zellmenüs, die nur am Finger gelten. */
export interface ZellMenueZusatz {
  /** Beginnt die Zellauswahl am Finger; ohne Angabe fehlt der Eintrag. */
  zellenAuswaehlen?: () => void;
}

export function zellenMenue(editor: Editor, ziel: aktion.ZellZiel, zusatz: ZellMenueZusatz = {}): MenueTeil[] {
  const auswaehlen: MenueTeil[] = zusatz.zellenAuswaehlen
    ? [{ art: 'eintrag', titel: T.zellenAuswaehlen, symbol: 'fa-solid fa-table-cells', aktion: zusatz.zellenAuswaehlen }, { art: 'trenner' }]
    : [];
  return [
    ...auswaehlen,
    { art: 'eintrag', titel: T.verbinden, symbol: 'fa-solid fa-object-group', gesperrt: !aktion.kannVerbinden(editor), aktion: () => aktion.verbinden(editor) },
    { art: 'eintrag', titel: T.teilen, symbol: 'fa-solid fa-object-ungroup', gesperrt: !aktion.kannTeilen(editor, ziel), aktion: () => aktion.teilen(editor, ziel) },
    { art: 'kopf', titel: T.farbe },
    farbTeile(aktion.zellFarbe(ziel), (farbe) => aktion.einfaerben(editor, ziel, 'auswahl', farbe)),
    { art: 'trenner' },
    { art: 'eintrag', titel: T.leeren, symbol: 'fa-solid fa-eraser', aktion: () => aktion.leeren(editor, ziel, 'zelle') },
    { art: 'eintrag', titel: T.tabelleLoeschen, symbol: 'fa-solid fa-table-cells-large', gefahr: true, aktion: () => aktion.tabelleLoeschen(editor, ziel) },
  ];
}

/** Zelle, in der die Schreibmarke steht (bei Zellauswahl die Kopfzelle der Auswahl). */
function cursorZellPos(view: EditorView): number | null {
  const { selection } = view.state;
  if (selection instanceof CellSelection) return selection.$headCell.pos;
  const $kopf = selection.$head;
  for (let tiefe = $kopf.depth; tiefe > 0; tiefe--) {
    const rolle = $kopf.node(tiefe).type.spec.tableRole;
    if (rolle === 'cell' || rolle === 'header_cell') return $kopf.before(tiefe);
  }
  return null;
}

/** Mindestgröße eines Tippziels in Pixeln (mit dem Finger 44, mit der Maus 0; themen/basis.css). */
function tippziel(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kt-tippziel')) || 0;
}

/** Bedient ein Finger das Gerät? Maßgeblich ist wie überall `(pointer: coarse)`, über das Tippziel aus basis.css. */
function mitFinger(): boolean {
  return tippziel() > 0;
}

/** Läuft gerade das Ziehen einer Spaltenbreite (oder steht der Zeiger auf der Grenze)? */
function spaltenbreiteAktiv(view: EditorView): boolean {
  const zustand = columnResizingPluginKey.getState(view.state);
  return !!zustand && (zustand.activeHandle > -1 || !!zustand.dragging);
}

/**
 * Griffe, Papierkorb und Rand der Tabelle. Sie stehen an der Zelle unter der Maus, sonst an der Zelle der
 * Schreibmarke (mit dem Finger also erst, wenn die Schreibmarke in der Tabelle steht, und beim Wandern mit der
 * Tastatur). Solange ein Menü offen ist oder gezogen wird, bleiben sie stehen.
 */
class GriffAnsicht {
  private readonly spalte = griffKnopf('spalte', 'fa-solid fa-grip', T.spaltenGriff);
  private readonly zeile = griffKnopf('zeile', 'fa-solid fa-grip-vertical', T.zeilenGriff);
  private readonly zelle = griffKnopf('zelle', 'fa-solid fa-chevron-down', T.zellenGriff);
  private readonly spalteWeg = griffKnopf('weg', 'fa-regular fa-trash-can', T.spalteLoeschen);
  private readonly zeileWeg = griffKnopf('weg', 'fa-regular fa-trash-can', T.zeileLoeschen);
  private readonly wegVorschau = element('div', 'kt-tabelle-weg-vorschau kt-nicht-drucken', { 'aria-hidden': 'true' });
  /** Kurze Tönung der Zelle, deren Menü langes Drücken geöffnet hat. */
  private readonly toenung = element('div', 'kt-tabelle-zell-toenung kt-nicht-drucken', { 'aria-hidden': 'true' });
  private toenungAus: ReturnType<typeof setTimeout> | undefined;
  private readonly rand: RandAnsicht;
  /** Zelle unter der Maus (nie unter dem Finger); ohne sie gilt die Zelle der Schreibmarke. */
  private ueberfahren: HTMLElement | null = null;
  /** Zelle der Griffe an Zeile und Spalte. */
  private zellElement: HTMLElement | null = null;
  /** Zelle des Zellknopfs: immer die der Schreibmarke, damit er nie unter einem Klick in den Text auftaucht. */
  private knopfZelle: HTMLElement | null = null;
  /** Beim Schreiben ruht der Zellknopf (er verdeckt sonst in schmalen Zellen den Text), bis Maus oder Schreibmarke wandern. */
  private knopfRuht = false;
  /**
   * Kam die letzte Berührung des Editors vom Finger? Dann gibt es keinen Zellknopf. Bis zur ersten Berührung (null)
   * gilt das Gerät; danach zählt die Eingabe selbst, denn Maus und Stift am Tablet brauchen den Knopf (sie kennen kein
   * langes Drücken), und ein Finger am Bildschirm eines Rechners mit Maus träfe ihn statt des Textes.
   */
  private fingerZuletzt: boolean | null = null;
  private bereich: HTMLElement | null = null;
  /** Letzte Lage der Maus über der Tabelle (für Zellen über mehrere Zeilen oder Spalten). */
  private zeiger: { x: number; y: number } | null = null;
  private ausblenden: ReturnType<typeof setTimeout> | undefined;
  private menueOffen = false;
  /** Griff, an dem das offene Menü der Ansicht hängt; er bleibt stehen, alles andere weicht dem Menü. */
  private menueAnker: HTMLElement | null = null;
  private zieht = false;
  /** Zellauswahl am Finger: Ankerzelle und Leiste unten; null, solange keine läuft. */
  private zellwahl: { anker: number; leiste: HTMLElement; anzahl: HTMLElement; verbinden: HTMLButtonElement; abmelden: () => void } | null = null;
  /** Beginn der laufenden Berührung, um ein kurzes Tippen während der Zellauswahl zu erkennen. */
  private tippStart: { x: number; y: number; zeit: number } | null = null;
  /** Knöpfe, Listener, Menüs, Rand und laufende Züge hängen hieran; destroy bricht nur ab. */
  private readonly abbau = new AbortController();

  constructor(private readonly view: EditorView, private readonly editor: Editor) {
    const { signal } = this.abbau;
    const speicher = (editor.storage as unknown as { ktTabellenGriffe?: TabellenSpeicher }).ktTabellenGriffe!;
    speicher.ansicht = this;
    beimAbbau(signal, () => {
      this.zellwahlBeenden(false);
      if (speicher.ansicht === this) speicher.ansicht = null;
      this.ausblendenAbbrechen();
      clearTimeout(this.toenungAus);
      for (const knopf of this.knoepfe()) knopf.remove();
      this.wegVorschau.remove();
      this.toenung.remove();
      document.body.classList.remove(KLASSE_LANGDRUCK);
    });
    for (const knopf of this.knoepfe()) {
      knopf.hidden = true;
      knopf.addEventListener('mouseenter', () => this.ausblendenAbbrechen());
      knopf.addEventListener('mouseleave', () => this.spaeterAusblenden());
      document.body.append(knopf);
    }
    this.wegVorschau.hidden = true;
    this.toenung.hidden = true;
    document.body.append(this.wegVorschau, this.toenung);
    this.spalte.addEventListener('click', () => this.menueOeffnen('spalte', this.spalte));
    this.zeile.addEventListener('click', () => this.menueOeffnen('zeile', this.zeile));
    this.zelle.addEventListener('click', () => this.menueOeffnen('zelle', this.zelle));
    this.spalteWeg.addEventListener('click', () => this.schnellLoeschen('spalte', this.spalteWeg));
    this.zeileWeg.addEventListener('click', () => this.schnellLoeschen('zeile', this.zeileWeg));
    for (const [knopf, art] of [[this.spalteWeg, 'spalte'], [this.zeileWeg, 'zeile']] as const) {
      knopf.addEventListener('mouseenter', () => this.wegZeigen(art));
      knopf.addEventListener('focus', () => this.wegZeigen(art));
      knopf.addEventListener('mouseleave', () => (this.wegVorschau.hidden = true));
      knopf.addEventListener('blur', () => (this.wegVorschau.hidden = true));
    }
    griffZiehenAnbinden(this.spalte, (start) => this.ziehenBeginnen('spalte', start), signal);
    griffZiehenAnbinden(this.zeile, (start) => this.ziehenBeginnen('zeile', start), signal);
    beimAbbau(signal, langdruckAnbinden(view.dom, (zelle) => this.zellMenueAmFinger(zelle), {
        mass: TABELLEN_VORGABEN.langdruck,
        ziel: (e) => this.zelleUnter(e),
        druecken: (an) => document.body.classList.toggle(KLASSE_LANGDRUCK, an),
        getippt: (_, e) => this.inAuswahlGetippt(e),
        // Der Editor ist die ganze Seite: Rollen soll dort nie auf ein Skript warten.
        rollenSperren: false,
      }));
    this.rand = new RandAnsicht(editor, (aktiv) => this.ziehenMelden(aktiv), {
      betreten: () => this.ausblendenAbbrechen(),
      verlassen: () => this.spaeterAusblenden(),
    }, signal);
    // Ist ein Menü offen (Slash, Typwahl, Kontextmenü, Zellmenü), weichen Griffe und Rand: Sie lägen sonst darüber.
    beimAbbau(signal, beiEbene(this.beiEbene));
    view.dom.addEventListener('pointerdown', this.beiBeruehrung, { capture: true, signal });
    view.dom.addEventListener('touchstart', this.beiTippStart, { passive: true, signal });
    view.dom.addEventListener('touchend', this.beiTippEnde, { passive: false, signal });
    view.dom.addEventListener('pointermove', this.beiBewegung, { signal });
    view.dom.addEventListener('pointerleave', this.beimVerlassen, { signal });
    view.dom.addEventListener('focus', this.neuPlatzieren, { signal });
    view.dom.addEventListener('blur', this.nachFokusVerlust, { signal });
    window.addEventListener('scroll', this.beimRollen, { capture: true, signal });
    window.addEventListener('resize', this.beimRollen, { signal });
  }

  private knoepfe(): HTMLButtonElement[] {
    return [this.spalte, this.zeile, this.zelle, this.spalteWeg, this.zeileWeg];
  }

  /** Maus und Stift ziehen die Griffe mit; der Finger nicht, dort gilt allein die Schreibmarke. */
  private readonly beiBewegung = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !this.editor.isEditable || this.eingefroren()) return;
    const zelle = (e.target as Element | null)?.closest?.('td, th') as HTMLElement | null;
    if (!zelle || !this.view.dom.contains(zelle)) return this.spaeterAusblenden();
    this.ausblendenAbbrechen();
    if (e.movementX || e.movementY) this.knopfRuht = this.fingerZuletzt = false;
    this.zeiger = { x: e.clientX, y: e.clientY };
    this.ueberfahren = zelle;
    this.platzieren();
  };

  private readonly beiBeruehrung = (e: PointerEvent) => {
    this.fingerZuletzt = e.pointerType === 'touch';
  };

  private readonly beimVerlassen = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') this.spaeterAusblenden();
  };

  /** Zelle unter dem Finger, auf der langes Drücken das Zellmenü öffnen darf. */
  private zelleUnter(e: PointerEvent): HTMLElement | null {
    if (!this.editor.isEditable || this.eingefroren()) return null;
    const zelle = (e.target as Element | null)?.closest?.('td, th') as HTMLElement | null;
    return zelle && this.view.dom.contains(zelle) ? zelle : null;
  }

  /** Langes Drücken auf eine Zelle: kurze Tönung als Rückmeldung, dann das Zellmenü an der Zelle. */
  private zellMenueAmFinger(zelle: HTMLElement): void {
    if (!zelle.isConnected || this.eingefroren()) return;
    this.toenen(zelle);
    this.menueOeffnen('zelle', () => zelle.getBoundingClientRect(), zelle, true);
  }

  /** Zellmenü für das Kontextmenü (Rechtsklick, Tastatur): dieselben Einträge wie am Zellknopf. */
  zellenTeile(ziel: aktion.ZellZiel, finger: boolean): MenueTeil[] {
    return zellenMenue(this.editor, ziel, finger && !this.zellwahl ? { zellenAuswaehlen: () => this.zellwahlStarten(ziel) } : {});
  }

  // ---------- Zellauswahl am Finger ----------

  private zellwahlStarten(ziel: aktion.ZellZiel): void {
    const frisch = aktion.zielAusPosition(this.view.state.doc, ziel.zellePos + 1);
    if (!frisch || this.zellwahl) return;
    aktion.rechteckWaehlen(this.editor, frisch.zellePos, frisch.zellePos);
    // Die Bildschirmtastatur geht weg: Ab hier wird gewählt, nicht geschrieben.
    if (this.view.hasFocus()) (this.view.dom as HTMLElement).blur();
    const anzahl = element('span', 'kt-tabelle-zellwahl-anzahl', { 'aria-live': 'polite' });
    const verbinden = symbolKnopf('fa-solid fa-object-group', T.verbinden, () => aktion.verbinden(this.editor));
    const farbe = symbolKnopf('fa-solid fa-palette', T.farbe, () => {
      const z = this.zellwahlZiel();
      if (z) menueZeigen(farbe, [farbTeile(aktion.zellFarbe(z), (f) => aktion.einfaerben(this.editor, z, 'auswahl', f))], { lage: 'oben', titel: T.farbe, signal: this.abbau.signal });
    });
    const ausrichten = symbolKnopf('fa-solid fa-align-left', T.ausrichten, () => {
      const jetzt = aktion.auswahlAusrichtung(this.editor);
      const knopf = (wert: Ausrichtung, titel: string, s: string) => ({ titel, symbol: s, aktiv: jetzt === wert, aktion: () => aktion.auswahlAusrichten(this.editor, jetzt === wert ? null : wert) });
      menueZeigen(ausrichten, [{ art: 'knoepfe', knoepfe: [knopf('left', T.links, 'fa-solid fa-align-left'), knopf('center', T.mitte, 'fa-solid fa-align-center'), knopf('right', T.rechts, 'fa-solid fa-align-right')] }], { lage: 'oben', titel: T.ausrichtung, signal: this.abbau.signal });
    });
    const leeren = symbolKnopf('fa-solid fa-eraser', T.leeren, () => {
      const z = this.zellwahlZiel();
      if (z) aktion.leeren(this.editor, z, 'zelle');
    });
    const fertig = textKnopf(T.fertig, () => this.zellwahlBeenden(), '');
    const leiste = element('div', 'kt-schwebend kt-leiste kt-tabelle-zellwahl kt-nicht-drucken', { role: 'toolbar', 'aria-label': T.zellwahl });
    leiste.append(anzahl, element('span', 'kt-trenner-senkrecht'), verbinden, farbe, ausrichten, leeren, element('span', 'kt-trenner-senkrecht'), fertig);
    document.body.append(leiste);
    // Leiste am unteren Rand: Meldungen stehen über ihr, nie auf ihr.
    this.zellwahl = { anker: frisch.zellePos, leiste, anzahl, verbinden, abmelden: leisteUntenOeffnen(leiste) };
    this.zellwahlAktualisieren();
  }

  /** Ziel für die Aktionen der Leiste: die Ankerzelle der laufenden Auswahl. */
  private zellwahlZiel(): aktion.ZellZiel | null {
    return this.zellwahl ? aktion.zielAusPosition(this.view.state.doc, this.zellwahl.anker + 1) : null;
  }

  private zellwahlAktualisieren(): void {
    const wahl = this.zellwahl;
    if (!wahl) return;
    const auswahl = this.view.state.selection;
    if (!(auswahl instanceof CellSelection) || !this.editor.isEditable) return this.zellwahlBeenden(false);
    wahl.anker = auswahl.$anchorCell.pos;
    wahl.anzahl.textContent = T.zellenAnzahl(aktion.auswahlAnzahl(this.editor));
    wahl.verbinden.disabled = !aktion.kannVerbinden(this.editor);
  }

  /** Beendet die Zellauswahl; mit `schreibmarke` steht danach die Schreibmarke in der Ankerzelle (ohne Tastatur). */
  zellwahlBeenden(schreibmarke = true): void {
    const wahl = this.zellwahl;
    if (!wahl) return;
    this.zellwahl = null;
    wahl.abmelden();
    wahl.leiste.remove();
    schwebendSchliessen();
    if (!schreibmarke || this.editor.isDestroyed) return;
    const { state } = this.view;
    const pos = Math.min(wahl.anker + 1, state.doc.content.size);
    this.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos))));
  }

  private readonly beiTippStart = (e: TouchEvent) => {
    const t = e.touches[0];
    this.tippStart = this.zellwahl && e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, zeit: Date.now() } : null;
  };

  /**
   * Kurzes Tippen auf eine Zelle während der Zellauswahl zieht das Rechteck bis dorthin. Das Gerät setzt dabei weder
   * die Schreibmarke noch öffnet es die Tastatur (kein Klick danach).
   */
  private readonly beiTippEnde = (e: TouchEvent) => {
    const start = this.tippStart;
    this.tippStart = null;
    const t = e.changedTouches[0];
    if (!this.zellwahl || !start || !t || e.touches.length > 0) return;
    const { dauerMs, toleranzPx } = TABELLEN_VORGABEN.langdruck;
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > toleranzPx || Date.now() - start.zeit >= dauerMs) return;
    const zelle = document.elementFromPoint(t.clientX, t.clientY)?.closest('td, th');
    if (!zelle || !this.view.dom.contains(zelle)) return;
    if (e.cancelable) e.preventDefault();
    this.zellwahlErweitern(zelle as HTMLElement);
  };

  private zellwahlErweitern(zelle: HTMLElement): void {
    const wahl = this.zellwahl;
    const anker = this.zellwahlZiel();
    if (!wahl || !anker) return;
    let ziel: aktion.ZellZiel | null;
    try {
      ziel = aktion.zielAusPosition(this.view.state.doc, this.view.posAtDOM(zelle, 0));
    } catch {
      return;
    }
    // Nur innerhalb derselben Tabelle.
    if (!ziel || ziel.tabellePos !== anker.tabellePos) return;
    aktion.rechteckWaehlen(this.editor, anker.zellePos, ziel.zellePos);
  }

  /**
   * Ein Tippen mit dem Finger setzt nur die Schreibmarke, auch in eine Zellauswahl (etwa die gerade verschobene
   * Zeile). Das Gerät hielte dort sonst die verborgene Auswahl im Text fest und markierte ein Wort samt Menü.
   */
  private inAuswahlGetippt(e: PointerEvent): void {
    // Während der Zellauswahl am Finger erweitert ein Tippen die Auswahl (beiTippEnde), statt sie aufzuheben.
    if (this.zellwahl) return;
    const { state } = this.view;
    if (!(state.selection instanceof CellSelection)) return;
    const stelle = this.view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!stelle) return;
    this.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(stelle.pos))));
  }

  private toenen(zelle: HTMLElement): void {
    const r = zelle.getBoundingClientRect();
    Object.assign(this.toenung.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.toenung.hidden = false;
    clearTimeout(this.toenungAus);
    this.toenungAus = setTimeout(() => (this.toenung.hidden = true), TABELLEN_VORGABEN.toenungMs);
  }

  private eingefroren(): boolean {
    return this.menueOffen || this.zieht;
  }

  /** Verlässt die Maus die Tabelle, gehen die Griffe nach kurzer Pause zur Zelle der Schreibmarke oder weg. */
  private readonly spaeterAusblenden = () => {
    if (this.eingefroren() || this.ausblenden !== undefined || !this.ueberfahren) return;
    this.ausblenden = setTimeout(() => {
      this.ausblenden = undefined;
      if (this.eingefroren() || schwebendOffen()) return;
      this.ueberfahren = null;
      this.platzieren();
    }, VERZOEGERUNG_AUSBLENDEN);
  };

  private ausblendenAbbrechen(): void {
    clearTimeout(this.ausblenden);
    this.ausblenden = undefined;
  }

  private readonly neuPlatzieren = () => {
    if (!this.eingefroren()) this.platzieren();
    else this.rand.aktualisieren();
  };

  /**
   * Rollen und Fenstergröße: Bei offenem Menü wandert sein Griff mit der Zelle, und das Menü folgt ihm. Rollt der
   * Griff aus dem sichtbaren Teil der Tabelle, schließt das Menü, statt ohne Bezug stehen zu bleiben.
   */
  private readonly beimRollen = () => {
    if (!this.menueOffen || this.zieht) return this.neuPlatzieren();
    this.platzieren();
    if (this.menueAnker?.hidden) schwebendSchliessen();
  };

  private readonly nachFokusVerlust = () => {
    // Erst nach dem Wechsel steht fest, wohin der Fokus ging (ein Menü der Griffe hält die Ansicht selbst fest).
    spaeter(this.abbau.signal, () => this.neuPlatzieren());
  };

  private cursorZelle(): HTMLElement | null {
    if (!this.view.hasFocus()) return null;
    const pos = cursorZellPos(this.view);
    if (pos === null) return null;
    const dom = this.view.nodeDOM(pos);
    return dom instanceof HTMLElement && dom.matches('td, th') && this.view.dom.contains(dom) ? dom : null;
  }

  private readonly beiEbene = () => {
    if (this.zieht) return;
    if (offeneEbenen().length) this.menuenWeichen();
    else if (!this.menueOffen) this.platzieren();
  };

  /**
   * Solange ein Menü offen ist, steht nur der Griff, an dem es hängt. Die übrigen Griffe, Papierkörbe,
   * Plus-Leisten und die Ecke verdeckten sonst Menü und Zellinhalt.
   */
  private menuenWeichen(): boolean {
    if (!offeneEbenen().length) return false;
    for (const knopf of this.knoepfe()) if (knopf !== this.menueAnker) knopf.hidden = true;
    this.wegVorschau.hidden = true;
    this.rand.verbergen();
    return true;
  }

  private verbergen(): void {
    for (const knopf of this.knoepfe()) knopf.hidden = true;
    this.wegVorschau.hidden = true;
    this.zellElement = null;
    this.rand.verbergen();
  }

  private platzieren(): void {
    if (!this.editor.isEditable) return this.verbergen();
    const zelle = this.ueberfahren?.isConnected ? this.ueberfahren : this.cursorZelle();
    if (!zelle) this.ueberfahren = null;
    this.zellElement = zelle;
    const ziel = this.ziel();
    const tabelle = zelle?.closest('table');
    const zeile = tabelle?.rows[ziel?.zeile ?? -1];
    if (!zelle || !ziel || !tabelle || !zeile) return this.verbergen();
    const z = this.spaltenRahmen(zelle, ziel);
    const sicht = sichtbarerTeil(tabelle);
    const r = zeile.getBoundingClientRect();
    for (const knopf of this.knoepfe()) knopf.hidden = false;
    // Mit dem Finger zählt die Tippfläche (Treffer) statt der sichtbaren Größe: Sie liegt ganz außerhalb der Tabelle,
    // und Griff und Papierkorb überlappen sich nicht. Mit der Maus sitzt der Griff mittig auf dem Rand, und Griff und
    // Papierkorb stehen als Paar mittig an ihrer Zeile bzw. Spalte: Der Weg dorthin führt nicht über eine Nachbarzelle,
    // die die Griffe sonst weiterspringen ließe.
    const tipp = tippziel();
    const treffer = (mass: number) => Math.max(mass, tipp);
    const [sb, sh, zb, zh] = [this.spalte.offsetWidth, this.spalte.offsetHeight, this.zeile.offsetWidth, this.zeile.offsetHeight];
    const spalteWegDa = aktion.kannEntfernen(ziel, 'spalte');
    const zeileWegDa = aktion.kannEntfernen(ziel, 'zeile');
    // Ist der Kopf der Tabelle hinausgerollt, stehen die Spaltengriffe innen am oberen Rand des Rollbereichs.
    const rollOben = this.rollOben();
    const spaltenMitteY = rollOben > sicht.top ? rollOben + treffer(sh) / 2 : sicht.top - (tipp ? treffer(sh) / 2 : 0);
    // Auf dem Telefon ist links neben der Tabelle kaum Platz: Der Griff bleibt mindestens sichtbar im Fenster.
    const zeilenMitteX = Math.max(sicht.left - (tipp ? treffer(zb) / 2 : 0), zb / 2 + 2);
    const zeilenMitteY = r.top + r.height / 2 - (tipp || !zeileWegDa ? 0 : (this.zeileWeg.offsetHeight + 2) / 2);
    // Spaltengriff und Papierkorb nur, solange die Mitte der Spalte im sichtbaren Teil liegt.
    const mitte = z.left + z.width / 2;
    const spaltenMitteX = mitte - (tipp || !spalteWegDa ? 0 : (this.spalteWeg.offsetWidth + 2) / 2);
    const spalteSichtbar = mitte >= sicht.left && mitte <= sicht.right && spaltenMitteY <= sicht.bottom;
    this.spalte.hidden = !spalteSichtbar;
    this.mittig(this.spalte, spaltenMitteX, spaltenMitteY);
    this.spalteWeg.hidden = !spalteSichtbar || !spalteWegDa;
    this.mittig(this.spalteWeg, spaltenMitteX + (treffer(sb) + treffer(this.spalteWeg.offsetWidth)) / 2 + 2, spaltenMitteY);
    this.mittig(this.zeile, zeilenMitteX, zeilenMitteY);
    this.zeileWeg.hidden = !zeileWegDa;
    this.mittig(this.zeileWeg, zeilenMitteX, zeilenMitteY + (treffer(zh) + treffer(this.zeileWeg.offsetHeight)) / 2 + 2);
    // Der Zellknopf sitzt halb über der oberen Zellkante, so verdeckt er nie Text (Entscheidung des Nutzers);
    // waagrecht rückt er aus der Zone für die Spaltenbreite und weicht, solange sie gezogen wird. Mit dem Finger gibt
    // es ihn nicht: Dort träfe ein Tippen in die Zelle zu oft ihn statt des Textes, das Zellmenü kommt per langem
    // Drücken.
    this.knopfZelle = (this.fingerZuletzt ?? mitFinger()) ? null : this.cursorZelle();
    const k = this.knopfZelle?.getBoundingClientRect();
    const kSicht = this.knopfZelle?.closest('table') ? sichtbarerTeil(this.knopfZelle.closest('table') as HTMLElement) : null;
    this.zelle.hidden = !k || !kSicht || this.knopfRuht || spaltenbreiteAktiv(this.view) || k.right > kSicht.right || k.right - this.zelle.offsetWidth < kSicht.left;
    if (k) this.lage(this.zelle, k.right - this.zelle.offsetWidth - ZELLKNOPF_EINZUG, k.top - this.zelle.offsetHeight / 2);
    this.rand.zeigen({ tabelle, tabellePos: ziel.tabellePos, zelle: { zeile: ziel.zeile, spalte: ziel.spalte } });
    this.menuenWeichen();
  }

  /** Linke und rechte Kante der Spalte des Ziels (bei einer Zelle über mehrere Spalten nur die eine Spalte). */
  private spaltenRahmen(zelle: HTMLElement, ziel: aktion.ZellZiel): { left: number; right: number; width: number } {
    const r = zelle.getBoundingClientRect();
    const knoten = ziel.tabelle.nodeAt(ziel.zellePos - ziel.tabellePos - 1);
    if (!knoten || knoten.attrs.colspan <= 1) return r;
    const grenzen = spaltenGrenzen(this.view, ziel.tabelle, ziel.tabellePos);
    const left = grenzen[ziel.spalte] ?? r.left;
    const right = grenzen[ziel.spalte + 1] ?? r.right;
    return { left, right, width: right - left };
  }

  /** Oberkante des Rollbereichs der Seite (0 für das Fenster). */
  private rollOben(): number {
    this.bereich ??= rollBereich(this.view.dom) ?? document.documentElement;
    return this.bereich === document.documentElement ? 0 : this.bereich.getBoundingClientRect().top;
  }

  private lage(el: HTMLElement, x: number, y: number): void {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  private mittig(el: HTMLElement, x: number, y: number): void {
    this.lage(el, x - el.offsetWidth / 2, y - el.offsetHeight / 2);
  }

  private ziel(zelle: HTMLElement | null = this.zellElement): aktion.ZellZiel | null {
    if (!zelle?.isConnected) return null;
    let ziel: aktion.ZellZiel | null;
    try {
      ziel = aktion.zielAusPosition(this.view.state.doc, this.view.posAtDOM(zelle, 0));
    } catch {
      return null;
    }
    if (!ziel || zelle !== this.ueberfahren || !this.zeiger) return ziel;
    // Reicht die überfahrene Zelle über mehrere Zeilen oder Spalten, gilt die unter dem Zeiger.
    const knoten = ziel.tabelle.nodeAt(ziel.zellePos - ziel.tabellePos - 1);
    const tabelle = zelle.closest('table');
    if (!knoten || !tabelle) return ziel;
    const { rowspan, colspan } = knoten.attrs as { rowspan: number; colspan: number };
    const imBereich = (grenzen: number[], von: number, anzahl: number, wert: number) => {
      let index = von;
      for (let i = von; i < von + anzahl && i < grenzen.length - 1; i++) if (wert >= grenzen[i]) index = i;
      return index;
    };
    const zeile = rowspan > 1 ? imBereich(zeilenGrenzen(tabelle), ziel.zeile, rowspan, this.zeiger.y) : ziel.zeile;
    const spalte = colspan > 1 ? imBereich(spaltenGrenzen(this.view, ziel.tabelle, ziel.tabellePos), ziel.spalte, colspan, this.zeiger.x) : ziel.spalte;
    return { ...ziel, zeile, spalte };
  }

  /** Fläche über der Zeile bzw. Spalte, die der Papierkorb entfernen würde. */
  private wegZeigen(art: 'zeile' | 'spalte'): void {
    const ziel = this.ziel();
    const tabelle = this.zellElement?.closest('table');
    if (!ziel || !tabelle) return;
    const karte = TableMap.get(ziel.tabelle);
    const bereich = art === 'zeile'
      ? { left: 0, right: karte.width, top: ziel.zeile, bottom: ziel.zeile + 1 }
      : { left: ziel.spalte, right: ziel.spalte + 1, top: 0, bottom: karte.height };
    const rahmen = karte.cellsInRect(bereich)
      .map((pos) => (this.view.nodeDOM(ziel.tabellePos + 1 + pos) as HTMLElement | null)?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r);
    if (!rahmen.length) return;
    const sicht = sichtbarerTeil(tabelle);
    const links = Math.max(sicht.left, Math.min(...rahmen.map((r) => r.left)));
    const rechts = Math.min(sicht.right, Math.max(...rahmen.map((r) => r.right)));
    // Bei verbundenen Zellen nur die Linie selbst, nicht die ganze verbundene Zelle.
    const grenzen = art === 'zeile' ? zeilenGrenzen(tabelle) : null;
    const oben = grenzen ? grenzen[ziel.zeile] : Math.min(...rahmen.map((r) => r.top));
    const unten = grenzen ? grenzen[ziel.zeile + 1] : Math.max(...rahmen.map((r) => r.bottom));
    Object.assign(this.wegVorschau.style, { left: `${links}px`, top: `${oben}px`, width: `${Math.max(0, rechts - links)}px`, height: `${unten - oben}px` });
    this.wegVorschau.hidden = false;
  }

  private schnellLoeschen(art: 'zeile' | 'spalte', anker: HTMLElement): void {
    const ziel = this.ziel();
    if (!ziel || !aktion.kannEntfernen(ziel, art)) return;
    if (!aktion.kopfRueckt(ziel, art)) {
      this.wegVorschau.hidden = true;
      aktion.loeschen(this.editor, ziel, art);
      return;
    }
    // Die Kopfzeile bzw. Kopfspalte geht nur mit Hinweis: Die nächste rückt nach, damit die Tabelle Markdown bleibt.
    this.menueOffen = true;
    this.menueAnker = anker;
    menueZeigen(anker, [
      { art: 'kopf', titel: art === 'zeile' ? T.kopfzeileRueckt : T.kopfspalteRueckt },
      {
        art: 'eintrag',
        titel: art === 'zeile' ? T.kopfzeileLoeschen : T.kopfspalteLoeschen,
        symbol: 'fa-regular fa-trash-can',
        gefahr: true,
        aktion: () => aktion.loeschen(this.editor, ziel, art),
      },
    ], {
      lage: art === 'zeile' ? 'rechts' : 'unten',
      titel: anker.title,
      signal: this.abbau.signal,
      beimSchliessen: (grund) => {
        if (grund === 'abbau') return;
        this.menueOffen = false;
        this.menueAnker = null;
        this.wegVorschau.hidden = true;
        this.platzieren();
      },
    });
  }

  private ziehenBeginnen(art: 'zeile' | 'spalte', start: { x: number; y: number }): Verschieben | null {
    const ziel = this.ziel();
    const tabelle = this.zellElement?.closest('table');
    if (!ziel || !tabelle || this.menueOffen) return null;
    // Ohne erlaubtes Ziel kein Ziehen (Kopfzeile bleibt oben, Kopfspalte links, etwa in einer Tabelle aus Kopf und
    // einer Zeile): Der Klick öffnet dann das Menü, das den Grund nennt.
    if (!ziehZiele(this.editor, ziel, art).some(Boolean)) return null;
    schwebendSchliessen();
    const gezogen = art === 'zeile' ? this.zeile : this.spalte;
    this.ziehenMelden(true, gezogen);
    return new Verschieben(this.editor, tabelle, ziel, art, start, () => this.ziehenMelden(false), this.abbau.signal);
  }

  /** Beim Ziehen bleibt nur der gezogene Griff stehen (er hält den Zeiger fest); danach kommt alles zurück. */
  private ziehenMelden(aktiv: boolean, bleibt?: HTMLElement): void {
    this.zieht = aktiv;
    this.ausblendenAbbrechen();
    if (aktiv) {
      for (const knopf of this.knoepfe()) if (knopf !== bleibt) knopf.hidden = true;
      this.wegVorschau.hidden = true;
      if (bleibt) this.rand.verbergen();
      return;
    }
    this.ueberfahren = null;
    this.platzieren();
  }

  private menueOeffnen(
    art: Art,
    anker: HTMLElement | (() => DOMRect),
    zelle: HTMLElement | null = art === 'zelle' ? this.knopfZelle : this.zellElement,
    finger = false,
  ): void {
    const ziel = this.ziel(zelle);
    if (!ziel) return;
    if (art !== 'zelle') aktion.linieWaehlen(this.editor, ziel, art);
    else if (!this.inZellauswahl(ziel.zellePos) && !this.schreibmarkeIn(ziel.zellePos)) aktion.cursorInZelle(this.editor, ziel);
    const frisch = this.ziel(zelle) ?? ziel;
    const teile = art === 'spalte' ? spaltenMenue(this.editor, frisch) : art === 'zeile' ? zeilenMenue(this.editor, frisch) : this.zellenTeile(frisch, finger);
    this.menueOffen = true;
    this.menueAnker = anker instanceof HTMLElement ? anker : null;
    menueZeigen(anker, teile, {
      lage: art === 'zeile' ? 'rechts' : 'unten',
      // Das Menü lässt frei, worauf es wirkt: die Zeile, die Spalte oder die Zelle.
      freilassen: () => wirkflaeche(art, zelle),
      titel: MENUE_TITEL[art],
      signal: this.abbau.signal,
      beimSchliessen: (grund) => {
        if (grund === 'abbau') return;
        this.menueOffen = false;
        this.menueAnker = null;
        this.spaeterAusblenden();
        this.platzieren();
      },
    });
  }

  /** Gehört die Zelle an `zellePos` zu einer Zellauswahl? Dann gilt das Zellmenü der ganzen Auswahl. */
  private inZellauswahl(zellePos: number): boolean {
    const auswahl = this.editor.state.selection;
    if (!(auswahl instanceof CellSelection)) return false;
    let drin = false;
    auswahl.forEachCell((_, pos) => (drin ||= pos === zellePos));
    return drin;
  }

  /** Steht die Schreibmarke schon in der Zelle an `zellePos`? Dann bleibt sie, wo sie ist. */
  private schreibmarkeIn(zellePos: number): boolean {
    const zelle = this.editor.state.doc.nodeAt(zellePos);
    const { from, to } = this.editor.state.selection;
    return !!zelle && from > zellePos && to < zellePos + zelle.nodeSize;
  }

  update(view: EditorView, alt: EditorState): void {
    this.zellwahlAktualisieren();
    if (!alt.doc.eq(view.state.doc) && view.state.selection.empty) this.knopfRuht = true;
    else if (!alt.selection.eq(view.state.selection)) this.knopfRuht = false;
    if (this.zieht) return this.rand.aktualisieren();
    if (this.menueOffen && this.zellElement?.isConnected) return;
    this.platzieren();
  }

  destroy(): void {
    this.abbau.abort();
  }
}

interface TabellenSpeicher {
  /** Ansicht der Griffe dieses Editors (für das Kontextmenü und die Zellauswahl). */
  ansicht: GriffAnsicht | null;
  kontextmenue: KontextBeitrag;
}

/** Beitrag zum Kontextmenü: in einer Zelle das Zellmenü. */
const zellBeitrag: KontextBeitrag = (stelle, editor) => {
  const ansicht = (editor.storage as unknown as { ktTabellenGriffe?: TabellenSpeicher }).ktTabellenGriffe?.ansicht;
  if (!ansicht || !editor.isEditable) return null;
  const ziel = aktion.zielAusPosition(editor.state.doc, stelle.pos);
  if (!ziel) return null;
  const titel = aktion.auswahlAnzahl(editor) > 1 ? T.zellenAnzahl(aktion.auswahlAnzahl(editor)) : T.zelle;
  // "Tabelle löschen" steht im Zellmenü; die Gruppe "Block" braucht dann kein zweites "Löschen".
  return { titel, rang: 20, teile: ansicht.zellenTeile(ziel, stelle.finger), loescht: ziel.tabellePos };
};

export const TabellenGriffe = Extension.create<Record<string, never>, TabellenSpeicher>({
  name: 'ktTabellenGriffe',
  addStorage() {
    return { ansicht: null, kontextmenue: zellBeitrag };
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({ key: new PluginKey('ktTabellenGriffe'), view: (view) => new GriffAnsicht(view, editor) })];
  },
});
