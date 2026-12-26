/**
 * Linkvorschau: Ein Absatz, der nur aus einem Link besteht, lässt sich als Vorschau zeigen. Unter dem Link
 * erscheint dann eine ruhige Karte mit Titel, Beschreibung, Bild und Wirt (Adresse) bzw. Titel, Ort und ersten Zeilen
 * (Seite im Bereich). Der Schalter ist ein Attribut des Absatzes; Ein- und Ausschalten ist ein normaler Schritt im
 * Verlauf, Mod+Z nimmt ihn zurück.
 *
 * Datei (FORMAT.md): hinter dem Link in derselben Zeile `<!-- kt:vorschau -->`, etwa
 * `[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->` oder `[[Projekte/Alpha]] <!-- kt:vorschau -->`.
 * Andere Programme zeigen einen normalen Link, der Kommentar bleibt unsichtbar. Enthält der Absatz mehr als den
 * Link, gilt der Schalter nicht mehr und die Marke entfällt beim Schreiben.
 *
 * Material: Adressen zeigen nur, was der Sync-Dienst lokal im Bereich abgelegt hat (`kontext.vorschauen`); Seiten
 * im Bereich zeigen die vorhandene Seitenvorschau ohne Abruf. Ohne Können kein Schalter.
 */
import { Extension, type JSONContent, type MarkdownToken } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/core';
import type { EditorKontext } from '../../vertrag';
import { AbsatzMitVerzeichnis } from './verzeichnisse';
import { vorschauKarte, type KartenAngaben } from './linkvorschau-karte';
import { editorSignal } from '../../abbau';
import { wikiZielAufloesen } from './links';
import { blockZuordnen } from './tabhalt';
import { dienstbildEinsetzen } from '../medien/dienstbild';

export const VORSCHAU_MARKE = '<!-- kt:vorschau -->';
const MARKE = /^<!--\s*kt:vorschau\s*-->$/;
const ATTRIBUT = 'vorschau';
const LINK_TOKENS = new Set(['link', 'wikilink']);
const MARKEN_TOKENS = new Set(['html', 'rohtext']);
/** Eltern, in denen ein Absatz keine Vorschau trägt (dort liest der Markdown-Leser keine Absätze). */
const LISTEN_PUNKTE = new Set(['listItem', 'taskItem']);

// ---------- Datei ----------

/** Inline-Tokens eines Absatzes "ein Link, Marke": die Tokens ohne Marke und Leerraum, sonst null. */
export function vorschauTokens(tokens: MarkdownToken[] | undefined): MarkdownToken[] | null {
  if (!tokens?.length) return null;
  const letztes = tokens[tokens.length - 1];
  if (!MARKEN_TOKENS.has(letztes.type ?? '') || !MARKE.test((letztes.raw ?? '').trim())) return null;
  const rest = tokens.slice(0, -1);
  while (rest.length && rest[rest.length - 1].type === 'text' && (rest[rest.length - 1].raw ?? '').trim() === '') rest.pop();
  return rest.length === 1 && LINK_TOKENS.has(rest[0].type ?? '') ? rest : null;
}

interface LinkAttrs {
  href: string;
  wiki: boolean;
}

function linkAus(marken: readonly { type: string | { name: string }; attrs?: Record<string, unknown> | null }[] | undefined): LinkAttrs | null {
  const marke = marken?.find((m) => (typeof m.type === 'string' ? m.type : m.type.name) === 'link');
  if (!marke) return null;
  return { href: String(marke.attrs?.href ?? ''), wiki: marke.attrs?.schreibweise === 'wiki' };
}

function gleich(a: LinkAttrs | null, b: LinkAttrs | null): boolean {
  return !!a && !!b && a.href === b.href && a.wiki === b.wiki;
}

/** Der eine Link eines Absatzes im JSON (zum Schreiben); null, wenn der Absatz noch anderes enthält. */
export function einzigerLinkJson(absatz: JSONContent): LinkAttrs | null {
  const teile = absatz.content ?? [];
  if (!teile.length) return null;
  let link: LinkAttrs | null = null;
  for (const t of teile) {
    const hier = t.type === 'text' && t.text ? linkAus(t.marks) : null;
    if (!hier || (link && !gleich(link, hier))) return null;
    link = hier;
  }
  return link && link.href ? link : null;
}

/** Der eine Link eines Absatzes im Dokument; null, wenn der Absatz noch anderes enthält. */
export function einzigerLink(absatz: PMKnoten): (LinkAttrs & { text: string }) | null {
  if (absatz.type.name !== 'paragraph' || absatz.childCount === 0) return null;
  let link: LinkAttrs | null = null;
  for (let i = 0; i < absatz.childCount; i++) {
    const kind = absatz.child(i);
    const hier = kind.isText && kind.text ? linkAus(kind.marks) : null;
    if (!hier || (link && !gleich(link, hier))) return null;
    link = hier;
  }
  return link && link.href ? { ...link, text: absatz.textContent } : null;
}

/** Hängt die Marke an das Markdown eines Absatzes (vor abschließendem Leerraum). */
export function markeAnhaengen(markdown: string): string {
  return markdown.replace(/\s*$/, (rest) => ` ${VORSCHAU_MARKE}${rest}`);
}

/** Absatz mit dem Schalter `vorschau`; liest und schreibt die Marke hinter dem Link. */
export const AbsatzMitVorschau = AbsatzMitVerzeichnis.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      [ATTRIBUT]: {
        default: false,
        // Enter am Ende teilt den Absatz: Der neue Absatz bekommt keinen Schalter, sonst würde der nächste Link dort
        // ungefragt zur Vorschau.
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => el.hasAttribute('data-kt-vorschau'),
        renderHTML: (attrs: Record<string, unknown>) => (attrs[ATTRIBUT] ? { 'data-kt-vorschau': '' } : {}),
      },
    };
  },

  parseMarkdown(token, helpers) {
    const ohneMarke = vorschauTokens(token.tokens);
    if (!ohneMarke) return this.parent?.(token, helpers) ?? [];
    const ergebnis = this.parent?.({ ...token, tokens: ohneMarke }, helpers) ?? [];
    const mit = (k: JSONContent): JSONContent => (k.type === 'paragraph' ? { ...k, attrs: { ...k.attrs, [ATTRIBUT]: true } } : k);
    return Array.isArray(ergebnis) ? ergebnis.map(mit) : mit(ergebnis);
  },

  renderMarkdown(node, helpers, kontext) {
    const markdown = this.parent?.(node, helpers, kontext) ?? '';
    return node.attrs?.[ATTRIBUT] && einzigerLinkJson(node) ? markeAnhaengen(markdown) : markdown;
  },
});

// ---------- Schalter ----------

/** Ziel einer Vorschau: eine Seite im Bereich (Wiki-Ziel) oder eine Adresse. */
export type VorschauZiel = { art: 'seite'; ziel: string } | { art: 'adresse'; adresse: string };

function istAdresse(href: string): boolean {
  return /^https?:\/\/\S+$/i.test(href);
}

/** Ziel eines Links: Wiki-Links zeigen die Seite, außer sie lösen zu einer Adresse auf; sonst nur http und https. */
export function vorschauZiel(kontext: EditorKontext, link: LinkAttrs): VorschauZiel | null {
  if (link.wiki) {
    let ziel: ReturnType<typeof wikiZielAufloesen> | null = null;
    try {
      ziel = wikiZielAufloesen(kontext, link.href);
    } catch {
      ziel = null;
    }
    if (ziel?.art === 'extern') return istAdresse(ziel.adresse) ? { art: 'adresse', adresse: ziel.adresse } : null;
    return { art: 'seite', ziel: link.href };
  }
  return istAdresse(link.href) ? { art: 'adresse', adresse: link.href } : null;
}

/** Kann der Editor zu diesem Ziel eine Vorschau zeigen (Seitenvorschau vorhanden, bzw. Dienst kann holen)? */
export function vorschauKoennen(kontext: EditorKontext, ziel: VorschauZiel | null): boolean {
  if (!ziel) return false;
  if (ziel.art === 'seite') return !!kontext.seitenVorschau;
  return !!kontext.vorschauen?.kannHolen('seite', ziel.adresse);
}

export interface VorschauStand {
  /** Position des Absatzes. */
  pos: number;
  an: boolean;
  /** Einschalten geht (Ausschalten geht immer, solange bearbeitet werden kann). */
  moeglich: boolean;
  ziel: VorschauZiel | null;
}

function tragbar(state: EditorState, pos: number): boolean {
  const $pos = state.doc.resolve(pos);
  if (LISTEN_PUNKTE.has($pos.parent.type.name)) return false;
  for (let tiefe = $pos.depth; tiefe > 0; tiefe--) {
    const rolle = $pos.node(tiefe).type.spec.tableRole;
    if (rolle === 'cell' || rolle === 'header_cell') return false;
  }
  return true;
}

/** Stand des Schalters für den Absatz, in dem `pos` liegt (Vorgabe: die Auswahl); null ohne Absatz nur mit Link. */
export function linkVorschauStand(editor: Editor, pos: number = editor.state.selection.from): VorschauStand | null {
  const kontext = editor.storage.ktLinkVorschau?.kontext as EditorKontext | null | undefined;
  if (!kontext || !editor.isEditable) return null;
  const { state } = editor;
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size));
  const absatz = $pos.parent;
  if (absatz.type.name !== 'paragraph' || $pos.depth === 0) return null;
  const absatzPos = $pos.before();
  const link = einzigerLink(absatz);
  if (!link || !tragbar(state, absatzPos)) return null;
  const ziel = vorschauZiel(kontext, link);
  const an = absatz.attrs[ATTRIBUT] === true;
  return { pos: absatzPos, an, moeglich: an || vorschauKoennen(kontext, ziel), ziel };
}

/** Schaltet die Vorschau des Absatzes an `pos` an oder aus (ohne Angabe: umschalten). Ein Schritt im Verlauf. */
export function linkVorschauSetzen(editor: Editor, an?: boolean, pos?: number): boolean {
  const stand = linkVorschauStand(editor, pos);
  if (!stand) return false;
  const neu = an ?? !stand.an;
  if (neu === stand.an) return true;
  if (neu && !stand.moeglich) return false;
  // Frisch eingeschaltet und noch nichts abgelegt: die Karte holt beim ersten Zeigen.
  if (neu && stand.ziel?.art === 'adresse') editor.storage.ktLinkVorschau.holenBeimZeigen.add(stand.ziel.adresse);
  editor.view.dispatch(editor.state.tr.setNodeAttribute(stand.pos, ATTRIBUT, neu));
  return true;
}

/** Ein Link als eigener Absatz: Linktext ist der Titel (ohne Titel die Adresse). */
export interface VorschauLink {
  adresse: string;
  titel: string;
}

/**
 * Absatz mit dem Link und dem Schalter, so wie er an `pos` stehen kann: In Listenpunkten und Tabellenzellen trägt ein
 * Absatz keine Vorschau, dort bleibt es ein Link.
 */
export function vorschauAbsatz(state: EditorState, pos: number, link: VorschauLink): { absatz: JSONContent; mitVorschau: boolean } {
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size));
  // In einem Absatz zählt, wo er steht; zwischen Blöcken die Stelle selbst.
  const mitVorschau = tragbar(state, $pos.parent.isTextblock ? $pos.before() : $pos.pos);
  const absatz: JSONContent = {
    type: 'paragraph',
    attrs: { [ATTRIBUT]: mitVorschau },
    content: [{ type: 'text', text: link.titel.trim() || link.adresse, marks: [{ type: 'link', attrs: { href: link.adresse } }] }],
  };
  return { absatz, mitVorschau };
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    ktLinkVorschau: {
      /**
       * Setzt einen Link als eigenen Absatz mit Vorschau an `bereich` (ein leerer Absatz dort wird ersetzt), etwa eine
       * Dienstkarte aus dem Menü "/" oder eine eingefügte Adresse. `holen`: Die Karte holt beim ersten
       * Zeigen, wenn noch nichts abgelegt ist.
       */
      vorschauLinkEinsetzen: (bereich: Range, link: VorschauLink, holen: boolean) => ReturnType;
    };
  }
}

// ---------- Anzeige ----------

export interface LinkVorschauSpeicher {
  kontext: EditorKontext | null;
  /** Adressen, deren Karte beim ersten Zeigen holen soll, wenn nichts abgelegt ist (gerade eingeschaltet). */
  holenBeimZeigen: Set<string>;
}

declare module '@tiptap/core' {
  interface Storage {
    ktLinkVorschau: LinkVorschauSpeicher;
  }
}

const ANZEIGE = new PluginKey<DecorationSet>('ktLinkVorschau');

/** Absatzposition zu einer Karte (sie steht direkt hinter ihrem Absatz). */
function absatzVor(view: EditorView, kartenPos: number | undefined): number | null {
  if (kartenPos === undefined) return null;
  const vorher = view.state.doc.resolve(kartenPos).nodeBefore;
  return vorher?.type.name === 'paragraph' ? kartenPos - vorher.nodeSize : null;
}

/** "Als Bild einbetten" an einer Karte: nur für Adressen, deren Dienst Bilder in voller Größe liefert. */
function alsBild(editor: Editor, kontext: EditorKontext, ziel: VorschauZiel, absatzPos: () => number | null): KartenAngaben['alsBild'] {
  const bilder = kontext.dienstkarten?.bilder;
  if (!bilder || ziel.art !== 'adresse') return undefined;
  const { adresse } = ziel;
  return {
    moeglich: () => editor.isEditable && bilder.liefert(adresse),
    async einsetzen(titel) {
      const pos = absatzPos();
      if (pos === null) return;
      const passt = (absatz: PMKnoten) => einzigerLink(absatz)?.href === adresse;
      await dienstbildEinsetzen(editor, { bilder, melden: (text, art) => kontext.melden(text, art) }, { adresse, titel }, { art: 'absatz', pos, passt });
    },
  };
}

function karten(editor: Editor, kontext: EditorKontext, doc: PMKnoten): DecorationSet {
  const liste: Decoration[] = [];
  doc.descendants((knoten, pos) => {
    if (knoten.type.name !== 'paragraph') return true;
    if (knoten.attrs[ATTRIBUT] !== true) return false;
    const link = einzigerLink(knoten);
    const ziel = link ? vorschauZiel(kontext, link) : null;
    if (!link || !ziel) return false;
    const schluessel = ziel.art === 'seite' ? `seite:${ziel.ziel}` : `adresse:${ziel.adresse}`;
    liste.push(
      Decoration.widget(
        pos + knoten.nodeSize,
        (view, getPos) => {
          const karte = vorschauKarte({
            kontext,
            ziel,
            link,
            holen: ziel.art === 'adresse' && editor.storage.ktLinkVorschau.holenBeimZeigen.delete(ziel.adresse),
            signal: editorSignal(editor),
            alsBild: alsBild(editor, kontext, ziel, () => absatzVor(view, getPos())),
            ausschalten: () => {
              const absatz = absatzVor(view, getPos());
              if (absatz !== null) linkVorschauSetzen(editor, false, absatz + 1);
            },
          });
          // Die Karte steht hinter ihrem Absatz; ihre Bedienelemente gehören zu ihm (Halte für Tab).
          blockZuordnen(karte, () => absatzVor(view, getPos()));
          return karte;
        },
        { key: `kt-linkvorschau:${schluessel}`, side: -1, ignoreSelection: true, stopEvent: () => true },
      ),
    );
    return false;
  });
  return DecorationSet.create(doc, liste);
}

/** Karten unter den Absätzen mit Vorschau; neu bei jeder Änderung des Dokuments. */
export function linkVorschauErweiterung(kontext: EditorKontext) {
  return Extension.create<Record<string, never>, LinkVorschauSpeicher>({
    name: 'ktLinkVorschau',
    addStorage: () => ({ kontext, holenBeimZeigen: new Set<string>() }),
    addCommands() {
      return {
        vorschauLinkEinsetzen:
          (bereich, link, holen) =>
          ({ state, commands }) => {
            const { absatz, mitVorschau } = vorschauAbsatz(state, bereich.from, link);
            if (mitVorschau && holen) this.storage.holenBeimZeigen.add(link.adresse);
            return commands.insertContentAt(bereich, absatz);
          },
      };
    },
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin<DecorationSet>({
          key: ANZEIGE,
          state: {
            init: (_konfig, state) => karten(editor, kontext, state.doc),
            apply: (tr, alt) => (tr.docChanged ? karten(editor, kontext, tr.doc) : alt),
          },
          props: { decorations: (state) => ANZEIGE.getState(state) },
        }),
      ];
    },
  });
}
