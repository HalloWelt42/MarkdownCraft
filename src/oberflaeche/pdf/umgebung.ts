/**
 * Umgebung der PDF-Aufbereitung in der App: Anhänge über den Dokument-Kern, Verweise wie beim Drucken, Begriffe aus
 * der Begriffsliste, Diagramme im hellen Schema für den Satz gezeichnet, Bilder über Canvas gewandelt, Formeln als
 * deutscher Sprachtext, Schriften aus Grafiken als TTF, Handschrift-Notizen als ihr Bild, Karten aus eigenen
 * Diensten mit ihrem abgelegten Bild. Nichts davon zeigt Meldungen; was nicht geht, steht im Exportbericht.
 */
import type { EditorKontext } from '../../editor/vertrag';
import type { Dokumentmodell } from '../../editor/modell';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { diagrammZeichnen } from '../../integration/mermaid/zeichnen';
import type { AufbereitungsUmgebung, DienstkarteImSatz } from '../../pdf/aufbereiten';
import { rasterKopf } from '../../pdf/aufbereiten/raster';
import { anwenden } from '../../themen/darstellung';
import { formelSprechen } from '../../integration/formel/sprache';
import { verweisImDruck } from '../druck/verweise';
import { begriffeDienst, zielAufloesen } from '../dienste/begriffe.svelte';
import { gleicherBegriff } from '../../kern/begriffe/tabelle';
import { dokumente } from '../../kern/dokument.svelte';
import { satzBild } from '../../handschrift/satzbild';

/** Begriff, über den ein Wiki-Link führt, mit seiner Beschreibung; null für Links direkt auf eine Seite. */
function begriffVon(href: string): { name: string; beschreibung: string } | null {
  const ziel = zielAufloesen(href, dokumente.zustand.aktuell?.pfad);
  const ueber = ziel.art === 'fehlt' ? undefined : ziel.ueber;
  if (!ueber) return null;
  const begriff = begriffeDienst.liste().find((b) => gleicherBegriff(b, ueber));
  return begriff ? { name: begriff.name, beschreibung: begriff.beschreibung } : null;
}

/** WOFF2 aus einer Grafik in TTF; der Dekoder wird erst beim ersten Bedarf geladen. */
async function schriftWandeln(woff2: Uint8Array): Promise<Uint8Array | null> {
  const { default: entpacken } = await import('woff2-encoder/decompress');
  return entpacken(woff2);
}

/** Zeichnet ein Diagramm für den Satz in den Farben des hellen Schemas, ausgelegt auf die Satzbreite. */
async function diagrammFuerSatz(code: string, breitePx: number): Promise<string | null> {
  const farben = document.createElement('div');
  farben.hidden = true;
  anwenden({ ...einstellungen, farbschema: 'hell' }, false, farben);
  document.body.append(farben);
  try {
    const ergebnis = await diagrammZeichnen(code, { dunkel: false, farbWurzel: farben, satz: { breitePx } });
    return ergebnis.art === 'grafik' ? ergebnis.svg : null;
  } finally {
    farben.remove();
  }
}

/** Liest ein Bild mit dem Browser und schreibt es als PNG (mit Transparenz) oder JPEG, höchstens `maxPixel` breit. */
async function bildWandeln(daten: Uint8Array, maxPixel: number): Promise<{ daten: Uint8Array; breite: number } | null> {
  const bild = await createImageBitmap(new Blob([daten as BlobPart]));
  try {
    const faktor = Math.min(1, maxPixel / bild.width);
    const breite = Math.max(1, Math.round(bild.width * faktor));
    const hoehe = Math.max(1, Math.round(bild.height * faktor));
    const leinwand = document.createElement('canvas');
    leinwand.width = breite;
    leinwand.height = hoehe;
    const ctx = leinwand.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bild, 0, 0, breite, hoehe);
    const png = rasterKopf(daten)?.format === 'png';
    const blob = await new Promise<Blob | null>((fertig) => leinwand.toBlob(fertig, png ? 'image/png' : 'image/jpeg', 0.9));
    return blob ? { daten: new Uint8Array(await blob.arrayBuffer()), breite } : null;
  } finally {
    bild.close();
  }
}

/** Bytes eines gezeigten Bilds (Adresse im Gerät); null, wenn es nicht mehr lesbar ist. */
async function bildBytes(adresse: string): Promise<Uint8Array | null> {
  const antwort = await fetch(adresse).catch(() => null);
  return antwort?.ok ? new Uint8Array(await antwort.arrayBuffer()) : null;
}

/** Abgelegte Karte aus einem eigenen Dienst samt Bild; null für Linkvorschauen anderer Seiten. */
async function dienstkarteLesen(kontext: EditorKontext, adresse: string): Promise<DienstkarteImSatz | null> {
  const vorschau = await kontext.vorschauen?.lesen('seite', adresse).catch(() => null);
  if (vorschau?.art !== 'dienst') return null;
  return { titel: vorschau.titel, dienst: vorschau.dienst, bild: vorschau.bild ? await bildBytes(vorschau.bild) : null };
}

export function pdfUmgebung(kontext: EditorKontext, modell: Dokumentmodell): AufbereitungsUmgebung {
  return {
    anhangLesen: (verweis) => kontext.anhangLesen(verweis),
    verweis: verweisImDruck,
    diagramm: diagrammFuerSatz,
    bildWandeln: typeof createImageBitmap === 'function' ? bildWandeln : undefined,
    inline: (markdown) => modell.inline(markdown),
    unterseiten: () => kontext.unterseiten().map((s) => s.titel),
    begriff: begriffVon,
    formelSprache: (latex) => formelSprechen(latex),
    schriftWandeln,
    handschrift: satzBild,
    dienstkarte: kontext.vorschauen ? (adresse) => dienstkarteLesen(kontext, adresse) : undefined,
  };
}
