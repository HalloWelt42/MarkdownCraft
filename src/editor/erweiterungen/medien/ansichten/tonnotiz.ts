/**
 * Tonnotiz in der Seite: Spieler, darunter der Name, und ein Menü, das den Text in die Seite holt. Der Block
 * ist gleich hoch, ob die Notiz schon geladen ist oder nicht; eingefügter Text ist gewöhnlicher Text und bleibt.
 */
import type { JSONContent, NodeViewRenderer, NodeViewRendererProps } from '@tiptap/core';
import type { NodeView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { tastaturSetzen } from '../../../../kern/tastaturart';
import { TEXTE_TON as T } from '../../../../texte/tonnotizen';
import { absaetzeAus, saetzeAus, tonnotizKennung } from '../../../../tonnotizen/modell';
import { spielerBauen, type Spieler } from '../../../../tonnotizen/spieler';
import { menueZeigen, type MenueTeil } from '../../bloecke/gemeinsam/schwebend';
import type { TonnotizAnbindung, TonnotizStand } from '../../../vertrag';
import { BEDIENUNG, element, symbol, symbolKnopf } from '../bedienung/dom';
import type { MedienDienst } from '../dienst';
import { Umgebung, aenderungIgnorieren, ereignisAnhalten } from './umgebung';

const absatz = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] });

class TonnotizAnsicht implements NodeView {
  readonly dom: HTMLElement;
  private readonly u: Umgebung;
  private readonly anbindung: TonnotizAnbindung | null;
  private readonly spieler: Spieler;
  private readonly name = element('span', { klasse: 'kt-tonnotiz-name' });
  private readonly lage = element('span', { klasse: 'kt-tonnotiz-lage', attribute: { role: 'status' } });
  private readonly menue: HTMLButtonElement;
  private stand: TonnotizStand | null = null;
  private lauf = 0;

  constructor(props: NodeViewRendererProps, dienst: MedienDienst) {
    this.u = new Umgebung(props);
    this.anbindung = dienst.tonnotizen();
    this.spieler = spielerBauen(T);
    this.spieler.element.classList.add(BEDIENUNG);
    this.menue = symbolKnopf('fa-solid fa-ellipsis', T.mehrTaten, () => this.menueOeffnen());
    this.menue.classList.add(BEDIENUNG);
    this.dom = element('div', { klasse: 'kt-medium kt-tonnotiz-block' }, [
      element('div', { klasse: 'kt-tonnotiz', attribute: { contenteditable: 'false' } }, [
        element('div', { klasse: 'kt-tonnotiz-zeile' }, [this.spieler.element, this.menue]),
        element('div', { klasse: 'kt-tonnotiz-kopf' }, [symbol('fa-solid fa-microphone'), this.name, this.lage]),
      ]),
    ]);
    this.u.signal.addEventListener('abort', () => this.spieler.abbauen());
    if (this.anbindung) this.u.signal.addEventListener('abort', this.anbindung.beiAenderung(() => void this.laden()));
    this.darstellen();
    void this.laden();
  }

  private get id(): string {
    return tonnotizKennung(String(this.u.knoten.attrs.ziel ?? '')) ?? '';
  }

  private async laden(): Promise<void> {
    const lauf = ++this.lauf;
    if (!this.anbindung?.bereit()) {
      this.darstellen(this.stand ? '' : T.ohneVerbindung);
      return;
    }
    try {
      const stand = await this.anbindung.holen(this.id);
      if (lauf !== this.lauf || this.u.signal.aborted) return;
      this.stand = stand;
      this.darstellen(stand ? '' : T.fehlt);
    } catch {
      if (lauf === this.lauf && !this.u.signal.aborted) this.darstellen(this.stand ? '' : T.ohneVerbindung);
    }
  }

  private darstellen(hinweis = ''): void {
    const notiz = this.stand?.notiz;
    this.name.textContent = notiz?.name || String(this.u.knoten.attrs.name ?? '');
    const arbeit = notiz?.arbeit;
    this.lage.textContent = hinweis || (arbeit ? (arbeit.fortschritt === null ? T.schreibtMit : T.schreibtMitStand(Math.floor(arbeit.fortschritt * 100))) : '');
    this.spieler.setzen(this.stand?.ton ?? null);
  }

  private darunter(inhalt: JSONContent[]): void {
    const pos = this.u.pos();
    if (pos === null || !inhalt.length) return;
    this.u.editor.chain().focus().insertContentAt(pos + this.u.knoten.nodeSize, inhalt).run();
  }

  private menueOeffnen(): void {
    const { anbindung, stand, id } = this;
    const abschnitte = stand?.abschnitte ?? [];
    const ohneText = abschnitte.length ? {} : { gesperrt: true, hinweis: T.nochKeinText };
    const ohneNotiz = stand ? {} : { gesperrt: true };
    const teile: MenueTeil[] = [];
    if (this.u.bearbeitbar()) {
      teile.push(
        { art: 'eintrag', titel: T.blockText, symbol: 'fa-solid fa-align-left', ...ohneText, aktion: () => this.darunter(absaetzeAus(abschnitte).map(absatz)) },
        {
          art: 'eintrag', titel: T.blockAufgaben, symbol: 'fa-solid fa-list-check', ...ohneText,
          aktion: () => this.darunter([{ type: 'taskList', content: saetzeAus(abschnitte).map((s) => ({ type: 'taskItem', attrs: { checked: false }, content: [absatz(s)] })) }]),
        },
      );
    }
    if (anbindung && stand?.notiz.art === 'ton' && anbindung.aufnehmenMoeglich()) {
      teile.push({ art: 'eintrag', titel: T.blockWeiter, symbol: 'fa-solid fa-microphone', aktion: () => anbindung.weiterAufnehmen(id, stand.notiz.name) });
    }
    if (anbindung) teile.push({ art: 'eintrag', titel: T.blockOeffnen, symbol: 'fa-solid fa-arrow-up-right-from-square', ...ohneNotiz, aktion: () => anbindung.oeffnen(id) });
    if (this.u.bearbeitbar()) {
      if (anbindung) teile.push({ art: 'eintrag', titel: T.umbenennen, symbol: 'fa-solid fa-pen', ...ohneNotiz, aktion: () => this.umbenennen(anbindung) });
      teile.push({ art: 'eintrag', titel: T.blockHerausnehmen, symbol: 'fa-solid fa-xmark', aktion: () => this.u.loeschen() });
    }
    menueZeigen(this.menue, teile, { signal: this.u.signal, titel: T.mehrTaten });
  }

  private umbenennen(anbindung: TonnotizAnbindung): void {
    const feld = element('input', { klasse: `kt-eingabe kt-tonnotiz-feld ${BEDIENUNG}`, attribute: { 'aria-label': T.name, maxlength: '150' } });
    const alt = this.name.textContent ?? '';
    tastaturSetzen(feld, 'name');
    feld.value = alt;
    let fertig = false;
    const schliessen = (uebernehmen: boolean) => {
      if (fertig) return;
      fertig = true;
      feld.replaceWith(this.name);
      const neu = feld.value.trim();
      if (!uebernehmen || !neu || neu === alt) return;
      void anbindung.umbenennen(this.id, neu).then((name) => {
        if (name && !this.u.signal.aborted) this.u.attributeSetzen({ name }, { spaet: true });
      });
    };
    feld.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      schliessen(e.key === 'Enter');
    });
    feld.addEventListener('blur', () => schliessen(true));
    this.name.replaceWith(feld);
    feld.focus();
    feld.select();
  }

  update(knoten: PMNode): boolean {
    if (knoten.type !== this.u.knoten.type) return false;
    const andere = knoten.attrs.ziel !== this.u.knoten.attrs.ziel;
    this.u.knoten = knoten;
    if (andere) {
      this.stand = null;
      void this.laden();
    }
    this.darstellen(this.lage.textContent && !this.stand ? this.lage.textContent : '');
    return true;
  }

  destroy(): void {
    this.u.abbauen();
  }

  stopEvent = ereignisAnhalten;
  ignoreMutation = aenderungIgnorieren;
}

export function tonnotizAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => new TonnotizAnsicht(props, dienst);
}
