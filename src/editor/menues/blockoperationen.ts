/**
 * Operationen auf einem ganzen Block (für Griff, Blockmenü und Kontextmenü): Duplizieren, Verschieben, Löschen,
 * Umwandeln, als Markdown, darunter einfügen. `blockTeile` beschreibt das Blockmenü als Daten; Griff und Kontextmenü
 * zeigen genau diese Einträge.
 */
import type { Editor } from '@tiptap/core';
import { Slice, type Node as PmNode } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { EditorKontext } from '../vertrag';
import { abschnittAn, abschnittsSchritt } from '../erweiterungen/basis/abschnitt';
import { amEnde, mitAbschnitt } from '../ziehen';
import type { MenueTeil } from '../erweiterungen/bloecke/gemeinsam/schwebend';
import { T } from '../../texte/editor-menues';
import { aktuellerBlocktyp, verfuegbareBlocktypen, type Blocktyp } from './aktionen';
import { istUmwandelbar } from './schema';
import { slashOeffnen } from './slash';
import { blockKommentarBeginnen, blockKommentarMoeglich } from '../erweiterungen/basis/kommentare';
import { kuerzelText } from '../../kern/befehle';

export interface BlockOrt {
  pos: number;
  node: PmNode;
}

/** Block an der Position, falls er dort noch steht (die Position kann nach Änderungen veraltet sein). */
export function blockAn(editor: Editor, pos: number): BlockOrt | null {
  if (pos < 0 || pos > editor.state.doc.content.size) return null;
  const node = editor.state.doc.nodeAt(pos);
  return node && node.isBlock ? { pos, node } : null;
}

function geschwister(editor: Editor, ort: BlockOrt): { index: number; anzahl: number } {
  const $pos = editor.state.doc.resolve(ort.pos);
  return { index: $pos.index(), anzahl: $pos.parent.childCount };
}

/** Was "Nach oben" bzw. "Nach unten" bewegt (`von` bis `bis`) und an welche Grenze davor bzw. dahinter (`ziel`). */
interface Schritt {
  von: number;
  bis: number;
  ziel: number;
}

/**
 * Ein Schritt nach oben bzw. unten; null, wenn dort nichts mehr steht. Ein Block tauscht mit seinem Nachbarn. Eine
 * Überschrift nimmt ihren Abschnitt mit wie beim Ziehen (`mitAbschnitt`, auch zugeklappt) und rückt an der nächsten
 * Überschrift gleicher oder höherer Ebene vorbei, über deren Abschnitt hinweg (`abschnittsSchritt`).
 */
function schritt(editor: Editor, ort: BlockOrt, richtung: -1 | 1): Schritt | null {
  const { doc } = editor.state;
  if (abschnittAn(doc, ort.pos)) {
    const ziel = abschnittsSchritt(doc, ort.pos, richtung);
    if (ziel === null) return null;
    const { quelle } = mitAbschnitt(editor.state, NodeSelection.create(doc, ort.pos), Slice.empty);
    return { von: quelle.from, bis: quelle.to, ziel: amEnde(doc, ziel) };
  }
  const { index, anzahl } = geschwister(editor, ort);
  if (richtung === -1 ? index === 0 : index === anzahl - 1) return null;
  const nachbar = doc.resolve(ort.pos).parent.child(index + richtung);
  const bis = ort.pos + ort.node.nodeSize;
  return { von: ort.pos, bis, ziel: richtung === -1 ? ort.pos - nachbar.nodeSize : bis + nachbar.nodeSize };
}

export function kannVerschieben(editor: Editor, ort: BlockOrt, richtung: -1 | 1): boolean {
  return schritt(editor, ort, richtung) !== null;
}

function schreibmarkeIn(editor: Editor, pos: number): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(Math.min(pos + 1, state.doc.content.size)))).scrollIntoView());
  view.focus();
}

/**
 * "Nach oben" bzw. "Nach unten": ein Schritt im Verlauf, danach steht die Schreibmarke am Anfang des Blocks. Was
 * zugeklappt war, bleibt zu (dieselben Knoten an neuer Stelle, `klappen.ts`).
 */
export function verschieben(editor: Editor, ort: BlockOrt, richtung: -1 | 1): boolean {
  const s = schritt(editor, ort, richtung);
  if (!s) return false;
  const { state } = editor;
  const tr = closeHistory(state.tr).delete(s.von, s.bis);
  const ziel = tr.mapping.map(s.ziel);
  tr.insert(ziel, state.doc.slice(s.von, s.bis).content);
  tr.setSelection(TextSelection.near(tr.doc.resolve(ziel + 1))).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

export function duplizieren(editor: Editor, ort: BlockOrt): void {
  const ende = ort.pos + ort.node.nodeSize;
  editor.view.dispatch(editor.state.tr.insert(ende, ort.node.copy(ort.node.content)));
  schreibmarkeIn(editor, ende);
}

export function loeschen(editor: Editor, ort: BlockOrt): void {
  const { state } = editor;
  const tr = state.tr;
  const { anzahl } = geschwister(editor, ort);
  const absatz = state.schema.nodes.paragraph;
  // Der letzte Block eines Containers wird durch einen leeren Absatz ersetzt, damit der Inhalt gültig bleibt.
  if (anzahl === 1 && absatz) tr.replaceWith(ort.pos, ort.pos + ort.node.nodeSize, absatz.create());
  else tr.delete(ort.pos, ort.pos + ort.node.nodeSize);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(ort.pos, tr.doc.content.size)), -1));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** Wählt den Inhalt des Blocks aus und wendet den Blocktyp darauf an. */
export function umwandelnAm(editor: Editor, ort: BlockOrt, typ: Blocktyp): void {
  const { state } = editor;
  const innen = ort.node.isTextblock
    ? TextSelection.create(state.doc, ort.pos + 1, ort.pos + 1 + ort.node.content.size)
    : TextSelection.between(state.doc.resolve(ort.pos + 1), state.doc.resolve(ort.pos + ort.node.nodeSize - 1));
  editor.view.dispatch(state.tr.setSelection(innen));
  typ.umwandeln(editor);
}

/**
 * Markdown des Blocks: über `blockAlsMarkdown` der Editor-Fabrik so, wie er in der Datei steht,
 * sonst neu geschrieben; null, wenn die Markdown-Erweiterung fehlt.
 */
export function alsMarkdown(editor: Editor, ort: BlockOrt): string | null {
  const ausDatei = editor.storage.ktGriff?.blockAlsMarkdown;
  if (ausDatei) {
    try {
      return ausDatei(ort.pos).trim();
    } catch (fehler) {
      console.error(fehler);
    }
  }
  if (!editor.markdown) return null;
  return editor.markdown.serialize({ type: 'doc', content: [ort.node.toJSON()] }).trim();
}

/** Leerer Absatz unter dem Block (oder der leere Block selbst) mit offenem Slash-Menü. */
export function darunterEinfuegen(editor: Editor, ort: BlockOrt): void {
  const absatz = editor.state.schema.nodes.paragraph;
  if (!absatz) return;
  if (ort.node.type === absatz && ort.node.content.size === 0) {
    schreibmarkeIn(editor, ort.pos);
  } else {
    const ende = ort.pos + ort.node.nodeSize;
    editor.view.dispatch(editor.state.tr.insert(ende, absatz.create()));
    schreibmarkeIn(editor, ende);
  }
  slashOeffnen(editor);
}

/** Oberster Block an einer Position des Dokuments (wie der Griff ihn zeigt), null außerhalb jedes Blocks. */
export function obersterBlock(editor: Editor, pos: number): BlockOrt | null {
  const doc = editor.state.doc;
  if (pos < 0 || pos > doc.content.size || doc.childCount === 0) return null;
  const $pos = doc.resolve(pos);
  if ($pos.depth >= 1) return blockAn(editor, $pos.before(1));
  // Zwischen zwei Blöcken: der dahinter, am Ende der davor.
  const index = Math.min($pos.index(0), doc.childCount - 1);
  let start = 0;
  for (let i = 0; i < index; i++) start += doc.child(i).nodeSize;
  return blockAn(editor, start);
}

async function markdownKopieren(editor: Editor, ort: BlockOrt, kontext: EditorKontext | null): Promise<void> {
  const markdown = alsMarkdown(editor, ort);
  const text = markdown ?? ort.node.textContent;
  try {
    await navigator.clipboard.writeText(text);
    kontext?.melden(markdown === null ? T.griff.nurText : T.griff.kopiert, markdown === null ? 'info' : 'erfolg');
  } catch {
    kontext?.melden(T.griff.nichtKopiert, 'fehler');
  }
}

/**
 * Einträge des Blockmenüs: Umwandeln in (aufklappbar), Duplizieren, Nach oben, Nach unten, Als Markdown kopieren,
 * Löschen. Die Schreibmarke steht dabei schon im Block, damit "Umwandeln in" den aktuellen Typ zeigt.
 * `ohneLoeschen`: Das Menü löscht den Block schon an anderer Stelle (Kontextmenü an Bild oder Tabelle).
 */
export function blockTeile(
  editor: Editor,
  ort: BlockOrt,
  kontext: EditorKontext | null,
  optionen: { umwandelnOffen?: boolean; ohneLoeschen?: boolean } = {},
): MenueTeil[] {
  const teile: MenueTeil[] = [];
  const typen = verfuegbareBlocktypen(editor);
  if (istUmwandelbar(editor, ort.node.type) && typen.length > 1) {
    const aktuell = aktuellerBlocktyp(editor);
    teile.push(
      {
        art: 'gruppe',
        titel: T.blocktyp.umwandeln,
        symbol: 'fa-solid fa-arrows-rotate',
        klasse: 'umwandeln',
        offen: optionen.umwandelnOffen,
        teile: typen.map((b) => ({
          art: 'eintrag' as const,
          titel: b.titel,
          symbol: b.symbol,
          aktiv: aktuell?.id === b.id,
          aktion: () => {
            const frisch = blockAn(editor, ort.pos);
            if (frisch) umwandelnAm(editor, frisch, b);
          },
        })),
      },
      { art: 'trenner' },
    );
  }
  const frisch = (f: (o: BlockOrt) => void) => () => {
    const o = blockAn(editor, ort.pos);
    if (o) f(o);
  };
  teile.push(
    { art: 'eintrag', titel: T.griff.duplizieren, symbol: 'fa-regular fa-copy', aktion: frisch((o) => duplizieren(editor, o)) },
    { art: 'eintrag', titel: T.griff.nachOben, symbol: 'fa-solid fa-arrow-up', gesperrt: !kannVerschieben(editor, ort, -1), aktion: frisch((o) => verschieben(editor, o, -1)) },
    { art: 'eintrag', titel: T.griff.nachUnten, symbol: 'fa-solid fa-arrow-down', gesperrt: !kannVerschieben(editor, ort, 1), aktion: frisch((o) => verschieben(editor, o, 1)) },
    { art: 'eintrag', titel: T.griff.alsMarkdown, symbol: 'fa-regular fa-clipboard', aktion: frisch((o) => void markdownKopieren(editor, o, kontext)) },
  );
  // Kommentar am ganzen Block: nur wo Kommentare gehen und nur am obersten Block, wie der Griff ihn zeigt.
  if (editor.state.doc.resolve(ort.pos).depth === 0 && blockKommentarMoeglich(editor, ort.pos)) {
    teile.push({
      art: 'eintrag', titel: T.griff.kommentieren, symbol: 'fa-regular fa-comment', kuerzel: kuerzelText('Mod+Alt+M'),
      aktion: frisch((o) => void blockKommentarBeginnen(editor, o.pos)),
    });
  }
  if (!optionen.ohneLoeschen) {
    teile.push(
      { art: 'trenner' },
      { art: 'eintrag', titel: T.griff.loeschen, symbol: 'fa-regular fa-trash-can', gefahr: true, aktion: frisch((o) => loeschen(editor, o)) },
    );
  }
  return teile;
}
