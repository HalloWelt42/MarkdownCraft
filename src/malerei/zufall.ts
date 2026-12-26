/** Zufall mit festem Startwert: derselbe Strich sieht beim Neurechnen (Auslauf, Rückgängig, Probe) gleich aus. */
export type Zufall = () => number;

/** Folge von Werten 0 bis unter 1 (Verfahren "mulberry32"). */
export function zufallAus(start: number): Zufall {
  let a = start >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const neuerStart = (): number => Math.floor(Math.random() * 0xffffffff);
