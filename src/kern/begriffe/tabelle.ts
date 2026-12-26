/**
 * Die Datei `.klartext/begriffe.md` (FORMAT.md, Abschnitt Begriffe): eine Tabelle mit den Spalten Begriff, Ziel,
 * Varianten, Beschreibung und, sobald ein Begriff nur in einer Mappe gilt, Mappe. Robust gegen Bearbeitung von Hand: Spalten werden über die Kopfzeile erkannt (Reihenfolge
 * egal), unbekannte Spalten und Text vor und nach der Tabelle bleiben stehen, Zeilen ohne Begriff bleiben wörtlich.
 * Beim Schreiben bleiben alle unveränderten Zeilen byte-genau; nur geänderte und neue Zeilen werden neu gesetzt.
 */
import type { Begriff, BegriffKennung } from '../vertrag';
import { sprache } from '../../sprachen/sprachen';

export const BEGRIFFE_DATEI = '.klartext/begriffe.md';

/** Zeichen, das in der Spalte Ziel eine Weiterleitung auf einen anderen Begriff einleitet. */
export const WEITERLEITUNG = '->';

type Spalte = 'name' | 'ziel' | 'varianten' | 'beschreibung' | 'mappe';

const SPALTEN_NAMEN: Record<string, Spalte> = {
  begriff: 'name',
  name: 'name',
  ziel: 'ziel',
  varianten: 'varianten',
  variante: 'varianten',
  beschreibung: 'beschreibung',
  mappe: 'mappe',
};

/** Kopf der Spalte Mappe; sie entsteht erst mit dem ersten Begriff, der nur in einer Mappe gilt. */
const KOPF_MAPPE = 'Mappe';

const KOPF_NEU = ['Begriff', 'Ziel', 'Varianten', 'Beschreibung'];

interface Zeile {
  /** Zeile wie gelesen (ohne Zeilenende); undefined, wenn sie neu gesetzt werden muss. */
  roh?: string;
  /** Zellen in Spaltenreihenfolge, ohne Maskierung und Rand-Leerraum. */
  zellen: string[];
}

interface Tabelle {
  /** Index der Kopfzeile in `zeilen`. */
  kopf: number;
  /** Spaltenindex je bekannter Spalte. */
  spalten: Partial<Record<Spalte, number>>;
  breite: number;
  /** Erste und letzte Zeile der Datenzeilen als [von, bis) in `zeilen`. */
  von: number;
  bis: number;
}

/** Zerlegt eine Tabellenzeile an nicht maskierten `|`; Rand-Pipes sind optional. */
export function zellenLesen(zeile: string): string[] {
  let rest = zeile.trim();
  if (rest.startsWith('|')) rest = rest.slice(1);
  if (rest.endsWith('|') && !rest.endsWith('\\|')) rest = rest.slice(0, -1);
  const zellen: string[] = [];
  let aktuell = '';
  for (let i = 0; i < rest.length; i++) {
    const z = rest[i];
    if (z === '\\' && rest[i + 1] === '|') {
      aktuell += '|';
      i++;
      continue;
    }
    if (z === '|') {
      zellen.push(aktuell.trim());
      aktuell = '';
      continue;
    }
    aktuell += z;
  }
  zellen.push(aktuell.trim());
  return zellen;
}

function zelleSchreiben(wert: string): string {
  const text = wert.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
  return text ? ` ${text} ` : ' ';
}

function zeileSchreiben(zellen: string[]): string {
  return `|${zellen.map(zelleSchreiben).join('|')}|`;
}

const istTrenner = (zeile: string) => /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(zeile) && zeile.includes('-');
const istTabellenZeile = (zeile: string) => zeile.includes('|') && zeile.trim() !== '';

function spaltenSchluessel(text: string): string {
  return text.toLowerCase().replace(/[^a-zäöüß]/g, '');
}

export function variantenLesen(text: string): string[] {
  return text
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v !== '');
}

/** Begriffe-Datei im Speicher: lesen, ändern, schreiben. */
export class BegriffeDatei {
  private readonly zeilen: Zeile[];
  private tabelle: Tabelle | null;
  private readonly zeilenende: string;
  private endeMitUmbruch: boolean;

  private constructor(text: string) {
    this.zeilenende = text.includes('\r\n') ? '\r\n' : '\n';
    this.endeMitUmbruch = text === '' || /\n$/.test(text);
    const rohZeilen = text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
    this.zeilen = rohZeilen.map((roh) => ({ roh, zellen: [] }));
    this.tabelle = this.tabelleFinden();
  }

  static lesen(text: string | null | undefined): BegriffeDatei {
    return new BegriffeDatei(text ?? '');
  }

  /** Alle Begriffe in Dateireihenfolge (Zeilen ohne Begriff fehlen). */
  liste(): Begriff[] {
    const t = this.tabelle;
    if (!t) return [];
    const liste: Begriff[] = [];
    for (let i = t.von; i < t.bis; i++) {
      const b = this.begriffAus(this.zeilen[i]);
      if (b) liste.push(b);
    }
    return liste;
  }

  /** Neue Zeile am Ende der Tabelle; legt die Tabelle an, wenn es keine gibt. */
  anlegen(b: Begriff): void {
    const t = this.tabelleSichern();
    if (b.mappe) this.mappenSpalteSichern(t);
    const zellen = Array<string>(t.breite).fill('');
    this.zellenSetzen(zellen, t, b);
    this.zeilen.splice(t.bis, 0, { zellen });
    t.bis++;
  }

  /** Ersetzt den Begriff `k` (erste Zeile mit diesem Namen in dieser Mappe, Groß/Klein egal); liefert, ob es ihn gab. */
  ersetzen(k: BegriffKennung, b: Begriff): boolean {
    const t = this.tabelle;
    const i = this.zeileVon(k);
    if (!t || i < 0) return false;
    if (b.mappe) this.mappenSpalteSichern(t);
    const zeile = this.zeilen[i];
    const zellen = [...zeile.zellen];
    while (zellen.length < t.breite) zellen.push('');
    this.zellenSetzen(zellen, t, b);
    if (zellen.every((z, k) => z === zeile.zellen[k]) && zellen.length === zeile.zellen.length) return true;
    this.zeilen[i] = { zellen };
    return true;
  }

  entfernen(k: BegriffKennung): boolean {
    const t = this.tabelle;
    const i = this.zeileVon(k);
    if (!t || i < 0) return false;
    this.zeilen.splice(i, 1);
    t.bis--;
    return true;
  }

  text(): string {
    const t = this.tabelle;
    const zeilen = this.zeilen.map((z, i) => {
      if (z.roh !== undefined) return z.roh;
      if (t && i === t.kopf) return zeileSchreiben(z.zellen);
      if (t && i === t.kopf + 1) return `|${z.zellen.map(() => '---').join('|')}|`;
      return zeileSchreiben(z.zellen);
    });
    if (zeilen.length === 0) return '';
    return zeilen.join(this.zeilenende) + (this.endeMitUmbruch ? this.zeilenende : '');
  }

  private zeileVon(k: BegriffKennung): number {
    const t = this.tabelle;
    if (!t) return -1;
    for (let i = t.von; i < t.bis; i++) {
      const b = this.begriffAus(this.zeilen[i]);
      if (b && gleicherBegriff(b, k)) return i;
    }
    return -1;
  }

  /**
   * Hängt die Spalte Mappe an, wenn es sie noch nicht gibt. Nur Kopf und Trennzeile werden neu gesetzt: Kürzere
   * Datenzeilen gelten in Markdown als mit leeren Zellen aufgefüllt, sie bleiben so byte-genau.
   */
  private mappenSpalteSichern(t: Tabelle): void {
    if (t.spalten.mappe !== undefined) return;
    const kopf = this.zeilen[t.kopf];
    const kopfZellen = [...kopf.zellen];
    while (kopfZellen.length < t.breite) kopfZellen.push('');
    t.spalten.mappe = kopfZellen.length;
    kopfZellen.push(KOPF_MAPPE);
    this.zeilen[t.kopf] = { zellen: kopfZellen };
    this.zeilen[t.kopf + 1] = { zellen: kopfZellen.map(() => '---') };
    t.breite = kopfZellen.length;
  }

  private begriffAus(zeile: Zeile): Begriff | null {
    const t = this.tabelle;
    if (!t) return null;
    const zelle = (s: Spalte) => (t.spalten[s] === undefined ? '' : (zeile.zellen[t.spalten[s]] ?? ''));
    const name = zelle('name');
    if (!name) return null;
    return { name, ziel: zelle('ziel'), varianten: variantenLesen(zelle('varianten')), beschreibung: zelle('beschreibung'), mappe: mappeNormal(zelle('mappe')) };
  }

  private zellenSetzen(zellen: string[], t: Tabelle, b: Begriff): void {
    const setzen = (s: Spalte, wert: string) => {
      const i = t.spalten[s];
      if (i !== undefined) zellen[i] = wert;
    };
    setzen('name', b.name.trim());
    setzen('ziel', b.ziel.trim());
    setzen('varianten', b.varianten.map((v) => v.trim()).filter(Boolean).join(', '));
    setzen('beschreibung', b.beschreibung.trim());
    setzen('mappe', mappeNormal(b.mappe));
  }

  /** Erste Tabelle mit Kopf und Trennzeile; Spalten über die Namen im Kopf, sonst nach Lage. */
  private tabelleFinden(): Tabelle | null {
    for (let i = 0; i + 1 < this.zeilen.length; i++) {
      const kopf = this.zeilen[i].roh ?? '';
      if (!istTabellenZeile(kopf) || !istTrenner(this.zeilen[i + 1].roh ?? '')) continue;
      const namen = zellenLesen(kopf);
      const spalten: Partial<Record<Spalte, number>> = {};
      namen.forEach((n, k) => {
        const s = SPALTEN_NAMEN[spaltenSchluessel(n)];
        if (s && spalten[s] === undefined) spalten[s] = k;
      });
      if (spalten.name === undefined) {
        (['name', 'ziel', 'varianten', 'beschreibung'] as Spalte[]).forEach((s, k) => {
          if (k < namen.length) spalten[s] = k;
        });
      }
      let bis = i + 2;
      while (bis < this.zeilen.length && istTabellenZeile(this.zeilen[bis].roh ?? '')) bis++;
      for (let k = i; k < bis; k++) this.zeilen[k].zellen = zellenLesen(this.zeilen[k].roh ?? '');
      return { kopf: i, spalten, breite: namen.length, von: i + 2, bis };
    }
    return null;
  }

  private tabelleSichern(): Tabelle {
    if (this.tabelle) return this.tabelle;
    this.endeMitUmbruch = true;
    const start = this.zeilen.length;
    if (start > 0 && (this.zeilen[start - 1].roh ?? '').trim() !== '') this.zeilen.push({ roh: '', zellen: [] });
    const kopf = this.zeilen.length;
    this.zeilen.push({ zellen: [...KOPF_NEU] }, { zellen: KOPF_NEU.map(() => '---') });
    this.tabelle = { kopf, spalten: { name: 0, ziel: 1, varianten: 2, beschreibung: 3 }, breite: 4, von: kopf + 2, bis: kopf + 2 };
    return this.tabelle;
  }
}

/** Vergleichsschlüssel für Begriffe, Titel und Pfade: Groß/Klein egal, Leerraum vereinheitlicht. */
export function begriffSchluessel(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase(sprache());
}

/** Mappe ohne Rand-Leerraum und ohne Schrägstriche am Rand; leer heißt ganzer Bereich. */
export function mappeNormal(mappe: string): string {
  return mappe.trim().replace(/^\/+|\/+$/g, '');
}

/** Vergleichsschlüssel einer Mappe (Groß/Klein egal wie bei Namen). */
export function mappeSchluessel(mappe: string): string {
  return begriffSchluessel(mappeNormal(mappe));
}

/** Derselbe Begriff: gleicher Name in derselben Mappe (Groß/Klein egal). */
export function gleicherBegriff(a: BegriffKennung, b: BegriffKennung): boolean {
  return begriffSchluessel(a.name) === begriffSchluessel(b.name) && mappeSchluessel(a.mappe) === mappeSchluessel(b.mappe);
}

/** Ziel einer Weiterleitung (`-> Begriff`), sonst null. */
export function weiterleitungAuf(ziel: string): string | null {
  const t = ziel.trim();
  return t.startsWith(WEITERLEITUNG) ? t.slice(WEITERLEITUNG.length).trim() : null;
}
