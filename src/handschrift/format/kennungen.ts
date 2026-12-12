/**
 * Eindeutige Kennungen beim Lesen einer Handschrift (Stufe 7). Striche und Formen gelten über ihre Kennung als
 * dieselben: Radierer, Lasso, Verlauf und das Zusammenführen zweier Geräte (`zusammenfuehren.ts`). Fehlt sie oder steht
 * sie doppelt (fremdes Programm, von Hand kopierte Zeile), bekommt das Ding eine aus seinem Inhalt abgeleitete. Die
 * hängt nicht am Zufall: Dieselbe Datei ergibt auf jedem Gerät und bei jedem Lesen dieselben Kennungen, so finden
 * Zusammenführen und Verlauf sie wieder. Eine vorhandene Kennung behält das erste Ding, das sie trägt.
 */

/** 64 Bit Streuwert eines Textes als Hexadezimalzahl (cyrb53, auf 64 Bit erweitert); kein Schutz gegen Absicht. */
function streuwert(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (h: number) => (h >>> 0).toString(16).padStart(8, '0');
  return hex(h2) + hex(h1);
}

/**
 * Gibt jedem Ding in `dinge` eine eigene Kennung: Fehlt sie oder trägt sie schon ein früheres, wird sie aus `inhalt`
 * (alles außer der Kennung) abgeleitet, `<vorsilbe>-<streuwert>`, bei gleichem Inhalt mit Zähler. Ändert die Dinge an
 * Ort und Stelle und liefert, ob sich etwas geändert hat.
 */
export function eindeutigeKennungen<T extends { id: string }>(dinge: readonly T[], vorsilbe: string, inhalt: (x: T) => string): boolean {
  const vergeben = new Set<string>();
  const ohne: T[] = [];
  for (const x of dinge) {
    if (x.id && !vergeben.has(x.id)) vergeben.add(x.id);
    else ohne.push(x);
  }
  for (const x of ohne) {
    const stamm = `${vorsilbe}-${streuwert(inhalt(x))}`;
    let id = stamm;
    for (let n = 2; vergeben.has(id); n++) id = `${stamm}-${n}`;
    vergeben.add(id);
    x.id = id;
  }
  return ohne.length > 0;
}
