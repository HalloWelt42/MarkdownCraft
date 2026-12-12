/**
 * Fristen. `mitFrist`: für einen Aufruf, der abbrechen kann: Antwortet er nicht in `ms`, wird er abgebrochen und es kommt
 * `FristVorbei`; bricht der Rufer selbst ab (`signal`), kommt dessen Abbruch wie gehabt. Ohne Frist hielte eine hängende
 * Verbindung den Rufer für immer an. `abwarten`: für etwas, das sich nicht abbrechen lässt (Sichern vor dem Beenden).
 */

export class FristVorbei extends Error {
  constructor(readonly ms: number) {
    super(`Keine Antwort in ${ms} ms`);
    this.name = 'FristVorbei';
  }
}

export async function mitFrist<W>(ms: number, signal: AbortSignal | undefined, auftrag: (signal: AbortSignal) => Promise<W>): Promise<W> {
  const frist = new AbortController();
  const uhr = setTimeout(() => frist.abort(), ms);
  const weitergeben = () => frist.abort();
  signal?.addEventListener('abort', weitergeben);
  if (signal?.aborted) frist.abort();
  try {
    return await auftrag(frist.signal);
  } catch (fehler) {
    if (frist.signal.aborted && !signal?.aborted) throw new FristVorbei(ms);
    throw fehler;
  } finally {
    clearTimeout(uhr);
    signal?.removeEventListener('abort', weitergeben);
  }
}

/**
 * Wartet höchstens `ms` auf `versprechen`, das sich nicht abbrechen lässt: Es läuft danach weiter, nur wartet niemand
 * mehr darauf. True, wenn es in der Frist fertig wurde (auch abgelehnt: Wer es braucht, fängt seinen Fehler selbst).
 */
export async function abwarten(ms: number, versprechen: Promise<unknown>): Promise<boolean> {
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<false>((fertig) => (uhr = setTimeout(() => fertig(false), ms)));
  try {
    return await Promise.race([versprechen.then(() => true, () => true), frist]);
  } finally {
    clearTimeout(uhr);
  }
}
