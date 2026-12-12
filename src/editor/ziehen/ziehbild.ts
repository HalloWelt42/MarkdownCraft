/**
 * Bilder beim Ziehen mit der Maus. Jedes Bild, das der Editor dem Browser übergibt, ist nur ein Bild (`uebergeben`):
 * ohne Kennungen (sonst stünde etwa der Anker einer Überschrift doppelt im Dokument), träge (`inert`), damit kein Knopf
 * darin den Fokus nimmt, und für Vorleser verborgen. Der Browser nimmt das Bild beim Beginn des Ziehens auf; gleich
 * danach geht es wieder, ohne auf das Ende des Ziehens zu warten, das bei einem Abbruch, mit Esc oder wenn das Fenster
 * den Fokus verliert, nicht immer ankommt.
 *
 * - Abschnitt: Kommt mehr mit als der gegriffene Block (eine Überschrift mit ihrem Abschnitt), zeigt das
 *   Bild alle Blöcke, wie sie auf der Seite stehen; was zugeklappt ist, fehlt auch im Bild (`ziehbildSetzen`). Die
 *   Kopien liegen außerhalb des Fensters neben dem Editor, damit dieselben Stile gelten.
 * - Griff: Das Bild des mitgelieferten Griffs baut das Paket selbst, als Kopie des Blocks mit Kennungen und
 *   Knöpfen, und nimmt es erst mit drop oder dragend weg. `ziehbilderAbsichern` leitet es durch dieselbe Übergabe.
 */
import type { EditorView } from '@tiptap/pm/view';

/** Höhe, ab der keine weiteren Blöcke ins Bild kommen; der Browser blendet ein großes Bild nach unten ohnehin aus. */
const HOEHE_MAX_PX = 360;

/**
 * Was ein Element im Dokument ausweist (Kennung, Anker einer Überschrift, Kommentar) oder fokussierbar macht. In einem
 * Bild stünde es doppelt, die Kopie bekommt es nicht.
 */
const KENNUNGEN = ['id', 'data-anker', 'data-kommentar', 'tabindex'];
const MIT_KENNUNG = KENNUNGEN.map((name) => `[${name}]`).join(', ');

/** Übergaben, deren Bilder schon durch `uebergeben` gehen. */
const abgesichert = new WeakSet<DataTransfer>();

/**
 * Jedes Bild, das im laufenden `dragstart` an `e` übergeben wird, geht durch `uebergeben`, auch das eines Pakets, das
 * sein Bild selbst baut. Nur für Ziehen, das der Editor beginnt: Ein übergebenes Bild verlässt danach das Dokument.
 */
export function ziehbilderAbsichern(e: DragEvent): void {
  const uebergabe = e.dataTransfer;
  if (!uebergabe || abgesichert.has(uebergabe)) return;
  const setzen = uebergabe.setDragImage.bind(uebergabe);
  uebergabe.setDragImage = (bild, x, y) => uebergeben(setzen, bild, x, y);
  abgesichert.add(uebergabe);
}

/** Übergibt `bild` als Bild beim Ziehen: ohne Kennungen, träge, verborgen, und gleich nach dem Aufnehmen fort. */
function uebergeben(setzen: DataTransfer['setDragImage'], bild: Element, x: number, y: number): void {
  for (const el of [bild, ...bild.querySelectorAll(MIT_KENNUNG)]) for (const name of KENNUNGEN) el.removeAttribute(name);
  bild.setAttribute('aria-hidden', 'true');
  bild.setAttribute('inert', '');
  setzen(bild, x, y);
  setTimeout(() => bild.remove());
}

/** Setzt das Bild für die Blöcke zwischen `von` und `bis` (Geschwister) im laufenden `dragstart`. */
export function ziehbildSetzen(view: EditorView, e: DragEvent, von: number, bis: number): void {
  const behaelter = view.dom.parentElement;
  if (!e.dataTransfer || !behaelter) return;
  const bild = document.createElement('div');
  bild.className = 'kt-inhalt kt-ziehbild';
  const modus = view.dom.getAttribute('data-modus');
  if (modus) bild.setAttribute('data-modus', modus);
  Object.assign(bild.style, { position: 'absolute', top: '-10000px', left: '0', width: `${view.dom.clientWidth}px` });
  const $von = view.state.doc.resolve(von);
  let hoehe = 0;
  let pos = von;
  for (let i = $von.index(); pos < bis && i < $von.parent.childCount && hoehe < HOEHE_MAX_PX; i++) {
    const dom = view.nodeDOM(pos);
    pos += $von.parent.child(i).nodeSize;
    if (!(dom instanceof HTMLElement) || dom.offsetHeight === 0) continue;
    hoehe += dom.offsetHeight;
    bild.append(dom.cloneNode(true));
  }
  behaelter.append(bild);
  ziehbilderAbsichern(e);
  e.dataTransfer.setDragImage(bild, 0, 0);
}
