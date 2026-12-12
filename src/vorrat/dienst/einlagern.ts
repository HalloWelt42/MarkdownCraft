/**
 * Einlagern in den Vorrat ohne Vergiftung: Jede Datei wird gegen die Prüfsumme ihrer Paketliste geprüft,
 * bevor sie abgelegt wird. Eine Anmeldeseite des Proxys, die Rückfallseite der Auslieferung (`index.html` für jeden
 * unbekannten Pfad) oder eine halb übertragene Datei landen so nie im Vorrat. Unveränderte Dateien kommen aus dem
 * Vorrat der vorigen Fassung, ein Fassungswechsel überträgt nur Geändertes.
 */
import { KOPF, type PaketDatei, type PaketListe } from '../regeln';

/** Holt eine Datei für den Vorrat: ohne Umleitung, am Zwischenspeicher des Browsers vorbei, mit Keksen der App. */
export type Holer = (adresse: string) => Promise<Response>;

export const vorratHolen: Holer = (adresse) => fetch(adresse, { redirect: 'error', cache: 'no-cache', credentials: 'same-origin' });

export class EinlagernFehler extends Error {
  constructor(
    readonly pfad: string,
    readonly grund: string,
  ) {
    super(`${pfad}: ${grund}`);
    this.name = 'EinlagernFehler';
  }
}

export async function pruefsummeVon(daten: BufferSource, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<string> {
  const summe = new Uint8Array(await subtle.digest('SHA-256', daten));
  return [...summe].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Schlüssel einer Datei im Vorrat: ihre Adresse ohne Anfrageteil. */
export const schluessel = (pfad: string, wurzel: string): string => new URL(`./${pfad}`, wurzel).href;

/** Taugt die Antwort als Datei? Nur 200 ohne Umleitung. */
export function antwortTaugt(antwort: Response): boolean {
  return antwort.status === 200 && !antwort.redirected && antwort.type !== 'opaqueredirect' && antwort.type !== 'opaque';
}

/** Antwort für den Vorrat: Inhalt, Inhaltsart und Prüfsumme, sonst nichts (keine Kekse, keine Fristen). */
export function vorratAntwort(daten: ArrayBuffer, inhaltsart: string | null, sha256: string): Response {
  const kopf = new Headers({ [KOPF.pruefsumme]: sha256, 'Content-Length': String(daten.byteLength) });
  if (inhaltsart) kopf.set('Content-Type', inhaltsart);
  return new Response(daten, { status: 200, headers: kopf });
}

/** Prüft eine Antwort gegen die Liste; liefert die Antwort für den Vorrat oder einen Grund. */
export async function pruefen(antwort: Response, soll: PaketDatei, subtle?: SubtleCrypto): Promise<Response | string> {
  if (!antwortTaugt(antwort)) return `Antwort ${antwort.status}${antwort.redirected ? ' (umgeleitet)' : ''}`;
  const daten = await antwort.arrayBuffer();
  const sha = await pruefsummeVon(daten, subtle);
  if (sha !== soll.sha256) return `Prüfsumme weicht ab (${daten.byteLength} statt ${soll.bytes} Bytes)`;
  return vorratAntwort(daten, antwort.headers.get('Content-Type'), sha);
}

/** Liegt die Datei mit dieser Prüfsumme schon in einem Vorrat? */
async function mitSumme(cache: Cache, adresse: string, sha256: string): Promise<Response | undefined> {
  const r = await cache.match(adresse);
  return r && r.headers.get(KOPF.pruefsumme) === sha256 ? r : undefined;
}

/** Kopiert die Datei aus einem älteren Vorrat, wenn sie dort mit derselben Prüfsumme liegt. */
export async function ausAltemVorrat(alt: readonly Cache[], adresse: string, sha256: string): Promise<Response | undefined> {
  for (const c of alt) {
    const r = await mitSumme(c, adresse, sha256);
    if (r) return r;
  }
  return undefined;
}

export interface EinlagernOptionen {
  liste: PaketListe;
  ziel: Cache;
  /** Ältere Vorräte, aus denen Unverändertes kopiert wird. */
  alt?: readonly Cache[];
  /** Wurzel der App mit Schrägstrich am Ende; die Pfade der Liste gelten relativ dazu. */
  basis: string;
  holen?: Holer;
  gleichzeitig?: number;
  subtle?: SubtleCrypto;
  fortschritt?: (fertig: number, gesamt: number) => void;
}

export interface EinlagernErgebnis {
  vorhanden: number;
  kopiert: number;
  geholt: number;
  bytes: number;
}

/**
 * Legt alle Dateien eines Pakets in den Vorrat. Scheitert eine Datei (Netz, Status, Prüfsumme, Speicher voll), wirft
 * es `EinlagernFehler` bzw. den Fehler des Speichers; was schon abgelegt ist, bleibt für den nächsten Versuch.
 */
export async function paketEinlagern(o: EinlagernOptionen): Promise<EinlagernErgebnis> {
  const holen = o.holen ?? vorratHolen;
  const ergebnis: EinlagernErgebnis = { vorhanden: 0, kopiert: 0, geholt: 0, bytes: 0 };
  const offen = [...o.liste.dateien];
  const gesamt = offen.length;
  let fertig = 0;
  let fehler: unknown = null;

  const eine = async (d: PaketDatei): Promise<void> => {
    const adresse = schluessel(d.pfad, o.basis);
    if (await mitSumme(o.ziel, adresse, d.sha256)) {
      ergebnis.vorhanden++;
    } else {
      const alt = await ausAltemVorrat(o.alt ?? [], adresse, d.sha256);
      if (alt) {
        await o.ziel.put(adresse, alt);
        ergebnis.kopiert++;
      } else {
        let antwort: Response;
        try {
          antwort = await holen(adresse);
        } catch (f) {
          throw new EinlagernFehler(d.pfad, `nicht erreichbar (${String(f)})`);
        }
        const geprueft = await pruefen(antwort, d, o.subtle);
        if (typeof geprueft === 'string') throw new EinlagernFehler(d.pfad, geprueft);
        await o.ziel.put(adresse, geprueft);
        ergebnis.geholt++;
      }
    }
    ergebnis.bytes += d.bytes;
    o.fortschritt?.(++fertig, gesamt);
  };

  const arbeiter = async () => {
    while (fehler === null) {
      const d = offen.shift();
      if (!d) return;
      try {
        await eine(d);
      } catch (f) {
        fehler ??= f;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.gleichzeitig ?? 6) }, arbeiter));
  if (fehler !== null) throw fehler;
  return ergebnis;
}
