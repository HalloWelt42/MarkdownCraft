/**
 * Bilder, Diagramme, SVG, Medien und Karten aus eigenen Diensten. Bilder kommen als Datei in den Satz (nie über das
 * Netz: Bilder mit fremder Adresse werden ein Platzhalter mit Adresse), sehr große Fotos werden auf Druckauflösung
 * verkleinert, Formate, die der Satz nicht kennt, umgewandelt. Jedes Bild bekommt einen Alternativtext; fehlt er,
 * einen Ersatz mit Bericht. Karten nehmen nur das im Bereich abgelegte Bild.
 */
import type { JSONContent } from '@tiptap/core';
import { TEXTE_PDF } from '../../texte/pdf';
import { melden } from '../bericht';
import type { Abbildung, Block, BildImText, Platzhalter, Quelltext } from '../modell';
import { schriftFamilien } from '../schriftinfo';
import { attr, type Arbeit } from './arbeit';
import { istSvg, svgFuerSatz, type GrafikSchrift, type SatzSvg } from './grafik';
import { datenAdresse, rasterKopf } from './raster';

/** Druckauflösung, auf die große Fotos verkleinert werden (Prüfliste Nr. 14). */
const DRUCK_PPI = 300;
/** Ab diesem Vielfachen der Druckauflösung wird verkleinert. */
const VERKLEINERN_AB = 1.5;
/** CSS-Pixel in Punkt. */
const PT_JE_PX = 0.75;
/** Schrift, in der der Zeichner Diagramme beschriftet, in Pixeln und in Punkt. */
const DIAGRAMM_SCHRIFT_PX = 16;
const DIAGRAMM_SCHRIFT_PT = DIAGRAMM_SCHRIFT_PX * PT_JE_PX;
/** Kleinste lesbare Schrift in Grafiken (Prüfliste Nr. 17). */
const SCHRIFT_MIN_PT = 7;

type Geladen = { datei: string; breitePt: number | null; titel: string | null } | { fehlt: 'extern' | 'fehlt' };
/** Ein Bild der Seite; `leer` ist eine Handschrift-Notiz ohne Striche, sie entfällt im Satz. */
type BildGeladen = Geladen | { leer: true };

function dateiname(src: string): string {
  if (src.startsWith('data:')) return TEXTE_PDF.satz.bild;
  const ohne = src.split(/[?#]/)[0];
  try {
    return decodeURIComponent(ohne.slice(ohne.lastIndexOf('/') + 1)) || src;
  } catch {
    return ohne.slice(ohne.lastIndexOf('/') + 1) || src;
  }
}

/** Höchstens dieser Teil der Satzhöhe für eine Grafik ohne eigene Breite, damit sie nicht allein eine Seite füllt. */
const GRAFIK_HOEHE_MAX = 0.6;

/** Breite in Punkt so begrenzt, dass die Grafik höchstens `GRAFIK_HOEHE_MAX` der Satzhöhe hoch wird. */
function hoeheBegrenzen(breitePt: number | null, svg: { breitePx: number | null; hoehePx: number | null }, arbeit: Arbeit): number | null {
  if (breitePt === null || !svg.breitePx || !svg.hoehePx) return breitePt;
  return Math.min(breitePt, (GRAFIK_HOEHE_MAX * arbeit.satzhoehePt * svg.breitePx) / svg.hoehePx);
}

function prozent(breitePt: number | null, arbeit: Arbeit): number | null {
  if (breitePt === null) return null;
  return Math.min(100, Math.round((breitePt / arbeit.satzbreitePt) * 1000) / 10);
}

/** Ersetzt in den `font-family`-Angaben einer Grafik eine Familie durch eine andere. */
export function familieUmbenennen(svg: string, alt: string, neu: string): string {
  const name = alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const eintrag = new RegExp(`(^|,)(\\s*)(['"]?)${name}\\3(\\s*)(?=,|$)`, 'gi');
  return svg.replace(/(font-family\s*[:=]\s*)(["']?)([^;"'>{}]*)\2/gi, (_ganz, vorn: string, zeichen: string, liste: string) => {
    const umbenannt = liste.replace(eintrag, (_e, komma: string, leer: string, _q: string, nach: string) => `${komma}${leer}'${neu}'${nach}`);
    return `${vorn}${zeichen}${zeichen === "'" ? umbenannt.replace(/'/g, '"') : umbenannt}${zeichen}`;
  });
}

/** Eine eingebettete Schrift als TTF/OTF; null, wenn sie nicht lesbar ist oder nicht in der Grafik liegt. */
async function schriftAlsSfnt(schrift: GrafikSchrift, arbeit: Arbeit): Promise<Uint8Array | null> {
  if (!schrift.daten) return null;
  if (schrift.format === 'sfnt') return schrift.daten;
  if (schrift.format !== 'woff2' || !arbeit.umgebung.schriftWandeln) return null;
  return arbeit.umgebung.schriftWandeln(schrift.daten).catch(() => null);
}

/**
 * Nimmt die Schriften einer Grafik in den Satz auf und liefert ihren Text, angepasst an die Namen, unter denen der
 * Satz sie findet. Was nicht geht (Schrift im Netz, unlesbares Format), meldet der Bericht.
 */
async function grafikSchriften(svg: SatzSvg, arbeit: Arbeit, stelle: string): Promise<Uint8Array> {
  if (!svg.schriften.length) return svg.daten;
  let text = new TextDecoder().decode(svg.daten);
  let ersetzt = false;
  for (const schrift of svg.schriften) {
    const sfnt = await schriftAlsSfnt(schrift, arbeit);
    const familien = sfnt ? schriftFamilien(sfnt) : [];
    if (!sfnt || !familien.length) {
      ersetzt = true;
      continue;
    }
    arbeit.schriftAufnehmen(sfnt);
    if (!familien.some((f) => f.toLowerCase() === schrift.familie.toLowerCase())) text = familieUmbenennen(text, schrift.familie, familien[0]);
  }
  if (ersetzt) melden(arbeit.bericht, 'schrift-ersetzt', stelle);
  return new TextEncoder().encode(text);
}

async function grafikAblegen(text: string, arbeit: Arbeit, stelle: string): Promise<Geladen> {
  const svg = svgFuerSatz(text);
  if (!svg) {
    melden(arbeit.bericht, 'bild-fehlt', stelle);
    return { fehlt: 'fehlt' };
  }
  if (svg.aufgeloest) melden(arbeit.bericht, 'beschriftung-aufgeloest', stelle);
  const daten = await grafikSchriften(svg, arbeit, stelle);
  const breitePt = svg.breitePx === null ? null : svg.breitePx * PT_JE_PX;
  return { datei: arbeit.ablegen('bilder', 'svg', daten), breitePt: hoeheBegrenzen(breitePt, svg, arbeit), titel: svg.titel };
}

async function rasterAblegen(daten: Uint8Array, arbeit: Arbeit, name: string): Promise<Geladen> {
  const maxPixel = Math.round((arbeit.satzbreitePt / 72) * DRUCK_PPI);
  const kopf = rasterKopf(daten);
  const wandeln = arbeit.umgebung.bildWandeln;
  const zuGross = kopf?.breite != null && kopf.breite > maxPixel * VERKLEINERN_AB;
  if ((!kopf || zuGross) && wandeln) {
    const neu = await wandeln(daten, maxPixel).catch(() => null);
    const neuKopf = neu && rasterKopf(neu.daten);
    if (neu && neuKopf) {
      melden(arbeit.bericht, 'bild-gewandelt', name);
      // Verkleinert gilt die Druckauflösung, sonst die Bildschirmgröße der Pixel.
      const breitePt = zuGross ? (neu.breite / DRUCK_PPI) * 72 : neu.breite * PT_JE_PX;
      return { datei: arbeit.ablegen('bilder', neuKopf.format, neu.daten), breitePt, titel: null };
    }
  }
  if (!kopf) {
    melden(arbeit.bericht, 'bild-fehlt', name);
    return { fehlt: 'fehlt' };
  }
  return { datei: arbeit.ablegen('bilder', kopf.format, daten), breitePt: kopf.breite === null ? null : kopf.breite * PT_JE_PX, titel: null };
}

/** Zeigt der Verweis auf eine Handschrift-Notiz? */
function istNotiz(src: string): boolean {
  return /\.handschrift\.svg$/i.test(dateiname(src));
}

/** Lädt ein Bild der Seite in den Satz; eine Handschrift-Notiz als ihr Bild mit `titel`. */
async function bildLaden(src: string, arbeit: Arbeit, titel = ''): Promise<BildGeladen> {
  const name = dateiname(src);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(src)) {
    melden(arbeit.bericht, 'bild-extern', src);
    return { fehlt: 'extern' };
  }
  let daten: Uint8Array | null = null;
  try {
    daten = src.startsWith('data:') ? datenAdresse(src) : await arbeit.umgebung.anhangLesen(src);
  } catch {
    daten = null;
  }
  if (!daten) {
    melden(arbeit.bericht, 'bild-fehlt', name);
    return { fehlt: 'fehlt' };
  }
  if (istNotiz(src) && arbeit.umgebung.handschrift) {
    const bild = arbeit.umgebung.handschrift(new TextDecoder().decode(daten), titel || name.replace(/\.handschrift\.svg$/i, ''));
    if (bild?.art === 'leer') return { leer: true };
    if (bild) return grafikAblegen(bild.svg, arbeit, name);
  }
  return datenAblegen(daten, arbeit, name);
}

/** Legt Bilddaten in den Satz: SVG als Grafik, alles andere als Rasterbild. */
function datenAblegen(daten: Uint8Array, arbeit: Arbeit, name: string): Promise<Geladen> {
  return istSvg(daten) ? grafikAblegen(new TextDecoder().decode(daten), arbeit, name) : rasterAblegen(daten, arbeit, name);
}

function altText(alt: string, ersatz: string, arbeit: Arbeit, stelle: string): string {
  if (alt.trim()) return alt.trim();
  melden(arbeit.bericht, 'alt-ersatz', stelle);
  return ersatz;
}

function platzhalterFuer(src: string, fehlt: 'extern' | 'fehlt'): Platzhalter {
  return fehlt === 'extern'
    ? { art: 'platzhalter', text: TEXTE_PDF.satz.bildExtern, adresse: src }
    : { art: 'platzhalter', text: TEXTE_PDF.satz.bildFehlt(dateiname(src)) };
}

type BildAusrichtung = Abbildung['ausrichtung'];

function ausrichtungVon(wert: unknown): BildAusrichtung {
  return wert === 'left' || wert === 'right' ? wert : 'center';
}

/** Pixelbreite (`width=300px` im Titel, `<img width="300">`), sonst null. */
function htmlPixel(k: JSONContent): number | null {
  const wert = attr<string | null>(k, 'pixelBreite', null);
  const treffer = typeof wert === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(wert) : null;
  return treffer ? Number(treffer[1]) : null;
}

/** Breite eines Bildes in Prozent: aus dem Titel, aus der Pixelbreite oder aus der eigenen Größe. */
function bildBreite(k: JSONContent, eigenePt: number | null, arbeit: Arbeit): number | null {
  const breite = attr<number | null>(k, 'breite', null);
  if (typeof breite === 'number') return Math.min(100, breite);
  const pixel = htmlPixel(k);
  return prozent(pixel !== null ? pixel * PT_JE_PX : eigenePt, arbeit);
}

/** Bild als Block; null für eine leere Handschrift-Notiz (im Editor ein Hinweis zum Schreiben, im Satz nichts). */
export async function bildAufbereiten(k: JSONContent, arbeit: Arbeit): Promise<Block | null> {
  const src = attr(k, 'src', '');
  const geladen = await bildLaden(src, arbeit, attr(k, 'alt', '').trim());
  if ('leer' in geladen) return null;
  if ('fehlt' in geladen) return platzhalterFuer(src, geladen.fehlt);
  const unterschrift = attr<string | null>(k, 'unterschrift', null) || null;
  return {
    art: 'abbildung',
    datei: geladen.datei,
    alt: altText(attr(k, 'alt', ''), unterschrift ?? geladen.titel ?? dateiname(src), arbeit, dateiname(src)),
    breite: bildBreite(k, geladen.breitePt, arbeit),
    ausrichtung: ausrichtungVon(k.attrs?.ausrichtung),
    unterschrift,
  };
}

/** Bild im Fließtext: so hoch wie die Zeile. */
export async function bildImTextAufbereiten(k: JSONContent, arbeit: Arbeit): Promise<BildImText | null> {
  const src = attr(k, 'src', '');
  const geladen = await bildLaden(src, arbeit);
  if ('fehlt' in geladen || 'leer' in geladen) return null;
  const alt = altText(attr(k, 'alt', '') || attr(k, 'titel', ''), dateiname(src), arbeit, dateiname(src));
  return { art: 'bild', block: false, datei: geladen.datei, alt };
}

/** Erste Zeile eines Diagramms ohne Kopf, Stil- und Größenzeilen, etwa "flowchart TD". */
function diagrammArt(code: string): string {
  return ohneKopf(code).split('\n').map((z) => z.trim()).find((z) => z && !z.startsWith('%%')) ?? '';
}

/** Kopf eines Diagramms (`---` bis `---`) und der Rest. */
function kopfUndRest(code: string): { kopf: string; rest: string } {
  const treffer = /^\s*---\s*\n([\s\S]*?)\n\s*---\s*(?:\n|$)/.exec(code);
  return treffer ? { kopf: treffer[1], rest: code.slice(treffer[0].length) } : { kopf: '', rest: code };
}

function ohneKopf(code: string): string {
  return kopfUndRest(code).rest;
}

function ohneZeichen(text: string): string {
  return text.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
}

/**
 * Beschreibung eines Diagramms aus seinem Text, in der Reihenfolge, in der sie am meisten sagt: Beschreibung für
 * Barrierefreiheit (`accDescr`), Titel dafür (`accTitle`), sichtbarer Titel (`title` im Kopf oder als Zeile).
 */
export function diagrammTitel(code: string): string | null {
  const { kopf, rest } = kopfUndRest(code);
  const mehrzeilig = /^\s*accDescr\s*{([\s\S]*?)}/m.exec(rest)?.[1];
  const kandidaten = [
    mehrzeilig?.replace(/\s+/g, ' '),
    /^\s*accDescr\s*:\s*(.+)$/m.exec(rest)?.[1],
    /^\s*accTitle\s*:\s*(.+)$/m.exec(rest)?.[1],
    /^\s*title\s*:\s*(.+)$/m.exec(kopf)?.[1],
    /^\s*title\s+(.+)$/m.exec(rest)?.[1],
  ];
  return kandidaten.map((k) => (k ? ohneZeichen(k) : '')).find(Boolean) ?? null;
}

export async function diagrammAufbereiten(k: JSONContent, arbeit: Arbeit): Promise<Block> {
  const code = attr(k, 'quelltext', '');
  const art = diagrammArt(code);
  // Beschriftung so groß wie der Text: der Zeichner beschriftet in 16 px, ein Pixel wird so viele Punkt.
  const ptJePx = PT_JE_PX * (arbeit.schriftPt / DIAGRAMM_SCHRIFT_PT);
  const svgText = await arbeit.umgebung.diagramm(code, arbeit.satzbreitePt / ptJePx).catch(() => null);
  const svg = svgText ? svgFuerSatz(svgText) : null;
  if (!svg) {
    melden(arbeit.bericht, 'diagramm-fehler', art || code);
    const quelltext: Quelltext = { art: 'quelltext', text: code };
    return quelltext;
  }
  if (svg.aufgeloest) melden(arbeit.bericht, 'beschriftung-aufgeloest', art);
  const breitePt = svg.breitePx === null ? null : svg.breitePx * ptJePx;
  const breite = prozent(hoeheBegrenzen(breitePt, svg, arbeit), arbeit);
  // Muss ein großes Diagramm schrumpfen, damit es auf die Seite passt, wird auch seine Schrift kleiner.
  if (svg.breitePx !== null && breite !== null) {
    const gesetztPt = (breite / 100) * arbeit.satzbreitePt;
    const schriftPt = DIAGRAMM_SCHRIFT_PX * (gesetztPt / svg.breitePx);
    if (schriftPt < SCHRIFT_MIN_PT) melden(arbeit.bericht, 'diagramm-klein', art);
  }
  const titel = diagrammTitel(code) ?? svg.titel;
  if (!titel) melden(arbeit.bericht, 'alt-ersatz', art || TEXTE_PDF.satz.diagramm);
  return {
    art: 'abbildung',
    datei: arbeit.ablegen('bilder', 'svg', svg.daten),
    alt: `${TEXTE_PDF.satz.diagramm}: ${titel ?? art}`.replace(/: $/, ''),
    breite,
    ausrichtung: 'center',
    unterschrift: null,
  };
}

export async function svgBlockAufbereiten(k: JSONContent, arbeit: Arbeit): Promise<Block> {
  const geladen = await grafikAblegen(attr(k, 'quelltext', ''), arbeit, TEXTE_PDF.satz.grafik);
  if ('fehlt' in geladen) return { art: 'platzhalter', text: TEXTE_PDF.satz.grafik };
  const breite = attr<number | null>(k, 'breite', null);
  if (!geladen.titel) melden(arbeit.bericht, 'alt-ersatz', TEXTE_PDF.satz.grafik);
  return {
    art: 'abbildung',
    datei: geladen.datei,
    alt: geladen.titel ? `${TEXTE_PDF.satz.grafik}: ${geladen.titel}` : TEXTE_PDF.satz.grafik,
    breite: prozent(typeof breite === 'number' ? breite * PT_JE_PX : geladen.breitePt, arbeit),
    ausrichtung: ausrichtungVon(k.attrs?.ausrichtung),
    unterschrift: null,
  };
}

/** Höchstens so viel Prozent der Satzbreite nimmt das Bild einer Karte ein, wie am Bildschirm ein Bild neben dem Text. */
const KARTE_BREITE_MAX = 40;

/**
 * Karte aus einem eigenen Dienst: das abgelegte Bild mit dem Titel als Unterschrift und der Adresse darunter,
 * das Bild führt zur Adresse. Ohne Bild ein Verweis mit Dienst, Titel und Adresse wie bei eingebetteten Medien; null,
 * wenn keine Karte abgelegt ist (dann bleibt der Absatz ein Link).
 */
export async function dienstkarteAufbereiten(adresse: string, arbeit: Arbeit): Promise<Block | null> {
  const karte = await arbeit.umgebung.dienstkarte?.(adresse).catch(() => null);
  if (!karte) return null;
  const titel = karte.titel.trim() || adresse;
  const beschreibung = `${karte.dienst}: ${titel}`;
  const geladen = karte.bild ? await datenAblegen(karte.bild, arbeit, titel) : null;
  if (!geladen || 'fehlt' in geladen) return { art: 'platzhalter', text: beschreibung, adresse };
  return {
    art: 'abbildung',
    datei: geladen.datei,
    alt: beschreibung,
    breite: Math.min(KARTE_BREITE_MAX, prozent(geladen.breitePt, arbeit) ?? KARTE_BREITE_MAX),
    ausrichtung: 'left',
    unterschrift: titel,
    verweis: adresse,
  };
}

type Medium = keyof typeof TEXTE_PDF.satz.medien;

/** Video, Ton, PDF, Anhang und Einbettung: auf Papier ein Verweis mit Titel und, wenn extern, Adresse. */
export function mediumAufbereiten(k: JSONContent, art: Medium, arbeit: Arbeit): Platzhalter {
  const ziel = attr(k, 'src', '') || attr(k, 'href', '') || attr(k, 'url', '');
  const titel = attr(k, 'titel', '') || attr(k, 'name', '') || dateiname(ziel);
  melden(arbeit.bericht, 'medium', titel);
  const platzhalter: Platzhalter = { art: 'platzhalter', text: `${TEXTE_PDF.satz.medien[art]}: ${titel}` };
  if (/^(https?|mailto):/i.test(ziel)) platzhalter.adresse = ziel;
  return platzhalter;
}
