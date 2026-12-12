/**
 * Gliederung der offenen Seite: Überschriften aus dem Editor oder dem Quelltext, aktiver Abschnitt nach
 * der Rollposition.
 */
import { ueberschriftenAusMarkdown } from '../logik/text';
import { sitzung, type GliederungsEintrag } from '../zustand/sitzung.svelte';

export function gliederungAktualisieren(): void {
  const view = sitzung.quelltext;
  let eintraege: GliederungsEintrag[] = [];
  if (sitzung.ansicht === 'quelltext' && view) {
    eintraege = ueberschriftenAusMarkdown(view.state.doc.toString()).map((u) => ({ ebene: u.ebene, text: u.text, anker: u.anker, stelle: u.zeile }));
  } else if (sitzung.editor) {
    eintraege = sitzung.editor.gliederung().map((g) => ({ ebene: g.ebene, text: g.text, anker: g.anker, stelle: g.pos }));
  }
  sitzung.gliederung = eintraege;
  abschnittBestimmen();
}

let zeitgeber: ReturnType<typeof setTimeout> | undefined;

export function gliederungPlanen(): void {
  clearTimeout(zeitgeber);
  zeitgeber = setTimeout(gliederungAktualisieren, 250);
}

/** Abstand unter der Oberkante des Rollbereichs, ab dem ein Abschnitt als gelesen gilt (in rem). */
const LESEKANTE_REM = 4;

function lesekante(rollbereich: HTMLElement): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return rollbereich.getBoundingClientRect().top + LESEKANTE_REM * rem;
}

function abschnittImQuelltext(kante: number): string | undefined {
  const view = sitzung.quelltext;
  if (!view) return undefined;
  const r = view.contentDOM.getBoundingClientRect();
  const pos = view.posAtCoords({ x: r.left + 4, y: Math.max(r.top, kante) }, false);
  const zeile = view.state.doc.lineAt(pos).number;
  let aktiv: string | undefined;
  for (const e of sitzung.gliederung) if (e.stelle <= zeile) aktiv = e.anker;
  return aktiv;
}

function abschnittImEditor(kante: number): string | undefined {
  const ed = sitzung.editor;
  if (!ed) return undefined;
  let aktiv: string | undefined;
  for (const e of sitzung.gliederung) {
    let el: Node | null = null;
    try {
      el = ed.tiptap.view.nodeDOM(e.stelle);
    } catch {
      el = null;
    }
    // Eingeklappt oder im zugeklappten Aufklapper: ohne Lage, zählt nicht als gelesen.
    if (!(el instanceof HTMLElement) || el.getClientRects().length === 0) continue;
    if (el.getBoundingClientRect().top <= kante) aktiv = e.anker;
    else break;
  }
  return aktiv;
}

export function abschnittBestimmen(): void {
  const roll = sitzung.rollbereich;
  if (!roll || sitzung.gliederung.length === 0) {
    sitzung.aktiverAnker = undefined;
    return;
  }
  const kante = lesekante(roll);
  const aktiv = sitzung.ansicht === 'quelltext' ? abschnittImQuelltext(kante) : abschnittImEditor(kante);
  sitzung.aktiverAnker = aktiv ?? sitzung.gliederung[0].anker;
}
