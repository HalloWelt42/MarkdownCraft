/**
 * Stücke einer sehr großen Textdatei: Gelesen wird nur die Umgebung der Stelle, nie die ganze Datei. Ein
 * Stück beginnt und endet an einer Zeile, bei sehr langen Zeilen an einem Zeichen; so passen Stücke nahtlos aneinander,
 * gleich ob sie vorwärts, rückwärts oder nach einem Sprung gelesen sind. Stellen sind Bytes in der Datei.
 */
import type { Ergebnis, Fassung, RelPfad, Stueck } from '../../ablage/schnittstelle';

/** So viele Bytes liest ein Stück höchstens. */
export const STUECK_BYTES = 64 * 1024;

export interface TextStueck {
  von: number;
  bis: number;
  text: string;
}

export interface GelesenesStueck {
  stueck: TextStueck;
  fassung: Fassung;
}

export interface StueckQuelle {
  leseStueck(pfad: RelPfad, von: number, bytes: number): Promise<Ergebnis<Stueck>>;
}

const UMBRUCH = 0x0a;
/** Folgebyte eines Zeichens in UTF-8 (10xxxxxx): Dort beginnt keins. */
const folgebyte = (b: number): boolean => (b & 0xc0) === 0x80;
/** Ein Zeichen in UTF-8 hat höchstens drei Folgebytes; mehr sind keins (Binärdaten), dort wird nicht weiter gesucht. */
const FOLGEBYTES = 3;

/** Erste Stelle ab `i`, an der ein Zeichen beginnt. */
function zeichenAnfang(daten: Uint8Array, i: number): number {
  let j = i;
  while (j < daten.length && j - i < FOLGEBYTES && folgebyte(daten[j])) j++;
  return j;
}

/** Letzte Stelle in `daten`, an der ein Zeichen beginnt oder endet, das ganz darin liegt. */
function zeichenEnde(daten: Uint8Array): number {
  let j = daten.length - 1;
  while (j > 0 && daten.length - j <= FOLGEBYTES && folgebyte(daten[j])) j--;
  const erstes = daten[j];
  const laenge = erstes >= 0xf0 ? 4 : erstes >= 0xe0 ? 3 : erstes >= 0xc0 ? 2 : 1;
  return j + laenge > daten.length && j > 0 ? j : daten.length;
}

function dekodiert(daten: Uint8Array, von: number, bis: number, stelle: number): TextStueck {
  const text = new TextDecoder('utf-8', { ignoreBOM: stelle + von !== 0 }).decode(daten.subarray(von, bis));
  return { von: stelle + von, bis: stelle + bis, text: text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text };
}

export class StueckLeser {
  constructor(
    private readonly quelle: StueckQuelle,
    private readonly pfad: RelPfad,
    private readonly bytes = STUECK_BYTES,
  ) {}

  /** Das Stück ab `von` (Anfang einer Zeile oder Ende des vorigen Stücks). */
  async vorwaerts(von: number): Promise<Ergebnis<GelesenesStueck>> {
    const r = await this.quelle.leseStueck(this.pfad, von, this.bytes);
    if (!r.ok) return r;
    const { daten, fassung } = r.wert;
    return { ok: true, wert: { stueck: dekodiert(daten, 0, this.endeIn(daten, von, fassung), von), fassung } };
  }

  /** Das Stück, das an `bis` endet. */
  async rueckwaerts(bis: number): Promise<Ergebnis<GelesenesStueck>> {
    const von = Math.max(0, bis - this.bytes);
    const r = await this.quelle.leseStueck(this.pfad, von, bis - von);
    if (!r.ok) return r;
    const { daten, fassung } = r.wert;
    return { ok: true, wert: { stueck: dekodiert(daten, von === 0 ? 0 : this.anfangIn(daten), daten.length, von), fassung } };
  }

  /** Das Stück an einer beliebigen Stelle: Es beginnt mit der nächsten Zeile. */
  async ab(stelle: number): Promise<Ergebnis<GelesenesStueck>> {
    if (stelle <= 0) return this.vorwaerts(0);
    // Ein Byte davor: Steht dort ein Umbruch, beginnt genau an der Stelle eine Zeile.
    const von = stelle - 1;
    const r = await this.quelle.leseStueck(this.pfad, von, this.bytes);
    if (!r.ok) return r;
    const { daten, fassung } = r.wert;
    const ende = this.endeIn(daten, von, fassung);
    return { ok: true, wert: { stueck: dekodiert(daten, Math.min(this.anfangIn(daten), ende), ende, von), fassung } };
  }

  private endeIn(daten: Uint8Array, von: number, fassung: Fassung): number {
    if (von + daten.length >= fassung.groesse) return daten.length;
    const umbruch = daten.lastIndexOf(UMBRUCH);
    return umbruch > 0 ? umbruch + 1 : zeichenEnde(daten);
  }

  /** Anfang der ersten ganzen Zeile; ohne Umbruch (eine sehr lange Zeile) des ersten ganzen Zeichens. */
  private anfangIn(daten: Uint8Array): number {
    const umbruch = daten.indexOf(UMBRUCH);
    return umbruch >= 0 && umbruch < daten.length - 1 ? umbruch + 1 : zeichenAnfang(daten, 0);
  }
}
