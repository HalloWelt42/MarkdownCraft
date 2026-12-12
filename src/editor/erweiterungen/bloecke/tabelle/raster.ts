/**
 * Größe beim Anlegen einer Tabelle: ein kleines Raster an der Schreibmarke. Überfahren oder Pfeiltasten
 * wählen die Größe, Klick, Tippen oder Enter legt die Tabelle an, Escape bricht ab. Die Kopfzeile ist vorgewählt
 * und lässt sich darunter abschalten. Wie groß das Raster ist und was vorgewählt ist, steht in `vorgaben.ts`;
 * auf schmalen Bildschirmen hat es so viele Spalten, wie hineinpassen.
 */
import type { Editor } from '@tiptap/core';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import { element } from '../gemeinsam/dom';
import { schwebendZeigen, type Schwebend } from '../gemeinsam/schwebend';
import { TABELLEN_VORGABEN } from './vorgaben';
import { editorSignal } from '../../../abbau';

const T = TEXTE_BLOECKE.tabelle;

export interface RasterWahl {
  zeilen: number;
  spalten: number;
  kopfzeile: boolean;
}

export interface RasterGrenzen {
  zeilen: number;
  spalten: number;
}

/** Neue Wahl nach einer Pfeiltaste, begrenzt auf das Raster; andere Tasten ändern nichts (null). */
export function rasterSchritt(wahl: RasterWahl, taste: string, grenzen: RasterGrenzen): RasterWahl | null {
  const schritte: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
  const schritt = schritte[taste];
  if (!schritt) return null;
  const begrenzen = (wert: number, grenze: number) => Math.min(Math.max(wert, 1), grenze);
  return { ...wahl, zeilen: begrenzen(wahl.zeilen + schritt[0], grenzen.zeilen), spalten: begrenzen(wahl.spalten + schritt[1], grenzen.spalten) };
}

/** Vorwahl aus den Vorgaben, auf das Raster begrenzt. */
export function startWahl(grenzen: RasterGrenzen): RasterWahl {
  const v = TABELLEN_VORGABEN.raster;
  return { zeilen: Math.min(v.startZeilen, grenzen.zeilen), spalten: Math.min(v.startSpalten, grenzen.spalten), kopfzeile: v.kopfzeile };
}

/** Legt die Tabelle an der Schreibmarke an; die Schreibmarke steht danach in der ersten Zelle. */
export function tabelleEinfuegen(editor: Editor, wahl: RasterWahl): boolean {
  return editor.chain().focus().insertTable({ rows: wahl.zeilen, cols: wahl.spalten, withHeaderRow: wahl.kopfzeile }).run();
}

function schreibmarkenRahmen(editor: Editor): DOMRect {
  try {
    const k = editor.view.coordsAtPos(editor.state.selection.from);
    return { left: k.left, right: k.left + 1, top: k.top, bottom: k.bottom, x: k.left, y: k.top, width: 1, height: k.bottom - k.top, toJSON: () => k } as DOMRect;
  } catch {
    return editor.view.dom.getBoundingClientRect();
  }
}

/** Öffnet das Raster an der Schreibmarke; es schließt mit dem Abbau des Editors, es misst an dessen Ansicht. */
export function rasterOeffnen(editor: Editor): Schwebend {
  const v = TABELLEN_VORGABEN.raster;
  const huelle = element('div', 'kt-tabellen-raster', { role: 'dialog', 'aria-label': T.raster });
  const anzeige = element('div', 'kt-tabellen-raster-groesse', { 'aria-live': 'polite' });
  const feld = element('div', 'kt-tabellen-raster-feld', { role: 'group', 'aria-label': T.raster });
  const kopf = element('button', 'kt-knopf flach kt-tabellen-raster-kopf', { type: 'button', 'aria-pressed': 'true' });
  huelle.append(anzeige, feld, kopf);

  let grenzen: RasterGrenzen = { zeilen: v.zeilen, spalten: v.spalten };
  let wahl = startWahl(grenzen);
  let zellen: HTMLButtonElement[] = [];
  let gewaehlt = false;

  const zeigen = (fokus: boolean) => {
    for (const knopf of zellen) {
      const z = Number(knopf.dataset.zeile);
      const s = Number(knopf.dataset.spalte);
      const ende = z === wahl.zeilen && s === wahl.spalten;
      knopf.classList.toggle('gewaehlt', z <= wahl.zeilen && s <= wahl.spalten);
      knopf.classList.toggle('ende', ende);
      knopf.tabIndex = ende ? 0 : -1;
      if (fokus && knopf.tabIndex === 0) knopf.focus();
    }
    anzeige.textContent = T.groesse(wahl.zeilen, wahl.spalten);
    kopf.classList.toggle('aktiv', wahl.kopfzeile);
    kopf.setAttribute('aria-pressed', String(wahl.kopfzeile));
  };

  const waehlen = () => {
    gewaehlt = true;
    griff.schliessen();
    tabelleEinfuegen(editor, wahl);
  };

  const feldBauen = () => {
    feld.replaceChildren();
    feld.style.setProperty('--kt-raster-spalten', String(grenzen.spalten));
    zellen = [];
    for (let z = 1; z <= grenzen.zeilen; z++) {
      for (let s = 1; s <= grenzen.spalten; s++) {
        const knopf = element('button', 'kt-tabellen-raster-zelle', { type: 'button', 'aria-label': T.groesseLang(z, s) });
        knopf.dataset.zeile = String(z);
        knopf.dataset.spalte = String(s);
        knopf.addEventListener('mousedown', (e) => e.preventDefault());
        knopf.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'mouse') return;
          wahl = { ...wahl, zeilen: z, spalten: s };
          zeigen(true);
        });
        knopf.addEventListener('click', () => {
          wahl = { ...wahl, zeilen: z, spalten: s };
          waehlen();
        });
        zellen.push(knopf);
      }
    }
    feld.append(...zellen);
  };

  feld.addEventListener('keydown', (e) => {
    const neu = rasterSchritt(wahl, e.key, grenzen);
    if (!neu) return;
    e.preventDefault();
    wahl = neu;
    zeigen(true);
  });
  const kopfText = element('span');
  kopfText.textContent = T.rasterKopfzeile;
  kopf.append(element('i', 'fa-solid fa-heading', { 'aria-hidden': 'true' }), kopfText, element('i', 'fa-solid fa-check', { 'aria-hidden': 'true' }));
  kopf.addEventListener('mousedown', (e) => e.preventDefault());
  kopf.addEventListener('click', () => {
    wahl = { ...wahl, kopfzeile: !wahl.kopfzeile };
    zeigen(false);
  });

  feldBauen();
  spaltenEinpassen();
  const griff = schwebendZeigen(() => schreibmarkenRahmen(editor), huelle, {
    lage: 'unten',
    signal: editorSignal(editor),
    beimSchliessen: (grund) => {
      if (!gewaehlt && grund === 'escape') editor.commands.focus();
    },
  });
  zeigen(true);
  return griff;

  /** So viele Spalten, wie in das Fenster passen (Telefon, große Schrift); gemessen, bevor das Raster erscheint. */
  function spaltenEinpassen(): void {
    huelle.classList.add('kt-schwebend', 'kt-block-schwebend');
    huelle.style.cssText = 'position: fixed; left: 0; top: 0; visibility: hidden;';
    document.body.append(huelle);
    // Alles messen, solange das Raster im Dokument hängt: Danach sind Breiten und Abstände 0.
    const zelle = zellen[0];
    const luecke = Number.parseFloat(getComputedStyle(feld).columnGap) || 0;
    const schritt = zelle ? zelle.getBoundingClientRect().width + luecke : 0;
    const feldBreite = feld.offsetWidth;
    const platz = window.innerWidth - 16 - (huelle.offsetWidth - feldBreite);
    huelle.remove();
    huelle.style.cssText = '';
    if (schritt <= 0 || feldBreite <= platz) return;
    grenzen = { ...grenzen, spalten: Math.max(1, Math.floor((platz + luecke) / schritt)) };
    wahl = { ...wahl, spalten: Math.min(wahl.spalten, grenzen.spalten) };
    feldBauen();
  }
}
