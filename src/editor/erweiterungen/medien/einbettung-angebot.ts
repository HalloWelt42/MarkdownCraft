/**
 * Angebot beim Einfügen einer Adresse in einen leeren Absatz: Sie bleibt ein Link, daneben erscheint ein kleiner
 * Knopf. Eine erkannte Adresse (Video, Karte, Tabelle ...) bietet "Einbetten" an. Eine Adresse eines eigenen Dienstes
 * (Videoarchiv, Cloud, Bildarchiv) bietet "Als Karte" an: Der Knopf lässt den Sync-Dienst Titel, Angaben
 * und Bild holen und macht aus dem Absatz den Link mit Titel und Vorschau. Führt die Adresse zu einem Bild, das der
 * Dienst in voller Größe liefert (Bildarchiv), heißt er "Einbetten" und legt das Bild selbst in die Seite.
 * Das Angebot verschwindet bei der nächsten Eingabe, Auswahländerung, beim Rollen oder mit Escape. Es steht im
 * sichtbaren Bereich und meldet sich als Ebene an, so liegt keine Meldung auf ihm.
 */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { DienstbildAnbindung } from '../../vertrag';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { anbieterErkennen } from '../../../integration/einbettung/anbieter';
import { dienstSymbol } from '../../../kern/dienstkarten';
import { BEDIENUNG, element, symbol } from './bedienung/dom';
import type { MedienDienst } from './dienst';
import { dienstbildEinsetzen } from './dienstbild';
import { KNOTEN } from './knoten/namen';
import { abgeleitet, beimAbbau, editorSignal } from '../../abbau';
import { ebeneOeffnen } from '../../menues/ebene';
import { beiSichtbaremBereich, platzieren } from '../../menues/lage';

const T = TEXTE_MEDIEN.einbettung;
const SCHLUESSEL = new PluginKey('ktEinbettungAngebot');

interface Angebot {
  element: HTMLElement;
  pos: number;
  url: string;
  /** Bricht beim Schließen oder mit dem Abbau des Editors ab; Element und Listener hängen daran. */
  offen: AbortController;
}

/** Was der Knopf anbietet; `aktion` bekommt Absatz und Adresse, eine laufende Aktion zeigt sich am Knopf. */
interface AngebotsKnopf {
  symbol: string;
  text: string;
  titel?: string;
  /** Text am Knopf, solange die Aktion läuft; ohne Angabe "Karte wird geholt". */
  laeuft?: string;
  aktion(pos: number, url: string): void | Promise<void>;
}

/** Steht die Schreibmarke in einem leeren Absatz? Liefert dessen Anfang. */
export function leererAbsatz(view: EditorView): number | null {
  const { selection } = view.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== 'paragraph' || $from.parent.content.size !== 0) return null;
  return $from.before();
}

/** Ersetzt den Absatz an `pos`, wenn er noch genau die Adresse enthält, durch die Einbettung. */
export function absatzEinbetten(editor: Editor, pos: number, url: string): boolean {
  const absatz = editor.state.doc.nodeAt(pos);
  const erkannt = anbieterErkennen(url);
  if (!absatz || absatz.type.name !== 'paragraph' || absatz.textContent.trim() !== url || !erkannt) return false;
  return editor
    .chain()
    .focus()
    .insertContentAt({ from: pos, to: pos + absatz.nodeSize }, { type: KNOTEN.einbettung, attrs: { url, titel: T.arten[erkannt.anbieter.art] } })
    .run();
}

class AngebotsAnzeige {
  private angebot: Angebot | null = null;

  /** `signal`: das des Editors, mit ihm schließt ein offenes Angebot. */
  constructor(private readonly signal: AbortSignal) {}

  private readonly schliessenBeiRollen = () => this.schliessen();
  private readonly schliessenBeiTaste = (ereignis: KeyboardEvent) => {
    if (ereignis.key !== 'Escape' || !this.angebot) return;
    // Die Taste gehört dem Angebot: Sie verlässt nicht zugleich den Fokus der Hülle.
    ereignis.preventDefault();
    this.schliessen();
  };

  zeigen(view: EditorView, pos: number, url: string, angebot: AngebotsKnopf): void {
    this.schliessen();
    const absatz = view.state.doc.nodeAt(pos);
    if (!absatz || absatz.textContent.trim() !== url) return;
    const zeichen = symbol(angebot.symbol);
    const beschriftung = element('span', { text: angebot.text });
    const knopf = element('button', { klasse: 'kt-knopf flach', attribute: { type: 'button' } }, [zeichen, beschriftung]);
    if (angebot.titel) knopf.title = angebot.titel;
    knopf.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
    knopf.addEventListener('click', () => {
      const ziel = this.angebot;
      if (!ziel || knopf.disabled) return;
      const laeuft = angebot.aktion(ziel.pos, ziel.url);
      if (!laeuft) {
        this.schliessen();
        return;
      }
      // Dauert es (Abruf im Sync-Dienst), bleibt das Angebot mit Drehsymbol stehen, bis es fertig ist.
      knopf.disabled = true;
      zeichen.className = 'fa-solid fa-circle-notch fa-spin';
      beschriftung.textContent = angebot.laeuft ?? T.karteWirdGeholt;
      void laeuft.finally(() => {
        if (this.angebot?.element === huelle) this.schliessen();
      });
    });
    const huelle = element('div', { klasse: `kt-schwebend kt-leiste kt-einbettung-angebot ${BEDIENUNG}` }, [knopf]);
    const ende = view.coordsAtPos(pos + absatz.nodeSize - 1);
    document.body.append(huelle);
    const lageSetzen = () => platzieren(huelle, { ...ende, top: ende.top - 4 }, { seite: 'rechts', abstand: 8 });
    lageSetzen();
    const offen = abgeleitet(this.signal);
    this.angebot = { element: huelle, pos, url, offen };
    beimAbbau(offen.signal, () => huelle.remove());
    beimAbbau(offen.signal, ebeneOeffnen(huelle));
    beimAbbau(offen.signal, beiSichtbaremBereich(lageSetzen));
    window.addEventListener('scroll', this.schliessenBeiRollen, { capture: true, once: true, signal: offen.signal });
    document.addEventListener('keydown', this.schliessenBeiTaste, { capture: true, signal: offen.signal });
  }

  offen(): boolean {
    return this.angebot !== null;
  }

  schliessen(): void {
    this.angebot?.offen.abort();
    this.angebot = null;
  }
}

/** Der Absatz, der noch genau die Adresse enthält: zuerst an der alten Stelle, sonst irgendwo (während des Abrufs geschrieben). */
function absatzMitAdresse(doc: PMKnoten, pos: number, url: string): { pos: number; knoten: PMKnoten } | null {
  const passt = (k: PMKnoten | null | undefined) => k?.type.name === 'paragraph' && k.textContent.trim() === url;
  const dort = pos <= doc.content.size ? doc.nodeAt(pos) : null;
  if (dort && passt(dort)) return { pos, knoten: dort };
  let gefunden: { pos: number; knoten: PMKnoten } | null = null;
  doc.descendants((k, p) => {
    if (gefunden) return false;
    if (passt(k)) gefunden = { pos: p, knoten: k };
    return !k.isTextblock;
  });
  return gefunden;
}

/**
 * Holt die Dienstkarte zur Adresse über die angebotene Anbindung und macht aus dem Absatz den Link mit Titel und
 * Vorschau. Ist die Anbindung inzwischen aus, sagt der Sync-Dienst das, und der Link bleibt; die Linkvorschau holt
 * nie an ihrer Stelle eine allgemeine Seite.
 */
async function alsDienstkarte(editor: Editor, dienst: MedienDienst, pos: number, url: string, anbindung: string): Promise<void> {
  const ablage = dienst.vorschauen();
  if (!ablage) return;
  let titel: string;
  try {
    titel = (await ablage.holen('seite', url, anbindung)).titel;
  } catch (fehler) {
    dienst.melden(fehler instanceof Error && fehler.message ? fehler.message : T.karteFehler, 'fehler');
    return;
  }
  if (editor.isDestroyed) return;
  const absatz = absatzMitAdresse(editor.state.doc, pos, url);
  if (!absatz) return;
  const bereich = { from: absatz.pos, to: absatz.pos + absatz.knoten.nodeSize };
  // Das Holen dauert: Wer inzwischen anderswo schreibt, behält Schreibmarke und Fokus. Nur wer noch im Absatz steht,
  // landet hinter der Karte, und der Editor bekommt den Fokus nur zurück, wenn ihn kein anderes Feld hat.
  const auswahl = editor.state.selection;
  const nochDort = auswahl.from >= bereich.from && auswahl.to <= bereich.to;
  const aktiv = document.activeElement;
  const anderesFeld = aktiv instanceof HTMLElement && aktiv !== document.body && !editor.view.dom.contains(aktiv);
  const kette = editor.chain();
  if (nochDort && !anderesFeld) kette.focus();
  kette.vorschauLinkEinsetzen(bereich, { adresse: url, titel }, false);
  if (!nochDort) kette.command(({ tr }) => !!tr.setSelection(auswahl.map(tr.doc, tr.mapping)));
  kette.run();
}

/** Holt das Bild zur Adresse und setzt es an die Stelle des Absatzes; der Titel kommt aus den Angaben des Dienstes. */
async function alsDienstbild(editor: Editor, dienst: MedienDienst, bilder: DienstbildAnbindung, pos: number, url: string, anbindung: string): Promise<void> {
  // Ohne Titel hieße die Datei wie die Kennung in der Adresse; fehlt er, bekommt sie den Ersatznamen.
  const titel = await dienst.vorschauen()?.holen('seite', url, anbindung).then((v) => v.titel, () => '') ?? '';
  if (editor.isDestroyed) return;
  const absatz = absatzMitAdresse(editor.state.doc, pos, url);
  if (!absatz) return;
  const umgebung = { bilder, melden: (text: string, art: 'fehler') => dienst.melden(text, art) };
  await dienstbildEinsetzen(editor, umgebung, { adresse: url, titel }, { art: 'absatz', pos: absatz.pos, passt: (k) => k.textContent.trim() === url });
}

/** Was eine eingefügte Adresse anbietet: Einbetten oder eine Karte aus einem eigenen Dienst; sonst nichts. */
function angebotFuer(editor: Editor, dienst: MedienDienst, url: string): AngebotsKnopf | null {
  if (anbieterErkennen(url)) {
    return { symbol: 'fa-solid fa-photo-film', text: T.angebot, aktion: (pos, adresse) => void absatzEinbetten(editor, pos, adresse) };
  }
  const erkannt = /^https?:\/\//i.test(url) && dienst.vorschauen() ? dienst.dienstkarten()?.erkennen(url) : null;
  if (!erkannt) return null;
  const bilder = dienst.dienstkarten()?.bilder;
  if (bilder?.liefert(url)) {
    return {
      symbol: 'fa-regular fa-image',
      text: T.angebot,
      titel: T.bildTitel(erkannt.name),
      laeuft: T.bildWirdGeholt,
      aktion: (pos, adresse) => alsDienstbild(editor, dienst, bilder, pos, adresse, erkannt.dienst),
    };
  }
  return {
    symbol: dienstSymbol(erkannt.dienst) ?? 'fa-regular fa-newspaper',
    text: T.alsKarte,
    titel: T.alsKarteTitel(erkannt.name),
    aktion: (pos, adresse) => alsDienstkarte(editor, dienst, pos, adresse, erkannt.dienst),
  };
}

export function einfuegeAngebot(dienst: MedienDienst) {
  return Extension.create({
    name: 'einbettungAngebot',
    addProseMirrorPlugins() {
      const editor = this.editor;
      const anzeige = new AngebotsAnzeige(editorSignal(editor));
      let ausstehend: { pos: number; url: string; knopf: AngebotsKnopf } | null = null;
      return [
        new Plugin({
          key: SCHLUESSEL,
          props: {
            handlePaste: (view, ereignis) => {
              const url = ereignis.clipboardData?.getData('text/plain').trim() ?? '';
              const pos = leererAbsatz(view);
              const knopf = pos !== null && url ? angebotFuer(editor, dienst, url) : null;
              ausstehend = pos !== null && knopf ? { pos, url, knopf } : null;
              return false;
            },
          },
          view: () => ({
            update: (view, vorher) => {
              if (ausstehend && view.state.doc !== vorher.doc) {
                const { pos, url, knopf } = ausstehend;
                ausstehend = null;
                anzeige.zeigen(view, pos, url, knopf);
                return;
              }
              if (anzeige.offen() && (view.state.doc !== vorher.doc || !view.state.selection.eq(vorher.selection))) anzeige.schliessen();
            },
            destroy: () => anzeige.schliessen(),
          }),
        }),
      ];
    },
  });
}
