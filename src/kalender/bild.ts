/**
 * Papier einer Doppelseite des Notizkalenders als SVG in Blattpixeln, aus dem Aufbau (`aufbau.ts`). Die
 * Farben sind Variablen der App: Papier, Linien und Schrift folgen Hell und Dunkel ohne neues Zeichnen. Getippte
 * Einträge zeichnet die Ansicht darüber; hier stehen nur Gedrucktes und die Listen des Monats.
 */
import { montagDer, plus, teile, wochentag, type Monat, type Tag } from './datum';
import type { Feiertag, FeiertagKennung } from './feiertage';
import { DOPPELSEITE, KOPF_HOEHE, LINIEN_ABSTAND, SEITE, type Doppelseitenaufbau, type Feld, type KopfText, type MiniMonat, type Seitenaufbau } from './aufbau';

/** Worte, die die Zeichnung braucht (aus den Texten der App). */
export interface KalenderWorte {
  monate: readonly string[];
  tage: readonly string[];
  tageKurz: readonly string[];
  woche: (kw: number) => string;
  feiertag: Record<FeiertagKennung, string>;
  notizen: string;
  ziele: string;
  gewohnheiten: string;
  gewohnheit: string;
  rueckblickMonat: string;
  rueckblickWoche: string;
  tippenOeffnet: string;
  /** Spanne der Jahresseite: "Januar bis Juni". */
  monateVonBis: (von: string, bis: string) => string;
  /** Dieselbe Spanne mit dem Hinweis auf unterstrichene Tage. */
  monateUnterstrichen: (spanne: string) => string;
  geburtstageIm: (monat: string) => string;
  /** Titel der Feiertagsliste im Monat (wie im Entwurf ohne Monatsnamen). */
  feiertage: string;
  keine: string;
}

/** Schrift des Gedruckten: `faktor` vergrößert alle Größen, `stark` druckt eine Stufe fetter (Telefon). */
export interface KalenderSchrift {
  faktor: number;
  stark: boolean;
}

export const NORMALE_SCHRIFT: KalenderSchrift = { faktor: 1, stark: false };
/** Am Telefon eine Stufe größer und fett, damit die verkleinerte Seite lesbar bleibt. */
export const TELEFON_SCHRIFT: KalenderSchrift = { faktor: 1.2, stark: true };

export interface BildDaten {
  worte: KalenderWorte;
  /** Ohne Angabe `NORMALE_SCHRIFT` (auch beim Drucken). */
  schrift?: KalenderSchrift;
  /** Auf dem Bildschirm als Buch: Schatten am Falz und runde Ecken (nicht beim Drucken einzelner Seiten). */
  buch?: boolean;
  feiertage: ReadonlyMap<Tag, Feiertag>;
  heute: Tag;
  /** Tage mit Einträgen (Jahresübersicht: unterstrichen). */
  markiert: ReadonlySet<Tag>;
  /** Geburtstage je Monat für die Liste der Monatsseite. */
  geburtstage: (monat: Monat) => { tag: Tag; text: string }[];
}

/**
 * Farben: auf dem Bildschirm die des Entwurfs Kalender 01 (`--kal-*` der Schreibseite), beim Drucken die der App.
 * `linie` ist die feine Linie zum Schreiben, `kopf` die kräftige Farbe des Gedruckten und der Trennlinien.
 */
const F = {
  papier: 'var(--kal-papier, var(--kt-flaeche-inhalt))',
  linie: 'var(--kal-papier-linie, var(--kt-linie-stark))',
  text: 'var(--kal-papier-kopf, var(--kt-text))',
  leise: 'var(--kt-text-gedimmt)',
  rot: 'var(--kal-feiertag, var(--kt-farbe-rot))',
  akzent: 'var(--kal-heute, var(--kt-akzent))',
  heute: 'var(--kal-heute, var(--kt-akzent))',
};

const z = (n: number) => String(Math.round(n * 10) / 10);

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function schriftVon(d: BildDaten): KalenderSchrift {
  return d.schrift ?? NORMALE_SCHRIFT;
}

/** Schriftgröße in Blattpixeln nach der Schrift der Ansicht. */
function groesseIn(d: BildDaten, groesse: number): number {
  return groesse * schriftVon(d).faktor;
}

function text(d: BildDaten, x: number, y: number, groesse: number, inhalt: string, o: { farbe?: string; dick?: boolean; anker?: 'start' | 'middle' | 'end'; versal?: boolean; deckung?: number } = {}): string {
  const s = schriftVon(d);
  const gewicht = s.stark ? (o.dick ? 700 : 600) : o.dick ? 600 : null;
  const stil = `font-family:inherit;fill:${o.farbe ?? F.text}${gewicht ? `;font-weight:${gewicht}` : ''}${o.versal ? `;letter-spacing:${z(groesse * s.faktor * 0.04)}px` : ''}${o.deckung !== undefined ? `;fill-opacity:${o.deckung}` : ''}`;
  const t = o.versal ? inhalt.toLocaleUpperCase() : inhalt;
  return `<text x="${z(x)}" y="${z(y)}" font-size="${z(groesse * s.faktor)}" text-anchor="${o.anker ?? 'start'}" style="${stil}">${xml(t)}</text>`;
}

/** Nummer eines Tags; heute weiß auf der Farbe von heute (wie im Entwurf). Gibt die Breite zurück, die sie belegt. */
function nummer(d: BildDaten, x: number, grund: number, groesse: number, t: Tag, farbe: string): { svg: string; breite: number } {
  const n = String(+t.slice(8));
  const g = groesseIn(d, groesse);
  const breite = n.length * g * 0.56;
  if (t !== d.heute) return { svg: text(d, x, grund, groesse, n, { farbe, dick: true }), breite };
  const pad = g * 0.22;
  return {
    svg: `<rect x="${z(x)}" y="${z(grund - g * 0.86)}" width="${z(breite + 2 * pad)}" height="${z(g * 1.08)}" rx="${z(g * 0.2)}" style="fill:${F.heute}"/>`
      + text(d, x + pad, grund, groesse, n, { farbe: '#fff', dick: true }),
    breite: breite + 2 * pad,
  };
}

/** Kürzt einen Text auf etwa `breite` Pixel (geschätzt: ein Zeichen ist gut halb so breit wie die Schrift hoch). */
function gekuerzt(s: string, breite: number, groesse: number): string {
  const passt = Math.floor(breite / (groesse * 0.52));
  return s.length <= passt ? s : `${s.slice(0, Math.max(1, passt - 1)).trimEnd()}…`;
}

function linie(x1: number, y1: number, x2: number, y2: number, o: { farbe?: string; staerke?: number; deckung?: number } = {}): string {
  return `<line x1="${z(x1)}" y1="${z(y1)}" x2="${z(x2)}" y2="${z(y2)}" style="stroke:${o.farbe ?? F.linie};stroke-width:${o.staerke ?? 1.2}${o.deckung !== undefined ? `;stroke-opacity:${o.deckung}` : ''}"/>`;
}

function rechteck(x: number, y: number, b: number, h: number, fuellung: string, deckung = 1): string {
  return `<rect x="${z(x)}" y="${z(y)}" width="${z(b)}" height="${z(h)}" style="fill:${fuellung};fill-opacity:${deckung}"/>`;
}

function linien(x: number, b: number, ab: number, bis: number, abstand = LINIEN_ABSTAND): string {
  const teile: string[] = [];
  for (let y = ab; y <= bis - 4; y += abstand) teile.push(linie(x, y, x + b, y, { staerke: 1.5 }));
  return teile.join('');
}

function monatName(w: KalenderWorte, m: Monat): string {
  return w.monate[+m.slice(5, 7) - 1];
}

function kopfText(w: KalenderWorte, t: KopfText): string {
  switch (t.art) {
    case 'monatJahr': return `${monatName(w, t.monat)} ${t.monat.slice(0, 4)}`;
    case 'monat': return monatName(w, t.monat);
    case 'woche': return w.woche(t.kw);
    case 'jahr': return t.text;
    case 'tag': {
      const { tag, monat } = teile(t.tag);
      return `${w.tage[wochentag(t.tag)]}, ${tag}. ${w.monate[monat - 1]}`;
    }
    case 'monate': {
      const spanne = w.monateVonBis(monatName(w, t.von), monatName(w, t.bis));
      return t.unterstrichen ? w.monateUnterstrichen(spanne) : spanne;
    }
    case 'wort': return w[t.wort];
  }
}

/** Sonntag oder freier Feiertag: rot wie im gedruckten Kalender. */
function rot(d: BildDaten, t: Tag): boolean {
  return wochentag(t) === 6 || !!d.feiertage.get(t)?.frei;
}

function feld(f: Feld, d: BildDaten, erstes: boolean): string {
  const w = d.worte;
  const teile: string[] = [];
  if (f.art === 'zelle') {
    const t = f.tag!;
    // Die Woche von heute ist leicht hinterlegt (wie im Entwurf).
    const mo = montagDer(d.heute);
    if (t >= mo && t <= plus(mo, 6)) teile.push(rechteck(f.x, f.y, f.b, f.h, F.heute, 0.07));
    teile.push(linie(f.x, f.y + f.h, f.x + f.b, f.y + f.h, { staerke: 1.5 }), linie(f.x, f.y, f.x, f.y + f.h, { staerke: 1.5 }));
    const farbe = rot(d, t) ? F.rot : F.text;
    const nr = nummer(d, f.x + 6, f.y + 24, 20, t, farbe);
    teile.push(`<g style="opacity:${f.fremd ? 0.3 : 1}">${nr.svg}</g>`);
    const ft = d.feiertage.get(t);
    if (ft && !f.fremd) teile.push(text(d, f.x + 6, f.y + 41, 14, gekuerzt(w.feiertag[ft.kennung], f.b - 10, groesseIn(d, 14)), { farbe: F.rot }));
    return teile.join('');
  }
  // Trennlinie zum Feld darüber (das erste Feld einer Seite liegt unter der Linie des Kopfs).
  if (!erstes) teile.push(linie(f.x, f.y, f.x + f.b, f.y, { farbe: F.text, staerke: 1.5 }));
  if (f.art === 'tag') {
    const t = f.tag!;
    const nr = nummer(d, f.x, f.y + 36, 33, t, rot(d, t) ? F.rot : F.text);
    teile.push(nr.svg);
    teile.push(text(d, f.x + Math.max(65, nr.breite + 12), f.y + 34, 18.5, w.tage[wochentag(t)], { farbe: F.leise, versal: true }));
    const ft = d.feiertage.get(t);
    if (ft) teile.push(text(d, f.x + f.b, f.y + 34, 17.5, w.feiertag[ft.kennung], ft.frei ? { farbe: F.rot, anker: 'end', dick: true } : { farbe: F.rot, anker: 'end', deckung: 0.85 }));
  } else if (f.art === 'notizen' && f.linienAb !== undefined && f.linienAb - f.y > 30) {
    teile.push(text(d, f.x, f.y + 34, 20.5, w.notizen, { dick: true }));
  } else if (f.art === 'rueckblick') {
    teile.push(text(d, f.x, f.y + 34, 20.5, w.rueckblickWoche, { dick: true }));
  }
  if (f.linienAb !== undefined) teile.push(linien(f.x, f.b, f.linienAb, f.y + f.h));
  return teile.join('');
}

/** Kleiner Monat: `kopf` im Seitenkopf (heute als Kästchen), sonst in der Jahresübersicht (heute als Kreis, Woche von heute hinterlegt). */
function mini(m: MiniMonat, d: BildDaten, kopf = false): string {
  const w = d.worte;
  const zelle = m.zelle;
  const zeile = m.zeile;
  const teile: string[] = [];
  let y = m.y;
  if (m.mitName) {
    teile.push(text(d, m.x, y + m.nameH * 0.62, Math.min(20.5, m.nameH * 0.6), monatName(w, m.monat), { dick: true }));
    y += m.nameH;
  }
  const g = m.schrift;
  w.tageKurz.forEach((k, i) => teile.push(text(d, m.x + (i + 1.5) * zelle, y + zeile * 0.72, g, k.slice(0, 1), { farbe: F.leise, anker: 'middle', dick: true })));
  const mo = montagDer(d.heute);
  m.wochen.forEach((woche, r) => {
    const zy = y + (r + 1) * zeile;
    if (!kopf && woche.tage.some((t) => t && t >= mo && t <= plus(mo, 6))) teile.push(rechteck(m.x, zy, 8 * zelle, zeile, F.heute, 0.09));
    teile.push(text(d, m.x + zelle * 0.5, zy + zeile * 0.72, g, String(woche.kw), { farbe: F.leise, anker: 'middle', deckung: 0.7 }));
    woche.tage.forEach((t, i) => {
      if (!t) return;
      const cx = m.x + (i + 1.5) * zelle;
      if (t === d.heute) {
        const k = Math.min(zelle, zeile);
        teile.push(kopf
          ? `<rect x="${z(cx - k * 0.5)}" y="${z(zy)}" width="${z(k)}" height="${z(k)}" rx="${z(k * 0.23)}" style="fill:${F.heute}"/>`
          : `<circle cx="${z(cx)}" cy="${z(zy + zeile * 0.5)}" r="${z(k * 0.5)}" style="fill:${F.heute}"/>`);
      }
      const farbe = t === d.heute ? '#fff' : rot(d, t) ? F.rot : F.text;
      teile.push(text(d, cx, zy + zeile * 0.72, g, String(+t.slice(8)), { farbe, anker: 'middle', dick: t === d.heute }));
      if (d.markiert.has(t) && t !== d.heute) teile.push(linie(cx - g * 0.6, zy + zeile * 0.88, cx + g * 0.6, zy + zeile * 0.88, { farbe: F.akzent, staerke: 3 }));
    });
  });
  return teile.join('');
}

/** Zeichen der Symbolschrift (Font Awesome 7): Geburtstagskuchen und Fahne, wie im Entwurf vor den Listen. */
const SYMBOL = { kuchen: { zeichen: '\uf1fd', gewicht: 900 }, fahne: { zeichen: '\uf024', gewicht: 400 } } as const;

function symbol(x: number, y: number, groesse: number, s: (typeof SYMBOL)[keyof typeof SYMBOL], farbe: string): string {
  return `<text x="${z(x)}" y="${z(y)}" font-size="${z(groesse)}" style="font-family:'Font Awesome 7 Free';font-weight:${s.gewicht};fill:${farbe}">${s.zeichen}</text>`;
}

/**
 * Liste der Monatsseite (Geburtstage, Feiertage) wie im Entwurf: Titel mit Symbol, darunter die Tage als Marken in der
 * Farbe ihrer Art, nebeneinander und umbrochen, so viele, wie in die Fläche passen.
 */
function liste(l: NonNullable<Seitenaufbau['listen']>[number], d: BildDaten): string {
  const w = d.worte;
  const { x, y, b, h } = l.flaeche;
  const geburtstage = l.art === 'geburtstage';
  const titel = geburtstage ? w.geburtstageIm(monatName(w, l.monat)) : w.feiertage;
  const farbe = geburtstage ? '#d9638f' : F.rot;
  const teile: string[] = [symbol(x, y + 28, 17, geburtstage ? SYMBOL.kuchen : SYMBOL.fahne, F.leise), text(d, x + 30, y + 28, 18.5, titel, { dick: true })];
  const eintraege = geburtstage
    ? d.geburtstage(l.monat).map((g) => ({ tag: g.tag, text: g.text }))
    : [...d.feiertage].filter(([t]) => t.slice(0, 7) === l.monat).map(([t, f]) => ({ tag: t, text: w.feiertag[f.kennung] }));
  if (!eintraege.length) {
    teile.push(text(d, x, y + 66, 16, w.keine, { farbe: F.leise }));
    return teile.join('');
  }
  const groesse = 18;
  const hoehe = 33;
  let cx = x;
  let cy = y + 44;
  for (const e of eintraege) {
    const nr = `${+e.tag.slice(8)}.`;
    const breite = 25 + (nr.length + 1 + e.text.length) * groesseIn(d, groesse) * 0.53;
    if (cx > x && cx + breite > x + b) {
      cx = x;
      cy += hoehe + 9;
    }
    if (cy + hoehe > y + h) break;
    teile.push(
      `<rect x="${z(cx)}" y="${z(cy)}" width="${z(breite)}" height="${hoehe}" rx="6" style="fill:${farbe};fill-opacity:0.16"/>`,
      `<rect x="${z(cx)}" y="${z(cy)}" width="4.5" height="${hoehe}" style="fill:${farbe}"/>`,
      text(d, cx + 13, cy + 23, groesse, nr, { farbe, dick: true, deckung: 0.85 }),
      text(d, cx + 13 + (nr.length + 1) * groesseIn(d, groesse) * 0.53, cy + 23, groesse, e.text, { farbe, dick: true }),
    );
    cx += breite + 9;
  }
  return teile.join('');
}

function seite(a: Seitenaufbau, d: BildDaten): string {
  const w = d.worte;
  const teile: string[] = [];
  if (a.kopf) {
    // Wie im Entwurf: Titel unten im Kopf, rechts daneben die Unterzeile, darunter eine kräftige Linie.
    const grund = a.kopf.y + KOPF_HOEHE - 12;
    teile.push(text(d, a.kopf.x, grund, 31, kopfText(w, a.kopf.titel), { dick: true }));
    if (a.kopf.unter && !a.kopfMonat) teile.push(text(d, a.kopf.x + a.kopf.b, grund, 19.5, kopfText(w, a.kopf.unter), { farbe: F.leise, anker: 'end' }));
    teile.push(linie(a.kopf.x, a.kopf.y + KOPF_HOEHE, a.kopf.x + a.kopf.b, a.kopf.y + KOPF_HOEHE, { farbe: F.text, staerke: 3 }));
  }
  if (a.kopfMonat) teile.push(mini(a.kopfMonat, d, true));
  if (a.monatsRaster) {
    const r = a.monatsRaster;
    w.tageKurz.forEach((k, i) => teile.push(text(d, r.x + r.kwB + 6 + i * r.spalte, r.y + 20, 16, k, { farbe: F.leise, dick: true, versal: true })));
    for (const woche of r.wochen) {
      teile.push(text(d, r.x + r.kwB / 2, woche.y + 22, 14.5, String(woche.kw), { farbe: F.leise, anker: 'middle' }));
      teile.push(linie(r.x, woche.y + woche.h, r.x + r.kwB, woche.y + woche.h, { staerke: 1.5 }));
    }
    const unten = r.wochen[r.wochen.length - 1];
    teile.push(linie(r.x + r.kwB + 7 * r.spalte, r.y + r.kopfH, r.x + r.kwB + 7 * r.spalte, unten.y + unten.h, { staerke: 1.5 }));
  }
  a.felder.forEach((f, i) => teile.push(feld(f, d, i === 0)));
  for (const m of a.minimonate) teile.push(mini(m, d));
  if (a.gewohnheiten) {
    const g = a.gewohnheiten;
    const spalte = (g.b - g.namenBreite) / 31;
    const zeile = Math.min(44, (g.h - 30) / g.zeilen);
    teile.push(text(d, g.x, g.y + 20, 14, w.gewohnheit, { farbe: F.leise, dick: true }));
    for (let t = 1; t <= g.tage; t++) {
      const x = g.x + g.namenBreite + (t - 1) * spalte;
      const tag = `${g.monat}-${String(t).padStart(2, '0')}`;
      if (wochentag(tag) >= 5) teile.push(rechteck(x, g.y + 28, spalte, zeile * g.zeilen, F.linie, 0.12));
      teile.push(text(d, x + spalte / 2, g.y + 20, 10.5, String(t), { farbe: wochentag(tag) === 6 ? F.rot : F.leise, anker: 'middle' }));
    }
    for (let i = 0; i <= g.zeilen; i++) teile.push(linie(g.x, g.y + 28 + i * zeile, g.x + g.namenBreite + g.tage * spalte, g.y + 28 + i * zeile, { deckung: 0.6 }));
    for (let t = 0; t <= g.tage; t++) {
      const x = g.x + g.namenBreite + t * spalte;
      teile.push(linie(x, g.y + 28, x, g.y + 28 + zeile * g.zeilen, { deckung: t === 0 ? 0.8 : 0.35, staerke: 1 }));
    }
  }
  if (a.muster) {
    const { x, y, b, h } = a.muster.flaeche;
    const raster = 27;
    if (a.muster.art === 'liniert') teile.push(linien(x, b, y + LINIEN_ABSTAND, y + h));
    else if (a.muster.art === 'kariert') {
      for (let yy = y; yy <= y + h; yy += raster) teile.push(linie(x, yy, x + b, yy, { deckung: 0.3, staerke: 1 }));
      for (let xx = x; xx <= x + b; xx += raster) teile.push(linie(xx, y, xx, y + h, { deckung: 0.3, staerke: 1 }));
    } else {
      const punkte: string[] = [];
      for (let yy = y; yy <= y + h; yy += raster) for (let xx = x; xx <= x + b; xx += raster) punkte.push(`M${z(xx)} ${z(yy)}h0`);
      teile.push(`<path d="${punkte.join('')}" style="stroke:${F.linie};stroke-width:3;stroke-linecap:round;stroke-opacity:0.6"/>`);
    }
  }
  for (const l of a.listen ?? []) teile.push(liste(l, d));
  const nx = a.seite === 'links' ? a.x0 + 64 : a.x0 + SEITE.breite - 64;
  teile.push(text(d, nx, SEITE.hoehe - 24, 16, String(a.nummer), { farbe: F.leise, anker: a.seite === 'links' ? 'start' : 'end' }));
  return teile.join('');
}

/** Papier der ganzen Doppelseite: Grund, Falz und beide Seiten. */
export function doppelseitenSvg(a: Doppelseitenaufbau, d: BildDaten): string {
  const mitte = SEITE.breite;
  const h = DOPPELSEITE.hoehe;
  if (!d.buch) {
    return rechteck(0, 0, DOPPELSEITE.breite, h, F.papier)
      + `<rect x="${z(mitte - 26)}" y="0" width="52" height="${z(h)}" style="fill:${F.linie};fill-opacity:0.07"/>`
      + linie(mitte, 0, mitte, h, { deckung: 0.5 })
      + seite(a.links, d)
      + seite(a.rechts, d);
  }
  // Als Buch (Entwurf Kalender 01): runde Außenecken, zum Falz hin ein Schatten auf beiden Seiten, im Falz eine Kante.
  const schatten = 0.08 * SEITE.breite;
  return `<defs><linearGradient id="kal-falz-l" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.06"/></linearGradient>`
    + `<linearGradient id="kal-falz-r" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0.07"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`
    + `<linearGradient id="kal-falz" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${F.linie}"/><stop offset="0.5" stop-color="#000" stop-opacity="0.18"/><stop offset="1" style="stop-color:${F.linie}"/></linearGradient></defs>`
    + `<rect x="0" y="0" width="${z(DOPPELSEITE.breite)}" height="${z(h)}" rx="9" style="fill:${F.papier}"/>`
    + `<rect x="${z(mitte - schatten)}" y="0" width="${z(schatten)}" height="${z(h)}" style="fill:url(#kal-falz-l)"/>`
    + `<rect x="${z(mitte)}" y="0" width="${z(schatten)}" height="${z(h)}" style="fill:url(#kal-falz-r)"/>`
    + `<rect x="${z(mitte - 1.5)}" y="0" width="3" height="${z(h)}" style="fill:url(#kal-falz)"/>`
    + seite(a.links, d)
    + seite(a.rechts, d);
}

