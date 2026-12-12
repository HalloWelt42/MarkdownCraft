/**
 * Aufbereiter des Abzugs: machen aus dem fertig gerenderten Inhalt ein Druckdokument. Jeder Schritt ist eine
 * eigene Funktion auf einem Teilbaum, ohne Editor und ohne Oberfläche, und für sich prüfbar.
 * - Bedienung entfernen (Knöpfe, Griffe, Leisten); Verzeichniseinträge werden vorher zu Sprüngen bzw. Text.
 * - Verweise: Anker bleiben Sprünge im Dokument, externe Adressen Links, Wiki-Links und Begriffe auf andere
 *   Seiten werden lesbarer Text (nie eine Adresse des Editors mit Host und Port).
 * - Fußnoten aus dem Rohblock `[^id]: Text` als Endnoten mit Marke und Rücksprung.
 * - Tabellen: Kopfzeile wiederholt sich auf jeder Seite.
 * - Pixelmaße (Spaltenbreiten der Tabellen, Bildgrößen) werden Geviert, damit sie mit der Druckschrift gehen.
 * - Einpassen: was trotz Umbruch breiter als der Satzspiegel ist (Formeln, Tabellen), wird verkleinert.
 */
import { fussnotenLesen, nurMarken } from '../../markdown/fussnoten';

export { fussnotenLesen, type Fussnote } from '../../markdown/fussnoten';

import type { VerweisZiel } from '../../pdf/aufbereiten/arbeit';

export type { VerweisZiel };

/** Löst einen Verweis des Inhalts auf; `wiki` sagt, ob er als `[[...]]` in der Datei stand. */
export type VerweisAufloeser = (href: string, wiki: boolean) => VerweisZiel;

const BEDIENUNG = 'button, .kt-nicht-drucken, [data-drag-handle], .drag-handle, .ProseMirror-gapcursor';

/** Knöpfe, die zugleich etwas zeigen (Symbol der Hinweisbox): sie bleiben als Text. */
const ZEIGENDE_KNOEPFE = 'button.kt-hinweis-symbol';

/** Ersetzt ein Element durch ein neues mit demselben Inhalt und denselben Klassen. */
function umbauen<K extends keyof HTMLElementTagNameMap>(alt: Element, tag: K): HTMLElementTagNameMap[K] {
  const neu = alt.ownerDocument.createElement(tag);
  neu.className = alt.className;
  for (const [name, wert] of Object.entries((alt as HTMLElement).dataset)) if (wert !== undefined) neu.dataset[name] = wert;
  neu.append(...alt.childNodes);
  alt.replaceWith(neu);
  return neu;
}

/** Einträge von Inhaltsverzeichnis und Unterseiten sind Knöpfe: mit Anker ein Sprung, sonst Text. */
export function verzeichnisseAufbereiten(wurzel: HTMLElement): void {
  for (const knopf of wurzel.querySelectorAll<HTMLButtonElement>('button.kt-verzeichnis-eintrag')) {
    const anker = knopf.dataset.anker;
    if (anker) umbauen(knopf, 'a').href = `#${anker}`;
    else umbauen(knopf, 'span');
  }
}

/**
 * Entfernt Bedienelemente. Was zugleich Inhalt zeigt, wird Text: das Symbol der Hinweisbox, Textfelder (Titel einer
 * Hinweisbox) mit ihrem Wert. Kästchen von Aufgaben bleiben, sind aber nicht mehr bedienbar.
 */
export function bedienungEntfernen(wurzel: HTMLElement): void {
  wurzel.querySelectorAll(ZEIGENDE_KNOEPFE).forEach((knopf) => umbauen(knopf, 'span'));
  wurzel.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"]):not([type="radio"])').forEach((feld) => {
    const text = umbauen(feld, 'span');
    text.textContent = feld.value;
  });
  wurzel.querySelectorAll(BEDIENUNG).forEach((el) => el.remove());
  wurzel.querySelectorAll('[draggable]').forEach((el) => el.removeAttribute('draggable'));
  wurzel.querySelectorAll<HTMLInputElement>('input').forEach((feld) => {
    feld.disabled = true;
    feld.tabIndex = -1;
  });
}

/** Verweise für Papier und PDF: Sprung, Adresse oder Text (siehe Kopf der Datei). */
export function verweiseAufbereiten(wurzel: HTMLElement, aufloesen: VerweisAufloeser): void {
  for (const link of wurzel.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const wiki = link.dataset.schreibweise === 'wiki';
    const href = (wiki ? link.dataset.wikiZiel : null) ?? link.getAttribute('href') ?? '';
    const ziel = href.startsWith('#') && !wiki ? href : aufloesen(href, wiki);
    if (ziel === null) {
      const text = umbauen(link, 'span');
      text.classList.add('kt-druck-verweis');
      continue;
    }
    link.setAttribute('href', ziel);
    link.removeAttribute('target');
  }
}

const MARKE = /\[\^([^\]\s]+)\]/g;

export interface FussnotenAngaben {
  /** Überschrift der Endnoten. */
  titel: string;
  /** Beschriftung der Marke und des Rücksprungs (für Vorlesen). */
  zurFussnote: (nummer: number) => string;
  zurueck: (nummer: number) => string;
  /** Text einer Fußnote (Markdown) als sicheres HTML für eine Zeile. */
  inline: (markdown: string) => string;
}

/** Textknoten, in denen Marken stehen dürfen (nicht in Code, Formeln, Rohblöcken). */
function textKnoten(wurzel: HTMLElement): Text[] {
  const liste: Text[] = [];
  const gang = wurzel.ownerDocument.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT, {
    acceptNode: (knoten) =>
      knoten.parentElement?.closest('pre, code, .katex, .kt-rohblock, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let k = gang.nextNode(); k; k = gang.nextNode()) liste.push(k as Text);
  return liste;
}

/**
 * Fußnoten als Endnoten: Rohblöcke mit Definitionen verschwinden, jede Marke `[^id]` im Text wird eine hochgestellte
 * Nummer mit Sprung zur Note, jede Note springt zurück. Nummern nach erster Nennung; ungenannte Noten folgen danach.
 */
export function fussnotenAufbereiten(wurzel: HTMLElement, angaben: FussnotenAngaben): void {
  const doc = wurzel.ownerDocument;
  const noten = new Map<string, string>();
  for (const block of wurzel.querySelectorAll<HTMLElement>('.kt-rohblock')) {
    const gelesen = fussnotenLesen(block.querySelector('.kt-rohblock-text')?.textContent ?? '');
    if (!gelesen) continue;
    for (const n of gelesen) if (!noten.has(n.id)) noten.set(n.id, n.text);
    block.remove();
  }
  if (!noten.size) return;
  // Eine Marke allein in Rohtext (`[^id]` kennt der Editor nicht) wird gewöhnlicher Text, damit sie zur Nummer wird.
  for (const roh of wurzel.querySelectorAll<HTMLElement>('.kt-rohtext')) {
    const text = roh.textContent ?? '';
    const ids = nurMarken(text);
    if (ids?.every((id) => noten.has(id))) roh.replaceWith(doc.createTextNode(text));
  }
  wurzel.normalize();
  const nummern = new Map<string, number>();
  for (const knoten of textKnoten(wurzel)) {
    const text = knoten.data;
    MARKE.lastIndex = 0;
    if (!MARKE.test(text)) continue;
    MARKE.lastIndex = 0;
    const teile: (string | Node)[] = [];
    let stelle = 0;
    for (let treffer = MARKE.exec(text); treffer; treffer = MARKE.exec(text)) {
      const id = treffer[1];
      if (!noten.has(id)) continue;
      teile.push(text.slice(stelle, treffer.index));
      stelle = treffer.index + treffer[0].length;
      const erste = !nummern.has(id);
      if (erste) nummern.set(id, nummern.size + 1);
      const nummer = nummern.get(id) as number;
      const marke = doc.createElement('sup');
      marke.className = 'kt-fussnote-marke';
      if (erste) marke.id = `kt-fussnote-marke-${nummer}`;
      const sprung = doc.createElement('a');
      sprung.href = `#kt-fussnote-${nummer}`;
      sprung.setAttribute('aria-label', angaben.zurFussnote(nummer));
      sprung.textContent = String(nummer);
      marke.append(sprung);
      teile.push(marke);
    }
    if (!teile.length) continue;
    teile.push(text.slice(stelle));
    knoten.replaceWith(...teile.filter((t) => t !== ''));
  }
  for (const id of noten.keys()) if (!nummern.has(id)) nummern.set(id, nummern.size + 1);

  const abschnitt = doc.createElement('section');
  abschnitt.className = 'kt-fussnoten';
  abschnitt.setAttribute('role', 'doc-endnotes');
  const titel = doc.createElement('h2');
  titel.textContent = angaben.titel;
  const liste = doc.createElement('ol');
  for (const [id, nummer] of [...nummern].sort((a, b) => a[1] - b[1])) {
    const eintrag = doc.createElement('li');
    eintrag.id = `kt-fussnote-${nummer}`;
    const zurueck = doc.createElement(wurzel.querySelector(`#kt-fussnote-marke-${nummer}`) ? 'a' : 'span');
    zurueck.className = 'kt-fussnote-nummer';
    zurueck.textContent = String(nummer);
    if (zurueck instanceof HTMLAnchorElement) {
      zurueck.href = `#kt-fussnote-marke-${nummer}`;
      zurueck.setAttribute('aria-label', angaben.zurueck(nummer));
    }
    const inhalt = doc.createElement('span');
    inhalt.className = 'kt-fussnote-text';
    inhalt.innerHTML = angaben.inline(noten.get(id) ?? '');
    eintrag.append(zurueck, inhalt);
    liste.append(eintrag);
  }
  abschnitt.append(titel, liste);
  wurzel.append(abschnitt);
}

/** Maße im Stil eines Elements, die mit der Schrift gehen sollen. */
const GROESSEN = ['width', 'min-width', 'max-width', 'height', 'min-height', 'max-height'] as const;

/**
 * Rechnet Pixelmaße im Stil der Elemente (Spaltenbreiten und Mindestbreite einer Tabelle, Bildgrößen) in Geviert
 * ihrer Schrift um. Der Abzug wird am Bildschirm in der Grundschrift der App vermessen und in der Druckschrift
 * gedruckt; nur Maße in Geviert sind an beiden Orten gleich, und nur sie gehen beim Einpassen mit. Braucht einen
 * eingehängten Abzug (Schriftgröße je Element).
 */
export function pixelInGeviert(wurzel: HTMLElement): number {
  const ansicht = wurzel.ownerDocument.defaultView;
  if (!ansicht) return 0;
  let anzahl = 0;
  for (const el of wurzel.querySelectorAll<HTMLElement | SVGElement>('[style]')) {
    const schrift = Number.parseFloat(ansicht.getComputedStyle(el).fontSize);
    if (!(schrift > 0)) continue;
    for (const name of GROESSEN) {
      const wert = /^(-?[\d.]+)px$/.exec(el.style.getPropertyValue(name).trim());
      if (!wert) continue;
      const geviert = Number.parseFloat(wert[1]) / schrift;
      el.style.setProperty(name, `${Number(geviert.toFixed(4))}em`, el.style.getPropertyPriority(name));
      anzahl++;
    }
  }
  return anzahl;
}

/** Kopfzeile aus `th` in den `thead`, damit der Browser sie auf jeder Folgeseite wiederholt. */
export function kopfzeilenWiederholen(wurzel: HTMLElement): void {
  for (const tabelle of wurzel.querySelectorAll('table')) {
    if (tabelle.tHead) continue;
    const erste = tabelle.rows[0];
    if (!erste || !erste.cells.length || [...erste.cells].some((z) => z.tagName !== 'TH')) continue;
    const kopf = tabelle.createTHead();
    kopf.append(erste);
  }
}

/** Höchstens so viele Messrunden je Element; Abstände in `rem` schrumpfen nicht mit und brauchen eine zweite. */
const EINPASSEN_RUNDEN = 4;

/**
 * Spielraum beim Einpassen: Linien in Pixeln gehen nicht mit, und Schrift läuft in Druckgröße nicht genau
 * verhältnisgleich zur Bildschirmgröße (gemessen bis 1,5 Prozent).
 */
const EINPASSEN_LUFT = 0.96;

function ueberstand(el: HTMLElement, platz: number): number {
  return Math.max(el.scrollWidth, el.offsetWidth) / platz;
}

/**
 * Verkleinert, was breiter als sein Platz ist (abgesetzte Formeln ohne Umbruchstelle, Tabellen mit vielen Spalten,
 * Spalten), über die Schriftgröße: alle Maße darin stehen in Geviert (pixelInGeviert) und gehen mit, das Seitenlayout
 * und der Seitenumbruch bleiben normal. Kein `zoom`: WebKit wendet ihn auf Maße in `rem` nicht an. Immer ganz, denn
 * was über den Satzspiegel ragt, schneidet WebKit ab, und Chrome verkleinert dafür das ganze Dokument. Braucht ein
 * ausgelegtes Dokument; ohne Maße (Tests) wirkt es nicht. Liefert die Zahl der verkleinerten Elemente.
 */
export function einpassen(wurzel: HTMLElement, auswahl = '.katex-display, table, .kt-spalten'): number {
  const verkleinert: HTMLElement[] = [];
  for (const el of wurzel.querySelectorAll<HTMLElement>(auswahl)) {
    // Ein verkleinerter Behälter verkleinert seinen Inhalt mit; doppelt verkleinert wäre zu klein.
    if (verkleinert.some((v) => v.contains(el))) continue;
    const platz = (el.parentElement ?? wurzel).clientWidth;
    const passt = () => ueberstand(el, platz) <= 1 + 1 / platz;
    if (!(platz > 0) || passt()) continue;
    let faktor = 1;
    for (let runde = 0; runde < EINPASSEN_RUNDEN && !passt(); runde++) {
      const mass = ueberstand(el, platz);
      faktor = (faktor / mass) * EINPASSEN_LUFT;
      el.style.fontSize = `${faktor.toFixed(4)}em`;
    }
    el.dataset.ktEingepasst = faktor.toFixed(3);
    verkleinert.push(el);
  }
  return verkleinert.length;
}
