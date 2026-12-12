/**
 * Dateien aus Zwischenablage, Ablegen oder Dateiauswahl als Anhang der Seite speichern und als passenden
 * Knoten einfügen: Bild, Video, Audio, PDF, sonst eine Anhangkarte. Eine SVG-Datei wird beim Ablegen und Einfügen
 * ein SVG-Block (siehe `svgWeg`). Beim Ablegen landen sie dort, wo die Ablagelinie stand (editor/ziehen),
 * sonst an der Textstelle.
 */
import type { Editor, EditorEvents, JSONContent } from '@tiptap/core';
import FileHandler from '@tiptap/extension-file-handler';
import { Fragment, Slice } from '@tiptap/pm/model';
import { nurTextAn } from '../../textstelle';
import { bloeckeEinfuegen } from '../../ziehen';
import type { Ablage } from '../../ziehen/ablage';
import { svgFuerBlock } from '../../../integration/svg/uebernehmen';
import { groesseText, TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { SVG_KNOTEN } from '../bloecke/svg/name';
import { artAusDatei, endungVon, istSkizze, istZeichnung, type MedienArt } from './dateiarten';
import type { MedienDienst } from './dienst';
import { KNOTEN } from './knoten/namen';

const M = TEXTE_MEDIEN.meldung;

function ohneEndung(name: string): string {
  const punkt = name.lastIndexOf('.');
  return punkt > 0 ? name.slice(0, punkt) : name;
}

/** Knoten für eine abgelegte Datei; `art` erzwingt etwa "datei" für den Slash-Eintrag "Datei". */
export function knotenFuerDatei(datei: File, verweis: string, art: MedienArt = artAusDatei(datei)): JSONContent {
  const titel = ohneEndung(datei.name);
  switch (art) {
    case 'bild':
      return { type: KNOTEN.bild, attrs: { src: verweis, alt: titel } };
    case 'video':
      return { type: KNOTEN.video, attrs: { src: verweis, titel } };
    case 'audio':
      return { type: KNOTEN.audio, attrs: { src: verweis, titel } };
    case 'pdf':
      return { type: KNOTEN.pdf, attrs: { src: verweis, titel } };
    default:
      return { type: KNOTEN.anhang, attrs: { href: verweis, name: datei.name, groesse: datei.size } };
  }
}

function alsBildImText(knoten: JSONContent): JSONContent {
  if (knoten.type !== KNOTEN.bild) return knoten;
  return { type: KNOTEN.bildImText, attrs: { src: knoten.attrs?.src ?? '', alt: knoten.attrs?.alt ?? '', titel: '' } };
}

/** Was aus einer SVG-Datei wird: ein SVG-Block ohne Datei in der Ablage oder eine Datei, wenn nötig mit eigener Art. */
type SvgWeg = { weg: 'block'; knoten: JSONContent } | { weg: 'datei'; art?: MedienArt };

function istSvgDatei(datei: File): boolean {
  return datei.type.toLowerCase() === 'image/svg+xml' || endungVon(datei.name) === 'svg';
}

/**
 * Kommt eine SVG-Datei als SVG-Block in Frage? Nur ohne gewählte Art (Ablegen, Einfügen; "/bild" bleibt ein Bild),
 * nicht dort, wo nur Text stehen darf (Tabellenzelle), und nie bei Skizzen und Zeichnungen, die ihre Datei brauchen.
 */
function svgBlockMoeglich(editor: Editor, datei: File, art: MedienArt | undefined, nurText: boolean): boolean {
  return art === undefined && !nurText && Boolean(editor.schema.nodes[SVG_KNOTEN])
    && istSvgDatei(datei) && !istSkizze(datei.name) && !istZeichnung(datei.name);
}

/**
 * SVG-Datei als SVG-Block: bis zur eingestellten Größe der bereinigte, geordnete Code als Block, damit
 * man die Grafik in der Seite bearbeiten kann. Größere Dateien bleiben Bilddateien, weil ihr Code die Seite
 * aufblähen würde (Laden, Suchen, Abgleich); ebenso Dateien, aus denen die Bereinigung Sichtbares nehmen müsste
 * (der Block zeigte weniger als die Datei). Eine Datei ohne lesbare SVG-Grafik kommt als Anhang, so geht nichts
 * verloren. Jedes Mal mit einer Meldung, warum. Grenze 0 heißt: SVG-Dateien bleiben immer Bilddateien.
 */
async function svgWeg(datei: File, dienst: MedienDienst): Promise<SvgWeg> {
  const grenze = dienst.svgBlockBisBytes();
  if (grenze <= 0) return { weg: 'datei' };
  if (datei.size > grenze) {
    dienst.melden(M.svgZuGross(datei.name, groesseText(grenze)));
    return { weg: 'datei' };
  }
  let text: string;
  try {
    text = await datei.text();
  } catch {
    return { weg: 'datei' };
  }
  const uebernahme = svgFuerBlock(text);
  switch (uebernahme.art) {
    case 'unlesbar':
      dienst.melden(M.svgNichtLesbar(datei.name));
      return { weg: 'datei', art: 'datei' };
    case 'verlust':
      dienst.melden(M.svgMitVerlust(datei.name));
      return { weg: 'datei' };
    case 'block':
      return { weg: 'block', knoten: { type: SVG_KNOTEN, attrs: { quelltext: uebernahme.quelltext } } };
  }
}

/** Knoten für eine Datei: SVG-Block oder abgelegte Datei; null, wenn das Ablegen scheiterte (Meldung ist erfolgt). */
async function knotenAusDatei(editor: Editor, dienst: MedienDienst, datei: File, art: MedienArt | undefined, nurText: boolean): Promise<JSONContent | null> {
  let dateiArt = art;
  if (svgBlockMoeglich(editor, datei, art, nurText)) {
    const weg = await svgWeg(datei, dienst);
    if (weg.weg === 'block') return weg.knoten;
    dateiArt = weg.art;
  }
  const verweis = await dienst.ablegen(datei);
  return verweis ? knotenFuerDatei(datei, verweis, dateiArt) : null;
}

function imDokument(editor: Editor, pos: number): number {
  return Math.min(Math.max(0, pos), editor.state.doc.content.size);
}

/**
 * Legt alle Dateien nacheinander ab und fügt die gelungenen ein: an der Textstelle `ort` oder, als Ablage der Art
 * `block`, an der Grenze zwischen zwei Blöcken in der Hülle, die dort nötig ist (eine neue Spalte zwischen Spalten).
 * Ändert sich das Dokument, während die Dateien gespeichert werden, wandert die Stelle mit.
 */
export async function dateienEinfuegen(editor: Editor, dienst: MedienDienst, dateien: File[], ort: number | Ablage, art?: MedienArt): Promise<void> {
  const ziel: Ablage = typeof ort === 'number' ? { pos: ort, art: 'text' } : { ...ort };
  const nurText = ziel.art === 'text' && nurTextAn(editor.state.doc.resolve(imDokument(editor, ziel.pos)));
  const nachfuehren = ({ transaction }: EditorEvents['transaction']) => (ziel.pos = transaction.mapping.map(ziel.pos));
  editor.on('transaction', nachfuehren);
  const knoten: JSONContent[] = [];
  try {
    for (const datei of dateien) {
      const k = await knotenAusDatei(editor, dienst, datei, art, nurText);
      if (k) knoten.push(k);
    }
  } finally {
    editor.off('transaction', nachfuehren);
  }
  if (knoten.length === 0 || editor.isDestroyed) return;
  const pos = imDokument(editor, ziel.pos);
  if (ziel.art === 'block') {
    const bloecke = new Slice(Fragment.from(knoten.map((k) => editor.schema.nodeFromJSON(k))), 0, 0);
    editor.view.dispatch(bloeckeEinfuegen(editor.state.tr, pos, bloecke).scrollIntoView());
    editor.commands.focus();
    return;
  }
  // Wo nur ein Absatz stehen darf (Tabellenzelle), kommen Bilder als Bild im Text.
  const imText = nurTextAn(editor.state.doc.resolve(pos));
  editor.chain().focus().insertContentAt(pos, imText ? knoten.map(alsBildImText) : knoten).run();
}

/** Text aus Büroprogrammen kommt mit einem Bild seiner selbst; dann gilt der Text, nicht das Bild. */
export function istTextMitBild(html: string | undefined): boolean {
  if (!html) return false;
  return !/<img\b/i.test(html) && html.replace(/<[^>]*>/g, '').trim().length > 0;
}

export function ablegenErweiterung(dienst: MedienDienst) {
  return FileHandler.extend({
    // Eine Datei von außen wird ein Medium als Block: Linie und Ablage beim Ziehen richten sich danach (editor/ziehen).
    onBeforeCreate() {
      const ablage = this.editor.storage.ktAblage;
      if (ablage) ablage.dateiVorlage = (schema) => schema.nodes[KNOTEN.anhang].create();
    },
  }).configure({
    // Dort, wo beim Ziehen die Ablagelinie stand (editor/ziehen), sonst an der Textstelle des Pakets.
    onDrop: (editor, dateien, pos) => {
      const grenze = editor.storage.ktAblage?.dateiZiel ?? null;
      void dateienEinfuegen(editor, dienst, dateien, grenze === null ? pos : { pos: grenze, art: 'block' });
    },
    onPaste: (editor, dateien, html) => {
      if (istTextMitBild(html)) {
        editor.view.pasteHTML(html ?? '');
        return;
      }
      void dateienEinfuegen(editor, dienst, dateien, editor.state.selection.from);
    },
  });
}
