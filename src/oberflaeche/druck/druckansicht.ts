/**
 * Druckansicht (Stufe 0): gedruckt wird ein eigener, schreibgeschützter Abzug der Seite, nie die
 * Bearbeitungsansicht. Ablauf:
 * 1. Werkbank: ein unsichtbarer Editor im Lesemodus rendert das Markdown der Seite (das Dokumentmodell, auch bei
 *    Dateien, die nur im Quelltext offen sind) im hellen Schema, in Satzbreite, Diagramme sofort und in Satzgröße.
 * 2. Warten, bis alles gezeichnet und geladen ist (fertig.ts).
 * 3. Abzug: der fertige Inhalt wird kopiert, der Editor abgebaut, die Kopie aufbereitet (aufbereiten.ts).
 * 4. Drucken: die App ist im Druck ausgeblendet, Ränder und Seitenzahl kommen aus dem Seitenbild der Einstellungen.
 * 5. Aufräumen nach dem Druck, spätestens bei der nächsten Eingabe.
 */
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { erstelleEditor } from '../../editor/index';
import type { EditorKontext } from '../../editor/vertrag';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen, seitenbildAus } from '../../kern/einstellungen.svelte';
import { satzbreiteEm, seitenRegel, type Seitenbild } from '../../kern/seitenbild';
import { anwenden, SCHRIFTEN } from '../../themen/darstellung';
import { T } from '../../texte/huelle';
import { exportTitelDerSeite } from '../dienste/exportname';
import { aktuellerText } from '../dienste/text';
import { editorKontext } from '../editorKontext';
import { melden } from '../zustand/meldungen.svelte';
import {
  bedienungEntfernen, einpassen, fussnotenAufbereiten, kopfzeilenWiederholen, pixelInGeviert, verweiseAufbereiten,
  verzeichnisseAufbereiten,
} from './aufbereiten';
import { verweisImDruck } from './verweise';
import { druckKontext, type Ladezaehler } from './kontext';
import { allesDa, FERTIG_VORGABE, fertigWarten } from './fertig';
import './druck.css';
import { sprache } from '../../sprachen/sprachen';

/** Klasse am `body`, solange ein Abzug zum Drucken bereitsteht: dann druckt nur er. */
export const DRUCK_AKTIV = 'kt-druck-aktiv';

/** Ab dieser Vorbereitungszeit erscheint ein Hinweis, dass der Druck vorbereitet wird. */
const HINWEIS_NACH_MS = 600;

function fussnotenText(markdown: string): string {
  return DOMPurify.sanitize(marked.parseInline(markdown, { async: false }), { USE_PROFILES: { html: true } });
}

/**
 * Kopie des fertigen Inhalts (Felder behalten Wert und Häkchen). Die Rolle als Eingabefeld entfällt, damit Vorlesen
 * und die Struktur des PDF Text sehen.
 */
function abzugNehmen(original: HTMLElement): HTMLElement {
  const kopie = original.cloneNode(true) as HTMLElement;
  for (const name of ['role', 'tabindex', 'aria-label', 'aria-multiline', 'aria-readonly', 'translate']) kopie.removeAttribute(name);
  return kopie;
}

/** Ein Abzug der offenen Seite mit allem, was er im Dokument belegt (Elemente, Stilregel, Titel). */
class Druckansicht {
  readonly element: HTMLElement;
  private readonly seite: HTMLElement;
  private readonly stil: HTMLStyleElement;
  private titelVorher: string | null = null;
  private readonly abmelden: (() => void)[] = [];
  private abgebaut = false;

  constructor(
    bild: Seitenbild,
    private readonly titel: string,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'kt-druckansicht';
    this.element.lang = document.documentElement.lang || sprache();
    // Helles Schema und ruhige Abstände, unabhängig von der Darstellung der App; die Schriftgröße setzt der Druck.
    anwenden({ ...einstellungen, farbschema: 'hell', dichte: 'standard' }, false, this.element);
    this.element.style.removeProperty('font-size');
    this.element.style.setProperty('--kt-druck-satzbreite', satzbreiteEm(bild).toFixed(3));
    this.seite = document.createElement('article');
    this.seite.className = 'kt-druck-seite';
    const kopf = document.createElement('h1');
    kopf.className = 'kt-druck-titel';
    kopf.textContent = titel;
    this.seite.append(kopf);
    this.element.append(this.seite);
    this.stil = document.createElement('style');
    this.stil.dataset.ktDruck = '';
    this.stil.textContent = [
      `@media print { html { font-size: ${bild.schriftgroesse}pt !important; } }`,
      seitenRegel(bild, { seitenzahlVorlage: T.druck.seitenzahl, schrift: SCHRIFTEN.sans }),
    ].join('\n');
    document.head.append(this.stil);
    document.body.append(this.element);
  }

  /** Rendert das Markdown, wartet, bis alles da ist, und setzt den aufbereiteten Abzug ein. Liefert, ob alles fertig wurde. */
  async vorbereiten(markdown: string, basis: EditorKontext): Promise<boolean> {
    const zaehler: Ladezaehler = { offen: 0 };
    const werkbank = document.createElement('div');
    werkbank.className = 'kt-druck-werkbank';
    this.seite.append(werkbank);
    const editor = erstelleEditor(werkbank, markdown, druckKontext(basis, zaehler), { modus: 'lesen' });
    let fertig: boolean;
    let abzug: HTMLElement;
    try {
      fertig = await fertigWarten(werkbank, { ...FERTIG_VORGABE, offen: () => zaehler.offen });
      abzug = abzugNehmen(editor.tiptap.view.dom as HTMLElement);
    } finally {
      editor.zerstoeren();
      werkbank.remove();
    }
    if (this.abgebaut) return fertig;
    this.seite.append(abzug);
    this.aufbereiten(abzug);
    // Die Kopie lädt ihre Bilder aus dem Zwischenspeicher neu; erst danach stimmt die Auslegung.
    const bilder = await fertigWarten(abzug, { frist: 5000, ruhe: 0, offen: () => 0 });
    einpassen(abzug);
    return fertig && bilder && allesDa(abzug, () => 0);
  }

  private aufbereiten(abzug: HTMLElement): void {
    pixelInGeviert(abzug);
    verzeichnisseAufbereiten(abzug);
    bedienungEntfernen(abzug);
    fussnotenAufbereiten(abzug, {
      titel: T.druck.fussnoten,
      zurFussnote: T.druck.zurFussnote,
      zurueck: T.druck.zurueckZurStelle,
      inline: fussnotenText,
    });
    verweiseAufbereiten(abzug, verweisImDruck);
    kopfzeilenWiederholen(abzug);
  }

  /** Ab jetzt druckt nur der Abzug; der Titel des Dokuments wird der Seitentitel (Kopfzeile, Dateiname des PDF). */
  zeigen(): void {
    this.titelVorher = document.title;
    document.title = this.titel;
    document.body.classList.add(DRUCK_AKTIV);
    // Nach dem Dialog abbauen: `afterprint` kommt nicht überall (WebKit, Tauri), die nächste Eingabe in der App
    // heißt aber immer, dass der Dialog zu ist.
    const abbauen = () => this.abbauen();
    for (const art of ['afterprint', 'pointerdown', 'keydown'] as const) {
      window.addEventListener(art, abbauen, { capture: true, once: true });
      this.abmelden.push(() => window.removeEventListener(art, abbauen, { capture: true }));
    }
  }

  abbauen(): void {
    if (this.abgebaut) return;
    this.abgebaut = true;
    this.abmelden.forEach((f) => f());
    document.body.classList.remove(DRUCK_AKTIV);
    if (this.titelVorher !== null) document.title = this.titelVorher;
    this.element.remove();
    this.stil.remove();
    if (aktuell === this) aktuell = null;
  }
}

let aktuell: Druckansicht | null = null;
let laeuft = false;

/** Steht gerade ein Abzug zum Drucken bereit? (Dann bleibt die App beim Drucken, wie sie ist.) */
export function druckansichtAktiv(): boolean {
  return aktuell !== null && document.body.classList.contains(DRUCK_AKTIV);
}

/** Als App vom Home-Bildschirm eines iPhone oder iPad tut `window.print()` nichts. */
function homeBildschirmApp(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * Öffnet den Druckdialog. In der Tauri-App liefert `window.print` ein Versprechen (Aufruf an die App); scheitert es,
 * gibt es eine Meldung statt Stille.
 */
async function druckdialog(): Promise<void> {
  const ergebnis: unknown = window.print();
  if (ergebnis instanceof Promise) await ergebnis;
}

/** Druckt die offene Seite über die Druckansicht. `hinweis` erscheint sofort (etwa beim PDF: Ziel im Dialog). */
export async function seiteDrucken(hinweis?: string): Promise<void> {
  const dok = dokumente.zustand.aktuell;
  if (!dok || laeuft) return;
  if (homeBildschirmApp()) {
    melden(T.meldung.druckNurImBrowser, 'info');
    return;
  }
  laeuft = true;
  aktuell?.abbauen();
  if (hinweis) melden(hinweis, 'info');
  const ansicht = new Druckansicht(seitenbildAus(einstellungen), exportTitelDerSeite());
  aktuell = ansicht;
  const langsam = setTimeout(() => melden(T.meldung.druckVorbereiten, 'info'), HINWEIS_NACH_MS);
  try {
    const vollstaendig = await ansicht.vorbereiten(aktuellerText(), editorKontext);
    clearTimeout(langsam);
    if (!vollstaendig) melden(T.meldung.druckUnvollstaendig, 'info');
    ansicht.zeigen();
    await druckdialog();
  } catch {
    clearTimeout(langsam);
    ansicht.abbauen();
    melden(T.meldung.druckFehler, 'fehler');
  } finally {
    laeuft = false;
  }
}
