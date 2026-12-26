/**
 * Bildvorschau eines Blatts für Kacheln (Stufe 3): der obere Teil des Blatts als SVG in den Farben des Schemas
 * (Papier und Tinte über `--kt-*`), damit die Vorschau in Hell und Dunkel wie die Schreibseite aussieht. Die Datei
 * selbst ist schon ein Bild, trägt aber die Farben des Schemas Hell; darum entsteht die Vorschau aus dem gelesenen
 * Blatt. Reine Textarbeit ohne DOM; gezeichnet werden nur Striche im sichtbaren Ausschnitt. Eine feste Seite eines
 * Hefts (Stufe 4) erscheint ganz, das Deckblatt eines Hefts mit Rücken.
 */
import { mittlereDeckung } from './bleistift';
import { APP_VARIABLEN, blattPapierSvg, papierGrund, tintenStil, type PapierZeichnen } from './papier/zeichnung';
import { formPfad, formRahmen } from './formen/geometrie';
import { istOffen, type Form } from './formen/modell';
import { pfadVon, umrissRahmen } from './geometrie';
import { farbName, rahmenVon, type Blatt, type Rahmen, type StrichArt } from './modell';
import { hoeheAllerSeiten, seitenHoehe, seitenRahmen, seitenZahl } from './seiten';
import { VORGABEN } from './vorgaben';
import { ersatzFarbe, farbeFuer, type Malfarben } from './zeichnen/farben';
import { massDaten } from './zeichnen/daten';

export interface Vorschau {
  /** SVG-Text zum Einsetzen. */
  svg: string;
  /** Das Blatt ist länger als der Ausschnitt (die Kachel läuft unten aus). */
  laenger: boolean;
  /** Anzahl der Striche und Formen im ganzen Blatt. */
  striche: number;
  /** Feste Seite eines Hefts: ganz gezeigt, mit eigenem Rand auf dem Tisch der Kachel (Stufe 4). */
  fest: boolean;
}

export interface VorschauWahl {
  /** Seitenverhältnis Höhe je Breite, Vorgabe 4:3 der Kachel. */
  hoch?: number;
  /** Heftrücken links an der Seite (Deckblatt eines Hefts in der Übersicht). */
  ruecken?: boolean;
}

const V = VORGABEN.vorschau;
const V_FORMEN = VORGABEN.formen;

function zahl(wert: number): string {
  return String(Math.round(wert * 100) / 100);
}

/** Farbe eines Strichs oder einer Form als CSS-Wert: Variablen des Schemas (im Dokument) oder feste Farben (Bild, Satz). */
type Farbgeber = (farbe: string, art: StrichArt) => string;

const SCHEMA_FARBE: Farbgeber = (farbe, art) => `var(--kt-${farbName(farbe)}, var(--kt-${ersatzFarbe(art)}))`;

function ausserhalb(r: Rahmen, ausschnitt: Rahmen): boolean {
  return r.y0 > ausschnitt.y1 || r.x0 > ausschnitt.x1 || r.y1 < ausschnitt.y0 || r.x1 < ausschnitt.x0;
}

/** Eine Form als nachgezogener Umriss in der Farbe der Tinte, gefüllt blass in derselben Farbe. */
function formSvg(f: Form, farbe: Farbgeber): string {
  const wert = farbe(f.farbe, 'fueller');
  const fuellung = !istOffen(f) && f.fuellung ? `fill:${wert};fill-opacity:${zahl(V_FORMEN.fuellDeckung)}` : 'fill:none';
  const linie = `<path d="${formPfad(f)}" style="${fuellung};stroke:${wert};stroke-width:${zahl(f.staerke)};stroke-linecap:round;stroke-linejoin:round"/>`;
  const m = massDaten(f);
  if (!m) return linie;
  const schrift = `font:${V_FORMEN.massGewicht} ${zahl(m.groesse)}px ${V_FORMEN.massSchrift};fill:${wert};fill-opacity:${zahl(V_FORMEN.massDeckung)}`;
  return `${linie}<text x="${zahl(m.x)}" y="${zahl(m.y)}" text-anchor="middle" transform="rotate(${zahl(m.winkel)} ${zahl(m.x)} ${zahl(m.y)})" style="${schrift}">${m.text}</text>`;
}

/**
 * Marker unter der Tinte (Klasse `kt-hs-marker`, in hellen Schemata gemischt wie auf Papier, `themen/basis.css`),
 * darüber die Formen, darüber Füller und Bleistift (mit seiner mittleren Deckung). Gezeichnet wird nur, was den
 * Ausschnitt berührt.
 */
function tinteSvg(blatt: Blatt, ausschnitt: Rahmen, farbe: Farbgeber = SCHEMA_FARBE): string {
  const marker: string[] = [];
  const tinte: string[] = [];
  for (const s of blatt.striche) {
    // Zettel einer Buchseite lägen über der Seite; das Bild zeigt die Seite.
    if (s.zettel || ausserhalb(rahmenVon(s), ausschnitt)) continue;
    const deckung = s.werkzeug === 'bleistift' ? `;fill-opacity:${zahl(mittlereDeckung(s.punkte, s.ohneDruck))}` : '';
    (s.werkzeug === 'marker' ? marker : tinte).push(`<path d="${pfadVon(s)}" style="fill:${farbe(s.farbe, s.werkzeug)}${deckung}"/>`);
  }
  const formen = blatt.formen.filter((f) => !f.zettel && !ausserhalb(formRahmen(f), ausschnitt)).map((f) => formSvg(f, farbe));
  return (marker.length ? `<g class="kt-hs-marker">${marker.join('')}</g>` : '') + formen.join('') + tinte.join('');
}

/** Papier in der Ansicht: Variablen des Schemas, Linien wenigstens so stark, dass sie verkleinert sichtbar bleiben. */
function ansicht(kennung: string): PapierZeichnen {
  return { ziel: 'ansicht', app: APP_VARIABLEN, mindestensPx: V.linienStaerke, kennung };
}

/** Ebene der Tinte, auf dunklem Papier mit den Farben des dunklen Schemas (`tintenStil`). */
function tinte(blatt: Blatt, rahmen: Rahmen): string {
  const stil = tintenStil(blatt.papier.sorte);
  return `<g${stil ? ` style="${stil}"` : ''}>${tinteSvg(blatt, rahmen)}</g>`;
}

/** Ausschnitt ab dem Ursprung bis `breite` x `hoehe`. */
function bis(breite: number, hoehe: number): Rahmen {
  return { x0: 0, y0: 0, x1: breite, y1: hoehe };
}

/**
 * Vorschau im Seitenverhältnis `hoch` (Höhe je Breite, Vorgabe 4:3 der Kachel). `kennung` muss je Seite eindeutig
 * sein, sie benennt das Muster des Papiers. Ein Blatt zeigt den oberen Teil seiner ersten Seite (auch mit
 * mehreren Seiten, die Kachel zeigt den Anfang), eine feste Seite (Heft) sich ganz, eingepasst und mittig.
 */
export function vorschauSvg(blatt: Blatt, kennung: string, wahl: VorschauWahl = {}): Vorschau {
  const hoch = wahl.hoch ?? V.verhaeltnis;
  if (blatt.fest) return festeSeite(blatt, kennung, hoch, wahl.ruecken ?? false);
  const breite = blatt.breite;
  const hoehe = Math.round(breite * hoch);
  const ausschnitt = { ...blatt, hoehe };
  const papier = blattPapierSvg(ausschnitt, { ...ansicht(kennung), grund: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${zahl(breite)} ${zahl(hoehe)}" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">`
    + `<g>${papier}</g>${tinte(blatt, bis(breite, hoehe))}</svg>`;
  return { svg, laenger: blatt.hoehe > hoehe, striche: blatt.striche.length + blatt.formen.length, fest: false };
}

/** Ganze feste Seite in einem Rahmen des Verhältnisses `hoch`; Striche über den Rand hinaus schneidet die Seite ab. */
function festeSeite(blatt: Blatt, kennung: string, hoch: number, ruecken: boolean): Vorschau {
  const { breite, hoehe } = blatt;
  const rahmenB = hoehe / breite > hoch ? hoehe / hoch : breite;
  const rahmenH = rahmenB * hoch;
  const x = (rahmenB - breite) / 2;
  const y = (rahmenH - hoehe) / 2;
  const papier = blattPapierSvg(blatt, { ...ansicht(kennung), grund: true });
  const rand = `<rect width="${zahl(breite)}" height="${zahl(hoehe)}" style="fill:none;stroke:var(--kt-linie)" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  const rueckenSvg = ruecken ? `<rect width="${zahl(breite * V.rueckenAnteil)}" height="${zahl(hoehe)}" style="fill:var(--kt-linie-stark)"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${zahl(rahmenB)} ${zahl(rahmenH)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">`
    + `<svg x="${zahl(x)}" y="${zahl(y)}" width="${zahl(breite)}" height="${zahl(hoehe)}" viewBox="0 0 ${zahl(breite)} ${zahl(hoehe)}">`
    + `<g>${papier}</g>${tinte(blatt, bis(breite, hoehe))}${rueckenSvg}${rand}</svg></svg>`;
  return { svg, laenger: false, striche: blatt.striche.length + blatt.formen.length, fest: true };
}

// ---------- Vorlage zum Abschreiben ----------

/**
 * Das ganze Blatt in den Farben des Schemas als Vorlage zum Abschreiben neben dem Text: Linien des Papiers und Schrift,
 * alle Seiten untereinander, die Grenze zwischen zwei Seiten als feine Linie. Die Fläche des Papiers fehlt (den Grund
 * `grund` setzt die Ansicht), damit das Lineal der Ansicht unter Linien und Schrift liegen kann und nichts verdeckt.
 * Natürliche Größe in Blattpixeln; die Ansicht vergrößert es über die Breite.
 */
export function vorlageSvg(blatt: Blatt, kennung: string): { svg: string; breite: number; hoehe: number; grund: string } {
  const breite = blatt.breite;
  const hoehe = hoeheAllerSeiten(blatt);
  const ganz = { ...blatt, hoehe };
  const papier = blattPapierSvg(ganz, { ...ansicht(kennung), grund: false });
  const grenzen: string[] = [];
  for (let i = 1; i < seitenZahl(blatt); i++) {
    grenzen.push(`<rect y="${zahl(i * seitenHoehe(blatt) - V.linienStaerke)}" width="${zahl(breite)}" height="${zahl(V.linienStaerke * 2)}" style="fill:var(--kt-linie)"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${zahl(breite)} ${zahl(hoehe)}" width="${zahl(breite)}" height="${zahl(hoehe)}" aria-hidden="true" focusable="false">`
    + `<g>${papier}</g>${grenzen.join('')}${tinte(blatt, bis(breite, hoehe))}</svg>`;
  return { svg, breite, hoehe, grund: papierGrund(blatt.papier) };
}

// ---------- Bild der Notiz (Stufe 6) ----------

/** Farben des Bilds: die Variablen des Schemas (im Dokument eingesetzt) oder feste Werte eines Schemas (Bild, Satz). */
export type BildFarben = { art: 'schema' } | { art: 'fest'; mal: Malfarben; linie: string; flaeche: string };

export interface BildWahl {
  farben: BildFarben;
  /** Papier unter der Schrift (Karte eines Links); ohne Papier steht nur die Schrift da (Block in der Textseite). */
  papier?: boolean;
  /** Titel des Bilds (`<title>`): Alternativtext für Bildschirmleser und den Satz. */
  titel?: string;
  /** Kennung des Papiermusters, je Dokument eindeutig. */
  kennung?: string;
}

export interface NotizBild {
  svg: string;
  /** Maße des Ausschnitts in Blattpixeln (natürliche Größe des Bilds). */
  breite: number;
  hoehe: number;
}

function textSicher(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Rahmen der beschriebenen Fläche samt Rand, auf das Blatt begrenzt; null ohne Striche und Formen. */
export function inhaltsRahmen(blatt: Blatt): Rahmen | null {
  if (!blatt.striche.length && !blatt.formen.length) return null;
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let breitester = 0;
  const dazu = (q: Rahmen) => {
    r.x0 = Math.min(r.x0, q.x0);
    r.y0 = Math.min(r.y0, q.y0);
    r.x1 = Math.max(r.x1, q.x1);
    r.y1 = Math.max(r.y1, q.y1);
  };
  for (const s of blatt.striche) {
    dazu(umrissRahmen(s));
    breitester = Math.max(breitester, s.werkzeug === 'fueller' ? 0 : s.staerke);
  }
  for (const f of blatt.formen) dazu(formRahmen(f));
  const rand = V.bildRand + breitester;
  return { x0: Math.max(0, r.x0 - rand), y0: Math.max(0, r.y0 - rand), x1: Math.min(blatt.breite, r.x1 + rand), y1: Math.min(blatt.hoehe, r.y1 + rand) };
}

/**
 * Bild einer Notiz (Block in der Textseite, Karte eines Links, Satz des PDF): nur die beschriebene Fläche mit etwas
 * Rand, auch bei einer festen Seite eines Hefts (wie im Entwurf). Ein leeres Blatt ergibt null. Das SVG trägt seine
 * natürliche Größe in Blattpixeln, damit es im Satz und im Bild in seinem Verhältnis steht.
 */
export function notizBild(blatt: Blatt, wahl: BildWahl): NotizBild | null {
  const ausschnitt = inhaltsRahmen(blatt);
  return ausschnitt ? bildAusschnitt(blatt, ausschnitt, wahl) : null;
}

/**
 * Bild einer ganzen Seite des Blatts (eine Seite im PDF): die Seite `seite` (0 die erste) mit Papier, auch
 * leer. Striche über die Seitengrenze zeigt jede Seite mit ihrem Teil, wie in der Ansicht.
 */
export function seitenBild(blatt: Blatt, seite: number, wahl: Omit<BildWahl, 'papier'>): NotizBild {
  return bildAusschnitt({ ...blatt, hoehe: hoeheAllerSeiten(blatt) }, seitenRahmen(blatt, seite), { ...wahl, papier: true });
}

/** Ausschnitt eines Blatts als eigenständiges SVG in seiner natürlichen Größe (Blattpixel). */
function bildAusschnitt(blatt: Blatt, ausschnitt: Rahmen, wahl: BildWahl): NotizBild {
  const breite = ausschnitt.x1 - ausschnitt.x0;
  const hoehe = ausschnitt.y1 - ausschnitt.y0;
  const f = wahl.farben;
  const linie = f.art === 'schema' ? 'var(--kt-linie-stark)' : f.linie;
  const flaeche = f.art === 'schema' ? 'var(--kt-flaeche-inhalt)' : f.flaeche;
  const farbe: Farbgeber = f.art === 'schema' ? SCHEMA_FARBE : (name, art) => farbeFuer(f.mal, name, art);
  const zeichnen: PapierZeichnen = f.art === 'schema'
    ? ansicht(wahl.kennung ?? 'kt-bild-papier')
    : { ziel: 'datei', app: { grund: flaeche, linie, tisch: flaeche }, mindestensPx: V.linienStaerke, kennung: wahl.kennung ?? 'kt-bild-papier' };
  const papier = wahl.papier ? `<g>${blattPapierSvg(blatt, { ...zeichnen, grund: true })}</g>` : '';
  // Ohne Papier steht die Schrift auf der Fläche der Seite: Dort gilt die Tinte des Schemas, nicht die des Papiers.
  const stil = wahl.papier && f.art === 'schema' ? tintenStil(blatt.papier.sorte) : '';
  const titel = wahl.titel ? `<title>${textSicher(wahl.titel)}</title>` : '';
  const rolle = wahl.titel ? `role="img" aria-label="${textSicher(wahl.titel)}"` : 'aria-hidden="true"';
  // Eigenständig lesbar (Bild, Satz): der Namensraum der Papier-Angaben steht im Kopf.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:kt="urn:klartext:handschrift" viewBox="${zahl(ausschnitt.x0)} ${zahl(ausschnitt.y0)} ${zahl(breite)} ${zahl(hoehe)}" width="${zahl(breite)}" height="${zahl(hoehe)}" ${rolle} focusable="false">`
    + `${titel}${papier}<g${stil ? ` style="${stil}"` : ''}>${tinteSvg(blatt, ausschnitt, farbe)}</g></svg>`;
  return { svg, breite, hoehe };
}
