/**
 * Eingefügte Bilder als Daten-Adresse (`data:image/png;base64,...`, etwa aus Webseiten oder Büroprogrammen)
 * werden als Anhang der Seite abgelegt; das Markdown verweist danach auf die Datei statt den Inhalt zu tragen.
 */
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { MedienDienst } from './dienst';
import { KNOTEN } from './knoten/namen';

const SCHLUESSEL = new PluginKey('ktDatenbilder');
const BILD_KNOTEN: readonly string[] = [KNOTEN.bild, KNOTEN.bildImText];
const DATEN_ADRESSE = /^data:([\w.+-]+\/[\w.+-]+)?((?:;[\w-]+=[^;,]*)*)(;base64)?,/i;

const ENDUNG_NACH_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
};

export function istDatenAdresse(src: string): boolean {
  return DATEN_ADRESSE.test(src);
}

/** Datei aus einer Daten-Adresse; null, wenn sie kein Bild ist oder sich nicht lesen lässt. */
export function dateiAusDatenAdresse(adresse: string, stamm = 'bild'): File | null {
  const kopf = DATEN_ADRESSE.exec(adresse);
  const mime = (kopf?.[1] ?? '').toLowerCase();
  const endung = ENDUNG_NACH_MIME[mime];
  if (!kopf || !endung) return null;
  const rest = adresse.slice(kopf[0].length);
  try {
    const bytes = kopf[3] ? Uint8Array.from(atob(rest.replace(/\s+/g, '')), (z) => z.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(rest));
    return new File([bytes as BlobPart], `${stamm}.${endung}`, { type: mime });
  } catch {
    return null;
  }
}

export type Bereich = [von: number, bis: number];

function istEinfuegen(tr: Transaction): boolean {
  return ['paste', 'drop'].includes(String(tr.getMeta('uiEvent')));
}

/** Bereiche im Ergebnis, die Einfügen oder Ablegen neu geschrieben hat (über spätere Schritte abgebildet). */
export function eingefuegteBereiche(transaktionen: readonly Transaction[]): Bereich[] {
  let bereiche: Bereich[] = [];
  for (const tr of transaktionen) {
    bereiche = bereiche.map(([von, bis]) => [tr.mapping.map(von, -1), tr.mapping.map(bis, 1)]);
    if (!istEinfuegen(tr)) continue;
    tr.mapping.maps.forEach((schritt, index) => {
      const rest = tr.mapping.slice(index + 1);
      schritt.forEach((_alt, _altEnde, von, bis) => bereiche.push([rest.map(von, -1), rest.map(bis, 1)]));
    });
  }
  return bereiche;
}

/** Verschiedene Daten-Adressen in Bildknoten der Bereiche; vorhandene Bilder außerhalb bleiben unberührt. */
export function datenAdressenIn(doc: PMNode, bereiche: Bereich[]): string[] {
  const gefunden = new Set<string>();
  for (const [von, bis] of bereiche) {
    doc.nodesBetween(Math.max(0, von), Math.min(doc.content.size, bis), (knoten) => {
      const src = String(knoten.attrs.src ?? '');
      if (BILD_KNOTEN.includes(knoten.type.name) && istDatenAdresse(src)) gefunden.add(src);
    });
  }
  return [...gefunden];
}

/** Ersetzt in allen Bildknoten die Daten-Adresse durch den Verweis auf die abgelegte Datei. */
export function adresseErsetzen(editor: Editor, alt: string, verweis: string): void {
  const { tr } = editor.state;
  editor.state.doc.descendants((knoten, pos) => {
    if (BILD_KNOTEN.includes(knoten.type.name) && knoten.attrs.src === alt) tr.setNodeAttribute(pos, 'src', verweis);
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

async function ablegenUndErsetzen(editor: Editor, dienst: MedienDienst, adressen: string[]): Promise<void> {
  for (const adresse of adressen) {
    const datei = dateiAusDatenAdresse(adresse);
    if (!datei) continue;
    const verweis = await dienst.ablegen(datei);
    if (verweis && !editor.isDestroyed) adresseErsetzen(editor, adresse, verweis);
  }
}

export function datenbilderErweiterung(dienst: MedienDienst) {
  return Extension.create({
    name: 'datenbilder',
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin({
          key: SCHLUESSEL,
          appendTransaction: (transaktionen, _vorher, nachher) => {
            if (!editor.isEditable || !transaktionen.some(istEinfuegen)) return null;
            const adressen = datenAdressenIn(nachher.doc, eingefuegteBereiche(transaktionen));
            // Erst nach dieser Transaktion ablegen; das Ergebnis kommt später als eigene Änderung.
            if (adressen.length > 0) queueMicrotask(() => void ablegenUndErsetzen(editor, dienst, adressen));
            return null;
          },
        }),
      ];
    },
  });
}
