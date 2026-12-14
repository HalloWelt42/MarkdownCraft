/**
 * InkML (https://www.w3.org/TR/InkML/) für Handschrift-Notizen: Export mit denselben Kanälen wie die
 * Schriftproben (`proben/inkml.ts`: X Y T F OA OE, T in Sekunden ab Strichbeginn) samt Pinsel (Farbe, Breite) und
 * Zeitpunkt, Import fremder InkML-Dateien.
 *
 * Import: Kanäle in beliebiger Reihenfolge nach `traceFormat` (fehlt es, X und Y), Werte mit den Vorsätzen `!` (Wert),
 * `'` (erste Differenz) und `"` (zweite Differenz) sowie `*` (wie zuvor) und `?` (unbekannt); Druck wird auf 0 bis 1
 * gebracht (über `max` des Kanals, sonst über den größten Wert), Winkel in Grad werden zu Radiant, Zeiten in ms oder s.
 * Ohne Einheit in Pixeln wird die Schrift auf die Breite des Blatts gebracht. Farbe aus dem Pinsel wird die nächste
 * Farbe der Palette.
 */
import { dokumentLesen } from './dokument';
import { umrissPunkte } from '../formen/geometrie';
import { istOffen, type Form } from '../formen/modell';
import { gefuehlAus, neueKennung, strichArtAus, strichGestuft, winkelAus, type Blatt, type Punkt, type Strich, type StrichArt } from '../modell';
import { inkmlSchreiben, type InkmlStrich } from '../proben/inkml';
import { MARKER_FARBEN, TINTEN, VORGABEN } from '../vorgaben';
import { durchscheinend, farbeLesen } from '../zeichnen/farben';
import { farbWert } from './werte';

/** Pinsel eines Strichs: Marker durchscheinend wie in der Datei, dazu die Art für MarkdownCraft. */
function pinselVon(s: Strich): InkmlStrich['pinsel'] {
  const art = s.unbekannteArt ?? s.werkzeug;
  if (s.werkzeug === 'marker') {
    const f = farbeLesen(farbWert(s.farbe));
    const d = f ? durchscheinend(f, [255, 255, 255, 1]) : null;
    if (d) {
      const hex = (w: number) => Math.round(Math.min(255, Math.max(0, w))).toString(16).padStart(2, '0');
      return { farbe: `#${hex(d[0])}${hex(d[1])}${hex(d[2])}`, breite: s.staerke, werkzeug: art, durchsicht: Math.round((1 - d[3]) * 1000) / 1000 };
    }
  }
  return {
    farbe: farbWert(s.farbe),
    breite: s.staerke,
    ...(art !== 'fueller' ? { werkzeug: art } : {}),
    ...(s.winkel !== undefined ? { winkel: s.winkel } : {}),
    ...(s.gefuehl && s.gefuehl !== 'mittel' ? { gefuehl: s.gefuehl } : {}),
  };
}

/** Punkte entlang des Umrisses einer Form höchstens so weit auseinander (Blattpixel). */
const FORM_SCHRITT = 4;

/**
 * Eine Form als Striche entlang ihres Umrisses (beim Pfeil Schaft und Spitze), in einer Gruppe mit dem Vermerk
 * `klartext-form` (Art) und bei gefüllten Formen `klartext-fuellung`. Zeit und Neigung sind nicht gemessen: Jeder Punkt
 * trägt den Zeitpunkt der Form, mittleren Druck und einen senkrechten Stift.
 */
function formAlsStriche(f: Form): InkmlStrich[] {
  const annotationen = [{ typ: 'klartext-form', text: f.art }, ...(!istOffen(f) && f.fuellung ? [{ typ: 'klartext-fuellung', text: 'ja' }] : [])];
  return umrissPunkte(f, FORM_SCHRITT).map((zug) => ({
    beginn: f.beginn,
    ende: f.beginn,
    punkte: zug.map((p) => ({ x: p.x, y: p.y, zeit: f.beginn, druck: VORGABEN.stift.druckOhneMessung, azimut: 0, hoehe: Math.PI / 2 })),
    pinsel: { farbe: farbWert(f.farbe), breite: f.staerke },
    vermerk: { gruppe: f.id, annotationen },
  }));
}

/** Export: alle Striche, dahinter die Formen als Striche, Zeit ab dem ersten Strich, `timestamp` mit dessen Zeitpunkt. */
export function blattAlsInkml(b: Blatt, titel: string): string {
  const beginne = [...b.striche.map((s) => s.beginn), ...b.formen.map((f) => f.beginn)];
  const zeitpunkt = beginne.length ? kleinster(beginne) : undefined;
  const striche: InkmlStrich[] = b.striche.map((s) => {
    const letzte = s.punkte.at(-1)?.t ?? 0;
    return {
      beginn: s.beginn,
      ende: s.beginn + letzte,
      punkte: s.punkte.map((p) => ({ x: p.x, y: p.y, zeit: s.beginn + p.t, druck: p.druck, azimut: p.azimut, hoehe: p.hoehe })),
      pinsel: pinselVon(s),
    };
  });
  striche.push(...b.formen.flatMap(formAlsStriche));
  return inkmlSchreiben({
    annotationen: [
      { typ: 'title', text: titel },
      { typ: 'klartext', text: 'Handschrift-Notiz' },
    ],
    striche,
    ...(zeitpunkt !== undefined ? { zeitpunkt } : {}),
  });
}

/**
 * Kleinster und größter Wert ohne Ausbreiten in die Argumente (`Math.min(...werte)` scheitert ab rund 100 000 Werten
 * am Stapel, eine lange InkML-Sitzung hat mehr Punkte).
 */
function kleinster(werte: readonly number[]): number {
  let m = Infinity;
  for (const w of werte) if (w < m) m = w;
  return m;
}

function groesster(werte: readonly number[]): number {
  let m = -Infinity;
  for (const w of werte) if (w > m) m = w;
  return m;
}

// ---------- Import ----------

export type InkmlImport = { ok: true; striche: Strich[] } | { ok: false; grund: 'kein_inkml' | 'keine_striche' };

interface Kanal {
  name: string;
  einheit: string;
  max?: number;
}

const INKML = 'http://www.w3.org/2003/InkML';

function kinder(el: Element | Document, name: string): Element[] {
  const mitNs = [...el.getElementsByTagNameNS(INKML, name)];
  return mitNs.length ? mitNs : [...el.getElementsByTagName(name)];
}

function kanaeleAus(format: Element | undefined): Kanal[] {
  if (!format) return [{ name: 'X', einheit: '' }, { name: 'Y', einheit: '' }];
  return kinder(format, 'channel').map((c) => {
    const max = Number(c.getAttribute('max'));
    return {
      name: (c.getAttribute('name') ?? '').toUpperCase(),
      einheit: (c.getAttribute('units') ?? '').toLowerCase(),
      ...(Number.isFinite(max) && c.hasAttribute('max') ? { max } : {}),
    };
  });
}

/** Zerlegt den Text eines `trace` in Punkte mit Rohwerten je Kanal (Vorsätze nach InkML 1.0, Abschnitt 3.2.1). */
export function traceWerte(text: string, anzahl: number): number[][] {
  const punkte: number[][] = [];
  const art: ('wert' | 'erste' | 'zweite')[] = Array(anzahl).fill('wert');
  const vorher: number[] = Array(anzahl).fill(0);
  const geschw: number[] = Array(anzahl).fill(0);
  for (const roh of text.split(',')) {
    const zeichen = roh.match(/[!'"]|[*?]|[TF](?![a-z])|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!zeichen) continue;
    const punkt: number[] = [];
    let kanal = 0;
    for (const z of zeichen) {
      if (kanal >= anzahl) break;
      if (z === '!') { art[kanal] = 'wert'; continue; }
      if (z === "'") { art[kanal] = 'erste'; continue; }
      if (z === '"') { art[kanal] = 'zweite'; continue; }
      let w: number;
      if (z === '*' || z === '?') w = vorher[kanal] + (art[kanal] === 'wert' ? 0 : geschw[kanal]);
      else if (z === 'T' || z === 'F') w = z === 'T' ? 1 : 0;
      else {
        const n = Number(z);
        if (art[kanal] === 'wert') w = n;
        else if (art[kanal] === 'erste') w = vorher[kanal] + n;
        else w = vorher[kanal] + geschw[kanal] + n;
      }
      geschw[kanal] = punkte.length ? w - vorher[kanal] : 0;
      vorher[kanal] = w;
      punkt.push(w);
      kanal += 1;
    }
    if (punkt.length === anzahl) punkte.push(punkt);
  }
  return punkte;
}

const PX_JE: Record<string, number> = { px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, himetric: 96 / 2540 };

function zeitFaktor(einheit: string): number {
  return einheit === 's' ? 1000 : einheit === 'us' ? 0.001 : 1;
}

function winkelFaktor(einheit: string): number {
  return einheit === 'deg' ? Math.PI / 180 : 1;
}

/** Nächste Farbe der Palette der Art (Tinte oder Marker; beim Marker der durchscheinende Ton wie im Export). */
function naechsteFarbe(wert: string | null, art: StrichArt): string {
  const palette = art === 'marker' ? MARKER_FARBEN : TINTEN;
  const vorgabe = art === 'marker' ? VORGABEN.marker.farbe : VORGABEN.stift.farbe;
  if (!wert) return vorgabe;
  const rgb = hexZuRgb(wert);
  if (!rgb) return vorgabe;
  let beste: string = vorgabe;
  let abstand = Infinity;
  for (const t of palette) {
    const f = farbeLesen(farbWert(t.id));
    const q = f && art === 'marker' ? durchscheinend(f, [255, 255, 255, 1]) : hexZuRgb(farbWert(t.id));
    if (!q) continue;
    const d = (rgb[0] - q[0]) ** 2 + (rgb[1] - q[1]) ** 2 + (rgb[2] - q[2]) ** 2;
    if (d < abstand) {
      abstand = d;
      beste = t.id;
    }
  }
  return beste;
}

function hexZuRgb(wert: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(wert.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

interface Pinsel {
  farbe: string | null;
  breite: number | null;
  werkzeug: string | null;
  winkel: string | null;
  gefuehl: string | null;
}

function pinselAus(dok: Document): Map<string, Pinsel> {
  const karte = new Map<string, Pinsel>();
  for (const b of kinder(dok, 'brush')) {
    const id = b.getAttribute('xml:id') ?? b.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'id') ?? '';
    const eigen = (name: string) => kinder(b, 'brushProperty').find((p) => p.getAttribute('name') === name);
    const breite = eigen('width');
    const einheit = (breite?.getAttribute('units') ?? 'px').toLowerCase();
    const wert = Number(breite?.getAttribute('value'));
    karte.set(id, {
      farbe: eigen('color')?.getAttribute('value') ?? null,
      breite: Number.isFinite(wert) && wert > 0 ? wert * (PX_JE[einheit] ?? 1) : null,
      werkzeug: eigen('klartext-werkzeug')?.getAttribute('value') ?? null,
      winkel: eigen('markdowncraft-federwinkel')?.getAttribute('value') ?? null,
      gefuehl: eigen('markdowncraft-druckgefuehl')?.getAttribute('value') ?? null,
    });
  }
  return karte;
}

/**
 * Striche aus einer InkML-Datei, auf das Blatt gebracht: in Pixeln bleibt die Lage, sonst wird auf die Breite des
 * Blatts (mit Rand) verkleinert oder vergrößert und unter `obenAb` gesetzt.
 */
export function inkmlLesen(text: string, ziel: { breite: number; obenAb: number; jetzt: number }): InkmlImport {
  return dokumentLesen(text, 'application/xml', (dok) => inkmlAusDokument(dok, ziel)) ?? { ok: false, grund: 'kein_inkml' };
}

function inkmlAusDokument(dok: Document, ziel: { breite: number; obenAb: number; jetzt: number }): InkmlImport {
  if (dok.getElementsByTagName('parsererror').length || dok.documentElement?.localName !== 'ink') return { ok: false, grund: 'kein_inkml' };
  const formate = new Map<string, Kanal[]>();
  for (const f of kinder(dok, 'traceFormat')) {
    const id = f.getAttribute('xml:id') ?? '';
    formate.set(id, kanaeleAus(f));
  }
  const kontexte = new Map<string, Kanal[]>();
  for (const c of kinder(dok, 'context')) {
    const format = kinder(c, 'traceFormat')[0];
    const kanaele = format ? kanaeleAus(format) : formate.get((c.getAttribute('traceFormatRef') ?? '').replace(/^#/, ''));
    if (kanaele) kontexte.set(c.getAttribute('xml:id') ?? '', kanaele);
  }
  const vorgabe = kinder(dok, 'traceFormat').length ? kanaeleAus(kinder(dok, 'traceFormat')[0]) : kanaeleAus(undefined);
  const pinsel = pinselAus(dok);
  const zeitpunkt = Number(kinder(dok, 'timestamp')[0]?.getAttribute('time'));
  const basis = Number.isFinite(zeitpunkt) && zeitpunkt > 0 ? zeitpunkt : ziel.jetzt;

  type Roh = { punkte: Punkt[]; beginn: number; farbe: string | null; breite: number | null; werkzeug: string | null; winkel: string | null; gefuehl: string | null; einheit: string };
  const rohe: Roh[] = [];
  for (const trace of kinder(dok, 'trace')) {
    const kanaele = kontexte.get((trace.getAttribute('contextRef') ?? '').replace(/^#/, '')) ?? vorgabe;
    const stelle = (name: string) => kanaele.findIndex((k) => k.name === name);
    const [ix, iy, it, ifd, ioa, ioe] = ['X', 'Y', 'T', 'F', 'OA', 'OE'].map(stelle);
    if (ix < 0 || iy < 0) continue;
    const werte = traceWerte(trace.textContent ?? '', kanaele.length);
    if (!werte.length) continue;
    const tF = it >= 0 ? zeitFaktor(kanaele[it].einheit) : 1;
    const maxF = ifd >= 0 ? (kanaele[ifd].max ?? Math.max(1, groesster(werte.map((w) => w[ifd])))) : 1;
    const t0 = it >= 0 ? werte[0][it] * tF : 0;
    const punkte = werte.map((w) => ({
      x: w[ix],
      y: w[iy],
      t: it >= 0 ? Math.max(0, w[it] * tF - t0) : 0,
      druck: ifd >= 0 ? Math.min(1, Math.max(0, w[ifd] / maxF)) : VORGABEN.stift.druckOhneMessung,
      azimut: ioa >= 0 ? w[ioa] * winkelFaktor(kanaele[ioa].einheit) : 0,
      hoehe: ioe >= 0 ? w[ioe] * winkelFaktor(kanaele[ioe].einheit) : Math.PI / 2,
    }));
    const versatz = Number(trace.getAttribute('timeOffset'));
    const p = pinsel.get((trace.getAttribute('brushRef') ?? '').replace(/^#/, ''));
    rohe.push({
      punkte,
      beginn: basis + (Number.isFinite(versatz) ? versatz : 0),
      farbe: p?.farbe ?? null,
      breite: p?.breite ?? null,
      werkzeug: p?.werkzeug ?? null,
      winkel: p?.winkel ?? null,
      gefuehl: p?.gefuehl ?? null,
      einheit: kanaele[ix].einheit,
    });
  }
  if (!rohe.length) return { ok: false, grund: 'keine_striche' };

  // In Pixeln (oder umrechenbaren Längen) bleibt die Lage, sofern die Schrift auf das Blatt passt; sonst einpassen.
  const masse = rohe.map((r) => PX_JE[r.einheit] ?? 0);
  const alleGemessen = masse.every((m) => m > 0);
  for (const [i, r] of rohe.entries()) if (alleGemessen) for (const p of r.punkte) { p.x *= masse[i]; p.y *= masse[i]; }
  const alle = rohe.flatMap((r) => r.punkte);
  const x0 = kleinster(alle.map((p) => p.x));
  const x1 = groesster(alle.map((p) => p.x));
  const y0 = kleinster(alle.map((p) => p.y));
  const rand = VORGABEN.blatt.linienOben / 2;
  const passt = alleGemessen && x0 >= 0 && x1 <= ziel.breite;
  const faktor = passt ? 1 : (ziel.breite - 2 * rand) / Math.max(1, x1 - x0);
  const dx = passt ? 0 : rand - x0 * faktor;
  const dy = passt ? Math.max(0, ziel.obenAb - y0) : ziel.obenAb - y0 * faktor;
  const striche = rohe.map((r) => strichGestuft({
    id: neueKennung(),
    ...strichArtAus(r.werkzeug ?? 'fueller'),
    farbe: naechsteFarbe(r.farbe, strichArtAus(r.werkzeug ?? 'fueller').werkzeug),
    staerke: r.breite ? r.breite * (alleGemessen ? 1 : faktor) : VORGABEN.stift.staerke,
    ...(winkelAus(r.winkel) !== undefined ? { winkel: winkelAus(r.winkel) } : {}),
    ...(gefuehlAus(r.gefuehl) ? { gefuehl: gefuehlAus(r.gefuehl) } : {}),
    beginn: r.beginn,
    ohneDruck: false,
    punkte: r.punkte.map((p) => ({ ...p, x: p.x * faktor + dx, y: p.y * faktor + dy })),
  }));
  return { ok: true, striche };
}
