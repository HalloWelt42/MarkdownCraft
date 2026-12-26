/**
 * Schema der Medienknoten: Bild, Video, Audio, PDF, Anhang, Tonnotiz, Einbettung und Bild im Text.
 * Ansichten und Markdown kommen aus eigenen Modulen; hier stehen nur Form, Attribute und HTML.
 */
import { Node, mergeAttributes, type NodeViewRenderer } from '@tiptap/core';
import { KNOTEN } from './namen';
import { listenAttribut, textAttribut, titelAttribute, zahlAttribut } from './attribute';
import { anhangSchreiben, einbettungSchreiben, medienSchreiben, tonnotizSchreiben } from './medienzeile';
import { bildSchreiben } from '../schreibweise';

/** Die Ansicht wird beim Zusammenstellen des Pakets gesetzt; ohne sie zeigt der Editor die HTML-Form. */
export interface MedienOptionen {
  ansicht: NodeViewRenderer | null;
}

export function ansichtAus(optionen: MedienOptionen): NodeViewRenderer | null {
  return optionen.ansicht && typeof document !== 'undefined' ? optionen.ansicht : null;
}

const blockGrundlage = {
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  isolating: true,
} as const;

export const BildKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.bild,
  ...blockGrundlage,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    src: { default: '', parseHTML: (el) => el.querySelector('img')?.getAttribute('src') ?? el.getAttribute('src') ?? '' },
    alt: { default: '', parseHTML: (el) => el.querySelector('img')?.getAttribute('alt') ?? el.getAttribute('alt') ?? '' },
    ...titelAttribute(),
    /** Breite in Pixeln (`width=300px` im Titel, aus `<img width="300">`); keine Stufe der Größenwahl. */
    pixelBreite: textAttribut('pixel-breite'),
  }),
  parseHTML: () => [{ tag: 'figure[data-kt-bild]' }, { tag: 'img[src]' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const bild = ['img', { src: node.attrs.src, alt: node.attrs.alt }];
    const huelle = mergeAttributes(HTMLAttributes, { 'data-kt-bild': '', class: 'kt-bild' });
    delete huelle.src;
    delete huelle.alt;
    return node.attrs.unterschrift ? ['figure', huelle, bild, ['figcaption', {}, node.attrs.unterschrift]] : ['figure', huelle, bild];
  },
  renderMarkdown: (knoten) => medienSchreiben(knoten),
  addNodeView() {
    return ansichtAus(this.options);
  },
});

function abspielKnoten(name: typeof KNOTEN.video | typeof KNOTEN.audio) {
  return Node.create<MedienOptionen>({
    name,
    ...blockGrundlage,
    addOptions: () => ({ ansicht: null }),
    addAttributes: () => ({
      src: { default: '', parseHTML: (el) => el.getAttribute('src') ?? el.querySelector('source')?.getAttribute('src') ?? '' },
      titel: { default: '', parseHTML: (el) => el.getAttribute('title') ?? '' },
      ...titelAttribute(),
    }),
    parseHTML: () => [{ tag: `${name}[src]` }, { tag: `${name}:has(source[src])` }],
    renderHTML: ({ node, HTMLAttributes }) => {
      const attribute = mergeAttributes(HTMLAttributes, { src: node.attrs.src, title: node.attrs.titel || null, controls: 'true', preload: 'metadata' });
      delete attribute.titel;
      return [name, attribute];
    },
    renderMarkdown: (knoten) => medienSchreiben(knoten),
    addNodeView() {
      return ansichtAus(this.options);
    },
  });
}

export const VideoKnoten = abspielKnoten(KNOTEN.video);
export const AudioKnoten = abspielKnoten(KNOTEN.audio);

export const PdfKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.pdf,
  ...blockGrundlage,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    src: { default: '', parseHTML: (el) => el.getAttribute('data-kt-src') ?? '' },
    titel: textAttribut('titel', ''),
    ...titelAttribute(),
  }),
  parseHTML: () => [{ tag: 'div[data-kt-pdf]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-kt-pdf': '', 'data-kt-src': node.attrs.src }),
    ['a', { href: node.attrs.src }, node.attrs.titel || node.attrs.src],
  ],
  renderMarkdown: (knoten) => medienSchreiben(knoten),
  addNodeView() {
    return ansichtAus(this.options);
  },
});

export const AnhangKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.anhang,
  ...blockGrundlage,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    href: { default: '', parseHTML: (el) => el.querySelector('a')?.getAttribute('href') ?? '' },
    name: { default: '', parseHTML: (el) => el.querySelector('a')?.textContent ?? '' },
    /** Größe in Bytes, nur bekannt nach dem Ablegen; steht nicht im Markdown. */
    groesse: zahlAttribut('groesse'),
    weitere: listenAttribut('weitere'),
  }),
  parseHTML: () => [{ tag: 'div[data-kt-anhang]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-kt-anhang': '' }),
    ['a', { href: node.attrs.href }, node.attrs.name || node.attrs.href],
  ],
  renderMarkdown: (knoten) => anhangSchreiben(knoten),
  addNodeView() {
    return ansichtAus(this.options);
  },
});

/** Aufnahme aus der Vertonung: Verweis `~tonnotizen/<Kennung>`, Ton und Text liegen dort. */
export const TonnotizKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.tonnotiz,
  ...blockGrundlage,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    ziel: { default: '', parseHTML: (el) => el.querySelector('a')?.getAttribute('href') ?? '' },
    name: { default: '', parseHTML: (el) => el.querySelector('a')?.textContent ?? '' },
    weitere: listenAttribut('weitere'),
  }),
  parseHTML: () => [{ tag: 'div[data-kt-tonnotiz]' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const huelle = mergeAttributes(HTMLAttributes, { 'data-kt-tonnotiz': '' });
    delete huelle.ziel;
    delete huelle.name;
    return ['div', huelle, ['a', { href: node.attrs.ziel }, node.attrs.name || node.attrs.ziel]];
  },
  renderMarkdown: (knoten) => tonnotizSchreiben(knoten),
  addNodeView() {
    return ansichtAus(this.options);
  },
});

export const EinbettungKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.einbettung,
  ...blockGrundlage,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    url: { default: '', parseHTML: (el) => el.querySelector('a')?.getAttribute('href') ?? '' },
    titel: { default: '', parseHTML: (el) => el.querySelector('a')?.textContent ?? '' },
    ...titelAttribute(),
  }),
  parseHTML: () => [{ tag: 'div[data-kt-einbettung]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-kt-einbettung': '' }),
    ['a', { href: node.attrs.url }, node.attrs.titel || node.attrs.url],
  ],
  renderMarkdown: (knoten) => einbettungSchreiben(knoten),
  addNodeView() {
    return ansichtAus(this.options);
  },
});

/** Bild mitten im Text (`Text ![a](b) Text`): bleibt wörtlich in seiner Schreibweise. */
export const BildImTextKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.bildImText,
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  selectable: true,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    src: { default: '', parseHTML: (el) => el.getAttribute('src') ?? '' },
    alt: { default: '', parseHTML: (el) => el.getAttribute('alt') ?? '' },
    titel: { default: '', parseHTML: (el) => el.getAttribute('title') ?? '' },
  }),
  // Bilder mitten in einem Absatz (auch aus eingefügtem HTML) bleiben im Text; allein stehende werden zum Block.
  parseHTML: () => [{ tag: 'img[data-kt-im-text]', priority: 60 }, { tag: 'img[src]', context: 'paragraph/', priority: 55 }],
  renderHTML: ({ node }) => ['img', { src: node.attrs.src, alt: node.attrs.alt, title: node.attrs.titel || null, 'data-kt-im-text': '', class: 'kt-bild-im-text' }],
  markdownTokenName: 'image',
  parseMarkdown: (token, helpers) =>
    helpers.createNode(KNOTEN.bildImText, { src: token.href ?? '', alt: token.text ?? '', titel: token.title ?? '' }),
  renderMarkdown: (knoten) => bildSchreiben(String(knoten.attrs?.alt ?? ''), String(knoten.attrs?.src ?? ''), String(knoten.attrs?.titel ?? '')),
  addNodeView() {
    return ansichtAus(this.options);
  },
});
