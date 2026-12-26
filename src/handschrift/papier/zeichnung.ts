/**
 * Zeichnung des Papiers (Entwurf Papier 02): eine Seite einer Vorlage als SVG-Elemente in Millimetern, dazu
 * das Papier eines ganzen Blatts in Blattpixeln. Eine Stelle für das Aussehen: Schreibseite, Kacheln, Vorlage zum
 * Abschreiben, Papierwahl und Datei zeichnen alle hiermit.
 *
 * Ein Blatt zeichnet jede Seite gleich; die Seite steht einmal in `<defs>` und wird je Seite mit `<use>` versetzt.
 */
import { FARB_NAMEN, schemaNach } from '../../themen/schemata';
import type { Blatt } from '../modell';
import { seitenHoehe, seitenZahl } from '../seiten';
import {
  fortlaufend, LINIENTOENE, MM, PAPIERSORTEN, vorlageVon, werteVon, type PapierWerte, type Struktur, type Vorlage,
} from './katalog';
import type { Papier } from './papier';

/** Beschriftungen, die auf manchem Papier stehen (Datum, Spaltenköpfe, Wochentage); ihr Wortlaut kommt von außen. */
export type PapierWort =
  | 'datum' | 'stichworte' | 'notizen' | 'zusammenfassung' | 'thema' | 'ort' | 'dabei' | 'aufgaben'
  | 'montag' | 'dienstag' | 'mittwoch' | 'donnerstag' | 'freitag' | 'samstag' | 'sonntag';
export type PapierWorte = (wort: PapierWort) => string;

export interface PapierFarben {
  grund: string;
  linie: string;
  /** Randlinie, Horizont und Fluchtpunkte. */
  rand: string;
  /** Getöntes Mittelband der Lineatur. */
  band: string;
  /** Was durch die Lochung scheint. */
  tisch: string;
}

/** Farben der App für die Sorte "Wie die App": in der Oberfläche CSS-Variablen, in der Datei feste Werte. */
export interface AppFarben {
  grund: string;
  linie: string;
  tisch: string;
}

export const APP_VARIABLEN: AppFarben = { grund: 'var(--kt-flaeche-inhalt)', linie: 'var(--kt-linie-stark)', tisch: 'var(--kt-flaeche-leiste)' };

/**
 * Wofür gezeichnet wird: Die Ansicht folgt Hell und Dunkel von selbst (`light-dark()` mit dem `color-scheme` der App,
 * ohne neu zu zeichnen), die Datei trägt die hellen Werte, damit sie in jedem Programm wie Papier aussieht.
 */
export type FarbZiel = 'ansicht' | 'datei';

/** Helligkeit einer Farbe in Hex (0 dunkel bis 1 hell); `null` bei anderen Schreibweisen. */
function helligkeit(farbe: string): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(farbe);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/**
 * Ob die Sorte auch im hellen Modus dunkel ist (Tafel, Blaupause, Schwarz): Dann braucht die Tinte immer die Farben
 * eines dunklen Schemas, sonst stünde schwarze Schrift auf schwarzem Papier.
 */
export function sorteDunkel(sorteId: string): boolean {
  const paar = PAPIERSORTEN.find((s) => s.id === sorteId)?.hell;
  return !!paar && (helligkeit(paar[0]) ?? 1) < 0.4;
}

/** Farbnamen der Tinte und des Markers, die auf dunklem Papier das dunkle Schema brauchen. */
const TINTEN_FARBEN = FARB_NAMEN.filter((n) => n === 'text' || n.startsWith('farbe-') || n.startsWith('mark-'));

/**
 * Stil für die Ebene der Tinte: Auf einer Sorte, die auch hell dunkel ist, gelten die Farben des Schemas Dunkel. Auf
 * allen anderen Sorten passt die Tinte des Schemas der App (helles Papier im hellen, dunkles im dunklen Modus).
 */
export function tintenStil(sorteId: string): string {
  return sorteDunkel(sorteId) ? tintenVariablen('dunkel').map(([n, w]) => `${n}:${w}`).join(';') : '';
}

/** Schema, dessen Tinte ein Papier braucht, egal welches die App gerade zeigt. */
export type TintenSchema = 'hell' | 'dunkel';

/** Variablen der Tinte mit den Werten eines Schemas, für Flächen, die sie einzeln setzen und wieder entfernen. */
export function tintenVariablen(schema: TintenSchema): [string, string][] {
  const f = schemaNach(schema).farben as Record<string, string>;
  return TINTEN_FARBEN.map((n) => [`--kt-${n}`, f[n]]);
}

function jeModus(hell: string, dunkel: string, ziel: FarbZiel): string {
  return ziel === 'datei' || hell === dunkel ? hell : `light-dark(${hell}, ${dunkel})`;
}

export function farbenVon(sorteId: string, tonId: string, ziel: FarbZiel, app: AppFarben): PapierFarben {
  const sorte = PAPIERSORTEN.find((s) => s.id === sorteId) ?? PAPIERSORTEN[0];
  const ton = LINIENTOENE.find((t) => t.id === tonId);
  const dunkel = sorteDunkel(sorte.id);
  const [grundH, passendH] = sorte.hell ?? [app.grund, app.linie];
  const [grundD, passendD] = sorte.dunkel ?? [app.grund, app.linie];
  const linieH = ton?.hell ?? passendH;
  const linieD = ton?.dunkel ?? passendD;
  return {
    grund: jeModus(grundH, grundD, ziel),
    linie: jeModus(linieH, linieD, ziel),
    rand: dunkel ? 'rgba(255,150,150,.55)' : jeModus('#e48f8f', '#8e4a4a', ziel),
    band: dunkel ? 'rgba(255,255,255,.07)' : jeModus('rgba(80,130,220,.08)', 'rgba(140,170,255,.07)', ziel),
    tisch: app.tisch,
  };
}

/** Grund des Papiers in der Ansicht (CSS-Farbe), für Flächen, die das Papier ohne eigenen Grund zeigen. */
export function papierGrund(p: Papier): string {
  return farbenVon(p.sorte, 'passend', 'ansicht', APP_VARIABLEN).grund;
}

/** Farbe als Attribut, oder als Stil, wenn sie eine CSS-Funktion ist (die Attribute von SVG kennen keine). */
function farbe(eigenschaft: 'fill' | 'stroke', wert: string): string {
  return wert.includes('(') && !wert.startsWith('rgba(') ? `style="${eigenschaft}:${wert}"` : `${eigenschaft}="${wert}"`;
}

/** Füllung und Umriss zusammen (ein Element hat nur ein `style`). */
function farben2(fuellung: string, umriss: string): string {
  const stil = (x: string) => x.includes('(') && !x.startsWith('rgba(');
  if (!stil(fuellung) && !stil(umriss)) return `fill="${fuellung}" stroke="${umriss}"`;
  return `style="fill:${fuellung};stroke:${umriss}"`;
}

const zahl = (x: number): string => String(Math.round(x * 100) / 100);
/** Millimeter in Blattpixel für `<use>`, auf vier Stellen (5,4054). */
const MASSSTAB = Math.round(MM * 10000) / 10000;
const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface SeiteOptionen {
  /** Seite in Millimetern. */
  breite: number;
  hoehe: number;
  farben: PapierFarben;
  /** Dünnste Linie in Millimetern (in der Schreibfläche ein Bildschirmpixel, damit klein gezoomt nichts verschwindet). */
  mindestens?: number;
  /** Macht Kennungen von Mustern eindeutig. */
  kennung: string;
  worte?: PapierWorte;
  /** Beispielschrift auf den Zeilen (Vorschau der Papierwahl), je Zeile ein Satz. */
  probe?: readonly string[];
  /** Papiersorte, damit die Probeschrift auf dunklem Papier hell schreibt. */
  sorte?: string;
}

/** Schrift der Probeschrift: eine Handschrift des Systems, sonst die geschwungene Vorgabe des Browsers. */
const PROBE_SCHRIFT = "'Bradley Hand', Noteworthy, 'Segoe Print', cursive";

/** Eine Seite der Vorlage als SVG-Elemente in Millimetern, ohne Grund. */
export function seiteSvg(vorlage: Vorlage, w: PapierWerte, o: SeiteOptionen): string {
  const { breite: W, hoehe: H, farben: F } = o;
  const wort = (x: PapierWort) => (o.worte ? xml(o.worte(x)) : '');
  const st = Math.max(o.mindestens ?? 0, w.staerke);
  const strich = w.stil === 'strich' ? ` stroke-dasharray="1.6 1.1"` : w.stil === 'punkt' ? ` stroke-dasharray="0.01 ${zahl(Math.max(0.9, st * 4))}" stroke-linecap="round"` : '';
  const e: string[] = [];
  const oben: string[] = [];
  /** Wo Probeschrift stehen kann: Grundlinie und Größe je Zeile. */
  const schreibzeilen: { x: number; y: number; groesse: number; bis: number }[] = [];
  const zeileMerken = (x: number, y: number, groesse: number, bis = W - 3) => schreibzeilen.push({ x, y, groesse, bis });
  const L = (x1: number, y1: number, x2: number, y2: number, b = st, f = F.linie, art = strich) =>
    e.push(`<line x1="${zahl(x1)}" y1="${zahl(y1)}" x2="${zahl(x2)}" y2="${zahl(y2)}" ${farbe('stroke', f)} stroke-width="${zahl(b)}"${art}/>`);
  const R = (x: number, y: number, b: number, h: number, dicke = st, rx = 0) =>
    e.push(`<rect x="${zahl(x)}" y="${zahl(y)}" width="${zahl(b)}" height="${zahl(h)}" rx="${zahl(rx)}" fill="none" ${farbe('stroke', F.linie)} stroke-width="${zahl(dicke)}"/>`);
  const P = (x: number, y: number, r: number) => e.push(`<circle cx="${zahl(x)}" cy="${zahl(y)}" r="${zahl(r)}" ${farbe('fill', F.linie)}/>`);
  const T = (x: number, y: number, text: string, groesse = 3, anker = 'start') => {
    if (text) oben.push(`<text x="${zahl(x)}" y="${zahl(y)}" font-size="${zahl(groesse)}" font-family="sans-serif" ${farbe('fill', F.linie)} text-anchor="${anker}">${text}</text>`);
  };
  const dick = (faktor: number) => st * faktor;
  const rand = () => {
    if (w.randLinks > 0) oben.push(`<line x1="${zahl(w.randLinks)}" y1="0" x2="${zahl(w.randLinks)}" y2="${zahl(H)}" ${farbe('stroke', F.rand)} stroke-width="${zahl(dick(1.2))}"/>`);
    if (w.randRechts > 0) oben.push(`<line x1="${zahl(W - w.randRechts)}" y1="0" x2="${zahl(W - w.randRechts)}" y2="${zahl(H)}" ${farbe('stroke', F.rand)} stroke-width="${zahl(dick(1.2))}"/>`);
  };
  const zeilen = (y0: number, dy: number, xa: number, xb: number, unten = H - 4) => {
    for (let y = y0 + dy; y <= unten; y += dy) {
      L(xa, y, xb, y);
      zeileMerken(Math.max(xa, w.randLinks) + 3, y - dy * 0.2, dy * 0.62, (w.randRechts > 0 ? Math.min(xb, W - w.randRechts) : xb) - 3);
    }
  };

  const lineatur = (schraeg: boolean) => {
    const h = w.abstand, a = w.anteil / 100, ob = ((1 - a) / 2) * h;
    for (let y = w.kopf + 6; y + h <= H - 4; y += h + w.luecke) {
      if (w.band) e.push(`<rect x="0" y="${zahl(y + ob)}" width="${zahl(W)}" height="${zahl(a * h)}" ${farbe('fill', F.band)}/>`);
      if (schraeg) {
        const dx = h / Math.tan((w.neigung * Math.PI) / 180);
        for (let x = -dx; x < W; x += w.schraeg) L(x, y + h, x + dx, y, dick(0.6));
      }
      L(0, y, W, y);
      L(0, y + ob, W, y + ob);
      L(0, y + ob + a * h, W, y + ob + a * h, dick(1.5));
      L(0, y + h, W, y + h);
      zeileMerken(Math.max(6, w.randLinks + 3), y + ob + a * h, (a * h) / 0.42);
    }
    rand();
  };
  const raster = (g: number, haupt: number, mittel: number, grund: number) => {
    const b = (i: number) => (haupt && i % haupt === 0 ? grund * 2.2 : mittel && i % mittel === 0 ? grund * 1.5 : grund);
    for (let i = 0, x = 0; x <= W + 0.01; i++, x += g) L(x, w.kopf, x, H, b(i));
    for (let i = 0, y = w.kopf; y <= H + 0.01; i++, y += g) L(0, y, W, y, b(i));
    rand();
  };
  const punkte = () => {
    const g = w.abstand, r = Math.max(0.16, st * 0.9);
    for (let y = w.kopf + g / 2; y <= H; y += g) for (let x = g / 2; x <= W; x += g) P(x, y, r);
  };
  const noten = (linien: number, tab: boolean) => {
    const l = w.linie;
    for (let y = w.kopf + 8; y + (linien - 1) * l <= H - 4; y += w.abstand) {
      for (let k = 0; k < linien; k++) L(8, y + k * l, W - 8, y + k * l);
      L(8, y, 8, y + (linien - 1) * l, dick(1.4), F.linie, '');
      L(W - 8, y, W - 8, y + (linien - 1) * l, dick(1.4), F.linie, '');
      if (tab) ['T', 'A', 'B'].forEach((b, k) => T(11, y + (k + 1.2) * l * 1.55, b, l * 1.3));
      if (w.text) {
        const ty = y + (linien - 1) * l + (w.abstand - (linien - 1) * l) * 0.6;
        if (ty < H - 4) {
          L(8, ty, W - 8, ty, dick(0.8), F.linie, ` stroke-dasharray="1.2 1"`);
          zeileMerken(10, ty - 0.8, Math.min(7, (w.abstand - (linien - 1) * l) * 0.5));
        }
      }
    }
  };

  const zeichnen: Record<Vorlage['art'], () => void> = {
    blanko: () => {},
    liniert: () => {
      zeilen(w.kopf - w.abstand, w.abstand, 0, W);
      if (w.kopflinie) L(0, w.kopf, W, w.kopf, dick(2.2), F.linie, '');
      if (w.datum) {
        const xb = W - (w.randRechts || 12);
        L(xb - 42, 24, xb, 24, st, F.linie, '');
        T(xb - 42, 22, wort('datum'), 2.8);
      }
      rand();
    },
    lineatur: () => lineatur(false),
    schoen: () => lineatur(true),
    raster: () => raster(w.abstand, w.haupt, 0, st),
    millimeter: () => raster(1, w.haupt || 10, 5, st * 0.55),
    punkte,
    iso: () => {
      const a = w.abstand * 0.866;
      for (const grad of [90, 30, 150]) {
        const r = (grad * Math.PI) / 180, d = [Math.cos(r), Math.sin(r)], n = [-d[1], d[0]];
        const proj = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => x * n[0] + y * n[1]);
        const lang = W + H;
        for (let k = Math.floor(Math.min(...proj) / a); k <= Math.ceil(Math.max(...proj) / a); k++) {
          const px = n[0] * k * a, py = n[1] * k * a;
          L(px - d[0] * lang, py - d[1] * lang, px + d[0] * lang, py + d[1] * lang);
        }
      }
    },
    isopunkte: () => {
      const g = w.abstand, r = Math.max(0.16, st * 0.9);
      for (let j = 0, y = 0; y <= H; j++, y += g * 0.866) for (let x = j % 2 ? g / 2 : 0; x <= W; x += g) P(x, y, r);
    },
    waben: () => {
      const s = w.abstand / 2, h3 = Math.sqrt(3) * s;
      for (let i = 0; i * 1.5 * s < W + s; i++) for (let j = -1; j * h3 < H + h3; j++) {
        const cx = i * 1.5 * s, cy = j * h3 + (i % 2 ? h3 / 2 : 0);
        const p = [0, 60, 120, 180, 240, 300].map((g) => `${zahl(cx + s * Math.cos((g * Math.PI) / 180))} ${zahl(cy + s * Math.sin((g * Math.PI) / 180))}`);
        e.push(`<path d="M${p.join('L')}Z" fill="none" ${farbe('stroke', F.linie)} stroke-width="${zahl(st)}"${strich}/>`);
      }
    },
    polar: () => {
      const cx = W / 2, cy = H / 2, weit = Math.hypot(W, H) / 2;
      for (let r = w.abstand; r < weit; r += w.abstand) e.push(`<circle cx="${zahl(cx)}" cy="${zahl(cy)}" r="${zahl(r)}" fill="none" ${farbe('stroke', F.linie)} stroke-width="${zahl(st)}"${strich}/>`);
      for (let g = 0; g < 360; g += w.teilung) {
        const r = (g * Math.PI) / 180;
        L(cx, cy, cx + Math.cos(r) * weit, cy + Math.sin(r) * weit, g % 90 === 0 ? dick(2) : st);
      }
    },
    flucht: () => {
      const hy = (H * w.horizont) / 100, zwei = w.fluchtpunkte === '2', weit = Math.hypot(W, H);
      const fp: [number, number][] = zwei ? [[6, hy], [W - 6, hy]] : [[W / 2, hy]];
      for (const [px, py] of fp) for (let g = 0; g < 360; g += w.teilung) {
        const r = (g * Math.PI) / 180;
        L(px, py, px + Math.cos(r) * weit, py + Math.sin(r) * weit);
      }
      if (zwei) for (let x = 14; x < W - 8; x += 10) L(x, 0, x, H, dick(0.6));
      oben.push(`<line x1="0" y1="${zahl(hy)}" x2="${zahl(W)}" y2="${zahl(hy)}" ${farbe('stroke', F.rand)} stroke-width="${zahl(dick(2))}"/>`);
      for (const [px, py] of fp) oben.push(`<circle cx="${zahl(px)}" cy="${zahl(py)}" r="${zahl(Math.max(0.8, st * 3))}" ${farbe('fill', F.rand)}/>`);
    },
    cornell: () => {
      const unten = H - w.zusammen;
      L(0, w.kopf, W, w.kopf, dick(2.2), F.linie, '');
      for (let y = w.kopf + w.abstand; y < unten - 1; y += w.abstand) {
        L(0, y, W, y);
        zeileMerken(w.spalte + 3, y - w.abstand * 0.2, w.abstand * 0.62);
      }
      L(w.spalte, w.kopf, w.spalte, unten, dick(1.6), F.linie, '');
      L(0, unten, W, unten, dick(2.2), F.linie, '');
      for (let y = unten + w.abstand; y < H - 4; y += w.abstand) L(0, y, W, y);
      T(3, w.kopf + 4, wort('stichworte'), 2.6);
      T(w.spalte + 3, w.kopf + 4, wort('notizen'), 2.6);
      T(3, unten + 4, wort('zusammenfassung'), 2.6);
    },
    aufgaben: () => {
      L(0, w.kopf, W, w.kopf, dick(2.2), F.linie, '');
      const k = Math.min(6, w.abstand * 0.42);
      for (let y = w.kopf + w.abstand; y <= H - 4; y += w.abstand) {
        L(0, y, W, y);
        R(7, y - w.abstand * 0.25 - k, k, k, dick(1.4), 0.5);
        zeileMerken(7 + k + 3, y - w.abstand * 0.2, w.abstand * 0.62);
      }
    },
    tag: () => {
      const n = Math.max(1, w.bis - w.von), h = (H - w.kopf - 6) / n;
      L(0, w.kopf, W, w.kopf, dick(2.2), F.linie, '');
      T(6, w.kopf - 6, wort('datum'), 2.8);
      L(20, w.kopf - 6, 70, w.kopf - 6, st, F.linie, '');
      L(14, w.kopf, 14, H - 6, dick(1.2), F.linie, '');
      for (let i = 0; i <= n; i++) {
        const y = w.kopf + i * h;
        if (i > 0) L(0, y, W, y, dick(1.2));
        if (i < n) {
          L(14, y + h / 2, W, y + h / 2, dick(0.7), F.linie, ` stroke-dasharray="1 1"`);
          T(11, y + 4, String(w.von + i), 3, 'end');
        }
      }
    },
    woche: () => {
      const tage: PapierWort[] = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag', 'notizen'];
      const m = 6, bw = (W - 3 * m) / 2, bh = (H - w.kopf - 4 * m) / 4;
      tage.forEach((tag, i) => {
        const x = m + (i % 2) * (bw + m), y = w.kopf + m + Math.floor(i / 2) * (bh + m);
        R(x, y, bw, bh, dick(1.3), 1.2);
        T(x + 2.5, y + 5, wort(tag), 3);
        if (w.abstand > 0) for (let yy = y + 8 + w.abstand; yy < y + bh - 1; yy += w.abstand) L(x + 2, yy, x + bw - 2, yy, dick(0.8));
      });
    },
    besprechung: () => {
      const feld = (x: number, y: number, b: number, name: PapierWort) => { T(x, y - 1.5, wort(name), 2.6); L(x + 12, y, x + b, y, st, F.linie, ''); };
      feld(8, 16, W - 16, 'thema');
      feld(8, 26, 60, 'datum');
      feld(76, 26, W - 84, 'ort');
      feld(8, 36, W - 16, 'dabei');
      L(0, 42, W, 42, dick(2.2), F.linie, '');
      L(W - 34, 42, W - 34, H, dick(1.2), F.linie, '');
      T(W - 31, 46, wort('aufgaben'), 2.6);
      for (let y = 42 + w.abstand; y <= H - 4; y += w.abstand) {
        L(0, y, W, y);
        zeileMerken(6, y - w.abstand * 0.2, w.abstand * 0.62, W - 37);
      }
    },
    zweispaltig: () => {
      L(0, w.kopf, W, w.kopf, dick(2.2), F.linie, '');
      L(W / 2, w.kopf, W / 2, H, dick(1.6), F.linie, '');
      for (let y = w.kopf + w.abstand; y <= H - 4; y += w.abstand) {
        L(0, y, W, y);
        zeileMerken(6, y - w.abstand * 0.2, w.abstand * 0.62, W / 2 - 3);
      }
    },
    storyboard: () => {
      const m = 8, s = 6, c = w.spalten, r = w.reihen, [aw, ah] = w.seiten.split(':').map(Number);
      const bw = (W - 2 * m - (c - 1) * s) / c, block = (H - 2 * m) / r, bh = Math.min(bw * (ah / aw), block - 10);
      let n = 1;
      for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
        const x = m + i * (bw + s), y = m + j * block;
        R(x, y, bw, bh, dick(1.4), 0.8);
        T(x + 1.5, y - 1.2, String(n++), 2.6);
        for (let yy = y + bh + 5; yy < y + block - 2; yy += 5) L(x, yy, x + bw, yy, dick(0.7));
      }
    },
    comic: () => {
      const m = 8, g = w.luecke, reihen = [[1], [0.45, 0.55], [0.62, 0.38], [1 / 3, 1 / 3, 1 / 3]];
      const rh = (H - 2 * m - (reihen.length - 1) * g) / reihen.length;
      reihen.forEach((reihe, j) => {
        let x = m;
        const nutz = W - 2 * m - (reihe.length - 1) * g;
        for (const teil of reihe) {
          R(x, m + j * (rh + g), nutz * teil, rh, dick(1.5));
          x += nutz * teil + g;
        }
      });
    },
    geraete: () => {
      const m = 8, s = 6;
      if (w.form === 'telefon') {
        const bw = (W - 2 * m - 2 * s) / 3, bh = bw * 2.05;
        for (let y = m; y + bh + 18 <= H; y += bh + 22) for (let i = 0; i < 3; i++) {
          const x = m + i * (bw + s);
          R(x, y, bw, bh, dick(1.3), bw * 0.13);
          L(x + bw * 0.38, y + 2.2, x + bw * 0.62, y + 2.2, dick(2.2), F.linie, '');
          for (let yy = y + bh + 6; yy < y + bh + 19; yy += 5) L(x, yy, x + bw, yy, dick(0.7));
        }
      } else {
        const bw = W - 2 * m, bh = bw * 0.7;
        for (let y = m; y + bh + 12 <= H; y += bh + 14) {
          R(m, y, bw, bh, dick(1.3), 4);
          R(m + 4, y + 4, bw - 8, bh - 8, dick(0.7), 1.5);
        }
      }
    },
    mindmap: () => {
      punkte();
      e.push(`<ellipse cx="${zahl(W / 2)}" cy="${zahl(H / 2)}" rx="26" ry="15" ${farben2(F.grund, F.linie)} stroke-width="${zahl(dick(2.2))}"/>`);
    },
    noten: () => noten(5, false),
    tab: () => noten(6, true),
    akkorde: () => {
      const spalten = 4, kw = 18, kh = 22, sx = (W - spalten * kw) / (spalten + 1);
      for (let y = 18; y + kh + 4 <= H; y += kh + 16) for (let i = 0; i < spalten; i++) {
        const x = sx + i * (kw + sx);
        L(x, y - 7, x + kw, y - 7, dick(0.8));
        for (let k = 0; k < 6; k++) L(x + (k * kw) / 5, y, x + (k * kw) / 5, y + kh, st, F.linie, '');
        for (let k = 0; k <= 5; k++) L(x, y + (k * kh) / 5, x + kw, y + (k * kh) / 5, k === 0 ? dick(3.2) : st, F.linie, '');
      }
    },
  };
  zeichnen[vorlage.art]();
  const linien = e.length ? `<g opacity="${zahl(w.deckkraft / 100)}">${e.join('')}</g>` : '';
  const probe = (o.probe ?? []).slice(0, schreibzeilen.length).map((satz, i) => {
    const z = schreibzeilen[i];
    const groesse = Math.min(z.groesse, 8);
    return `<text x="${zahl(z.x)}" y="${zahl(z.y)}" font-family="${PROBE_SCHRIFT}" font-size="${zahl(groesse)}" style="fill:var(--kt-farbe-blau)">${xml(probePasst(satz, z.bis - z.x, groesse))}</text>`;
  });
  return linien + oben.join('') + (probe.length ? `<g style="${tintenStil(o.sorte ?? '')}">${probe.join('')}</g>` : '');
}

/**
 * Probeschrift bis zum Ende der Zeile: ganze Wörter, so viele, wie bei grob geschätzter Breite einer Handschrift
 * (halbe Schriftgröße je Zeichen) hineinpassen. Sie ist Beispiel, kein Text; ein Wort zu wenig stört nicht.
 */
function probePasst(satz: string, platz: number, groesse: number): string {
  let passt = '';
  for (const wort of satz.split(' ')) {
    const mit = passt ? `${passt} ${wort}` : wort;
    if (mit.length * groesse * 0.5 > platz) break;
    passt = mit;
  }
  return passt;
}

/** Zwei Löcher am linken Rand einer Seite (Millimeter), mittig wie beim Locher. */
function lochungSvg(w: PapierWerte, F: PapierFarben, H: number, y0 = 0): string {
  if (!w.lochung) return '';
  return [H / 2 - 40, H / 2 + 40].map((y) => `<circle cx="7" cy="${zahl(y0 + y)}" r="2.5" ${farbe('fill', F.tisch)}/>`).join('');
}

/** Hat die Vorlage Zeilen, auf denen Probeschrift stehen kann? */
export function hatSchreibzeilen(vorlage: Vorlage): boolean {
  return ['liniert', 'lineatur', 'schoen', 'cornell', 'aufgaben', 'besprechung', 'zweispaltig'].includes(vorlage.art)
    || (vorlage.art === 'noten' && !!vorlage.werte.text);
}

/** Körnung als Kachel: Das Rauschen entsteht einmal je Kachel, nicht für die ganze Seite (schont das iPad). */
function strukturSvg(struktur: Struktur, kennung: string, W: number, H: number): string {
  if (struktur === 'glatt') return '';
  const rau = struktur === 'rau';
  const kachel = 40;
  return `<defs><filter id="${kennung}-f" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="${rau ? 1.4 : 2.4}" numOctaves="2" seed="7" stitchTiles="stitch"/>`
    + `<feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 ${rau ? 0.9 : 0.6} -0.2"/></filter>`
    + `<pattern id="${kennung}-k" width="${kachel}" height="${kachel}" patternUnits="userSpaceOnUse"><rect width="${kachel}" height="${kachel}" filter="url(#${kennung}-f)"/></pattern></defs>`
    + `<rect width="${zahl(W)}" height="${zahl(H)}" fill="url(#${kennung}-k)" opacity="0.4"/>`;
}

export interface PapierZeichnen {
  ziel: FarbZiel;
  app: AppFarben;
  /** Dünnste Linie in Blattpixeln (in der Schreibfläche ein Bildschirmpixel, damit klein gezoomt nichts verschwindet). */
  mindestensPx?: number;
  /** Macht Kennungen von Mustern eindeutig. */
  kennung: string;
  worte?: PapierWorte;
}

/** Eine einzelne Seite (Millimeter) mit Grund, Körnung und Lochung: Papierwahl und Vollseite. */
export function seiteMitGrund(papier: Papier, breite: number, hoehe: number, o: PapierZeichnen & { probe?: readonly string[] }): string {
  const vorlage = vorlageVon(papier.vorlage);
  const w = werteVon(vorlage, papier.werte);
  const farben = farbenVon(papier.sorte, w.ton, o.ziel, o.app);
  return `<rect width="${zahl(breite)}" height="${zahl(hoehe)}" ${farbe('fill', farben.grund)}/>`
    + strukturSvg(papier.struktur, o.kennung, breite, hoehe)
    + seiteSvg(vorlage, w, { breite, hoehe, farben, mindestens: (o.mindestensPx ?? 0) / MM, kennung: o.kennung, worte: o.worte, probe: o.probe, sorte: papier.sorte })
    + lochungSvg(w, farben, hoehe);
}

/**
 * Papier eines ganzen Blatts in Blattpixeln, alles mit `kt:papier` gekennzeichnet (so erkennt das Lesen einer Datei,
 * was Papier ist und nicht Inhalt). Eine Vorlage, die jede Seite gliedert, steht einmal in `<defs>` und wird je Seite
 * mit `<use>` versetzt; ein fortlaufendes Muster läuft einmal über die ganze Höhe.
 */
export function blattPapierSvg(b: Pick<Blatt, 'breite' | 'hoehe' | 'fest'> & { papier: Papier }, o: PapierZeichnen & { grund: boolean }): string {
  const vorlage = vorlageVon(b.papier.vorlage);
  const w = werteVon(vorlage, b.papier.werte);
  const farben = farbenVon(b.papier.sorte, w.ton, o.ziel, o.app);
  const W = b.breite / MM;
  const sh = seitenHoehe(b);
  const n = seitenZahl(b);
  const mindestens = (o.mindestensPx ?? 0) / MM;
  const teile: string[] = [];
  if (o.grund) teile.push(`<rect width="${zahl(b.breite)}" height="${zahl(b.hoehe)}" ${farbe('fill', farben.grund)} kt:papier=""/>`);
  const massstab = `scale(${MASSSTAB})`;
  if (fortlaufend(vorlage)) {
    const H = b.hoehe / MM;
    const inhalt = strukturSvg(b.papier.struktur, o.kennung, W, H)
      + seiteSvg(vorlage, w, { breite: W, hoehe: H, farben, mindestens, kennung: o.kennung, worte: o.worte });
    const loecher = Array.from({ length: n }, (_, i) => lochungSvg(w, farben, sh / MM, (i * sh) / MM)).join('');
    if (inhalt || loecher) teile.push(`<g transform="${massstab}" kt:papier="">${inhalt}${loecher}</g>`);
    return teile.join('');
  }
  const H = sh / MM;
  const seite = strukturSvg(b.papier.struktur, o.kennung, W, H)
    + seiteSvg(vorlage, w, { breite: W, hoehe: H, farben, mindestens, kennung: o.kennung, worte: o.worte })
    + lochungSvg(w, farben, H);
  // Die Seite beschneidet sich selbst (inneres svg): Lange Linien wie Fluchtstrahlen reichen nicht in die nächste Seite.
  teile.push(`<defs kt:papier=""><svg id="${o.kennung}-s" width="${zahl(W)}" height="${zahl(H)}" overflow="hidden">${seite}</svg></defs>`);
  for (let i = 0; i < n; i++) {
    teile.push(`<use href="#${o.kennung}-s" transform="translate(0 ${zahl(i * sh)}) ${massstab}" kt:papier=""/>`);
  }
  return teile.join('');
}
