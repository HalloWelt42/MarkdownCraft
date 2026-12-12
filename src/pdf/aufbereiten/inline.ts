/**
 * Inhalt eines Absatzes: Text mit Auszeichnungen, Verweise, Fußnoten, Formeln, Statusmarken, Bilder im Text.
 * Benachbarte Textknoten mit demselben Link werden ein Verweis; Verweise ohne Ziel im PDF werden Text.
 */
import type { JSONContent } from '@tiptap/core';
import type { FarbName } from '../../themen/schemata';
import type { Auszeichnung, Inline, TextLauf } from '../modell';
import { attr, textVon, type Arbeit } from './arbeit';
import { formelAufbereiten } from './formel';
import { nurMarken } from '../../markdown/fussnoten';
import { bildImTextAufbereiten } from './medien';

type Marke = NonNullable<JSONContent['marks']>[number];

const AUSZEICHNUNGEN: Record<string, Auszeichnung> = {
  bold: 'fett',
  italic: 'kursiv',
  strike: 'durch',
  underline: 'unter',
  code: 'code',
  superscript: 'hoch',
  subscript: 'tief',
};

function linkMarke(k: JSONContent): Marke | undefined {
  return k.marks?.find((m) => m.type === 'link');
}

function textLauf(k: JSONContent): TextLauf {
  const lauf: TextLauf = { art: 'text', text: k.text ?? '' };
  const s: Auszeichnung[] = [];
  for (const marke of k.marks ?? []) {
    const auszeichnung = AUSZEICHNUNGEN[marke.type];
    if (auszeichnung) s.push(auszeichnung);
    else if (marke.type === 'highlight') lauf.mark = `mark-${(marke.attrs?.color as string | null) ?? 'gelb'}` as FarbName;
    else if (marke.type === 'textfarbe' && marke.attrs?.farbe) lauf.farbe = `farbe-${marke.attrs.farbe as string}` as FarbName;
  }
  if (s.length) lauf.s = s;
  return lauf;
}

function entschluesselt(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

type LinkZiel = { anker?: string; adresse?: string; begriff?: string };

/**
 * Ziel eines Links im PDF: Sprung zu einer vorhandenen Überschrift, Adresse oder nichts (nur Text). Führt ein
 * Wiki-Link über einen Begriff, ist er zugleich eine Fundstelle des Begriffs im Glossar; ohne anderes Ziel springt
 * er dorthin.
 */
function linkZiel(marke: Marke, arbeit: Arbeit): LinkZiel | null {
  const href = String(marke.attrs?.href ?? '');
  const wiki = marke.attrs?.schreibweise === 'wiki';
  const ziel = !wiki && href.startsWith('#') ? href : arbeit.umgebung.verweis(href, wiki);
  const gefunden = wiki ? arbeit.umgebung.begriff?.(entschluesselt(href)) : null;
  const begriff = gefunden ? { begriff: arbeit.begriffKennung(gefunden.name, gefunden.beschreibung) } : {};
  if (!ziel) return gefunden ? begriff : null;
  if (!ziel.startsWith('#')) return { adresse: ziel, ...begriff };
  const anker = entschluesselt(ziel.slice(1));
  if (arbeit.anker.has(anker)) return { anker, ...begriff };
  return gefunden ? begriff : null;
}

async function fussnote(id: string, arbeit: Arbeit): Promise<Inline> {
  const text = arbeit.fussnoten.get(id) ?? '';
  if (arbeit.fussnotenGesetzt.has(id)) return { art: 'fussnote', id, erste: false, inhalt: [] };
  arbeit.fussnotenGesetzt.add(id);
  return { art: 'fussnote', id, erste: true, inhalt: await inlineAufbereiten(arbeit.umgebung.inline(text), arbeit) };
}

async function einzeln(k: JSONContent, arbeit: Arbeit): Promise<Inline[]> {
  switch (k.type) {
    case 'text':
      return [textLauf(k)];
    case 'hardBreak':
      return [{ art: 'umbruch' }];
    case 'inlineMath':
      return [await formelAufbereiten(attr(k, 'latex', ''), Boolean(k.attrs?.doppelt), arbeit)];
    case 'status':
      return [{ art: 'status', text: attr(k, 'text', ''), farbe: attr(k, 'farbe', 'grau') }];
    case 'bildImText': {
      const bild = await bildImTextAufbereiten(k, arbeit);
      return bild ? [bild] : [];
    }
    case 'rohtext': {
      const quelle = attr(k, 'quelle', '');
      const ids = nurMarken(quelle);
      if (ids?.every((id) => arbeit.fussnoten.has(id))) {
        const marken: Inline[] = [];
        for (const id of ids) marken.push(await fussnote(id, arbeit));
        return marken;
      }
      return [{ art: 'text', text: quelle }];
    }
    default: {
      const text = textVon(k) || String(k.attrs?.text ?? k.attrs?.emoji ?? '');
      return text ? [{ art: 'text', text }] : [];
    }
  }
}

async function folge(knoten: JSONContent[], arbeit: Arbeit): Promise<Inline[]> {
  const teile: Inline[] = [];
  for (const k of knoten) teile.push(...(await einzeln(k, arbeit)));
  return teile;
}

function gleicherLink(a: Marke | undefined, b: Marke | undefined): boolean {
  return !!a && !!b && a.attrs?.href === b.attrs?.href && a.attrs?.schreibweise === b.attrs?.schreibweise;
}

export async function inlineAufbereiten(knoten: JSONContent[] | undefined, arbeit: Arbeit): Promise<Inline[]> {
  const liste = knoten ?? [];
  const ergebnis: Inline[] = [];
  for (let i = 0; i < liste.length; ) {
    const marke = linkMarke(liste[i]);
    let ende = i + 1;
    while (marke && ende < liste.length && gleicherLink(marke, linkMarke(liste[ende]))) ende++;
    const inhalt = await folge(liste.slice(i, ende), arbeit);
    const ziel = marke ? linkZiel(marke, arbeit) : null;
    if (ziel && inhalt.length) ergebnis.push({ art: 'link', ...ziel, inhalt });
    else ergebnis.push(...inhalt);
    i = ende;
  }
  return ergebnis;
}
