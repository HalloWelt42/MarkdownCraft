/**
 * Speicherbereinigung auf Abruf für die Prüfungen, dass Abgebautes nicht weiterlebt. Freigeschaltet wird sie
 * hier, nicht in der Konfiguration: Ein Startschalter `--expose-gc` ließe die Arbeiter der Pools threads und vmThreads
 * nicht starten. Der Schalter wirkt auf jeden danach angelegten Kontext; ein frischer Kontext liefert deshalb `gc`,
 * gleich in welchem Pool der Test läuft.
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

export const speicherbereinigung = ((): (() => void) => {
  setFlagsFromString('--expose-gc');
  return runInNewContext('gc') as () => void;
})();

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Lässt die Ereignisschleife laufen (Zeitgeber der Bibliotheken) und bereinigt, bis keiner der Verweise mehr lebt oder
 * die Frist um ist; liefert, wie viele noch leben.
 */
export async function nochLebend(verweise: WeakRef<object>[], fristMs = 2000): Promise<number> {
  const ende = Date.now() + fristMs;
  for (;;) {
    await pause(30);
    speicherbereinigung();
    const lebend = verweise.filter((v) => v.deref()).length;
    if (!lebend || Date.now() > ende) return lebend;
  }
}
