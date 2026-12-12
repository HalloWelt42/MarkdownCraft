/**
 * Ergänzt die knappen Node-Typen (zentral-node.d.ts) um das, was die Prüfung der Stile und des PDF-Satzes braucht
 * (Schriften und Satzkern als Bytes lesen).
 */
declare module 'node:fs' {
  export function statSync(pfad: string): { isDirectory(): boolean; isFile(): boolean };
  export function readFileSync(pfad: string): Uint8Array;
}
