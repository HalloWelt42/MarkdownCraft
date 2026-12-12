/**
 * Familiennamen einer TTF- oder OTF-Datei aus ihrer Namenstabelle (`name`, Namen 1 und 16). Der Satz findet eine
 * Schrift unter diesen Namen, nicht unter dem Namen einer `@font-face`-Regel; eine Grafik, die ihre Schrift anders
 * nennt, bekäme sonst still eine Ersatzschrift.
 */

const FAMILIE = 1;
const TYPOGRAFISCHE_FAMILIE = 16;

function utf16be(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  return text;
}

/** Alle Familiennamen der Schrift (ohne doppelte); leer, wenn keine Namenstabelle lesbar ist. */
export function schriftFamilien(schrift: Uint8Array): string[] {
  try {
    const d = new DataView(schrift.buffer, schrift.byteOffset, schrift.byteLength);
    let name = -1;
    for (let i = 0; i < d.getUint16(4); i++) {
      const eintrag = 12 + i * 16;
      if (String.fromCharCode(...schrift.subarray(eintrag, eintrag + 4)) === 'name') name = d.getUint32(eintrag + 8);
    }
    if (name < 0) return [];
    const anzahl = d.getUint16(name + 2);
    const texte = name + d.getUint16(name + 4);
    const namen = new Set<string>();
    for (let i = 0; i < anzahl; i++) {
      const s = name + 6 + i * 12;
      const plattform = d.getUint16(s);
      const kennung = d.getUint16(s + 6);
      if (kennung !== FAMILIE && kennung !== TYPOGRAFISCHE_FAMILIE) continue;
      const bytes = schrift.subarray(texte + d.getUint16(s + 10), texte + d.getUint16(s + 10) + d.getUint16(s + 8));
      // Unicode und Windows in UTF-16BE, Mac in Mac Roman (für Familiennamen praktisch ASCII).
      const text = plattform === 1 ? String.fromCharCode(...bytes) : utf16be(bytes);
      if (text.trim()) namen.add(text.trim());
    }
    return [...namen];
  } catch {
    return [];
  }
}
