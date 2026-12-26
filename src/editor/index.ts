/**
 * Editor-Fabrik: baut den Tiptap-Editor aus den Paketen Basis, Blöcke, Medien und Menüs und verbindet ihn
 * über die Markdown-Brücke mit der Datei.
 */
import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { EditorState, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { marked } from 'marked';
import { erstelleMarkedKern, VORSPANN_ATTRIBUT, type MarkdownBruecke, type Schreibplan } from '../markdown';
import { editorAbbauen } from './abbau';
import { nachAbbauOhneWirkung } from './nach-abbau';
import { eingabeFokussieren, eingabenEntwuerfe, eingabenFesthalten, eingabenUebernehmen, eingabenVerwerfen, entwuerfeEinsetzen, type EingabeEntwurf } from './eingaben';
import { markdownBruecke } from './dateiform';
import { basisPaket } from './erweiterungen/basis';
import { unterseitenNochAktuell } from './erweiterungen/basis/verzeichnisse';
import { eintragLink, linkInhalt } from './erweiterungen/basis/links';
import { linkVorschauSetzen, linkVorschauStand } from './erweiterungen/basis/linkvorschau';
import { alleKlappen, klappStand, springeZuAnker } from './erweiterungen/basis/klappen';
import {
  kommentarAnker, kommentarBeenden, kommentarBeginnen, kommentareSetzen, kommentarStellen, kommentarZeigen,
} from './erweiterungen/basis/kommentare';
import type { KommentarAnker } from '../kern/kommentare/modell';
import { ueberschriftenListe } from './erweiterungen/basis/ueberschriften';
import { fokusAbsatzSetzen } from './erweiterungen/basis/fokusabsatz';
import { bloeckePaket } from './erweiterungen/bloecke';
import { medienPaket } from './erweiterungen/medien';
import { menuePaket } from './menues';
import { suchZustand, trefferWechseln } from './menues/suchen';
import type {
  EditorKontext, EditorModus, Einfuegung, ErstelleEditor, MarkdownCraftEditor, KommentarFaden, KommentarFund, LinkEintrag, ZiehVorgang,
} from './vertrag';
import { tastaturAttribute, type Tastaturart } from '../kern/tastaturart';

interface EditorZustand {
  modus: EditorModus;
  tastatur: Tastaturart;
}
import { mitlesenSetzen, mitlesenZeigen, vorlesetext, type Mitlesestand, type Vorlesetext } from './erweiterungen/basis/mitlesen';
import './inhalt.css';

export const erstelleEditor: ErstelleEditor = (ziel, markdown, kontext, optionen = {}) => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const menue = menuePaket(kontext, pakete.flatMap((p) => p.slash));
  const zustand: EditorZustand = { modus: optionen.modus ?? 'bearbeiten', tastatur: 'fliesstext' };
  const tiptap = new Editor({
    element: ziel,
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      ...menue.erweiterungen,
      // Die Brücke braucht eine eigene marked-Instanz; deren Typ ist zur globalen `marked` gleichwertig.
      Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } }),
    ],
    editable: zustand.modus === 'bearbeiten',
    // Fließtext-Tastatur am Telefon: Satzanfang groß, Korrektur und Rechtschreibprüfung an; beim Schreiben mit
    // dem Stift keine Bildschirmtastatur (`setzeTastatur`).
    editorProps: { attributes: () => ({ ...tastaturAttribute(zustand.tastatur), class: 'kt-inhalt', 'data-modus': zustand.modus }) },
  });
  const bruecke = markdownBruecke(tiptap, kern, { unterseiten: (original) => unterseitenNochAktuell(kontext, original) });
  // Übersetzen der Markierung schreibt und liest Markdown mit derselben Brücke wie die Datei.
  if (tiptap.storage.ktSprache) tiptap.storage.ktSprache.bruecke = bruecke;
  return new TiptapMarkdownCraft(tiptap, bruecke, markdown, zustand, kontext);
};

/**
 * Zustand, wie ihn die Plugins nach der ersten Transaktion hinterlassen, etwa mit dem leeren Absatz hinter
 * einer Überschrift, Liste oder Tabelle am Ende (TrailingNode). Sonst ändert schon die erste Transaktion ohne Inhalt
 * das Dokument. Am iPad und iPhone fokussiert Tiptaps `focus()` mitten im Befehl, und der Fokus schickt eine solche
 * Transaktion: Die des Befehls passte danach nicht mehr ("Applying a mismatched transaction") und ginge verloren.
 * Kein Schritt für Rückgängig und kein Ereignis: Das ist noch Laden.
 */
function inEndform(zustand: EditorState): EditorState {
  return zustand.applyTransaction(zustand.tr.setMeta('addToHistory', false)).state;
}

/**
 * Umsetzung von `MarkdownCraftEditor` über Tiptap und die Markdown-Brücke. Eigene Hilfen sind echt privat (`#`): Aufrufbar
 * ist nur, was die Schnittstelle nennt, und dafür steht eine Regel in `nach-abbau.ts`.
 */
class TiptapMarkdownCraft implements MarkdownCraftEditor {
  private gespeichert!: { doc: PMKnoten; text: string };
  private letzterPlan: { doc: PMKnoten; plan: Schreibplan } | null = null;
  private readonly zustandsBeobachter = new Set<() => void>();
  /**
   * Abgebaut: die erste Zeile von `zerstoeren`, damit schon im Abbau (Rückrufe am Signal des Editors und an
   * Tiptaps `destroy`) keine Methode mehr wirkt. Baut jemand Tiptap an `zerstoeren` vorbei ab, gilt es ebenso.
   */
  #abgebaut = false;
  readonly #zustandMelden = () => this.zustandsBeobachter.forEach((r) => r());
  /** Fäden mit Stelle, damit neuer Inhalt sie neu sucht. */
  private kommentarFaeden: readonly KommentarFaden[] = [];
  /**
   * Ende der letzten Einfügung (`textEinfuegen`), durch jede spätere Änderung fortgeschrieben. Getipptes genau
   * dort schiebt es nicht mit: Dann steht die Schreibmarke dahinter, und die nächste Einfügung setzt nichts fort.
   */
  private einfuegeEnde: number | null = null;

  constructor(
    readonly tiptap: Editor,
    private readonly bruecke: MarkdownBruecke,
    markdown: string,
    private readonly zustand: EditorZustand,
    private readonly kontext: EditorKontext,
  ) {
    tiptap.on('transaction', this.#zustandMelden);
    tiptap.on('transaction', ({ transaction, appendedTransactions }) => {
      for (const tr of [transaction, ...appendedTransactions]) {
        if (this.einfuegeEnde !== null) this.einfuegeEnde = tr.mapping.map(this.einfuegeEnde, -1);
      }
    });
    this.#inhaltSetzen(markdown);
    // Blockmenü und Blockkommentare lesen das Markdown eines Blocks so, wie er in der Datei steht.
    if (tiptap.storage.ktGriff) tiptap.storage.ktGriff.blockAlsMarkdown = (pos) => this.blockAlsMarkdown(pos);
    // Nach `zerstoeren` ist jede Methode ohne Wirkung; die Regel je Methode steht in `nach-abbau.ts`.
    nachAbbauOhneWirkung(this, () => this.#abgebaut || this.tiptap.isDestroyed);
  }

  markdown(): string {
    return this.#plan().text;
  }

  setzeMarkdown(text: string): void {
    this.#inhaltSetzen(text);
    this.#zustandMelden();
  }

  setzeVorspann(vorspann: string): void {
    const tr = this.tiptap.state.tr;
    if (tr.doc.attrs[VORSPANN_ATTRIBUT] === vorspann) return;
    this.#eigenerSchritt(tr.setDocAttribute(VORSPANN_ATTRIBUT, vorspann));
  }

  geaendert(): boolean {
    const doc = this.tiptap.state.doc;
    return doc !== this.gespeichert.doc && this.markdown() !== this.gespeichert.text;
  }

  alsGespeichertMarkieren(): void {
    const plan = this.#plan();
    this.bruecke.uebernehmen(plan);
    this.gespeichert = { doc: this.tiptap.state.doc, text: plan.text };
    this.letzterPlan = null;
  }

  setzeModus(modus: EditorModus): void {
    this.zustand.modus = modus;
    this.tiptap.setEditable(modus === 'bearbeiten', false);
    this.#zustandMelden();
  }

  setzeTastatur(art: Tastaturart): void {
    if (this.zustand.tastatur === art) return;
    this.zustand.tastatur = art;
    // Neue Eigenschaften setzen die Attribute der Fläche neu (editorProps.attributes wird dabei erneut gelesen).
    this.tiptap.view.setProps({});
  }

  setzeFokus(an: boolean): void {
    fokusAbsatzSetzen(this.tiptap.view, this.tiptap.storage.ktFokusAbsatz, an);
  }

  /**
   * Fügt Text an der Schreibmarke ein (ersetzt markierten Text); `text` erhält den Text des Absatzes davor, ob
   * die Schreibmarke noch am Ende der vorigen Einfügung steht, und darf die letzten Zeichen davor ersetzen (ein
   * Trennstrich). Ist ein ganzer Baustein gewählt (Bild, Formel, Tabellenzellen), kommt der Text dahinter, statt ihn zu
   * ersetzen. Jede Übernahme ist samt Ersetzen ein eigener Schritt für Rückgängig, nie mit Getipptem davor oder danach
   * vermengt.
   */
  textEinfuegen(text: (davor: string, fortsetzung: boolean) => Einfuegung): void {
    const view = this.tiptap.view;
    const tr = view.state.tr;
    const fortsetzung = tr.selection.empty && tr.selection.from === this.einfuegeEnde;
    if (!(tr.selection instanceof TextSelection)) tr.setSelection(Selection.near(tr.doc.resolve(tr.selection.to), 1));
    const { $from } = tr.selection;
    const neu = text($from.parent.textBetween(0, $from.parentOffset, '', '\ufffc'), fortsetzung);
    if (!neu.text) return;
    // Ein Wort über die Grenze verbinden nur an der Schreibmarke im Text: Mit einer Auswahl stünde der Strich
    // vor der Auswahl, im Code gehört er zum Code.
    const imCode = !!$from.parent.type.spec.code || $from.marks().some((m) => m.type.spec.code);
    const verbinden = tr.selection.empty && !imCode;
    const ersetzt = verbinden ? Math.min(Math.max(0, neu.ersetzt), $from.parentOffset) : 0;
    if (ersetzt) tr.delete($from.pos - ersetzt, $from.pos);
    this.#eigenerSchritt(tr.insertText(neu.text).scrollIntoView());
    this.einfuegeEnde = this.tiptap.state.selection.from;
  }

  /** Neuer Absatz an der Schreibmarke, wie die Eingabetaste; ein eigener Schritt für Rückgängig. */
  absatz(): void {
    const view = this.tiptap.view;
    view.dispatch(closeHistory(view.state.tr));
    this.tiptap.chain().splitBlock().scrollIntoView().run();
    view.dispatch(closeHistory(view.state.tr));
  }

  linkZiehen(eintrag: LinkEintrag): ZiehVorgang | null {
    const zug = this.tiptap.storage.ktAblage?.zug;
    const link = eintragLink(this.kontext, eintrag);
    if (!zug || !link || !this.tiptap.isEditable) return null;
    if (!zug.vonAussenBeginnen(linkInhalt(this.tiptap.schema, link, eintrag.titel))) return null;
    return { bewegen: (x, y) => zug.bewegen(x, y), beenden: (ablegen) => zug.beenden(ablegen) };
  }

  /** Schickt die Änderung als eigenen Schritt für Rückgängig: nichts davor oder danach hängt sich an. */
  #eigenerSchritt(tr: Transaction): void {
    const view = this.tiptap.view;
    view.dispatch(closeHistory(tr));
    view.dispatch(closeHistory(view.state.tr));
  }

  gliederung() {
    return [...ueberschriftenListe(this.tiptap.state.doc)];
  }

  springeZu(anker: string): void {
    springeZuAnker(this.tiptap, anker);
  }

  inhaltErsetzen(markdown: string): void {
    const { state } = this.tiptap;
    // Ein Schritt im Verlauf; der Vorspann hängt am Wurzelknoten und bleibt.
    const neu = this.bruecke.lesen(markdown);
    this.tiptap.view.dispatch(state.tr.replaceWith(0, state.doc.content.size, neu.content).scrollIntoView());
  }

  vorlesetext(von?: number, bis?: number): Vorlesetext {
    const doc = this.tiptap.state.doc;
    return vorlesetext(doc, von ?? 0, bis ?? doc.content.size);
  }

  mitlesen(stand: Mitlesestand | null, zeigen: boolean): void {
    mitlesenSetzen(this.tiptap, stand);
    if (stand && zeigen) requestAnimationFrame(() => mitlesenZeigen(this.tiptap));
  }

  /** Markdown des Blocks der obersten Ebene, in dem `pos` liegt (unverändert wie in der Datei). */
  blockAlsMarkdown(pos: number): string {
    const doc = this.tiptap.state.doc;
    let treffer: PMKnoten | null = null;
    doc.forEach((knoten, versatz) => {
      if (!treffer && pos >= versatz && pos < versatz + knoten.nodeSize) treffer = knoten;
    });
    const knoten = treffer ?? doc.lastChild;
    return knoten ? this.bruecke.blockText(knoten) : '';
  }

  klappStand(): { offen: number; zu: number } {
    return klappStand(this.tiptap.state);
  }

  kontextmenue(): boolean {
    return this.tiptap.storage.ktKontextmenue?.oeffnen?.() ?? false;
  }

  alleKlappen(zu: boolean): void {
    alleKlappen(this.tiptap, zu);
  }

  weitersuchen(schritt: 1 | -1): boolean {
    const z = suchZustand(this.tiptap.state);
    if (!z || z.ergebnis.art !== 'treffer' || z.ergebnis.treffer.length === 0) return false;
    trefferWechseln(this.tiptap, schritt);
    return true;
  }

  kommentareSetzen(faeden: readonly KommentarFaden[]): void {
    this.kommentarFaeden = faeden;
    kommentareSetzen(this.tiptap, faeden);
  }

  kommentarStellen(): KommentarFund[] {
    return kommentarStellen(this.tiptap.state);
  }

  kommentarAnker(): Map<string, KommentarAnker> {
    return kommentarAnker(this.tiptap);
  }

  kommentarZeigen(id: string | null, springen = false): void {
    kommentarZeigen(this.tiptap, id, springen);
  }

  kommentarBeginnen(): boolean {
    return kommentarBeginnen(this.tiptap);
  }

  kommentarBeenden(): void {
    kommentarBeenden(this.tiptap);
  }

  linkVorschau(): { an: boolean; moeglich: boolean } | null {
    const stand = linkVorschauStand(this.tiptap);
    return stand ? { an: stand.an, moeglich: stand.moeglich } : null;
  }

  linkVorschauSchalten(an?: boolean): boolean {
    return linkVorschauSetzen(this.tiptap, an);
  }

  fokus(): void {
    this.tiptap.commands.focus();
  }

  eingabenUebernehmen(): Promise<boolean> {
    return eingabenUebernehmen(this.tiptap.view);
  }

  eingabenVerwerfen(): void {
    eingabenVerwerfen(this.tiptap.view);
  }

  eingabenFesthalten(): void {
    eingabenFesthalten(this.tiptap.view);
  }

  eingabeFokussieren(): void {
    eingabeFokussieren(this.tiptap.view);
  }

  eingabenEntwuerfe(): EingabeEntwurf[] {
    return eingabenEntwuerfe(this.tiptap.view);
  }

  entwuerfeEinsetzen(entwuerfe: readonly EingabeEntwurf[]): void {
    entwuerfeEinsetzen(this.tiptap.view, entwuerfe);
  }

  zerstoeren(): void {
    this.#abgebaut = true;
    // Vor allem anderen: Während des Abbaus hört kein Beobachter mehr etwas.
    this.tiptap.off('transaction', this.#zustandMelden);
    this.zustandsBeobachter.clear();
    // Dann das Signal des Editors: Schwebendes schließt, solange die Ansicht noch steht.
    editorAbbauen(this.tiptap);
    this.tiptap.destroy();
  }

  beiAenderung(rueckruf: () => void): () => void {
    const melden = () => rueckruf();
    this.tiptap.on('update', melden);
    return () => this.tiptap.off('update', melden);
  }

  beiZustand(rueckruf: () => void): () => void {
    this.zustandsBeobachter.add(rueckruf);
    return () => this.zustandsBeobachter.delete(rueckruf);
  }

  /** Neuer Inhalt mit frischem Zustand: kein Rückgängig über die Grenze hinweg, gilt als gespeichert. */
  #inhaltSetzen(text: string): void {
    const alt = this.tiptap.state;
    const neu = inEndform(EditorState.create({ schema: alt.schema, doc: this.bruecke.laden(text), plugins: alt.plugins }));
    this.tiptap.view.updateState(neu);
    this.letzterPlan = null;
    this.einfuegeEnde = null;
    this.gespeichert = { doc: neu.doc, text: this.markdown() };
    // Der neue Zustand beginnt ohne Stellen: Die Fäden suchen ihre Stelle im neuen Text.
    if (this.kommentarFaeden?.length) kommentareSetzen(this.tiptap, this.kommentarFaeden, true);
  }

  #plan(): Schreibplan {
    const doc = this.tiptap.state.doc;
    if (this.letzterPlan?.doc !== doc) this.letzterPlan = { doc, plan: this.bruecke.planen(doc) };
    return this.letzterPlan.plan;
  }
}
