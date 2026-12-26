/**
 * Links: Seitenlinks entstehen immer als Wiki-Link (`[[Ziel]]`, `[[Ziel|Text]]`, `[[Ziel#Anker]]`); relative
 * Markdown-Links, automatische Links (`<https://...>` und nackte Adressen) werden gelesen und in ihrer Form
 * zurückgeschrieben. Das Ziel eines Wiki-Links löst erst die Anzeige oder der Klick über `kontext.linkAufloesen` auf
 * (Begriffe, Titel, Pfad; FORMAT.md).
 *
 * Darstellung: intern in Textfarbe mit feiner Unterkante, extern zusätzlich mit kleinem Pfeil und der Domain als
 * Hinweis, fehlendes Ziel mit gestrichelter Unterkante in Gefahrfarbe. Öffnen per Klick im Lesemodus, beim
 * Bearbeiten mit Mod-Klick; ein fehlendes Ziel bietet "Seite anlegen" an.
 */
import { Extension, type JSONContent } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import { Fragment, Slice, type Mark as PMMarke, type Node as PMKnoten, type Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { EditorKontext, LinkEintrag, LinkOeffnen as LinkOeffnenOptionen, SeitenTreffer } from '../../vertrag';
import type { LinkZiel } from '../../../kern/vertrag';
import { plattform } from '../../../kern/befehle';
import { istAdresse, seitenZielPfad, zerlegen } from '../../../kern/begriffe/aufloesung';
import { endung } from '../../../kern/pfade';
import { begriffSchluessel } from '../../../kern/begriffe/tabelle';
import { handschriftWikiZiel } from '../../../kern/links';
import { findeWikiLink, wikiLinkSchreiben } from '../../../markdown/dialekt';
import { linkZielSchreiben, titelTeil } from '../medien/schreibweise';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { dekorationenNachfuehren, geaenderteBloecke, knotenInBloecken } from './dekorationsfolge';
import { element, schliessenBeiAussenklick, symbol } from './dom';
import { menueEintragElement } from '../bloecke/gemeinsam/schwebend';
import { ebeneOeffnen } from '../../menues/ebene';
import { platzieren } from '../../menues/lage';
import { abgeleitet, beimAbbau, editorSignal } from '../../abbau';
import { sprache } from '../../../sprachen/sprachen';

/** Wie der Link in der Datei stand: `wiki` (`[[...]]`), `spitz` (`<https://...>`), `nackt` (GFM-Adresse), sonst null. */
export type LinkSchreibweise = 'wiki' | 'spitz' | 'nackt' | null;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    seitenLink: {
      /** Setzt einen Wiki-Link auf die Auswahl oder fügt ihn mit `text` (sonst dem Ziel) an der Schreibmarke ein. */
      setSeitenLink: (ziel: string, text?: string) => ReturnType;
    };
  }
}

/** Zeichen, die im Text eines automatischen Links maskiert würden. */
const MASKIERT = /[\\`*_[\]~<>&]/;

/** Attribut, das das Ziel eines Wiki-Links im DOM trägt (das `href` ist für Ziele mit `:` nicht immer erlaubt). */
const WIKI_ZIEL_ATTRIBUT = 'data-wiki-ziel';

function schreibweiseAus(raw: string | undefined): LinkSchreibweise {
  if (!raw) return null;
  if (raw.startsWith('<')) return 'spitz';
  return raw.startsWith('[') ? null : 'nackt';
}

/** Der Linktext ist die Adresse selbst (so wie GFM und CommonMark ihn bilden). */
function istAdressText(text: string | undefined, href: string): boolean {
  if (text === undefined || MASKIERT.test(text)) return false;
  return text === href || `mailto:${text}` === href || `http://${text}` === href;
}

/** Attribute eines Seitenlinks: Wiki-Link auf `ziel` (Titel, Begriff oder Pfad, optional `#Anker`). */
export function seitenLinkAttribute(ziel: string): { href: string; title: null; schreibweise: 'wiki' } {
  return { href: ziel, title: null, schreibweise: 'wiki' };
}

/** Ziel eines Wiki-Links aus Titel und Anker. */
export function wikiZiel(titel: string, anker?: string): string {
  return anker ? `${titel}#${anker}` : titel;
}

export const MarkdownCraftLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      href: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute(WIKI_ZIEL_ATTRIBUT) ?? el.getAttribute('href'),
      },
      schreibweise: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-schreibweise'),
        renderHTML: (attrs: { schreibweise?: LinkSchreibweise; href?: string }) =>
          attrs.schreibweise
            ? { 'data-schreibweise': attrs.schreibweise, ...(attrs.schreibweise === 'wiki' ? { [WIKI_ZIEL_ATTRIBUT]: attrs.href ?? '' } : {}) }
            : {},
      },
    };
  },

  renderHTML({ mark, HTMLAttributes }) {
    return this.parent?.({ mark, HTMLAttributes: { ...HTMLAttributes, class: 'kt-link' } }) ?? ['a', { ...HTMLAttributes, class: 'kt-link' }, 0];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setSeitenLink:
        (ziel, text) =>
        ({ chain, state }) => {
          const attrs = seitenLinkAttribute(ziel);
          if (!state.selection.empty) return chain().setMark(this.name, attrs).run();
          return chain()
            .insertContent({ type: 'text', text: text || ziel, marks: [{ type: this.name, attrs }] })
            .unsetMark(this.name)
            .run();
        },
    };
  },

  parseMarkdown: (token, helpers) =>
    helpers.applyMark('link', helpers.parseInline(token.tokens ?? []), {
      href: token.href,
      title: token.title || null,
      schreibweise: schreibweiseAus(token.raw),
    }),

  renderMarkdown(node, helpers, kontext) {
    const href = (node.attrs?.href as string) ?? '';
    const art = node.attrs?.schreibweise as LinkSchreibweise;
    const text = kontext?.meta?.markText as string | undefined;
    const inhalt = helpers.renderChildren(node);
    // Die Klammern eines Wiki-Links setzt `wikiTextKodieren` um jeden Textknoten: Der Leser liest den Text darin
    // wörtlich, andere Marken (fett, Farbe, Markierung) müssen also außen stehen (`**[[Ziel|Text]]**`).
    if (art === 'wiki') return inhalt;
    if (art === 'spitz' && istAdressText(text, href)) return `<${inhalt}>`;
    if (art === 'nackt' && istAdressText(text, href)) return inhalt;
    return `[${inhalt}](${linkZielSchreiben(href)}${titelTeil(String(node.attrs?.title ?? ''))})`;
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: 'https',
  HTMLAttributes: { target: null, rel: 'noopener noreferrer nofollow', class: null },
});

/** Liest `[[Seite]]`, `[[Seite#Anker]]` und `[[Seite|Text]]` als Link (maskierte Zeichen werden gelesen). */
export const WikiLinkLeser = Extension.create({
  name: 'wikiLinkLeser',
  markdownTokenName: 'wikilink',
  markdownTokenizer: {
    name: 'wikilink',
    level: 'inline',
    start: (src) => src.indexOf('[['),
    tokenize(src) {
      const treffer = findeWikiLink(src);
      if (!treffer) return undefined;
      return { type: 'wikilink', raw: treffer.raw, ziel: treffer.ziel, text: treffer.text };
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('link', [helpers.createTextNode(token.text ?? '')], seitenLinkAttribute(token.ziel ?? '')),
});

/**
 * Textknoten in einem `[[Wiki]]`-Link: der ganze Link um seinen Text, `[[Ziel]]` oder `[[Ziel|Text]]`. Der Text
 * bekommt keine Markdown-Maskierung (der Leser liest ihn wörtlich), nur `\`, `[` und `]` einen Rückstrich, als Ziel
 * zusätzlich `|`. Die Klammern stehen hier und nicht an der Marke, damit sie innen bleiben: Andere Marken liegen um
 * den Link (`<!-- kt:farbe rot -->[[Ziel]]<!-- /kt:farbe -->`), und teilen sie den Linktext, wird jedes Stück ein
 * eigener Link auf dasselbe Ziel (`**[[Ziel|fett]]** [[Ziel|und nicht]]`), den der Leser wieder zu einem Link fügt.
 * Leerraum am Rand des Texts nähme der Leser nicht auf (`[[Ziel| ]]` zeigte das Ziel): Am Rand trennt ihn
 * `schachtelung.ts` ab wie bei jeder Auszeichnung, Leerraum allein bleibt hier Text. Andere Textknoten: null.
 */
export function wikiTextKodieren(text: string, knoten: JSONContent): string | null {
  const marke = (knoten.marks ?? []).find((m) => m.type === 'link' && m.attrs?.schreibweise === 'wiki');
  if (!marke) return null;
  if (!text.trim()) return text;
  return wikiLinkSchreiben(String(marke.attrs?.href ?? ''), text);
}

// ---------- Auflösen und Öffnen ----------

/** Wiki-Ziel über den Kontext auflösen; ohne `linkAufloesen` nach Seitentitel über die Seitensuche. */
export function wikiZielAufloesen(kontext: EditorKontext, href: string): LinkZiel {
  if (kontext.linkAufloesen) return kontext.linkAufloesen(href);
  const { seite, anker } = zerlegen(href);
  if (!seite) return { art: 'seite', pfad: '', anker };
  if (istAdresse(seite)) return { art: 'extern', adresse: href };
  const treffer = kontext.seitenSuchen(seite);
  const passend = treffer.find((t) => t.titel.toLocaleLowerCase(sprache()) === seite.toLocaleLowerCase(sprache())) ?? treffer[0];
  return passend ? { art: 'seite', pfad: passend.pfad, anker } : { art: 'fehlt', ziel: seite };
}

/** Kann ein Wiki-Link dieses Ziel tragen? `#` trennt dort den Anker ab, auch im Pfad. */
function wikiTauglich(ziel: string): boolean {
  return !!ziel && !ziel.includes('#');
}

/**
 * Wiki-Ziel, das genau auf `seite` zeigt (FORMAT.md): ihr Titel, wenn er eindeutig auf sie auflöst (kein
 * Begriff und keine andere Seite gleichen Titels), sonst ihr Pfad ohne Endung (Ordnerseite: der Ordnerpfad, sonst
 * `Ordner/index`). Jeder Pfad gilt nur, wenn er auch auf sie auflöst: Begriffe und Titel gehen Pfaden vor, `Plan` kann
 * also der Titel einer anderen Seite sein. Den Pfad mit `.md` nimmt MarkdownCraft nicht, ein Wiki-Link `[[Plan.md]]` sähe
 * aus wie eine Adresse. null, wenn kein Wiki-Link sie treffen kann.
 */
export function seitenWikiZiel(kontext: EditorKontext, seite: SeitenTreffer): string | null {
  const trifft = (z: string) => {
    const ziel = wikiZielAufloesen(kontext, z);
    return ziel.art === 'seite' && ziel.pfad === seite.pfad && !ziel.anker;
  };
  const schluessel = begriffSchluessel(seite.titel);
  const gleichnamig = kontext.seitenSuchen(seite.titel).filter((t) => begriffSchluessel(t.titel) === schluessel);
  if (wikiTauglich(seite.titel) && trifft(seite.titel) && gleichnamig.every((t) => t.pfad === seite.pfad)) return seite.titel;
  const e = endung(seite.pfad);
  const pfade = new Set([seitenZielPfad(seite.pfad), e ? seite.pfad.slice(0, -e.length) : seite.pfad]);
  // Ohne Auflösung wie in der App (nur Titelsuche) lässt sich ein Pfad nicht gegenprüfen: Dann gilt der erste.
  for (const pfad of pfade) if (wikiTauglich(pfad) && (!kontext.linkAufloesen || trifft(pfad))) return pfad;
  return null;
}

/** Ziel eines Links auf eine Seite und wie es in der Datei steht (`wiki` für `[[...]]`, sonst ein relativer Link). */
export interface SeitenLink {
  href: string;
  schreibweise: 'wiki' | null;
}

/**
 * Link auf `seite` (mit Anker): der Wiki-Link aus `seitenWikiZiel`, und wo keiner sie trifft, ein relativer
 * Markdown-Link wie in der Unterseiten-Liste (`#` im Pfad kodiert). Eine Regel für Linkmenü und Ziehen.
 */
export function seitenLink(kontext: EditorKontext, seite: SeitenTreffer, anker?: string): SeitenLink {
  const ziel = seitenWikiZiel(kontext, seite);
  if (ziel !== null) return { href: wikiZiel(ziel, anker), schreibweise: 'wiki' };
  const weg = kontext.linkAufSeite(seite.pfad).replace(/#/g, '%23');
  return { href: anker ? `${weg}#${anker}` : weg, schreibweise: null };
}

/**
 * Link auf eine Seite oder Notiz aus dem Seitenbaum: eine Notiz im Ordner Handschrift (Blatt, Stapel, Heft)
 * als `~handschrift/...`, alles andere wie eine Seite (`seitenLink`). null, wenn kein Link die Notiz treffen kann.
 */
export function eintragLink(kontext: EditorKontext, eintrag: LinkEintrag): SeitenLink | null {
  if (!eintrag.handschrift) return seitenLink(kontext, { titel: eintrag.titel, pfad: eintrag.pfad, ort: '' });
  const ziel = handschriftWikiZiel(eintrag.pfad);
  return ziel !== null && wikiTauglich(ziel) ? { href: ziel, schreibweise: 'wiki' } : null;
}

/** Link als Inhalt zum Einfügen: ein Wiki-Link zeigt sein Ziel als Text (`[[Ziel]]`), ein relativer Link `text`. */
export function linkInhalt(schema: Schema, link: SeitenLink, text: string): Slice {
  const marke = schema.marks.link.create({ href: link.href, title: null, schreibweise: link.schreibweise });
  return new Slice(Fragment.from(schema.text(link.schreibweise === 'wiki' ? link.href : text, [marke])), 0, 0);
}

/** Darf ein Link ohne Ziel "Seite anlegen" anbieten (`EditorKontext.seitenAnlegbar`, ohne Angabe ja)? */
export function seitenAnlegbar(kontext: EditorKontext): boolean {
  return kontext.seitenAnlegbar?.() !== false;
}

/**
 * Öffnet einen Link über die Hülle. Wiki-Links lösen über `kontext.linkAufloesen` auf; fehlt das Ziel, bietet ein
 * kleines Menü an `an` (dem Link im DOM) "Seite anlegen" an, wo sich Seiten anlegen lassen, sonst meldet die Hülle
 * den Link. Einzige Regel für Klick und Menüs.
 */
/** Link im DOM eines Editors: Anker für das Angebot "Seite anlegen" und Signal des Editors, mit dem es schließt. */
export interface LinkStelle {
  element: HTMLElement;
  signal: AbortSignal;
}

export function linkOeffnen(kontext: EditorKontext, href: string, wiki: boolean, an?: LinkStelle | null, optionen?: LinkOeffnenOptionen): void {
  if (!href) return;
  const oeffnen = (ziel: string) => (optionen ? kontext.linkOeffnen(ziel, optionen) : kontext.linkOeffnen(ziel));
  if (!wiki) return oeffnen(href);
  const ziel = wikiZielAufloesen(kontext, href);
  switch (ziel.art) {
    case 'seite':
      return oeffnen(ziel.pfad ? kontext.linkAufSeite(ziel.pfad, ziel.anker) : `#${ziel.anker ?? ''}`);
    case 'handschrift':
      return oeffnen(kontext.linkAufSeite(ziel.pfad, ziel.seite === undefined ? undefined : String(ziel.seite)));
    case 'extern':
      return kontext.linkOeffnen(ziel.adresse);
    case 'fehlt':
      if (!seitenAnlegbar(kontext)) return oeffnen(href);
      return anlegenAnbieten(kontext, ziel.ziel, zerlegen(href).anker, an ?? null);
  }
}

let angebotSchliessen: (() => void) | null = null;

/** Kleines Menü am Link: "Seite anlegen: <Ziel>"; die neue Seite öffnet sich danach. */
function anlegenAnbieten(kontext: EditorKontext, titel: string, anker: string | undefined, an: LinkStelle | null): void {
  angebotSchliessen?.();
  const menue = element('div', 'kt-schwebend kt-menue kt-link-anlegen');
  menue.setAttribute('role', 'menu');
  const eintrag = menueEintragElement({ titel: T.link.seiteAnlegen(titel), symbol: 'fa-solid fa-file-circle-plus' });
  eintrag.setAttribute('role', 'menuitem');
  eintrag.title = T.link.zielFehlt;
  menue.append(eintrag);
  document.body.append(menue);
  const lage = an?.element.getBoundingClientRect();
  if (lage) platzieren(menue, lage);
  // Offen, bis es schließt oder der Editor des Links abgebaut wird; alles Angemeldete hängt daran.
  const offen = abgeleitet(an?.signal);
  const schliessen = () => offen.abort();
  beimAbbau(offen.signal, ebeneOeffnen(menue));
  beimAbbau(offen.signal, () => {
    menue.remove();
    if (angebotSchliessen === schliessen) angebotSchliessen = null;
  });
  schliessenBeiAussenklick(menue, schliessen, offen.signal, an?.element);
  angebotSchliessen = schliessen;
  eintrag.addEventListener('mousedown', (e) => e.preventDefault());
  eintrag.addEventListener('click', async () => {
    schliessen();
    const pfad = await kontext.seiteAnlegen(titel);
    if (pfad) kontext.linkOeffnen(kontext.linkAufSeite(pfad, anker));
  });
  eintrag.focus();
}

/** Ziel und Schreibweise eines Links im DOM des Editors. */
function linkImDom(link: HTMLElement): { href: string; wiki: boolean } {
  const wiki = link.dataset.schreibweise === 'wiki';
  return { href: (wiki ? link.getAttribute(WIKI_ZIEL_ATTRIBUT) : null) ?? link.getAttribute('href') ?? '', wiki };
}

/**
 * Klick auf Links: mit Mod-Taste oder im Lesemodus öffnen, nie den Browser weiterleiten. Mit Tabs der Hülle
 * öffnet der Mittelklick eine Seite in einem neuen Tab, beim Lesen auch der Klick mit Mod-Taste.
 */
export function linkKlick(kontext: EditorKontext) {
  return Extension.create({
    name: 'linkKlick',
    addProseMirrorPlugins() {
      // Das Angebot "Seite anlegen" schließt mit dem Abbau des Editors; es hängt an einem Link in dessen DOM.
      const stelle = (element: HTMLElement): LinkStelle => ({ element, signal: editorSignal(this.editor) });
      return [
        new Plugin({
          key: new PluginKey('ktLinkKlick'),
          props: {
            handleDOMEvents: {
              click: (view, event) => {
                const link = (event.target as HTMLElement | null)?.closest?.('a');
                if (!link || !view.dom.contains(link)) return false;
                event.preventDefault();
                const mod = plattform === 'mac' ? event.metaKey : event.ctrlKey;
                if (view.editable && !mod) return false;
                const { href, wiki } = linkImDom(link);
                const neuerTab = !view.editable && mod && !!kontext.neuerTabMoeglich?.();
                linkOeffnen(kontext, href, wiki, stelle(link), neuerTab ? { neuerTab } : undefined);
                return true;
              },
              auxclick: (view, event) => {
                const link = (event.target as HTMLElement | null)?.closest?.('a');
                if (event.button !== 1 || !link || !view.dom.contains(link) || !kontext.neuerTabMoeglich?.()) return false;
                event.preventDefault();
                const { href, wiki } = linkImDom(link);
                linkOeffnen(kontext, href, wiki, stelle(link), { neuerTab: true });
                return true;
              },
              mousedown: (view, event) => {
                // Mittelklick auf einen Link: kein Rollen per Mausrad und kein Einfügen der Auswahl.
                if (event.button !== 1 || !kontext.neuerTabMoeglich?.()) return false;
                const link = (event.target as HTMLElement | null)?.closest?.('a');
                if (!link || !view.dom.contains(link)) return false;
                event.preventDefault();
                return true;
              },
            },
          },
        }),
      ];
    },
  });
}

// ---------- Darstellung ----------

const DARSTELLUNG = new PluginKey<DecorationSet>('ktLinkDarstellung');

type LinkArt = 'intern' | 'extern' | 'fehlt';

interface LinkBereich {
  von: number;
  bis: number;
  marke: PMMarke;
}

/** Zusammenhängende Bereiche je Link in den Blöcken [von, bis) der obersten Ebene (ein Link kann aus mehreren Textknoten bestehen). */
function linkBereiche(doc: PMKnoten, von: number, bis: number): LinkBereich[] {
  const bereiche: LinkBereich[] = [];
  knotenInBloecken(doc, von, bis, (knoten, pos) => {
    if (!knoten.isText) return;
    const marke = knoten.marks.find((m) => m.type.name === 'link');
    if (!marke) return;
    const letzter = bereiche[bereiche.length - 1];
    if (letzter && letzter.bis === pos && letzter.marke.eq(marke)) letzter.bis = pos + knoten.nodeSize;
    else bereiche.push({ von: pos, bis: pos + knoten.nodeSize, marke });
  });
  return bereiche;
}

/** Domain einer Adresse für den Hinweis beim Überfahren; bei `mailto:` die Adresse selbst. */
export function domainVon(adresse: string): string {
  if (/^mailto:/i.test(adresse)) return adresse.slice(7);
  try {
    return new URL(adresse).hostname || adresse;
  } catch {
    return adresse;
  }
}

function artVon(kontext: EditorKontext, marke: PMMarke): { art: LinkArt; adresse?: string } {
  const href = String(marke.attrs.href ?? '');
  if (marke.attrs.schreibweise !== 'wiki') return istAdresse(href) ? { art: 'extern', adresse: href } : { art: 'intern' };
  if (!kontext.linkAufloesen) return { art: 'intern' };
  const ziel = kontext.linkAufloesen(href);
  if (ziel.art === 'fehlt') return { art: 'fehlt' };
  return ziel.art === 'extern' ? { art: 'extern', adresse: ziel.adresse } : { art: 'intern' };
}

function dekorationen(kontext: EditorKontext, doc: PMKnoten, von: number, bis: number): Decoration[] {
  const liste: Decoration[] = [];
  for (const b of linkBereiche(doc, von, bis)) {
    const { art, adresse } = artVon(kontext, b.marke);
    if (art === 'fehlt') liste.push(Decoration.inline(b.von, b.bis, { class: 'kt-link-fehlt', title: T.link.zielFehlt }));
    if (art !== 'extern' || !adresse) continue;
    if (!b.marke.attrs.title) liste.push(Decoration.inline(b.von, b.bis, { title: domainVon(adresse) }));
    liste.push(
      Decoration.widget(b.bis, () => symbol('fa-solid fa-arrow-up-right-from-square kt-link-pfeil'), {
        side: -1,
        ignoreSelection: true,
        key: `kt-link-pfeil-${adresse}`,
      }),
    );
  }
  return liste;
}

const alleDekorationen = (kontext: EditorKontext, doc: PMKnoten): DecorationSet =>
  DecorationSet.create(doc, dekorationen(kontext, doc, 0, doc.content.size));

/** Darstellung neu bestimmen (etwa nachdem Seiten oder Begriffe sich geändert haben). */
export function linkDarstellungErneuern(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(DARSTELLUNG, true).setMeta('addToHistory', false));
}

/** Kennzeichnet fehlende Ziele und externe Links; geänderte Blöcke bei jeder Änderung neu, alle bei Fokus und auf Zuruf. */
export function linkDarstellung(kontext: EditorKontext) {
  return Extension.create({
    name: 'linkDarstellung',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key: DARSTELLUNG,
          state: {
            init: (_konfig, state: EditorState) => alleDekorationen(kontext, state.doc),
            apply: (tr, alt) => {
              if (tr.getMeta(DARSTELLUNG)) return alleDekorationen(kontext, tr.doc);
              if (!tr.docChanged) return alt;
              return dekorationenNachfuehren(alt, tr.doc, geaenderteBloecke(tr.before, tr.doc), (von, bis) => dekorationen(kontext, tr.doc, von, bis));
            },
          },
          props: {
            decorations: (state) => DARSTELLUNG.getState(state),
            handleDOMEvents: {
              focus: (view) => {
                linkDarstellungErneuern(view);
                return false;
              },
            },
          },
        }),
      ];
    },
  });
}
