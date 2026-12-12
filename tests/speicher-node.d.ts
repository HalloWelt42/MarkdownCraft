/**
 * Knappe Typen der Node-Bausteine, mit denen die Speicherprüfung die Speicherbereinigung auf Abruf freischaltet
 *. Das Projekt hat keine Node-Typen; die Tests laufen in Node.
 */
declare module 'node:v8' {
  export function setFlagsFromString(schalter: string): void;
}

declare module 'node:vm' {
  export function runInNewContext(code: string): unknown;
}
