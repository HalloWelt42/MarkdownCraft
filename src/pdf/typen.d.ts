/** Schrift aus WOFF2, als TTF ausgeliefert (vite-schriften.ts); der Wert ist die Adresse der Datei. */
declare module '*.woff2?ttf' {
  const adresse: string;
  export default adresse;
}
