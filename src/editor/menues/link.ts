/**
 * Link-Bedienung: Link-Fenster (Anlegen, Bearbeiten, Seiten suchen) und die Vorschau beim Überfahren
 * (Karte für interne Links, Leiste für Adressen). Während das Fenster offen ist, bleibt der Bereich sichtbar markiert.
 */
import { Extension, getMarkRange, type Editor, type Range } from '@tiptap/core';
import type { ComponentProps } from 'svelte';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { EditorKontext } from '../vertrag';
import { T } from '../../texte/editor-menues';
import { auswahlKasten } from './lage';
import { linkBereich, linkEntfernen, linkOeffnen, linkZielAnAuswahl, type LinkZiel } from './links';
import { linkVorschauSetzen, linkVorschauStand } from '../erweiterungen/basis/linkvorschau';
import { seitenAnlegbar } from '../erweiterungen/basis/links';
import { Schwebend } from './schwebend';
import LinkFenster from './LinkFenster.svelte';
import { AUSBLENDEN_NACH, linkAusElement, verzoegerung, vorschauLaden } from './vorschaukarte';
import LinkVorschau from './LinkVorschau.svelte';
import SeitenKarte from './SeitenKarte.svelte';
import { langdruckAnbinden } from '../langdruck';
import { editorSignal } from '../abbau';

/** Klasse am Körper, solange ein Finger auf einem Wiki-Link liegt: Das Gerät markiert dann keinen Text (menues.css). */
const KLASSE_LINK_DRUCK = 'kt-link-langdruck';

const MARKIERUNG = new PluginKey<DecorationSet>('ktLinkMarkierung');

export interface LinkSpeicher {
  kontext: EditorKontext | null;
  /** Link-Fenster offen (Blasenmenü bleibt dann verborgen). */
  fensterOffen: boolean;
}

declare module '@tiptap/core' {
  interface Storage {
    ktLinks: LinkSpeicher;
  }
  interface Commands<ReturnType> {
    ktLinks: {
      /** Link-Fenster an der Schreibmarke: für die Auswahl, den Link dort oder als neuer Link an dieser Stelle. */
      linkFensterAnSchreibmarke: () => ReturnType;
    };
  }
}

function markieren(editor: Editor, bereich: Range | null): void {
  editor.view.dispatch(editor.state.tr.setMeta(MARKIERUNG, bereich).setMeta('addToHistory', false));
}

/** Kann an der Auswahl ein Link gesetzt oder bearbeitet werden? */
export function linkMoeglich(editor: Editor): boolean {
  return editor.isEditable && editor.schema.marks.link !== undefined && linkBereich(editor) !== null && editor.storage.ktLinks?.kontext != null;
}

/**
 * Öffnet das Link-Fenster für `bereich`, ohne Angabe für die Auswahl oder den Link an der Schreibmarke. Ein leerer
 * Bereich ist eine Einfügestelle: Das Fenster setzt dort den Text des gewählten Ziels als Link ein.
 */
export function linkFensterOeffnen(editor: Editor, bereich: Range | null = linkBereich(editor)): void {
  const kontext = editor.storage.ktLinks?.kontext;
  if (!kontext || !bereich || editor.storage.ktLinks.fensterOffen) return;
  const vorher = linkZielAnAuswahl(editor);
  editor.storage.ktLinks.fensterOffen = true;
  markieren(editor, bereich);
  let fenster: Schwebend<ComponentProps<typeof LinkFenster>> | null = null;
  const schliessen = () => fenster?.schliessen();
  const abbau = editorSignal(editor);
  fenster = new Schwebend(LinkFenster, { editor, kontext, bereich, vorher, schliessen }, {
    anker: () => (editor.isDestroyed ? null : auswahlKasten(editor.view, bereich.from, bereich.to)),
    abstand: 6,
    signal: abbau,
    beiSchliessen: () => {
      // Schließt es, weil der Editor abgebaut wird, gehen Speicher, Markierung und Fokus mit ihm: kein Zugriff
      // mehr, keine Transaktion und kein Fokus auf eine Fläche, die gleich verschwindet.
      if (abbau.aborted || editor.isDestroyed) return;
      editor.storage.ktLinks.fensterOffen = false;
      markieren(editor, null);
      editor.commands.focus();
    },
  });
}

/**
 * Link-Fenster an der Schreibmarke (Slash-Eintrag "Link"): für die Auswahl oder den Link dort wie `Mod+K`, sonst als
 * neuer Link an der Schreibmarke. False, wenn hier kein Link geht.
 */
export function linkFensterAnSchreibmarke(editor: Editor): boolean {
  if (!editor.isEditable || !editor.schema.marks.link || !editor.storage.ktLinks?.kontext) return false;
  const stelle = editor.state.selection.from;
  linkFensterOeffnen(editor, linkBereich(editor) ?? { from: stelle, to: stelle });
  return true;
}

/** Adresse eines Links in die Zwischenablage, mit Meldung. */
export async function adresseKopieren(href: string, kontext: EditorKontext): Promise<void> {
  try {
    await navigator.clipboard.writeText(href);
    kontext.melden(T.link.kopiert, 'erfolg');
  } catch {
    kontext.melden(T.link.nichtKopiert, 'fehler');
  }
}

/**
 * Vorschau beim Überfahren eines Links; eine je Editor. Interne Links (Wiki) zeigen nach `KARTE_NACH`
 * eine Karte der Seite, auch im Lesemodus; Adressen zeigen im Bearbeiten die Linkleiste.
 */
export class LinkVorschauSteuerung {
  private fenster: Schwebend<ComponentProps<typeof LinkVorschau>> | Schwebend<ComponentProps<typeof SeitenKarte>> | null = null;
  private link: HTMLAnchorElement | null = null;
  private zeitgeber: ReturnType<typeof setTimeout> | undefined;
  /** Zähler der Anfragen: eine spät eintreffende Vorschau für einen verlassenen Link wird verworfen. */
  private anfrage = 0;

  constructor(
    private readonly editor: Editor,
    private readonly kontext: EditorKontext,
  ) {}

  get offen(): boolean {
    return this.fenster !== null;
  }

  ueber(view: EditorView, ziel: EventTarget | null): void {
    const a = (ziel as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || !view.dom.contains(a) || this.editor.storage.ktLinks.fensterOffen) return;
    const { wiki } = linkAusElement(a);
    if (!wiki && !this.editor.isEditable) return;
    if (a === this.link && this.fenster) {
      this.behalten();
      return;
    }
    clearTimeout(this.zeitgeber);
    const nummer = ++this.anfrage;
    this.zeitgeber = setTimeout(() => void this.zeigen(view, a, nummer), verzoegerung(wiki));
  }

  weg(ziel: EventTarget | null): void {
    if ((ziel as HTMLElement | null)?.closest?.('a[href]')) this.loslassen();
  }

  /**
   * Langes Drücken mit dem Finger auf einen Wiki-Link: Ohne Überfahren zeigt so die Karte sich sofort, auch
   * mit dem Bild einer Handschrift; der Link öffnet dabei nicht. Die Karte schließt beim Tippen daneben.
   */
  gehalten(view: EditorView, a: HTMLAnchorElement): void {
    if (this.editor.storage.ktLinks.fensterOffen) return;
    clearTimeout(this.zeitgeber);
    void this.zeigen(view, a, ++this.anfrage);
  }

  private async zeigen(view: EditorView, a: HTMLAnchorElement, nummer: number): Promise<void> {
    const { wiki, href } = linkAusElement(a);
    const vorschau = wiki ? await vorschauLaden(this.kontext, href) : ({ art: 'leiste', href } as const);
    if (nummer !== this.anfrage || !a.isConnected || this.editor.isDestroyed) return;
    this.schliessen();
    // Die Leiste dient dem Bearbeiten; im Lesemodus genügt der Klick auf den Link.
    if (vorschau.art === 'leiste' && !this.editor.isEditable) return;
    const bereich = this.editor.isEditable ? this.bereichVon(view, a) : null;
    if (this.editor.isEditable && !bereich) return;
    const ziel: LinkZiel = { href, schreibweise: wiki ? 'wiki' : null };
    const gemeinsam = {
      behalten: () => this.behalten(),
      loslassen: () => this.loslassen(),
    };
    const lage = {
      anker: () => (a.isConnected ? a.getBoundingClientRect() : null),
      signal: editorSignal(this.editor),
      beiSchliessen: () => {
        this.fenster = null;
        this.link = null;
      },
    };
    this.link = a;
    const bearbeiten = bereich
      ? () => this.mitSchliessen(() => {
          this.editor.chain().focus().setTextSelection(bereich).run();
          linkFensterOeffnen(this.editor);
        })
      : undefined;
    const entfernen = bereich ? () => this.mitSchliessen(() => linkEntfernen(this.editor, bereich)) : undefined;
    const schalter = bereich ? this.vorschauSchalter(bereich.from) : undefined;
    if (vorschau.art === 'karte') {
      this.fenster = new Schwebend(SeitenKarte, {
        ...gemeinsam,
        inhalt: vorschau.inhalt,
        fehlt: vorschau.fehlt,
        oeffnen: () => this.mitSchliessen(() => linkOeffnen(this.kontext, ziel)),
        anlegen: vorschau.fehlt && seitenAnlegbar(this.kontext) ? () => this.mitSchliessen(() => void this.anlegen(vorschau.inhalt.titel)) : undefined,
        bearbeiten,
        entfernen,
        vorschau: schalter,
        begriffZeigen: vorschau.inhalt.begriff && this.kontext.begriffZeigen
          ? () => this.mitSchliessen(() => this.kontext.begriffZeigen?.(vorschau.inhalt.begriff!.kennung))
          : undefined,
      }, lage);
      return;
    }
    if (!bearbeiten || !entfernen) return;
    const adresse = vorschau.href;
    this.fenster = new Schwebend(LinkVorschau, {
      ...gemeinsam,
      href: adresse,
      oeffnen: () => this.mitSchliessen(() => linkOeffnen(this.kontext, ziel)),
      bearbeiten,
      kopieren: () => this.mitSchliessen(() => void adresseKopieren(adresse, this.kontext)),
      entfernen,
      vorschau: schalter,
    }, lage);
  }

  /** Schalter "Als Vorschau zeigen" für den Absatz des Links; nur, wenn er hier etwas bewirkt. */
  private vorschauSchalter(pos: number): { an: boolean; umschalten: () => void } | undefined {
    const stand = linkVorschauStand(this.editor, pos);
    if (!stand?.moeglich) return undefined;
    return {
      an: stand.an,
      umschalten: () => this.mitSchliessen(() => {
        linkVorschauSetzen(this.editor, !stand.an, pos);
        this.editor.commands.focus();
      }),
    };
  }

  /** Fehlende Seite anlegen; der Wiki-Link löst danach über den Titel auf. */
  private async anlegen(titel: string): Promise<void> {
    const pfad = await this.kontext.seiteAnlegen(titel).catch((fehler: unknown) => {
      console.error(fehler);
      return null;
    });
    if (pfad) this.kontext.melden(T.link.angelegt(titel), 'erfolg');
    else this.kontext.melden(T.link.anlegenFehler, 'fehler');
  }

  private bereichVon(view: EditorView, a: HTMLAnchorElement): Range | null {
    const typ = this.editor.schema.marks.link;
    if (!typ) return null;
    try {
      const pos = view.posAtDOM(a, 0);
      return getMarkRange(view.state.doc.resolve(pos), typ) ?? null;
    } catch {
      return null;
    }
  }

  private mitSchliessen(f: () => void): void {
    this.schliessen();
    f();
  }

  behalten(): void {
    clearTimeout(this.zeitgeber);
  }

  loslassen(): void {
    clearTimeout(this.zeitgeber);
    this.anfrage++;
    this.zeitgeber = setTimeout(() => this.schliessen(), AUSBLENDEN_NACH);
  }

  schliessen(): void {
    clearTimeout(this.zeitgeber);
    this.anfrage++;
    this.fenster?.schliessen();
  }
}

/** Wiki-Link unter dem Finger im Editor, sonst null (dann gehört das lange Drücken dem Gerät oder dem Blockmenü). */
function wikiLinkUnter(view: EditorView, ziel: EventTarget | null): HTMLElement | null {
  const a = (ziel as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  return a && view.dom.contains(a) && linkAusElement(a).wiki ? a : null;
}

export interface LinkOptionen {
  kontext: EditorKontext | null;
}

export const Links = Extension.create<LinkOptionen, LinkSpeicher>({
  name: 'ktLinks',

  addOptions() {
    return { kontext: null };
  },

  addStorage() {
    return { kontext: this.options.kontext, fensterOffen: false };
  },

  addCommands() {
    return {
      linkFensterAnSchreibmarke: () => ({ editor }) => linkFensterAnSchreibmarke(editor),
    };
  },

  addProseMirrorPlugins() {
    const kontext = this.options.kontext;
    const vorschau = kontext ? new LinkVorschauSteuerung(this.editor, kontext) : null;
    return [
      new Plugin<DecorationSet>({
        key: MARKIERUNG,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, alt) {
            const meta = tr.getMeta(MARKIERUNG) as Range | null | undefined;
            if (meta === null) return DecorationSet.empty;
            if (meta) return DecorationSet.create(tr.doc, [Decoration.inline(meta.from, meta.to, { class: 'kt-link-markierung' })]);
            return alt.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations: (state) => MARKIERUNG.getState(state),
          handleDOMEvents: {
            mouseover: (view, e) => {
              vorschau?.ueber(view, e.target);
              return false;
            },
            mouseout: (_view, e) => {
              vorschau?.weg(e.target);
              return false;
            },
            keydown: () => {
              vorschau?.schliessen();
              return false;
            },
          },
        },
        view: (view) => {
          const abmelden = vorschau
            ? langdruckAnbinden(view.dom, (a) => vorschau.gehalten(view, a as HTMLAnchorElement), {
                ziel: (e) => wikiLinkUnter(view, e.target),
                druecken: (an) => document.body.classList.toggle(KLASSE_LINK_DRUCK, an),
                rollenSperren: false,
              })
            : () => undefined;
          return {
            destroy: () => {
              abmelden();
              document.body.classList.remove(KLASSE_LINK_DRUCK);
              vorschau?.schliessen();
            },
          };
        },
      }),
    ];
  },
});
