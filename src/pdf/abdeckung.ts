/**
 * Zeichenabdeckung (Prüfliste Nr. 31): Der Satz nimmt fehlende Zeichen still aus einer anderen Schrift oder setzt
 * einen Kasten, ohne es zu melden. Darum wird vor dem Satz jedes Zeichen gegen die Zeichentabelle (cmap) der
 * Schrift seiner Rolle geprüft: Textschrift für Text, Codeschrift für Code, danach die Ersatzschrift.
 */
import type { Block, Druckdokument, Inline } from './modell';

/** Zeichentabelle einer Schrift: die Codepunkte, für die sie ein Zeichen hat. */
export type Zeichentabelle = (codepunkt: number) => boolean;

function u16(d: DataView, o: number): number {
  return d.getUint16(o);
}

function u32(d: DataView, o: number): number {
  return d.getUint32(o);
}

/** Bereiche (von, bis) aus Format 4 (Basisebene) oder 12 (alle Ebenen). */
function bereicheLesen(d: DataView, o: number): [number, number][] | null {
  const format = u16(d, o);
  const bereiche: [number, number][] = [];
  if (format === 4) {
    const anzahl = u16(d, o + 6) / 2;
    const enden = o + 14;
    const anfaenge = enden + anzahl * 2 + 2;
    const deltas = anfaenge + anzahl * 2;
    const versaetze = deltas + anzahl * 2;
    for (let i = 0; i < anzahl; i++) {
      const ende = u16(d, enden + i * 2);
      const anfang = u16(d, anfaenge + i * 2);
      if (anfang === 0xffff) continue;
      const versatz = u16(d, versaetze + i * 2);
      if (versatz === 0) {
        bereiche.push([anfang, ende]);
        continue;
      }
      // Glyphen über die Tabelle: ein Zeichen gilt, wenn es nicht auf Glyphe 0 (fehlt) zeigt.
      for (let c = anfang; c <= ende; c++) {
        const stelle = versaetze + i * 2 + versatz + (c - anfang) * 2;
        if (stelle + 2 <= d.byteLength && u16(d, stelle) !== 0) bereiche.push([c, c]);
      }
    }
    return bereiche;
  }
  if (format === 12) {
    const anzahl = u32(d, o + 12);
    for (let i = 0; i < anzahl; i++) bereiche.push([u32(d, o + 16 + i * 12), u32(d, o + 20 + i * 12)]);
    return bereiche;
  }
  return null;
}

/** Liest die Unicode-Zeichentabelle einer TTF- oder OTF-Datei; null, wenn keine lesbar ist. */
export function zeichentabelle(schrift: Uint8Array): Zeichentabelle | null {
  const d = new DataView(schrift.buffer, schrift.byteOffset, schrift.byteLength);
  const tabellen = u16(d, 4);
  let cmap = -1;
  for (let i = 0; i < tabellen; i++) {
    const eintrag = 12 + i * 16;
    if (String.fromCharCode(...schrift.subarray(eintrag, eintrag + 4)) === 'cmap') cmap = u32(d, eintrag + 8);
  }
  if (cmap < 0) return null;
  const unter = u16(d, cmap + 2);
  let beste: [number, number][] | null = null;
  let besteGuete = -1;
  for (let i = 0; i < unter; i++) {
    const plattform = u16(d, cmap + 4 + i * 8);
    const kodierung = u16(d, cmap + 6 + i * 8);
    const o = cmap + u32(d, cmap + 8 + i * 8);
    // Unicode: Plattform 0 oder Windows (3) mit BMP (1) bzw. allen Ebenen (10); Format 12 vor Format 4.
    if (!(plattform === 0 || (plattform === 3 && (kodierung === 1 || kodierung === 10)))) continue;
    const guete = u16(d, o) === 12 ? 2 : 1;
    if (guete <= besteGuete) continue;
    const bereiche = bereicheLesen(d, o);
    if (bereiche) {
      beste = bereiche;
      besteGuete = guete;
    }
  }
  if (!beste) return null;
  const sortiert = beste.sort((a, b) => a[0] - b[0]);
  return (c) => {
    let unten = 0;
    let oben = sortiert.length - 1;
    while (unten <= oben) {
      const mitte = (unten + oben) >> 1;
      const [von, bis] = sortiert[mitte];
      if (c < von) oben = mitte - 1;
      else if (c > bis) unten = mitte + 1;
      else return true;
    }
    return false;
  };
}

/** Texte des Dokuments nach Rolle: gesetzt in der Textschrift oder in der Codeschrift. */
export interface Rollentexte {
  text: string[];
  code: string[];
}

function inlineSammeln(teile: Inline[], r: Rollentexte): void {
  for (const t of teile) {
    if (t.art === 'text') (t.s?.includes('code') ? r.code : r.text).push(t.text);
    else if (t.art === 'link' || t.art === 'fussnote') inlineSammeln(t.inhalt, r);
    else if (t.art === 'status') r.text.push(t.text);
    else if (t.art === 'formel' && t.ersatz) r.code.push(t.latex);
  }
}

function bloeckeSammeln(bloecke: Block[], r: Rollentexte): void {
  for (const b of bloecke) {
    switch (b.art) {
      case 'absatz':
      case 'ueberschrift':
        inlineSammeln(b.inhalt, r);
        break;
      case 'liste':
        b.punkte.forEach((p) => bloeckeSammeln(p.inhalt, r));
        break;
      case 'zitat':
        bloeckeSammeln(b.inhalt, r);
        break;
      case 'hinweis':
        r.text.push(b.titel);
        bloeckeSammeln(b.inhalt, r);
        break;
      case 'aufklapper':
        inlineSammeln(b.titel, r);
        bloeckeSammeln(b.inhalt, r);
        break;
      case 'spalten':
        b.spalten.forEach((s) => bloeckeSammeln(s, r));
        break;
      case 'code':
        b.laeufe.forEach((l) => r.code.push(l.text));
        break;
      case 'tabelle':
        b.zeilen.forEach((z) => z.forEach((zelle) => bloeckeSammeln(zelle.inhalt, r)));
        break;
      case 'abbildung':
        if (b.unterschrift) r.text.push(b.unterschrift);
        if (b.verweis) r.text.push(b.verweis);
        break;
      case 'formel':
        inlineSammeln([b], r);
        break;
      case 'quelltext':
        r.code.push(b.text);
        break;
      case 'platzhalter':
        r.text.push(b.text, b.adresse ?? '');
        break;
      default:
        break;
    }
  }
}

export function rollentexte(dok: Druckdokument): Rollentexte {
  const r: Rollentexte = { text: [dok.meta.titel, ...Object.values(dok.texte)], code: [] };
  bloeckeSammeln(dok.bloecke, r);
  for (const eintrag of dok.glossar) {
    r.text.push(eintrag.name);
    inlineSammeln(eintrag.beschreibung, r);
  }
  return r;
}

export interface Abdeckung {
  /** Zeichen, die aus der Ersatzschrift kommen. */
  ersatz: string[];
  /** Zeichen, die keine Schrift hat (im PDF ein Kasten). */
  fehlt: string[];
}

/** Zeichen ohne eigenes Bild: Leerraum, Steuer- und Formatzeichen (weiche Trennung, Verbinder, Varianten). */
function unsichtbar(c: number): boolean {
  return c <= 0x20 || (c >= 0x7f && c <= 0xa0) || c === 0xad || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202f) ||
    c === 0x2060 || c === 0xfeff || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef);
}

/** Prüft jedes Zeichen gegen die Schrift seiner Rolle und die Ersatzschrift. */
export function abdeckungPruefen(
  texte: Rollentexte,
  tabellen: { text: Zeichentabelle; code: Zeichentabelle; ersatz: Zeichentabelle },
): Abdeckung {
  const ersatz = new Set<string>();
  const fehlt = new Set<string>();
  const pruefen = (liste: string[], eigene: Zeichentabelle) => {
    for (const text of liste) {
      for (const zeichen of text) {
        const c = zeichen.codePointAt(0) ?? 0;
        if (unsichtbar(c) || eigene(c)) continue;
        (tabellen.ersatz(c) ? ersatz : fehlt).add(zeichen);
      }
    }
  };
  pruefen(texte.text, tabellen.text);
  pruefen(texte.code, tabellen.code);
  return { ersatz: [...ersatz], fehlt: [...fehlt] };
}

/** Ersatzkasten für Zeichen, die keine Schrift hat; die Ersatzschrift hat ihn. */
export const KASTEN = '□';

/** Felder des Druckdokuments, deren Text im PDF sichtbar ist. */
const SICHTBARE_FELDER = new Set(['text', 'titel', 'unterschrift', 'latex', 'name']);

/**
 * Setzt für jedes Zeichen ohne Schrift einen sichtbaren Kasten (samt folgender Varianten- und Verbinderzeichen).
 * So bleibt das PDF barrierefrei (PDF/UA-1 verlangt darstellbaren Text) und die Stelle sichtbar; der Bericht nennt
 * die Zeichen.
 */
export function fehlendeErsetzen(dok: Druckdokument, fehlt: readonly string[]): void {
  if (!fehlt.length) return;
  const zeichen = fehlt.map((z) => z.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const muster = new RegExp(`(?:${zeichen})[\\u200d\\ufe0e\\ufe0f]*`, 'gu');
  const gehen = (wert: unknown): void => {
    if (Array.isArray(wert)) wert.forEach(gehen);
    else if (wert && typeof wert === 'object') {
      const objekt = wert as Record<string, unknown>;
      for (const [schluessel, inhalt] of Object.entries(objekt)) {
        if (typeof inhalt === 'string' && SICHTBARE_FELDER.has(schluessel)) objekt[schluessel] = inhalt.replace(muster, KASTEN);
        else gehen(inhalt);
      }
    }
  };
  gehen(dok.meta);
  gehen(dok.bloecke);
  gehen(dok.glossar);
}
