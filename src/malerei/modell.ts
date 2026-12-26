/**
 * Ein gemaltes Bild (docs/FORMAT.md, Abschnitt Malerei) als reine Daten: der Inhalt von `malerei.json`.
 *
 * Das Bild ist ein Ordner mit `malerei.json`, einem PNG je Ebene und dem Gesamtbild `bild.png`. Der Name des Ordners
 * ist der Titel. Unbekannte Angaben bleiben erhalten, am Blatt und an jeder Ebene.
 */
import { neueKennung } from '../handschrift/modell';
import { jsonObjekt, reiheZusammenfuehren } from '../kern/reihen';
import { hexNormal } from './farbe/umrechnen';
import { fluchtLesen, type Flucht } from './flucht';
import { hilfslinienLesen, type Hilfslinie } from './hilfslinien';
import { massstabLesen, type Massstab } from './konstruktion/masse';
import { istBeilage, objekteLesen, objekteSchreiben, objekteWenden, objekteZusammenfuehren, type Objekt } from './konstruktion/modell';
import { istMischmodus, type Mischmodus } from './mischmodi';
import { KOERNER, type Korn } from './pinsel/modell';
import { gruppenLesen, gruppenSammeln, type Gruppe } from './gruppen';
import { MALEREI } from './vorgaben';

/** Maske einer Ebene: ein eigenes PNG, dessen Deckung sagt, wo die Ebene zu sehen ist. */
export interface Maske {
  id: string;
  datei: string;
  an: boolean;
  /** Zeit der letzten Änderung (ms). */
  stand: number;
}

export interface Ebene {
  id: string;
  name: string;
  /** Dateiname des PNG im Ordner; steht fest, auch wenn die Ebene umbenannt wird. */
  datei: string;
  sichtbar: boolean;
  deckkraft: number;
  modus: Mischmodus;
  alphaSperre: boolean;
  schnitt: boolean;
  /** Gegen versehentliches Malen gesperrt. */
  gesperrt: boolean;
  /** Zeit der letzten Änderung am Bild der Ebene (ms). */
  stand: number;
  /** Macht die Ebene zur Konstruktion: Ihr PNG entsteht dann aus diesen Objekten. */
  zeichnung?: Objekt[];
  maske?: Maske;
  /** Kennung ihrer Gruppe. */
  gruppe: string | null;
  fremd: Record<string, unknown>;
}

/** Eigene Schrift im Ordner des Bilds; Texte nennen ihre Kennung. */
export interface Schriftdatei {
  id: string;
  name: string;
  datei: string;
}

export interface Bild {
  fassung: 1;
  breite: number;
  hoehe: number;
  hintergrund: string;
  hintergrundSichtbar: boolean;
  papier: Korn;
  papierStaerke: number;
  /** Von unten nach oben. */
  ebenen: Ebene[];
  gruppen: Gruppe[];
  aktiv: string;
  /** Kennung der zuletzt gewählten Palette. */
  palette?: string;
  /** Für Maße der Konstruktion. */
  massstab: Massstab;
  hilfslinien: Hilfslinie[];
  /** Fluchtpunkte; null, solange sie niemand verschoben hat. */
  flucht: Flucht | null;
  schriften: Schriftdatei[];
  fremd: Record<string, unknown>;
}

export const GESAMTBILD = 'bild.png';

export function ebeneNeu(name: string): Ebene {
  const id = neueKennung('ebene');
  return { id, name, datei: `${id}.png`, sichtbar: true, deckkraft: 1, modus: 'normal', alphaSperre: false, schnitt: false, gesperrt: false, stand: 0, gruppe: null, fremd: {} };
}

export function maskeNeu(): Maske {
  const id = neueKennung('maske');
  return { id, datei: `${id}.png`, an: true, stand: 0 };
}

/** Was im Malkern eine eigene Fläche hat: Ebenen und ihre Masken. */
export interface Flaeche {
  id: string;
  datei: string;
  stand: number;
  art: 'gemalt' | 'zeichnung' | 'maske';
}
export const flaechenVon = (e: Ebene): Flaeche[] => [
  { id: e.id, datei: e.datei, stand: e.stand, art: e.zeichnung ? 'zeichnung' : 'gemalt' },
  ...(e.maske ? [{ id: e.maske.id, datei: e.maske.datei, stand: e.maske.stand, art: 'maske' as const }] : []),
];
export const flaechen = (b: Bild): Flaeche[] => b.ebenen.flatMap(flaechenVon);

export function bildNeu(ebenenName: string, breite: number = MALEREI.blatt.breite, hoehe: number = MALEREI.blatt.hoehe): Bild {
  const e = ebeneNeu(ebenenName);
  return { fassung: 1, breite, hoehe, hintergrund: MALEREI.blatt.hintergrund, hintergrundSichtbar: true, papier: 'keins', papierStaerke: 0.3, ebenen: [e], gruppen: [], aktiv: e.id, massstab: massstabLesen(null), hilfslinien: [], flucht: null, schriften: [], fremd: {} };
}

const zahl = (w: unknown, vorgabe: number, min: number, max: number) => (typeof w === 'number' && Number.isFinite(w) ? Math.min(max, Math.max(min, w)) : vorgabe);
const ohne = (o: Record<string, unknown>, bekannt: ReadonlySet<string>) => Object.fromEntries(Object.entries(o).filter(([k]) => !bekannt.has(k)));

/** Seitenlänge einer Leinwand in ganzen Pixeln und in den Grenzen. */
export const seitePruefen = (w: unknown, vorgabe: number): number => Math.round(zahl(w, vorgabe, MALEREI.blatt.min, MALEREI.blatt.max));

const EBENE_BEKANNT = new Set(['id', 'name', 'datei', 'sichtbar', 'deckkraft', 'modus', 'alphaSperre', 'schnitt', 'gesperrt', 'stand', 'zeichnung', 'maske', 'gruppe']);
const BEKANNT = new Set(['fassung', 'breite', 'hoehe', 'hintergrund', 'hintergrundSichtbar', 'papier', 'papierStaerke', 'ebenen', 'gruppen', 'aktiv', 'palette', 'massstab', 'hilfslinien', 'flucht', 'schriften']);

/** Nur schlichte Dateinamen, nie Pfade: Der Inhalt kann von außen stammen. */
const istEbenenDatei = (w: unknown): w is string => typeof w === 'string' && /^[^/\\]+\.png$/i.test(w) && !w.startsWith('.') && w.toLowerCase() !== GESAMTBILD;

function schriftLesen(roh: unknown): Schriftdatei | null {
  const o = roh as Schriftdatei | null;
  return o && typeof o === 'object' && typeof o.id === 'string' && /^schrift-[\w-]+$/.test(o.id) && istBeilage(o.datei) ? { id: o.id, name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : o.datei, datei: o.datei } : null;
}
export const schriftdateienLesen = (roh: unknown): Schriftdatei[] => (Array.isArray(roh) ? roh : []).map(schriftLesen).filter((s): s is Schriftdatei => !!s);

function maskeLesen(roh: unknown): Maske | null {
  const o = roh as Maske | null;
  return o && typeof o === 'object' && typeof o.id === 'string' && o.id && istEbenenDatei(o.datei) ? { id: o.id, datei: o.datei, an: o.an !== false, stand: zahl(o.stand, 0, 0, Number.MAX_SAFE_INTEGER) } : null;
}

function ebeneLesen(roh: unknown, nummer: number): Ebene | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || !istEbenenDatei(o.datei)) return null;
  const maske = maskeLesen(o.maske);
  return {
    id: o.id,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : String(nummer),
    datei: o.datei,
    sichtbar: o.sichtbar !== false,
    deckkraft: zahl(o.deckkraft, 1, 0, 1),
    modus: istMischmodus(o.modus) ? o.modus : 'normal',
    alphaSperre: o.alphaSperre === true,
    schnitt: o.schnitt === true,
    gesperrt: o.gesperrt === true,
    stand: zahl(o.stand, 0, 0, Number.MAX_SAFE_INTEGER),
    ...(Array.isArray(o.zeichnung) ? { zeichnung: objekteLesen(o.zeichnung) } : {}),
    ...(maske ? { maske } : {}),
    gruppe: typeof o.gruppe === 'string' ? o.gruppe : null,
    fremd: ohne(o, EBENE_BEKANNT),
  };
}

/** Liest `malerei.json`; null, wenn der Text kein Bild ergibt. */
export function bildLesen(text: string): Bild | null {
  const o = jsonObjekt(text);
  if (!o || !Array.isArray(o.ebenen)) return null;
  const kennungen = new Set<string>();
  const ebenen = o.ebenen.map((e, i) => ebeneLesen(e, i + 1)).filter((e): e is Ebene => !!e && !kennungen.has(e.id) && !!kennungen.add(e.id));
  if (!ebenen.length) return null;
  const gruppen = gruppenLesen(o.gruppen).filter((g) => ebenen.some((e) => e.gruppe === g.id));
  for (const e of ebenen) if (!gruppen.some((g) => g.id === e.gruppe)) e.gruppe = null;
  const aktiv = ebenen.some((e) => e.id === o.aktiv) ? (o.aktiv as string) : ebenen[ebenen.length - 1].id;
  return {
    fassung: 1,
    breite: seitePruefen(o.breite, MALEREI.blatt.breite),
    hoehe: seitePruefen(o.hoehe, MALEREI.blatt.hoehe),
    hintergrund: hexNormal(o.hintergrund) ?? MALEREI.blatt.hintergrund,
    hintergrundSichtbar: o.hintergrundSichtbar !== false,
    papier: (KOERNER as readonly unknown[]).includes(o.papier) ? (o.papier as Korn) : 'keins',
    papierStaerke: zahl(o.papierStaerke, 0.3, 0, 1),
    ebenen: gruppenSammeln(ebenen),
    gruppen,
    aktiv,
    ...(typeof o.palette === 'string' ? { palette: o.palette } : {}),
    massstab: massstabLesen(o.massstab),
    hilfslinien: hilfslinienLesen(o.hilfslinien),
    flucht: fluchtLesen(o.flucht, seitePruefen(o.breite, MALEREI.blatt.breite), seitePruefen(o.hoehe, MALEREI.blatt.hoehe)),
    schriften: schriftdateienLesen(o.schriften),
    fremd: ohne(o, BEKANNT),
  };
}

const rund = (w: number) => Number(w.toFixed(3));

export function bildSchreiben(b: Bild): string {
  const { fremd, ebenen, gruppen: alle, hilfslinien, flucht, schriften, ...rest } = b;
  // Eine leere Gruppe bleibt nur für Rückgängig im Speicher.
  const gruppen = alle.filter((g) => ebenen.some((e) => e.gruppe === g.id));
  const aus = {
    ...rest,
    papierStaerke: rund(b.papierStaerke),
    ...(hilfslinien.length ? { hilfslinien: hilfslinien.map((l) => ({ ...l, x: rund(l.x), y: rund(l.y), w: rund(l.w) })) } : {}),
    ...(flucht ? { flucht: { y: rund(flucht.y), x: flucht.x.map(rund) } } : {}),
    ...(schriften.length ? { schriften } : {}),
    ...(gruppen.length ? { gruppen } : {}),
    ebenen: ebenen.map(({ fremd: f, zeichnung, gruppe, ...e }) => ({ ...e, ...(gruppen.some((g) => g.id === gruppe) ? { gruppe } : {}), deckkraft: rund(e.deckkraft), ...(zeichnung ? { zeichnung: objekteSchreiben(zeichnung) } : {}), ...f })),
    ...fremd,
  };
  return `${JSON.stringify(aus, null, 2)}\n`;
}

/**
 * Trägt nur das in `jetzt` ein, was sich von `von` nach `nach` unterscheidet. So nimmt Rückgängig nicht mit zurück, was
 * ein anderes Gerät inzwischen geändert hat; dessen neue Ebenen bleiben an ihrem Platz.
 */
export function angabenWenden(jetzt: Bild, von: Bild, nach: Bild): Bild {
  const unterschied = <T extends object>(v: T | undefined, n: T): Partial<T> =>
    Object.fromEntries(Object.entries(n).filter(([k, w]) => v?.[k as keyof T] !== w)) as Partial<T>;
  const ids = (b: Bild) => b.ebenen.map((e) => e.id);
  const finden = (b: Bild, id: string) => b.ebenen.find((e) => e.id === id);
  let reihe = ids(jetzt);
  if (ids(von).join() !== ids(nach).join()) {
    // Was der Schritt kennt, in seiner Reihenfolge; hat es ein anderes Gerät entfernt, bleibt es weg.
    const neu = ids(nach).filter((id) => finden(jetzt, id) || !finden(von, id));
    reihe.forEach((id, i) => {
      if (finden(von, id) || finden(nach, id)) return;
      const vorher = reihe.slice(0, i).reverse().find((v) => neu.includes(v));
      neu.splice(vorher ? neu.indexOf(vorher) + 1 : 0, 0, id);
    });
    reihe = neu;
  }
  const ebenen = reihe.map((id) => {
    const [j, n] = [finden(jetzt, id), finden(nach, id)];
    if (!j || !n) return (j ?? n) as Ebene;
    const v = finden(von, id);
    const aus: Ebene = { ...j, ...unterschied(v, n), stand: j.stand };
    if (v?.zeichnung !== n.zeichnung) {
      if (!n.zeichnung) delete aus.zeichnung;
      else aus.zeichnung = j.zeichnung && v?.zeichnung ? objekteWenden(j.zeichnung, v.zeichnung, n.zeichnung) : n.zeichnung;
    }
    if (v?.maske !== n.maske) {
      if (!n.maske) delete aus.maske;
      else if (j.maske?.id === n.maske.id) aus.maske = { ...n.maske, stand: j.maske.stand };
    }
    return aus;
  });
  const { ebenen: _v, ...bv } = von;
  const { ebenen: _n, ...bn } = nach;
  const hilfslinien = von.hilfslinien === nach.hilfslinien ? jetzt.hilfslinien : objekteWenden(jetzt.hilfslinien, von.hilfslinien, nach.hilfslinien);
  const schriften = von.schriften === nach.schriften ? jetzt.schriften : objekteWenden(jetzt.schriften, von.schriften, nach.schriften);
  const gruppen = von.gruppen === nach.gruppen ? jetzt.gruppen : objekteWenden(jetzt.gruppen, von.gruppen, nach.gruppen);
  const aus: Bild = { ...jetzt, ...unterschied(bv, bn), ebenen, gruppen, hilfslinien, schriften };
  return ebenen.some((e) => e.id === aus.aktiv) ? aus : { ...aus, aktiv: ebenen[ebenen.length - 1].id };
}

/**
 * Drei-Wege-Zusammenführung zweier Geräte: je Angabe des Blatts und je Angabe jeder Ebene gilt, was dieses Gerät
 * geändert hat, sonst die Datei. Eine Ebene, die eine Seite entfernt hat, bleibt, wenn die andere inzwischen auf ihr
 * gemalt hat: Gemaltes geht nie still verloren. Null, wenn ein Stand kein Bild ist.
 */
export function bildZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  const [b, e, f] = [basis, eigen, fremd].map(bildLesen);
  if (!b || !e || !f) return null;
  const waehlen = <T extends object>(vb: T | undefined, ve: T, vf: T): T => {
    const aus = { ...vf } as Record<string, unknown>;
    for (const k of new Set([...Object.keys(ve), ...Object.keys(vf)])) {
      const [x, y] = [(vb as Record<string, unknown> | undefined)?.[k], (ve as Record<string, unknown>)[k]];
      if (JSON.stringify(x) !== JSON.stringify(y)) {
        if (y === undefined) delete aus[k];
        else aus[k] = y;
      }
    }
    return aus as T;
  };
  const nach = (x: Bild) => new Map(x.ebenen.map((y) => [y.id, y]));
  const [mb, me, mf] = [nach(b), nach(e), nach(f)];
  const ids = (x: Bild) => x.ebenen.map((y) => y.id);
  const reihe = reiheZusammenfuehren(ids(b), ids(e), ids(f));
  // Hier entfernt, dort weiter bemalt (oder umgekehrt): wieder aufnehmen, an ihrem alten Platz oder oben.
  for (const [id, alt] of mb) {
    const da = me.get(id) ?? mf.get(id);
    if (reihe.includes(id) || !da || da.stand <= alt.stand) continue;
    const vorher = ids(b).slice(0, ids(b).indexOf(id)).reverse().find((v) => reihe.includes(v));
    reihe.splice(vorher ? reihe.indexOf(vorher) + 1 : 0, 0, id);
  }
  const ebenen = reihe.map((id) => {
    const [ee, ef] = [me.get(id), mf.get(id)];
    if (!ee || !ef) return (ee ?? ef) as Ebene;
    const zeichnung = ee.zeichnung && ef.zeichnung ? { zeichnung: objekteZusammenfuehren(mb.get(id)?.zeichnung ?? [], ee.zeichnung, ef.zeichnung) } : {};
    const [hier, dort] = [ee.maske, ef.maske];
    const maske = hier && dort && hier.id === dort.id ? { maske: { ...waehlen(mb.get(id)?.maske, hier, dort), stand: Math.max(hier.stand, dort.stand) } } : {};
    return { ...waehlen(mb.get(id), ee, ef), ...zeichnung, ...maske, stand: Math.max(ee.stand, ef.stand) };
  });
  if (!ebenen.length) return null;
  const finden = (x: Bild, id: string) => x.gruppen.find((g) => g.id === id);
  const gruppen = objekteZusammenfuehren(b.gruppen, e.gruppen, f.gruppen).map((g) => {
    const [ge, gf] = [finden(e, g.id), finden(f, g.id)];
    return ge && gf ? waehlen(finden(b, g.id), ge, gf) : g;
  });
  const blatt = waehlen<Omit<Bild, 'ebenen'>>({ ...b, ebenen: undefined } as never, { ...e, ebenen: undefined } as never, { ...f, ebenen: undefined } as never);
  const aktiv = ebenen.some((x) => x.id === blatt.aktiv) ? blatt.aktiv : ebenen[ebenen.length - 1].id;
  return bildSchreiben({ ...blatt, aktiv, ebenen: gruppenSammeln(ebenen), gruppen, hilfslinien: objekteZusammenfuehren(b.hilfslinien, e.hilfslinien, f.hilfslinien), schriften: objekteZusammenfuehren(b.schriften, e.schriften, f.schriften) });
}
