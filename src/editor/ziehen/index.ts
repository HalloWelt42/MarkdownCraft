/**
 * Ziehen und Ablegen im Editor: eine Ablagelinie und ein Ablegen für alle Wege. Mit der Maus zieht
 * der Browser (Griff, Bild, Formel, markierter Text); die Erweiterung zeigt die Linie und legt selbst ab, genau dort,
 * wo die Linie steht. Mit dem Finger zieht der Editor selbst (`ZeigerZug`): langes Drücken, dann bewegen, angestoßen
 * vom Griff, vom Kontextmenü am Rand oder an einem Block ohne Text und von Knoten im Text. Derselbe Zug nimmt Inhalt
 * von außen an, den der Zeiger (Maus oder Finger) herüberzieht, etwa einen Link aus dem Seitenbaum. Ein
 * Ablegen ist ein Schritt für Rückgängig; Ablegen an der eigenen Stelle tut nichts (keine Linie). Eine Überschrift
 * zieht mit ihrem Abschnitt, auch zugeklappt: Mit dem Finger ist der ganze Abschnitt angehoben, mit der Maus
 * zeigt ihn das Bild beim Ziehen.
 */
import { Extension } from '@tiptap/core';
import { Fragment, Slice, type Node as PmNode, type Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, type NodeSelection, type Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { mitAbschnitt, verschiebung, type Ablage, type Gezogen, type Quelle } from './ablage';
import { ablageBestimmen, linieFuer, type Punkt } from './lage';
import { ziehbildSetzen } from './ziehbild';
import { beimAbbau } from '../abbau';
import './ziehen.css';

export { LISTENEINTRAEGE, amEnde, bloeckeEinfuegen, einzelnGreifbar, mitAbschnitt } from './ablage';
export { ziehbarerBlock } from './lage';
export { ziehbilderAbsichern } from './ziehbild';

/**
 * Ziehen ohne das Ziehen des Browsers, solange Finger oder Zeiger liegen: im Dokument mit dem Finger, von außen mit
 * Finger oder Maus (Seitenbaum). Die Lage meldet, wer zieht.
 */
export interface ZeigerZug {
  /** Hebt `quelle` im Dokument an (Knoten oder Bereich); liefert, ob das Ziehen begonnen hat. */
  beginnen(quelle: Selection): boolean;
  /** Hebt Inhalt von außen an; Ablegen fügt ihn an der Linie ein. Liefert, ob das Ziehen begonnen hat. */
  vonAussenBeginnen(inhalt: Slice): boolean;
  /** Neue Lage im Fenster; liefert, ob dort abgelegt werden kann (die Linie steht). */
  bewegen(x: number, y: number): boolean;
  /** Finger oder Zeiger hoch (`ablegen`) oder abgebrochen; liefert, ob abgelegt wurde. */
  beenden(ablegen: boolean): boolean;
  readonly laeuft: boolean;
}

export interface AblageSpeicher {
  /** Ziehen ohne den Browser; setzt die Erweiterung beim Aufbau. */
  zug: ZeigerZug | null;
  /**
   * Ablage für Dateien von außen beim Ablegen: die Grenze zwischen zwei Blöcken, an der die Linie stand (Medien legen
   * dort ab), null ohne Ablage.
   */
  dateiZiel: number | null;
  /**
   * Block, zu dem eine Datei von außen wird (setzt die Medien-Erweiterung); Linie und Ablage richten sich nach ihm.
   * Ohne ihn gilt ein Absatz.
   */
  dateiVorlage: ((schema: Schema) => PmNode) | null;
}

declare module '@tiptap/core' {
  interface Storage {
    ktAblage: AblageSpeicher;
  }
}

export const ablageSchluessel = new PluginKey<DecorationSet>('ktAblage');

/**
 * Rand des Rollbereichs, an dem das Ziehen mit dem Finger die Seite rollt, und Schritt je Bild (rollt weiter, solange
 * der Finger dort liegt).
 */
const ROLLEN = { randPx: 48, schrittPx: 12 } as const;

/** Die Linie: ein Element über allem, im Fenster ausgerichtet (folgt jedem `dragover` und jeder Fingerbewegung). */
class Ablagelinie {
  private element: HTMLElement | null = null;

  zeigen(view: EditorView, ablage: Ablage | null): void {
    const rechteck = ablage ? linieFuer(view, ablage) : null;
    if (!rechteck) return this.weg();
    if (!this.element) {
      this.element = document.createElement('div');
      this.element.className = 'kt-ablagelinie kt-nicht-drucken';
      this.element.setAttribute('aria-hidden', 'true');
      document.body.append(this.element);
    }
    this.element.dataset.art = ablage!.art;
    Object.assign(this.element.style, {
      left: `${rechteck.x}px`,
      top: `${rechteck.y}px`,
      width: `${rechteck.breite}px`,
      height: `${rechteck.hoehe}px`,
    });
  }

  weg(): void {
    this.element?.remove();
    this.element = null;
  }
}

/**
 * Klasse am Editor, solange gezogen wird (Maus, Finger, Dateien von außen). Bedienelemente in Knoten (Leiste und Griffe
 * eines ausgewählten Bilds) lassen dann den Zeiger durch, sonst verdeckten sie die Stelle, an die der Inhalt soll.
 */
export const ZIEHT_KLASSE = 'kt-zieht';

function ziehtZeigen(view: EditorView, an: boolean): void {
  view.dom.classList.toggle(ZIEHT_KLASSE, an);
}

/** Nächster rollbarer Vorfahr (die Spalte der Seite), sonst das Dokument. */
function rollbereich(el: HTMLElement): HTMLElement {
  for (let e: HTMLElement | null = el.parentElement; e; e = e.parentElement) {
    const stil = getComputedStyle(e);
    if (/(auto|scroll)/.test(stil.overflowY) && e.scrollHeight > e.clientHeight) return e;
  }
  return document.scrollingElement as HTMLElement;
}

/** Angehoben (Finger): der gegriffene Knoten bzw. die Überschrift mit ihrem Abschnitt, als Geschwister [von, bis). */
interface Angehoben {
  von: number;
  bis: number;
}

/** Was die Erweiterung über Transaktionen erfährt: Beginn (Bereich) und Ende (null) des Anhebens. */
interface AblageMeta {
  angehoben: Angehoben | null;
}

/**
 * Angehobenes erscheint blass (`kt-angehoben`), als Dekoration: Eine Klasse direkt am Element nähme ProseMirror beim
 * nächsten Lesen des Elements wieder weg.
 */
function angehobenZeigen(doc: PmNode, angehoben: Angehoben): DecorationSet {
  const $von = doc.resolve(angehoben.von);
  const dekorationen: Decoration[] = [];
  let pos = angehoben.von;
  for (let i = $von.index(); pos < angehoben.bis && i < $von.parent.childCount; i++) {
    const groesse = $von.parent.child(i).nodeSize;
    dekorationen.push(Decoration.node(pos, pos + groesse, { class: 'kt-angehoben' }));
    pos += groesse;
  }
  return DecorationSet.create(doc, dekorationen);
}

class Zeigerziehen implements ZeigerZug {
  /** Angehobener Inhalt im Dokument; null bei Inhalt von außen. */
  private quelle: Quelle | null = null;
  private slice: Slice | null = null;
  private ablage: Ablage | null = null;
  /** Steht etwas angehoben im Dokument (Dekoration)? */
  private hebt = false;
  private punkt: Punkt | null = null;
  private rollen = 0;

  constructor(
    private readonly view: EditorView,
    private readonly linie: Ablagelinie,
  ) {}

  get laeuft(): boolean {
    return this.slice !== null;
  }

  beginnen(quelle: Selection): boolean {
    if (!this.view.editable || quelle.empty) return false;
    this.beenden(false);
    const gezogen = mitAbschnitt(this.view.state, quelle, quelle.content());
    this.quelle = gezogen.quelle;
    this.slice = gezogen.slice;
    // Markierter Text hebt keinen Block.
    if (gezogen.quelle.node) {
      const meta: AblageMeta = { angehoben: { von: gezogen.quelle.from, bis: gezogen.quelle.to } };
      this.view.dispatch(this.view.state.tr.setMeta(ablageSchluessel, meta));
      this.hebt = true;
    }
    ziehtZeigen(this.view, true);
    return true;
  }

  vonAussenBeginnen(inhalt: Slice): boolean {
    if (!this.view.editable || inhalt.size === 0) return false;
    this.beenden(false);
    this.slice = inhalt;
    ziehtZeigen(this.view, true);
    return true;
  }

  bewegen(x: number, y: number): boolean {
    if (!this.slice) return false;
    this.punkt = { x, y };
    this.ablageZeigen();
    if (!this.rollen) this.rollen = requestAnimationFrame(this.mitrollen);
    return this.ablage !== null;
  }

  private ablageZeigen(): void {
    if (!this.slice || !this.punkt) return;
    this.ablage = ablageBestimmen(this.view, this.punkt, this.slice, this.quelle);
    this.linie.zeigen(this.view, this.ablage);
  }

  beenden(ablegen: boolean): boolean {
    const { quelle, slice, ablage, hebt } = this;
    this.aufraeumen();
    const tr = ablegen && slice && ablage ? verschiebung(this.view.state, quelle, slice, ablage) : null;
    // In einem Schritt mit dem Ablegen, ohne Fokus: Die Bildschirmtastatur bleibt zu.
    if (tr || hebt) this.view.dispatch((tr ?? this.view.state.tr).setMeta(ablageSchluessel, { angehoben: null } satisfies AblageMeta));
    return tr !== null;
  }

  /** Alles zurück, ohne Schritt am Dokument (auch beim Abbau der Ansicht, dort gehen die Dekorationen mit). */
  aufraeumen(): void {
    this.quelle = null;
    this.slice = null;
    this.ablage = null;
    this.punkt = null;
    this.hebt = false;
    cancelAnimationFrame(this.rollen);
    this.rollen = 0;
    this.linie.weg();
    ziehtZeigen(this.view, false);
  }

  /** Liegt der Finger am oberen oder unteren Rand, rollt die Seite je Bild weiter; die Linie folgt dem Inhalt. */
  private readonly mitrollen = (): void => {
    this.rollen = 0;
    if (!this.punkt || !this.laeuft) return;
    const bereich = rollbereich(this.view.dom);
    const r = bereich === document.scrollingElement ? { top: 0, bottom: innerHeight } : bereich.getBoundingClientRect();
    const vorher = bereich.scrollTop;
    if (this.punkt.y < r.top + ROLLEN.randPx) bereich.scrollTop -= ROLLEN.schrittPx;
    else if (this.punkt.y > r.bottom - ROLLEN.randPx) bereich.scrollTop += ROLLEN.schrittPx;
    if (bereich.scrollTop !== vorher) this.ablageZeigen();
    this.rollen = requestAnimationFrame(this.mitrollen);
  };
}

/** Kopieren statt Verschieben beim Ablegen: Wahltaste am Mac, sonst Strg (wie ProseMirror). */
function kopiert(e: DragEvent): boolean {
  return /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? e.altKey : e.ctrlKey;
}

/**
 * Was die Maus gerade aus diesem Editor zieht: der Knoten, den ProseMirror oder der Griff beim Ziehen festhält
 * (`dragging.node`, im Typ des Pakets nicht genannt), sonst die Auswahl; eine Überschrift mit ihrem Abschnitt. Null,
 * wenn nichts aus diesem Editor gezogen wird.
 */
function gezogenMitDerMaus(view: EditorView): Gezogen | null {
  if (!view.dragging) return null;
  const knoten = (view.dragging as { node?: NodeSelection }).node;
  return mitAbschnitt(view.state, knoten ?? view.state.selection, view.dragging.slice);
}

/** Ersatzinhalt für Dateien von außen: Sie werden zu Blöcken (Bild, Video, Anhang; `dateiVorlage`). */
function dateiInhalt(view: EditorView, vorlage: AblageSpeicher['dateiVorlage']): Slice {
  const { schema } = view.state;
  return new Slice(Fragment.from(vorlage?.(schema) ?? schema.nodes.paragraph.create()), 0, 0);
}

const mitDateien = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');

/**
 * Punkt für ein Ziehen über dem Rand der Seite (die Spalte reicht über den Editor hinaus): waagrecht auf den Editor
 * geholt, über oder unter ihm gilt Anfang oder Ende des Dokuments (`lage.ts`). Null außerhalb der Spalte.
 */
function punktAmEditor(view: EditorView, e: DragEvent): Punkt | null {
  const bereich = rollbereich(view.dom);
  const spalte = bereich === document.scrollingElement ? new DOMRect(0, 0, innerWidth, innerHeight) : bereich.getBoundingClientRect();
  if (e.clientX < spalte.left || e.clientX > spalte.right || e.clientY < spalte.top || e.clientY > spalte.bottom) return null;
  const r = view.dom.getBoundingClientRect();
  return { x: Math.min(Math.max(e.clientX, r.left + 1), r.right - 1), y: e.clientY };
}

export const Ablegen = Extension.create<Record<string, never>, AblageSpeicher>({
  name: 'ktAblage',

  addStorage() {
    return { zug: null, dateiZiel: null, dateiVorlage: null };
  },

  addProseMirrorPlugins() {
    const speicher = this.storage;
    const linie = new Ablagelinie();
    let finger = false;

    /** Ablage für das laufende Ziehen des Browsers (eigener Inhalt oder Dateien von außen). */
    const ablageBeimZiehen = (view: EditorView, punkt: Punkt, e: DragEvent): Ablage | null => {
      const gezogen = gezogenMitDerMaus(view);
      if (gezogen) return ablageBestimmen(view, punkt, gezogen.slice, gezogen.quelle, kopiert(e));
      if (mitDateien(e)) return ablageBestimmen(view, punkt, dateiInhalt(view, speicher.dateiVorlage), null);
      // Text von außen legt ProseMirror an der Textstelle ab.
      const treffer = view.posAtCoords({ left: punkt.x, top: punkt.y });
      return treffer ? { pos: treffer.pos, art: 'text' } : null;
    };

    /** Grenze für Dateien von außen am Punkt (die Linie beim Ziehen), sonst null. */
    const dateiZiel = (view: EditorView, punkt: Punkt, e: DragEvent): number | null => {
      if (view.dragging || !mitDateien(e)) return null;
      const ablage = ablageBeimZiehen(view, punkt, e);
      return ablage?.art === 'block' ? ablage.pos : null;
    };

    // Im Lesemodus legt nichts ab: Ziehen beginnt dort zwar (Text hinaus kopieren), ändert aber nichts.
    const ueber = (view: EditorView, punkt: Punkt, e: DragEvent): Ablage | null => {
      if (!view.editable) {
        linie.weg();
        return null;
      }
      ziehtZeigen(view, true);
      const ablage = ablageBeimZiehen(view, punkt, e);
      linie.zeigen(view, ablage);
      return ablage;
    };

    /** Eigenen Inhalt genau an der Linie ablegen (ein Schritt); liefert, ob das Ereignis damit erledigt ist. */
    const ablegen = (view: EditorView, punkt: Punkt, kopieren: boolean): boolean => {
      linie.weg();
      const gezogen = gezogenMitDerMaus(view);
      if (!gezogen || !view.editable) return false;
      const { quelle, slice } = gezogen;
      const ablage = ablageBestimmen(view, punkt, slice, quelle, kopieren);
      ziehtZeigen(view, false);
      const tr = ablage ? verschiebung(view.state, quelle, slice, ablage, kopieren) : null;
      if (tr) {
        view.dispatch(tr);
        view.focus();
      }
      return true;
    };

    return [
      new Plugin<DecorationSet>({
        key: ablageSchluessel,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, alt) => {
            const meta = tr.getMeta(ablageSchluessel) as AblageMeta | undefined;
            if (meta) return meta.angehoben ? angehobenZeigen(tr.doc, meta.angehoben) : DecorationSet.empty;
            return alt.map(tr.mapping, tr.doc);
          },
        },
        view(view) {
          const zug = new Zeigerziehen(view, linie);
          speicher.zug = zug;
          const zeiger = (e: PointerEvent) => (finger = e.pointerType === 'touch');
          // Über dem Rand der Seite (über dem ersten, unter dem letzten Block) gilt das Ziehen dem Anfang oder Ende.
          const amRand = (e: DragEvent): Punkt | null =>
            view.editable && view.dragging && e.target instanceof Node && !view.dom.contains(e.target) ? punktAmEditor(view, e) : null;
          const randUeber = (e: DragEvent) => {
            const punkt = amRand(e);
            if (!punkt) return;
            if (ueber(view, punkt, e)) e.preventDefault();
          };
          const randAb = (e: DragEvent) => {
            // Hat ein anderes Ziel das Ablegen schon angenommen (etwa ein zweiter Editor), bleibt der Inhalt hier stehen.
            const punkt = e.defaultPrevented ? null : amRand(e);
            if (!punkt) return;
            e.preventDefault();
            ablegen(view, punkt, kopiert(e));
            view.dragging = null;
          };
          // Nach dem Griff (er setzt das Bild für seinen Block): Kommt mehr mit, zeigt das Bild alles, was mitkommt.
          const bildSetzen = (e: DragEvent) => {
            const quelle = finger ? null : gezogenMitDerMaus(view)?.quelle;
            if (quelle?.node && quelle.to > quelle.from + quelle.node.nodeSize) ziehbildSetzen(view, e, quelle.from, quelle.to);
          };
          // Listener und laufender Zug hängen hieran; destroy bricht nur ab.
          const abbau = new AbortController();
          const { signal } = abbau;
          document.addEventListener('pointerdown', zeiger, { capture: true, signal });
          document.addEventListener('dragstart', bildSetzen, { signal });
          document.addEventListener('dragover', randUeber, { signal });
          document.addEventListener('drop', randAb, { signal });
          beimAbbau(signal, () => {
            zug.aufraeumen();
            linie.weg();
            ziehtZeigen(view, false);
            speicher.zug = null;
          });
          return {
            destroy() {
              abbau.abort();
            },
          };
        },
        props: {
          decorations: (state) => ablageSchluessel.getState(state),
          handleDOMEvents: {
            // Mit dem Finger zieht der Editor selbst; das Ziehen des Geräts an Knoten (Bild, Formel) bliebe sonst daneben stehen.
            dragstart: (view, e) => {
              const knoten = e.target instanceof Element && e.target.closest('[draggable="true"]');
              if (!finger || !knoten) {
                ziehtZeigen(view, true);
                return false;
              }
              e.preventDefault();
              return true;
            },
            dragover: (view, e) => {
              ueber(view, { x: e.clientX, y: e.clientY }, e);
              return false;
            },
            dragleave: (view, e) => {
              if (!(e.relatedTarget instanceof Node) || !view.dom.contains(e.relatedTarget)) {
                linie.weg();
                ziehtZeigen(view, false);
              }
              return false;
            },
            // Vor allen Ablage-Regeln der Erweiterungen: Dateien von außen legen die Medien an `dateiZiel` ab, frisch am
            // Punkt bestimmt (auch ohne vorheriges Ziehen über den Editor, etwa beim Ablegen aufs Fenster der App).
            // Die Klasse fällt erst nach dem Ablegen: Die Stelle wird beim Ablegen noch einmal am Punkt bestimmt.
            drop: (view, e) => {
              speicher.dateiZiel = dateiZiel(view, { x: e.clientX, y: e.clientY }, e);
              setTimeout(() => ziehtZeigen(view, false));
              return false;
            },
            dragend: (view) => {
              linie.weg();
              ziehtZeigen(view, false);
              return false;
            },
          },
          // Dateien von außen legt die Medien-Erweiterung ab (an `dateiZiel`).
          handleDrop: (view, event, _slice, verschoben) => ablegen(view, { x: event.clientX, y: event.clientY }, !verschoben),
        },
      }),
    ];
  },
});
