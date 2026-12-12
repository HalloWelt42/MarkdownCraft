/**
 * Zellmenü per langem Drücken: Mit dem Finger gibt es keinen Zellknopf, langes Drücken auf eine Zelle öffnet
 * ihr Menü, ein kurzes Tippen setzt nur die Schreibmarke. Mit der Maus bleibt alles wie bisher.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { editorMit, zelleAnsteuern } from './bloecke-hilfe';
import { langdruckAnbinden } from '../src/editor/langdruck';
import { TABELLEN_VORGABEN } from '../src/editor/erweiterungen/bloecke/tabelle/vorgaben';
import { TEXTE_BLOECKE } from '../src/texte/editor-bloecke';

const T = TEXTE_BLOECKE.tabelle;
const { dauerMs, toleranzPx } = TABELLEN_VORGABEN.langdruck;

/** Zeigerereignis ohne PointerEvent (jsdom kennt es nicht vollständig). */
function zeiger(art: string, werte: Record<string, unknown> = {}): Event {
  const { clientX = 50, clientY = 50, ...rest } = werte;
  const e = new MouseEvent(art, { bubbles: true, cancelable: true, button: 0, clientX: clientX as number, clientY: clientY as number });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'touch', ...rest })) Object.defineProperty(e, k, { value: v });
  return e;
}

function finger(an: boolean): void {
  // Wie themen/basis.css unter (pointer: coarse): Daran erkennen die Griffe den Finger.
  if (an) document.documentElement.style.setProperty('--kt-tippziel', '44px');
  else document.documentElement.style.removeProperty('--kt-tippziel');
}

describe('langdruckAnbinden mit Ziel unter dem Finger', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function aufbau() {
    const flaeche = document.createElement('div');
    flaeche.innerHTML = '<table><tr><td id="z">a</td></tr></table><p id="p">b</p>';
    document.body.append(flaeche);
    const gehalten: HTMLElement[] = [];
    const druecken: boolean[] = [];
    const ab = langdruckAnbinden(flaeche, (ziel) => gehalten.push(ziel), {
      mass: TABELLEN_VORGABEN.langdruck,
      ziel: (e) => (e.target as Element).closest('td'),
      druecken: (an) => druecken.push(an),
      rollenSperren: false,
    });
    return { zelle: document.getElementById('z')!, absatz: document.getElementById('p')!, gehalten, druecken, ab };
  }

  it('Halten auf dem Ziel meldet das Ziel, Beginn und Ende des Drückens', () => {
    const { zelle, gehalten, druecken } = aufbau();
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs - 1);
    expect(gehalten).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(gehalten).toEqual([zelle]);
    expect(druecken).toEqual([true]);
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(druecken).toEqual([true, false]);
  });

  it('kurzes Tippen, Rollen, Maus und Stellen ohne Ziel lösen nichts aus', () => {
    const { zelle, absatz, gehalten, druecken } = aufbau();
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointerup'));
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointermove', { clientY: 50 + toleranzPx + 1 }));
    zelle.dispatchEvent(zeiger('pointerdown', { pointerType: 'mouse' }));
    absatz.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs * 2);
    expect(gehalten).toEqual([]);
    // Jedes Drücken auf dem Ziel endet wieder; die Maus und der Absatz beginnen gar keins.
    expect(druecken).toEqual([true, false, true, false]);
  });

  it('kleine Bewegung innerhalb der Toleranz bleibt ein Langdruck', () => {
    const { zelle, gehalten } = aufbau();
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointermove', { clientX: 50 + toleranzPx - 1 }));
    vi.advanceTimersByTime(dauerMs);
    expect(gehalten).toEqual([zelle]);
  });

  it('kein Menü des Geräts während des Drückens, danach wieder wie immer', () => {
    const { zelle } = aufbau();
    zelle.dispatchEvent(zeiger('pointerdown'));
    const waehrend = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    zelle.dispatchEvent(waehrend);
    expect(waehrend.defaultPrevented).toBe(true);
    zelle.dispatchEvent(zeiger('pointerup'));
    const danach = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    zelle.dispatchEvent(danach);
    expect(danach.defaultPrevented).toBe(false);
  });

  it('der Klick nach dem Halten wird verschluckt', () => {
    const { zelle } = aufbau();
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs);
    zelle.dispatchEvent(zeiger('pointerup'));
    const klick = new MouseEvent('click', { bubbles: true, cancelable: true });
    zelle.dispatchEvent(klick);
    expect(klick.defaultPrevented).toBe(true);
  });

  it('nach dem Halten schickt das Gerät keine Mausereignisse hinterher, nach kurzem Tippen schon', () => {
    const { zelle } = aufbau();
    const fingerHoch = () => {
      const e = new Event('touchend', { bubbles: true, cancelable: true });
      zelle.dispatchEvent(e);
      return e.defaultPrevented;
    };
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs);
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(fingerHoch()).toBe(true);
    vi.advanceTimersByTime(1000);
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(fingerHoch()).toBe(false);
  });

  it('kurzes Tippen auf das Ziel wird gemeldet, Halten, Rollen und Maus nicht', () => {
    const flaeche = document.createElement('div');
    flaeche.innerHTML = '<table><tr><td id="z">a</td></tr></table>';
    document.body.append(flaeche);
    const zelle = document.getElementById('z')!;
    const getippt: HTMLElement[] = [];
    langdruckAnbinden(flaeche, () => {}, { ziel: (e) => (e.target as Element).closest('td'), getippt: (ziel) => getippt.push(ziel) });
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(getippt).toEqual([zelle]);
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs);
    zelle.dispatchEvent(zeiger('pointerup'));
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointermove', { clientY: 50 + toleranzPx + 1 }));
    zelle.dispatchEvent(zeiger('pointerup'));
    zelle.dispatchEvent(zeiger('pointerdown', { pointerType: 'mouse' }));
    zelle.dispatchEvent(zeiger('pointerup', { pointerType: 'mouse' }));
    expect(getippt).toEqual([zelle]);
  });
});

describe('Zellmenü am Finger in der Tabelle', () => {
  let editor: Editor;

  beforeEach(() => {
    vi.useFakeTimers();
    HTMLElement.prototype.setPointerCapture ??= vi.fn();
    HTMLElement.prototype.hasPointerCapture ??= vi.fn(() => false);
    HTMLElement.prototype.releasePointerCapture ??= vi.fn();
    editor = editorMit('Davor\n\n| a | b |\n| - | - |\n| 1 | 2 |');
    document.body.append(editor.view.dom);
  });

  afterEach(() => {
    editor.destroy();
    finger(false);
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  const zellknopf = () => document.querySelector<HTMLElement>('.kt-tabelle-griff.zelle')!;
  const spaltengriff = () => document.querySelector<HTMLElement>('.kt-tabelle-griff.spalte')!;
  const menue = () => document.querySelector<HTMLElement>('.kt-menue');
  const toenung = () => document.querySelector<HTMLElement>('.kt-tabelle-zell-toenung')!;
  const zellen = () => [...editor.view.dom.querySelectorAll<HTMLElement>('td, th')];
  const zellText = () => editor.state.selection.$from.parent.textContent;

  function schreibmarkeInZelle(zeile: number, spalte: number): void {
    editor.view.focus();
    zelleAnsteuern(editor, zeile, spalte);
  }

  it('mit der Maus steht der Zellknopf an der Zelle der Schreibmarke wie bisher', () => {
    finger(false);
    schreibmarkeInZelle(1, 0);
    expect(editor.view.hasFocus()).toBe(true);
    expect(zellknopf().hidden).toBe(false);
  });

  it('mit dem Finger gibt es keinen Zellknopf, die Griffe aber an der Zelle der Schreibmarke', () => {
    finger(true);
    schreibmarkeInZelle(1, 0);
    expect(zellknopf().hidden).toBe(true);
    expect(spaltengriff().hidden).toBe(false);
  });

  it('der Finger zieht die Griffe nicht mit, die Maus schon', () => {
    finger(true);
    const zelle = zellen()[3];
    zelle.dispatchEvent(zeiger('pointermove', { movementX: 1 }));
    expect(spaltengriff().hidden).toBe(true);
    zelle.dispatchEvent(zeiger('pointermove', { pointerType: 'mouse', movementX: 1 }));
    expect(spaltengriff().hidden).toBe(false);
  });

  it('langes Drücken auf eine Zelle tönt sie kurz, setzt die Schreibmarke hinein und öffnet das Zellmenü', () => {
    finger(true);
    schreibmarkeInZelle(0, 0);
    const zelle = zellen()[3];
    zelle.dispatchEvent(zeiger('pointerdown'));
    expect(document.body.classList.contains('kt-tabelle-langdruck')).toBe(true);
    vi.advanceTimersByTime(dauerMs);
    expect(menue()?.getAttribute('aria-label')).toBe(T.zellenGriff);
    expect(menue()?.textContent).toContain(T.verbinden);
    expect(zellText()).toBe('2');
    expect(toenung().hidden).toBe(false);
    vi.advanceTimersByTime(TABELLEN_VORGABEN.toenungMs);
    expect(toenung().hidden).toBe(true);
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(document.body.classList.contains('kt-tabelle-langdruck')).toBe(false);
    expect(menue()).not.toBeNull();
  });

  it('kurzes Tippen öffnet kein Menü', () => {
    finger(true);
    const zelle = zellen()[2];
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs - 100);
    zelle.dispatchEvent(zeiger('pointerup'));
    vi.advanceTimersByTime(dauerMs);
    expect(menue()).toBeNull();
    expect(toenung().hidden).toBe(true);
  });

  it('der Zellknopf folgt der Eingabe: Maus und Stift am Tablet haben ihn, der Finger am Rechner nicht', () => {
    finger(true);
    schreibmarkeInZelle(1, 0);
    expect(zellknopf().hidden).toBe(true);
    const zelle = zellen()[2];
    zelle.dispatchEvent(zeiger('pointerdown', { pointerType: 'mouse' }));
    zelle.dispatchEvent(zeiger('pointerup', { pointerType: 'mouse' }));
    schreibmarkeInZelle(1, 1);
    expect(zellknopf().hidden).toBe(false);
    finger(false);
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointerup'));
    schreibmarkeInZelle(1, 0);
    expect(zellknopf().hidden).toBe(true);
  });

  it('kurzes Tippen in eine Zellauswahl setzt die Schreibmarke an die Stelle, langes Drücken lässt die Auswahl stehen', () => {
    finger(true);
    schreibmarkeInZelle(1, 0);
    const $p = editor.state.selection.$from;
    const erste = $p.before($p.depth - 1);
    const zweite = erste + editor.state.doc.nodeAt(erste)!.nodeSize;
    const auswaehlen = () => editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, erste, zweite)));
    // jsdom kennt keine Auslegung: Die Stelle unter dem Finger ist der Anfang der zweiten Zelle.
    vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: zweite + 2, inside: -1 });
    auswaehlen();
    const zelle = zellen()[3];
    zelle.dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs);
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(editor.state.selection).toBeInstanceOf(CellSelection);
    expect(menue()?.textContent).toContain(T.verbinden);
    vi.advanceTimersByTime(1000);
    zelle.dispatchEvent(zeiger('pointerdown'));
    zelle.dispatchEvent(zeiger('pointerup'));
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(zweite + 2);
  });

  it('im Lesemodus öffnet langes Drücken nichts', () => {
    finger(true);
    editor.setEditable(false);
    zellen()[2].dispatchEvent(zeiger('pointerdown'));
    vi.advanceTimersByTime(dauerMs);
    expect(menue()).toBeNull();
    expect(document.body.classList.contains('kt-tabelle-langdruck')).toBe(false);
  });
});
