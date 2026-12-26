/**
 * Bedienelemente im Editor: die einzige Stelle, die festlegt, welche Knöpfe, Felder und Flächen in den
 * Ansichten der Knoten Tab erreicht und welche Tasten sie dem Text lassen.
 *
 * - Beim Bearbeiten sind Halt die Bedienelemente des innersten Blocks um die Auswahl, der eigene hat (bei einem
 *   ausgewählten Knoten zuerst dieser selbst), und was eine Quelle als Halt meldet: `klappen.ts` meldet den Pfeil des
 *   innersten Abschnitts bzw. den Knopf des innersten Aufklappers. Alle übrigen bekommen tabindex -1. So führt Tab aus
 *   dem Text zu den Bedienelementen der Stelle, an der man schreibt, in der Reihenfolge der Seite, und Umschalt+Tab
 *   genau rückwärts wieder in den Text.
 * - Beim Lesen ist alles erreichbar, was dort bedienbar ist: Jedes Element bekommt seinen eigenen tabindex zurück.
 * - Kein Halt ist, was nichts tut: gesperrt (`disabled`, `aria-disabled`) oder schreibgeschützt (`readonly`).
 * - Ein Bedienelement gehört zum innersten Knoten, dessen Ansicht es enthält. Steht es außerhalb (die Karte einer
 *   Linkvorschau hinter ihrem Absatz), nennt `blockZuordnen` den Block.
 * - Inhalt des Texts (Links) fasst die Regel nicht an; dort hält Tab beim Bearbeiten ohnehin nicht.
 * - Tasten: Die Tasten eines Bedienelements mit dem Fokus gehen nicht an den Text, nur Rückgängig und Wiederholen
 *   (`verlaufTaste`); sonst teilte Enter am Kästchen einer Aufgabe die Aufgabe. Ist ein Block als Knoten ausgewählt,
 *   führen Tab und Umschalt+Tab zu seinen Tasten bzw. zurück, auch in einer Liste, wo Tab sonst einrückt.
 * - Abgleich: nach jeder Änderung der Ansicht, aber nur, wenn sich die Knoten um die Auswahl oder der Modus geändert
 *   haben. Neue Bedienelemente meldet ein MutationObserver, auch wenn eine Ansicht sie später nachreicht (Leiste nach
 *   dem Zeichnen, PDF, Einbettung); sie sind kein Halt, bevor irgendeine Taste sie erreichen kann.
 * - Verschwindet ein Bedienelement mit dem Fokus (Rückgängig, Löschen über seine eigene Taste), holt der Editor den
 *   Fokus zurück, statt ihn auf die Seite fallen zu lassen. Wird es gesperrt (Wechsel zum Lesen an "Typ wählen"), geht
 *   der Fokus an den Halt davor.
 */
import { Extension } from '@tiptap/core';
import { keydownHandler } from '@tiptap/pm/keymap';
import { NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { ohneBeobachter } from '../../beobachter';

/** Was Tab erreichen kann; Links fehlen, sie sind Inhalt des Texts. */
const BEDIENELEMENT = 'button, input:not([type="hidden"]), select, textarea, iframe, [tabindex]';

/**
 * Eine Quelle regelt eine Gruppe von Bedienelementen selbst: `alle` sind ihre Elemente, `halt` (falls eines) ist beim
 * Bearbeiten erreichbar. Die übrigen der Gruppe sind dann kein Halt, auch nicht als Bedienelemente ihres Blocks.
 */
export interface HaltQuelle {
  (view: EditorView): { alle: Iterable<HTMLElement>; halt: HTMLElement | null };
}

const quellen = new WeakMap<EditorView, Set<HaltQuelle>>();
const abgleicher = new WeakMap<EditorView, TabHalte>();
/**
 * Elemente mit tabindex -1 von hier, mit ihrem eigenen Wert davor (null: ohne Attribut). Für alle Ansichten gemeinsam:
 * Die Ansicht eines Plugins kann neu entstehen (etwa wenn Tiptap die Plugins neu ordnet), die Elemente bleiben.
 */
const verwaltet = new WeakMap<HTMLElement, string | null>();
/** Block eines Elements, das außerhalb der Ansicht seines Knotens steht: Stelle des Knotens oder null. */
const zuordnungen = new WeakMap<Element, () => number | null>();

/**
 * Meldet eine Quelle an; die Rückgabe meldet sie wieder ab. Das Abmelden gleicht nicht ab: Es kommt aus dem Abbau einer
 * Plugin-Ansicht, und beim Abbau des Editors stünde der Beobachter von ProseMirror danach wieder (der nächste Abgleich
 * holt es nach).
 */
export function haltQuelleAnmelden(view: EditorView, quelle: HaltQuelle): () => void {
  let liste = quellen.get(view);
  if (!liste) quellen.set(view, (liste = new Set()));
  liste.add(quelle);
  abgleicher.get(view)?.neuBestimmen();
  return () => liste.delete(quelle);
}

/** Ordnet `element` (und alles darin) dem Knoten an `stelle()` zu, etwa eine Karte dem Absatz vor ihr. */
export function blockZuordnen(element: Element, stelle: () => number | null): void {
  zuordnungen.set(element, stelle);
}

/**
 * Erkennt Rückgängig und Wiederholen nach der Regel, nach der der Editor seine Tasten liest (`keydownHandler`: Mod je
 * Gerät, Strg+Alt als AltGr ausgenommen, bei anderer Belegung die Taste nach ihrer Lage), mit den Tasten des Verlaufs
 * der Grundausstattung (UndoRedo).
 */
const VERLAUF_TASTEN = ['Mod-z', 'Shift-Mod-z', 'Mod-y', 'Mod-я', 'Shift-Mod-я'];
const verlaufErkennen = keydownHandler(Object.fromEntries(VERLAUF_TASTEN.map((taste) => [taste, () => true])));
/** Die Befehle oben tun nichts, sie brauchen keine Ansicht. */
const OHNE_ANSICHT = {} as EditorView;

/** Rückgängig und Wiederholen gehören auch mit dem Fokus auf einem Bedienelement dem Editor, jede andere Taste nicht. */
export function verlaufTaste(e: Event): boolean {
  return e.type === 'keydown' && verlaufErkennen(OHNE_ANSICHT, e as KeyboardEvent);
}

/** Bedienelement in der Ansicht, nicht der Text selbst und nicht Inhalt des Texts. */
function istBedienelement(el: Element): el is HTMLElement {
  return (
    el instanceof HTMLElement && el.matches(BEDIENELEMENT) && el.isContentEditable !== true &&
    // Was von sich aus nicht erreichbar ist (tabindex -1 aus der Ansicht selbst), bleibt, wie es ist.
    (el.tabIndex >= 0 || verwaltet.has(el))
  );
}

/** Bedienelemente in `wurzel`, sie selbst eingeschlossen. */
function bedienelementeIn(wurzel: Node): HTMLElement[] {
  if (!(wurzel instanceof Element)) return [];
  const gefunden = istBedienelement(wurzel) ? [wurzel] : [];
  for (const el of wurzel.querySelectorAll(BEDIENELEMENT)) if (istBedienelement(el)) gefunden.push(el);
  return gefunden;
}

/** Tut das Element etwas? Gesperrtes und Schreibgeschütztes ist kein Halt. */
function wirkt(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled === true) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  return (el as HTMLInputElement).readOnly !== true;
}

/** Hat das Element (oder ein Vorfahr bis zur Ansicht) einen zugeordneten Block? */
function hatZuordnung(view: EditorView, el: HTMLElement): boolean {
  for (let k: Element | null = el; k && k !== view.dom; k = k.parentElement) if (zuordnungen.has(k)) return true;
  return false;
}

/** Stellen der Knoten um die Auswahl, innen zuerst: ein ausgewählter Knoten, dann die Eltern bis unter das Dokument. */
function auswahlKette(state: EditorState): number[] {
  const { selection } = state;
  const kette: number[] = selection instanceof NodeSelection ? [selection.from] : [];
  const $stelle = selection instanceof NodeSelection ? selection.$from : selection.$head;
  for (let tiefe = $stelle.depth; tiefe > 0; tiefe--) kette.push($stelle.before(tiefe));
  return kette;
}

/**
 * Stand, an dem die Halte hängen: der Modus und beim Bearbeiten die Knoten um die Auswahl (Stelle und Art). Tippen und
 * Bewegen im selben Textblock ändern ihn nicht.
 */
function standLesen(view: EditorView): string {
  if (!view.editable) return 'lesen';
  const { selection } = view.state;
  const $stelle = selection instanceof NodeSelection ? selection.$from : selection.$head;
  let stand = selection instanceof NodeSelection ? `bearbeiten|knoten ${selection.from}` : 'bearbeiten';
  for (let tiefe = $stelle.depth; tiefe > 0; tiefe--) stand += `|${$stelle.before(tiefe)} ${$stelle.node(tiefe).type.name}`;
  return stand;
}

const modusVon = (stand: string | null) => stand?.split('|', 1)[0] ?? null;

/**
 * Bedienelemente des innersten Blocks mit eigenen Bedienelementen um die Auswahl. Ein Element gehört zum innersten
 * Knoten, dessen Ansicht es enthält: Gesucht wird nur in den Ansichten der Knoten der Kette, ein Element in einem Kind
 * außerhalb der Kette (etwa in einem Bild im Absatz) gehört keinem von ihnen.
 *
 * Die Ansichten der Kinder werden erst gesucht, wenn ein Element danach fragt, und nur für Kinder, die Elemente tragen
 * können: Text kann es nicht. ProseMirror sucht jede Ansicht vom Anfang des Elternteils an; für jedes Kind eines langen
 * Absatzes kostete das quadratisch.
 */
function tastenDesBlocks(view: EditorView, ausgenommen: ReadonlySet<HTMLElement>, zugeordnete: Iterable<HTMLElement>): HTMLElement[] {
  const kette = auswahlKette(view.state);
  const stelleVon = new Map<Node, number>();
  for (const pos of kette) {
    const dom = view.nodeDOM(pos);
    if (dom && !stelleVon.has(dom)) stelleVon.set(dom, pos);
  }
  let kinderErfasst = false;
  const kinderErfassen = () => {
    kinderErfasst = true;
    for (const pos of kette) {
      view.state.doc.nodeAt(pos)?.forEach((kind, versatz) => {
        if (kind.isText) return;
        const kindDom = view.nodeDOM(pos + 1 + versatz);
        if (kindDom && !stelleVon.has(kindDom)) stelleVon.set(kindDom, -1);
      });
    }
  };
  const besitzer = (el: HTMLElement): number | null => {
    if (!kinderErfasst) kinderErfassen();
    for (let k: Node | null = el; k && k !== view.dom; k = k.parentNode) {
      const zugeordnet = k instanceof Element ? zuordnungen.get(k) : undefined;
      if (zugeordnet) return zugeordnet();
      const pos = stelleVon.get(k);
      if (pos !== undefined) return pos;
    }
    return null;
  };
  for (const pos of kette) {
    const dom = view.nodeDOM(pos);
    const kandidaten = [...(dom ? bedienelementeIn(dom) : []), ...zugeordnete];
    const eigene = kandidaten.filter((el) => !ausgenommen.has(el) && el.isConnected && besitzer(el) === pos);
    if (eigene.length) return eigene;
  }
  return [];
}

/** Gleicht die Halte einer Ansicht ab, hält die Tasten der Bedienelemente vom Text fern und den Fokus im Editor. */
class TabHalte {
  /** Bedienelement mit dem Fokus. */
  private fokus: HTMLElement | null = null;
  /** Alle Bedienelemente der Ansicht, nachgeführt über den Beobachter. */
  private readonly elemente = new Set<HTMLElement>();
  /** Die davon mit zugeordnetem Block. */
  private readonly zugeordnete = new Set<HTMLElement>();
  /** Halte beim Bearbeiten nach dem letzten Abgleich. */
  private halte = new Set<HTMLElement>();
  /** Stand des letzten Abgleichs; null: neu bestimmen. */
  private stand: string | null = null;
  private readonly beobachter = new MutationObserver((eintraege) => this.abgleichen(eintraege));

  constructor(private readonly view: EditorView) {
    view.dom.addEventListener('focusin', this.merken);
    view.dom.addEventListener('focusout', this.verlassen);
    this.beobachter.observe(view.dom, { childList: true, subtree: true });
    abgleicher.set(view, this);
    this.aufnehmen(view.dom);
    this.abgleichen();
  }

  /** Bestimmt die Halte beim nächsten Abgleich neu, etwa weil eine Quelle dazukam. */
  neuBestimmen(): void {
    this.stand = null;
    this.abgleichen();
  }

  /** Nach jeder Änderung der Ansicht. */
  aktualisieren(): void {
    this.abgleichen();
    this.fokusPruefen();
  }

  abbauen(): void {
    this.beobachter.disconnect();
    this.view.dom.removeEventListener('focusin', this.merken);
    this.view.dom.removeEventListener('focusout', this.verlassen);
    if (abgleicher.get(this.view) === this) abgleicher.delete(this.view);
  }

  /**
   * Tasten bei ProseMirror: true heißt, ProseMirror lässt die Taste aus, der Browser behält ihre Vorgabe (Tab geht zum
   * nächsten Halt).
   */
  tasteVorbei(e: KeyboardEvent): boolean {
    const ziel = e.target;
    if (ziel !== this.view.dom) return ziel instanceof Element && istBedienelement(ziel) && !verlaufTaste(e);
    const tab = e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey;
    return tab && this.view.state.selection instanceof NodeSelection;
  }

  private abgleichen(eintraege: MutationRecord[] = this.beobachter.takeRecords()): void {
    const neue = this.eintraegeLesen(eintraege);
    const stand = standLesen(this.view);
    if (!neue.length && stand === this.stand) return;
    const halte = this.view.editable ? this.halteBeimBearbeiten() : null;
    // Neuer Modus: alle prüfen; sonst nur, was Halt war oder wird, und was neu dazukam.
    const pruefen = modusVon(stand) !== modusVon(this.stand) ? this.elemente : new Set([...this.halte, ...(halte ?? []), ...neue]);
    const aenderungen = [...pruefen].filter((el) => el.isConnected && (wirkt(el) && (!halte || halte.has(el))) === verwaltet.has(el));
    // ProseMirror liest geänderte Attribute in einer Ansicht sonst als Eingabe und zeichnete Knoten neu.
    if (aenderungen.length) ohneBeobachter(this.view, () => aenderungen.forEach((el) => this.umschalten(el)));
    this.halte = halte ?? new Set();
    this.stand = stand;
  }

  /** Führt die Bedienelemente nach den Änderungen im DOM nach; gibt die neuen zurück. */
  private eintraegeLesen(eintraege: readonly MutationRecord[]): HTMLElement[] {
    const neue: HTMLElement[] = [];
    for (const eintrag of eintraege) {
      for (const knoten of eintrag.removedNodes) for (const el of bedienelementeIn(knoten)) this.vergessen(el);
      for (const knoten of eintrag.addedNodes) neue.push(...this.aufnehmen(knoten));
    }
    return neue.filter((el) => el.isConnected && this.view.dom.contains(el));
  }

  private aufnehmen(wurzel: Node): HTMLElement[] {
    const gefunden = bedienelementeIn(wurzel).filter((el) => el !== this.view.dom);
    for (const el of gefunden) {
      this.elemente.add(el);
      if (hatZuordnung(this.view, el)) this.zugeordnete.add(el);
    }
    return gefunden;
  }

  private vergessen(el: HTMLElement): void {
    if (el.isConnected && this.view.dom.contains(el)) return;
    this.elemente.delete(el);
    this.zugeordnete.delete(el);
    this.halte.delete(el);
  }

  private halteBeimBearbeiten(): Set<HTMLElement> {
    const halte = new Set<HTMLElement>();
    const vonQuellen = new Set<HTMLElement>();
    for (const quelle of quellen.get(this.view) ?? []) {
      const { alle, halt } = quelle(this.view);
      for (const el of alle) vonQuellen.add(el);
      if (halt) halte.add(halt);
    }
    for (const el of tastenDesBlocks(this.view, vonQuellen, this.zugeordnete)) halte.add(el);
    return halte;
  }

  /** Macht ein Element zum Halt, das hier aus war (eigener tabindex zurück), oder nimmt es als Halt heraus. */
  private umschalten(el: HTMLElement): void {
    if (verwaltet.has(el)) {
      const eigener = verwaltet.get(el) ?? null;
      verwaltet.delete(el);
      if (eigener === null) el.removeAttribute('tabindex');
      else el.setAttribute('tabindex', eigener);
      return;
    }
    verwaltet.set(el, el.getAttribute('tabindex'));
    el.tabIndex = -1;
  }

  private readonly merken = (e: FocusEvent): void => {
    if (e.target instanceof HTMLElement && e.target !== this.view.dom && e.target.matches(BEDIENELEMENT)) this.fokus = e.target;
  };

  /**
   * Geht der Fokus vom Bedienelement woandershin, ist es vergessen. Ob er ging oder das Element verschwand, zeigt sich
   * erst nach dem Ereignis: Mancher Browser meldet das Verlassen noch, bevor er das Element aus dem Dokument nimmt.
   */
  private readonly verlassen = (e: FocusEvent): void => {
    const el = this.fokus;
    if (!el || e.target !== el) return;
    queueMicrotask(() => {
      if (this.fokus === el && el.isConnected && wirkt(el) && document.activeElement !== el) this.fokus = null;
    });
  };

  /**
   * Verschwundenes Element mit dem Fokus: zurück in den Editor. Gesperrtes (der Browser lässt den Fokus dann fallen, oder
   * er bleibt wirkungslos dort): an den Halt davor, sonst in den Editor.
   */
  private fokusPruefen(): void {
    const el = this.fokus;
    if (!el) return;
    const aktiv = document.activeElement;
    const verloren = !aktiv || aktiv === document.body;
    if (el.isConnected && wirkt(el)) return;
    this.fokus = null;
    if (!el.isConnected) {
      if (verloren) this.view.focus();
      return;
    }
    if (!verloren && aktiv !== el) return;
    this.haltDavor(el)?.focus();
    if (document.activeElement === el || document.activeElement === document.body) this.view.focus();
  }

  /** Letzter Halt vor `el` in der Reihenfolge der Seite. */
  private haltDavor(el: HTMLElement): HTMLElement | null {
    let davor: HTMLElement | null = null;
    for (const kandidat of this.elemente) {
      const halt = kandidat.isConnected && !verwaltet.has(kandidat) && wirkt(kandidat) && kandidat.checkVisibility?.() !== false;
      const vorher = kandidat.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (!halt || !vorher) continue;
      if (!davor || davor.compareDocumentPosition(kandidat) & Node.DOCUMENT_POSITION_FOLLOWING) davor = kandidat;
    }
    return davor;
  }
}

const tabHaltSchluessel = new PluginKey('ktTabHalt');

export const TabHalt = Extension.create({
  name: 'ktTabHalt',

  addProseMirrorPlugins() {
    const halteJeAnsicht = new WeakMap<EditorView, TabHalte>();
    return [
      new Plugin({
        key: tabHaltSchluessel,
        view(view) {
          const halte = new TabHalte(view);
          halteJeAnsicht.set(view, halte);
          return {
            update: () => halte.aktualisieren(),
            destroy: () => halte.abbauen(),
          };
        },
        props: {
          handleDOMEvents: {
            keydown: (view, e) => halteJeAnsicht.get(view)?.tasteVorbei(e) ?? false,
          },
        },
      }),
    ];
  },
});
