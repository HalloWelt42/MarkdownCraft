/**
 * Kommentare im Editor: Die Stellen der Fäden sind dezent hinterlegt, ein Klick darauf wählt den Faden in der
 * Spalte der Hülle. Der Editor kennt nur Kennung, Anker und ob ein Faden erledigt ist; Laden, Schreiben und Zeigen der
 * Kommentare macht die Hülle (`EditorKontext.kommentare`). Die Seite selbst ändert sich nie.
 *
 * Gezählt wird im Lesetext (FORMAT.md, Abschnitt Kommentare): der Text der Textblöcke ohne leere, ein Zeilenumbruch
 * zwischen zwei Blöcken, ein Zeilenumbruch im Absatz als `\n`, jeder andere Baustein im Text als `￼`. Gefundene Stellen wandern mit
 * jeder Änderung mit, auch wenn ihr Block als Ganzes umzieht (Ziehen, "Nach oben" und "Nach unten", Rückgängig davon,
 * `umzug.ts`); erst beim Speichern bildet die Hülle daraus neue Anker (`kommentarAnker`).
 */
import { Extension, getChangedRanges, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { ankerAus, ankerFinden } from '../../../kern/kommentare/anker';
import type { KommentarAnker } from '../../../kern/kommentare/modell';
import type { EditorKontext, KommentarFaden, KommentarFund } from '../../vertrag';
import { freilegen } from './klappen';
import { umgezogeneStelle } from './umzug';

// ---------- Lesetext ----------

/** Zeichen `i` bis `i + n` des Lesetexts stehen im Dokument von `von` bis `bis`. */
interface Stueck {
  i: number;
  n: number;
  von: number;
  bis: number;
  text: boolean;
}

export interface Lesetext {
  text: string;
  stuecke: Stueck[];
}

export function lesetext(doc: PmNode): Lesetext {
  let text = '';
  const stuecke: Stueck[] = [];
  let erster = true;
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return true;
    // Leere Blöcke zählen nicht (etwa der leere Absatz, den der Editor ans Ende setzt).
    if (block.childCount === 0) return false;
    if (!erster) text += '\n';
    erster = false;
    block.forEach((kind, versatz) => {
      const von = pos + 1 + versatz;
      if (kind.isText) {
        const t = kind.text ?? '';
        stuecke.push({ i: text.length, n: t.length, von, bis: von + t.length, text: true });
        text += t;
      } else {
        stuecke.push({ i: text.length, n: 1, von, bis: von + kind.nodeSize, text: false });
        text += kind.type.name === 'hardBreak' ? '\n' : '￼';
      }
    });
    return false;
  });
  return { text, stuecke };
}

/** Stelle im Dokument zu einem Zeichen des Lesetexts: als Anfang eines Bereichs oder als sein Ende. */
export function posAus(l: Lesetext, index: number, als: 'anfang' | 'ende'): number {
  for (const s of l.stuecke) {
    const drin = als === 'anfang' ? s.i <= index && index < s.i + s.n : s.i < index && index <= s.i + s.n;
    if (!drin) continue;
    if (s.text) return s.von + (index - s.i);
    return als === 'anfang' ? s.von : s.bis;
  }
  // Zwischen zwei Blöcken: Anfang des nächsten bzw. Ende des vorigen Stücks.
  if (als === 'anfang') return l.stuecke.find((s) => s.i >= index)?.von ?? l.stuecke.at(-1)?.bis ?? 0;
  return [...l.stuecke].reverse().find((s) => s.i + s.n <= index)?.bis ?? l.stuecke[0]?.von ?? 0;
}

/** Zeichen des Lesetexts zu einer Stelle im Dokument. */
export function indexAus(l: Lesetext, pos: number): number {
  for (const s of l.stuecke) {
    if (pos < s.von) return s.i;
    if (pos <= s.bis) return s.text ? s.i + (pos - s.von) : pos <= s.von ? s.i : s.i + s.n;
  }
  return l.text.length;
}

// ---------- Zustand ----------

interface Stelle {
  id: string;
  von: number;
  bis: number;
  erledigt: boolean;
}

interface KommentarZustand {
  stellen: Stelle[];
  aktiv: string | null;
  /** Hinterlegte Auswahl für einen Kommentar, der gerade entsteht. */
  entwurf: { von: number; bis: number } | null;
  deko: DecorationSet;
}

type KommentarMeta =
  | { art: 'stellen'; stellen: Stelle[] }
  | { art: 'aktiv'; id: string | null }
  | { art: 'entwurf'; bereich: { von: number; bis: number } | null };

export const KOMMENTARE = new PluginKey<KommentarZustand>('ktKommentare');

function dekorieren(doc: PmNode, z: Omit<KommentarZustand, 'deko'>): DecorationSet {
  const deko: Decoration[] = [];
  for (const s of z.stellen) {
    if (s.erledigt && s.id !== z.aktiv) continue;
    deko.push(Decoration.inline(s.von, s.bis, { class: s.id === z.aktiv ? 'kt-kommentar aktiv' : 'kt-kommentar', 'data-kommentar': s.id }));
  }
  if (z.entwurf) deko.push(Decoration.inline(z.entwurf.von, z.entwurf.bis, { class: 'kt-kommentar aktiv' }));
  return deko.length ? DecorationSet.create(doc, deko) : DecorationSet.empty;
}

/** Der innerste Faden an `pos` (erledigte zählen nur, wenn sie gerade gewählt sind). */
function stelleAn(z: KommentarZustand, pos: number): Stelle | undefined {
  return z.stellen
    .filter((s) => s.von <= pos && pos <= s.bis && (!s.erledigt || s.id === z.aktiv))
    .sort((a, b) => a.bis - a.von - (b.bis - b.von))[0];
}

const WORTZEICHEN = /[\p{L}\p{N}_]/u;

/** Steht an `pos` innerhalb eines Textblocks ein Wortzeichen (`seite` -1 davor, 1 danach)? */
function wortzeichen(doc: PmNode, pos: number, seite: -1 | 1): boolean {
  const von = seite < 0 ? pos - 1 : pos;
  if (von < 0 || von + 1 > doc.content.size) return false;
  const $p = doc.resolve(pos);
  if (!$p.parent.isTextblock || von < $p.start() || von + 1 > $p.end()) return false;
  return WORTZEICHEN.test(doc.textBetween(von, von + 1, '', ''));
}

/**
 * Hat eine Änderung eine Grenze der Stelle berührt und teilt die Grenze jetzt ein Wort, rückt sie an den Rand des Worts.
 * So gehört ein Wort, das im markierten Text ersetzt oder am Rand weitergeschrieben wird, ganz zur Stelle; Schreiben
 * nach einem Leerzeichen hinter der Stelle bleibt draußen. Unberührte Grenzen bleiben, wie sie markiert wurden.
 */
function anWortgrenzen<S extends { von: number; bis: number }>(doc: PmNode, geaendert: readonly { from: number; to: number }[], s: S): S {
  const beruehrt = (pos: number) => geaendert.some((r) => r.from <= pos && pos <= r.to);
  let { von, bis } = s;
  if (beruehrt(bis)) while (wortzeichen(doc, bis, -1) && wortzeichen(doc, bis, 1)) bis++;
  if (beruehrt(von)) while (wortzeichen(doc, von, -1) && wortzeichen(doc, von, 1)) von--;
  return von === s.von && bis === s.bis ? s : { ...s, von, bis };
}

/**
 * Stelle `pos` nach `tr` (`seite` wie bei der Abbildung). Zog ihr Textblock als Ganzes um, zieht sie mit (`umgezogen`);
 * für die Abbildung allein wäre sie gelöscht.
 */
function abbilden(tr: Transaction, pos: number, seite: -1 | 1): { pos: number; umgezogen: boolean } {
  const abgebildet = tr.mapping.mapResult(pos, seite);
  if (!abgebildet.deleted) return { pos: abgebildet.pos, umgezogen: false };
  const $pos = tr.before.resolve(pos);
  const block = $pos.parent.isTextblock ? umgezogeneStelle(tr, $pos.before()) : null;
  return block === null ? { pos: abgebildet.pos, umgezogen: false } : { pos: block + 1 + $pos.parentOffset, umgezogen: true };
}

/** Bereich nach `tr`; null, wenn nichts von ihm bleibt. `umgezogen`: Beide Grenzen zogen mit ihrem Block um. */
function bereichAbbilden(tr: Transaction, von: number, bis: number): { von: number; bis: number; umgezogen: boolean } | null {
  const a = abbilden(tr, von, 1);
  const b = abbilden(tr, bis, -1);
  return a.pos < b.pos ? { von: a.pos, bis: b.pos, umgezogen: a.umgezogen && b.umgezogen } : null;
}

function senden(view: EditorView, meta: KommentarMeta): void {
  view.dispatch(view.state.tr.setMeta(KOMMENTARE, meta).setMeta('addToHistory', false));
}

export interface KommentarOptionen {
  kontext: EditorKontext | null;
}

/** Für Blasen- und Kontextmenü, die nur den Editor kennen. */
export interface KommentarSpeicher {
  kontext: EditorKontext | null;
}

declare module '@tiptap/core' {
  interface Storage {
    ktKommentare: KommentarSpeicher;
  }
}

export const Kommentare = Extension.create<KommentarOptionen, KommentarSpeicher>({
  name: 'ktKommentare',

  addOptions() {
    return { kontext: null };
  },

  addStorage() {
    return { kontext: this.options.kontext };
  },

  addProseMirrorPlugins() {
    const kontext = this.options.kontext;
    return [
      new Plugin<KommentarZustand>({
        key: KOMMENTARE,
        state: {
          init: () => ({ stellen: [], aktiv: null, entwurf: null, deko: DecorationSet.empty }),
          apply(tr, alt) {
            const meta = tr.getMeta(KOMMENTARE) as KommentarMeta | undefined;
            // Ohne Stellen kostet Tippen nichts: Es gibt nichts zu verschieben und nichts zu hinterlegen.
            if (!meta && (!tr.docChanged || (!alt.stellen.length && !alt.entwurf))) return alt;
            let { stellen, aktiv, entwurf } = alt;
            if (tr.docChanged) {
              if (stellen.length) {
                const geaendert = getChangedRanges(tr).map((r) => r.newRange);
                stellen = stellen.flatMap((s) => {
                  const b = bereichAbbilden(tr, s.von, s.bis);
                  if (!b) return [];
                  const neu = { ...s, von: b.von, bis: b.bis };
                  // Umgezogener Text ist unverändert; nur Geändertes rückt an Wortgrenzen.
                  return [b.umgezogen ? neu : anWortgrenzen(tr.doc, geaendert, neu)];
                });
              }
              if (entwurf) {
                const b = bereichAbbilden(tr, entwurf.von, entwurf.bis);
                entwurf = b && { von: b.von, bis: b.bis };
              }
            }
            if (meta?.art === 'stellen') stellen = meta.stellen;
            if (meta?.art === 'aktiv') aktiv = meta.id;
            if (meta?.art === 'entwurf') entwurf = meta.bereich;
            const neu = { stellen, aktiv, entwurf };
            return { ...neu, deko: dekorieren(tr.doc, neu) };
          },
        },
        props: {
          decorations: (state) => KOMMENTARE.getState(state)?.deko,
          handleClick(view, pos) {
            const z = KOMMENTARE.getState(view.state);
            const s = z && stelleAn(z, pos);
            if (!s || !kontext?.kommentare) return false;
            if (z.aktiv !== s.id) senden(view, { art: 'aktiv', id: s.id });
            kontext.kommentare.gewaehlt(s.id);
            return false;
          },
        },
      }),
    ];
  },
});

// ---------- Für `MarkdownCraftEditor` ----------

/**
 * Setzt die Fäden mit Stelle. Schon gefundene behalten ihre Lage im Text (sie ist seit dem Finden mitgewandert), neue
 * sucht der Editor über ihren Anker. `neuSuchen` sucht alle neu (nach neuem Inhalt).
 */
export function kommentareSetzen(view: EditorView, faeden: readonly KommentarFaden[], neuSuchen = false): void {
  const z = KOMMENTARE.getState(view.state);
  if (!z) return;
  const bekannt = new Map(neuSuchen ? [] : z.stellen.map((s) => [s.id, s]));
  let l: Lesetext | null = null;
  const stellen: Stelle[] = [];
  for (const f of faeden) {
    const da = bekannt.get(f.id);
    if (da) {
      stellen.push({ ...da, erledigt: f.erledigt });
      continue;
    }
    l ??= lesetext(view.state.doc);
    const b = ankerFinden(f.anker, l.text);
    if (!b) continue;
    const von = posAus(l, b.von, 'anfang');
    const bis = posAus(l, b.bis, 'ende');
    if (von < bis) stellen.push({ id: f.id, von, bis, erledigt: f.erledigt });
  }
  const gleich = stellen.length === z.stellen.length && stellen.every((s, i) => {
    const a = z.stellen[i];
    return a.id === s.id && a.von === s.von && a.bis === s.bis && a.erledigt === s.erledigt;
  });
  if (!gleich) senden(view, { art: 'stellen', stellen });
}

/** Gefundene Stellen in der Reihenfolge des Texts. */
export function kommentarStellen(state: EditorState): KommentarFund[] {
  return [...(KOMMENTARE.getState(state)?.stellen ?? [])].sort((a, b) => a.von - b.von || a.bis - b.bis).map(({ id, von, bis }) => ({ id, von, bis }));
}

/** Anker der gefundenen Stellen im jetzigen Text. */
export function kommentarAnker(state: EditorState): Map<string, KommentarAnker> {
  const stellen = KOMMENTARE.getState(state)?.stellen ?? [];
  const anker = new Map<string, KommentarAnker>();
  if (!stellen.length) return anker;
  const l = lesetext(state.doc);
  for (const s of stellen) anker.set(s.id, ankerAus(l.text, indexAus(l, s.von), indexAus(l, s.bis)));
  return anker;
}

/** Hebt einen Faden hervor; mit `springen` legt der Editor die Stelle frei, setzt die Schreibmarke davor und rollt hin. */
export function kommentarZeigen(editor: Editor, id: string | null, springen = false): void {
  const view = editor.view;
  const z = KOMMENTARE.getState(view.state);
  if (!z) return;
  if (z.aktiv !== id) senden(view, { art: 'aktiv', id });
  const s = id ? z.stellen.find((x) => x.id === id) : undefined;
  if (!springen || !s) return;
  freilegen(editor, s.von);
  const tr = view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(Math.min(s.von, view.state.doc.content.size))));
  view.dispatch(tr.setMeta('addToHistory', false).scrollIntoView());
  const { node } = view.domAtPos(s.von);
  const element = node instanceof Element ? node : node.parentElement;
  if (element && typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'center' });
}

/** Anker der Auswahl; null ohne Text darin. */
export function auswahlAnker(state: EditorState): KommentarAnker | null {
  const { from, to, empty } = state.selection;
  if (empty) return null;
  const l = lesetext(state.doc);
  const anker = ankerAus(l.text, indexAus(l, from), indexAus(l, to));
  return anker.zitat.trim() ? anker : null;
}

/** Geht hier ein neuer Kommentar zur Auswahl? */
export function kommentarMoeglich(editor: Editor): boolean {
  return !!editor.storage.ktKommentare?.kontext?.kommentare?.moeglich() && !!auswahlAnker(editor.state);
}

/** Neuer Kommentar zur Auswahl: hinterlegt sie und meldet den Anker der Hülle; false, wenn hier keiner geht. */
export function kommentarBeginnen(editor: Editor): boolean {
  const kontext = editor.storage.ktKommentare?.kontext;
  const anker = kommentarMoeglich(editor) ? auswahlAnker(editor.state) : null;
  if (!anker || !kontext?.kommentare) return false;
  const { from, to } = editor.state.selection;
  senden(editor.view, { art: 'entwurf', bereich: { von: from, bis: to } });
  kontext.kommentare.neu(anker);
  return true;
}

/** Der begonnene Kommentar ist gespeichert oder verworfen: Die Auswahl ist nicht mehr hinterlegt. */
export function kommentarBeenden(editor: Editor): void {
  if (KOMMENTARE.getState(editor.state)?.entwurf) senden(editor.view, { art: 'entwurf', bereich: null });
}
