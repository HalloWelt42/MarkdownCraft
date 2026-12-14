/**
 * XML einlesen und das Dokument danach wieder freigeben. Die Leser ziehen Zahlen und Texte heraus und brauchen den Baum
 * danach nicht mehr. Ohne Wurzel bleibt vom Dokument kaum etwas übrig, auch dort, wo die Umgebung jedes Dokument selbst
 * festhält (jsdom in den Tests behielt sonst rund 0,7 MB je gelesenem Blatt, bis der Speicher ausging).
 */
export function dokumentLesen<T>(text: string, typ: DOMParserSupportedType, lesen: (dok: Document) => T): T | null {
  let dok: Document;
  try {
    dok = new DOMParser().parseFromString(text, typ);
  } catch {
    return null;
  }
  try {
    return lesen(dok);
  } finally {
    dok.documentElement?.remove();
  }
}
