/**
 * Medienspiegel im Service Worker: Bilder, Zeichnungen und andere Dateien der zentralen Bereiche, sobald
 * sie einmal angezeigt wurden. Abgelegt wird nur eine 200-Antwort ohne Umleitung, die kein Text ist: Texte (auch
 * JSON) hält die App selbst im Gerät (`zentral-zwischenspeicher.ts`), je Art gibt es genau einen Ort. Ohne Netz kommt
 * die Datei aus dem Spiegel, mit dem Kopf `X-Klartext-Spiegel` (der Dienst gilt dann nicht als verbunden).
 * Die Größe ist begrenzt (Einstellung); bei Überschreitung gehen die am längsten nicht gebrauchten zuerst.
 */
import { KOPF, type SpiegelGrund } from '../regeln';

interface SpiegelEintrag {
  adresse: string;
  bytes: number;
  /** Zuletzt abgelegt oder gebraucht. */
  zeit: number;
}

/** Köpfe, die eine gespiegelte Antwort behält; die Fassung braucht die App, die Art der Browser. */
const BEHALTEN = ['Content-Type', 'ETag', 'X-Klartext-Fassung', 'Last-Modified'];

/** Taugt die Antwort für den Spiegel? */
export function spiegelbar(antwort: Response): boolean {
  if (antwort.status !== 200 || antwort.redirected || antwort.type === 'opaqueredirect' || antwort.type === 'opaque') return false;
  const art = (antwort.headers.get('Content-Type') ?? '').toLowerCase();
  return !art.startsWith('text/') && !/[/+]json\b/.test(art);
}

/** Antworten, hinter denen der Dienst nicht erreichbar ist: dann hilft der Spiegel aus. */
export function spiegelGrundVon(antwort: Response): SpiegelGrund | null {
  if (antwort.status === 401) return 'anmeldung';
  if (antwort.status === 502 || antwort.status === 503 || antwort.status === 504) return 'dienst';
  return null;
}

export class MedienSpiegel {
  private kette: Promise<unknown> = Promise.resolve();
  private readonly verzeichnisAdresse: string;

  constructor(
    private readonly oeffnen: () => Promise<Cache>,
    basis: string,
    private readonly uhr: () => number = () => Date.now(),
  ) {
    this.verzeichnisAdresse = new URL('./__klartext/spiegel-verzeichnis', basis).href;
  }

  /** Legt eine taugliche Antwort ab und hält danach die Grenze ein. */
  merken(adresse: string, antwort: Response, grenze: number): Promise<void> {
    return this.nacheinander(async () => {
      const daten = await antwort.arrayBuffer();
      if (daten.byteLength > grenze) return;
      const kopf = new Headers();
      for (const name of BEHALTEN) {
        const wert = antwort.headers.get(name);
        if (wert !== null) kopf.set(name, wert);
      }
      const cache = await this.oeffnen();
      await cache.put(adresse, new Response(daten, { status: 200, headers: kopf }));
      const liste = (await this.verzeichnis(cache)).filter((e) => e.adresse !== adresse);
      liste.push({ adresse, bytes: daten.byteLength, zeit: this.uhr() });
      await this.halten(cache, liste, grenze);
    });
  }

  /** Antwort aus dem Spiegel, gekennzeichnet mit dem Grund; undefined, wenn die Datei nicht gespiegelt ist. */
  async holen(adresse: string, grund: SpiegelGrund): Promise<Response | undefined> {
    const cache = await this.oeffnen();
    const gemerkt = await cache.match(adresse);
    if (!gemerkt) return undefined;
    void this.nacheinander(async () => {
      const liste = await this.verzeichnis(cache);
      const e = liste.find((x) => x.adresse === adresse);
      if (!e) return;
      e.zeit = this.uhr();
      await this.verzeichnisSchreiben(cache, liste);
    });
    const kopf = new Headers(gemerkt.headers);
    kopf.set(KOPF.spiegel, grund);
    return new Response(gemerkt.body, { status: 200, headers: kopf });
  }

  /** Hält die Grenze ein (auch nach einer geänderten Einstellung). */
  grenzenHalten(grenze: number): Promise<void> {
    return this.nacheinander(async () => {
      const cache = await this.oeffnen();
      await this.halten(cache, await this.verzeichnis(cache), grenze);
    });
  }

  async belegung(): Promise<{ dateien: number; bytes: number }> {
    const liste = await this.verzeichnis(await this.oeffnen());
    return { dateien: liste.length, bytes: liste.reduce((s, e) => s + e.bytes, 0) };
  }

  private async halten(cache: Cache, liste: SpiegelEintrag[], grenze: number): Promise<void> {
    liste.sort((a, b) => b.zeit - a.zeit);
    let summe = 0;
    const bleibt: SpiegelEintrag[] = [];
    for (const e of liste) {
      if (summe + e.bytes <= grenze) {
        summe += e.bytes;
        bleibt.push(e);
      } else {
        await cache.delete(e.adresse);
      }
    }
    await this.verzeichnisSchreiben(cache, bleibt);
  }

  private async verzeichnis(cache: Cache): Promise<SpiegelEintrag[]> {
    const r = await cache.match(this.verzeichnisAdresse);
    if (!r) return [];
    try {
      const roh = (await r.json()) as unknown;
      return Array.isArray(roh) ? (roh as SpiegelEintrag[]) : [];
    } catch {
      return [];
    }
  }

  private verzeichnisSchreiben(cache: Cache, liste: SpiegelEintrag[]): Promise<void> {
    return cache.put(this.verzeichnisAdresse, new Response(JSON.stringify(liste), { headers: { 'Content-Type': 'application/json' } }));
  }

  private nacheinander<T>(arbeit: () => Promise<T>): Promise<T> {
    const weiter = this.kette.then(arbeit, arbeit);
    this.kette = weiter.catch(() => undefined);
    return weiter;
  }
}
