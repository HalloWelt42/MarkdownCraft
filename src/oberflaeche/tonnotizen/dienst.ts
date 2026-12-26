/** Aufrufe der Tonnotizen beim Sync-Dienst, typisiert; Fehler sind `AnbindungsFehler` mit fertigem Satz. */
import { AnbindungsFehler, anbindungen } from '../../kern/anbindungen.svelte';
import { TEXTE_TON as T } from '../../texte/tonnotizen';
import { abschnitteAus, tonlisteAus, tonnotizAus, type TonAbschnitt, type TonListe, type Tonnotiz } from '../../tonnotizen/modell';
import type { SpielerQuelle } from '../../tonnotizen/spieler';

/** So viele Notizen kommen je Abruf; der Rest beim Rollen. */
export const SCHUB = 50;

export interface SeitenAngabe {
  kennung: string;
  titel: string;
  adresse: string | null;
}

function rufen(weg: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  return anbindungen.tonnotizen(weg, init, T.fehler, signal);
}

async function lesen<W>(antwort: Response, wandeln: (roh: unknown) => W): Promise<W> {
  try {
    return wandeln(await antwort.json());
  } catch (fehler) {
    if ((fehler as { name?: string } | null)?.name === 'AbortError') throw fehler;
    throw new AnbindungsFehler(T.fehler.unlesbar, antwort.status);
  }
}

const json = (methode: string, wert: unknown): RequestInit => ({ method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wert) });
const weg = (id: string, rest = '') => `notiz/${encodeURIComponent(id)}${rest}`;

export const tondienst = {
  /** Neueste zuerst; `ordner` undefined: alle, leer: die ohne Ordner. */
  async liste(wahl: { ordner?: string; suche?: string; ab?: number; anzahl?: number }, signal?: AbortSignal): Promise<TonListe> {
    const p = new URLSearchParams({ suche: wahl.suche ?? '', ab: String(wahl.ab ?? 0), anzahl: String(wahl.anzahl ?? SCHUB) });
    if (wahl.ordner !== undefined) p.set('ordner', wahl.ordner);
    return lesen(await rufen(`liste?${p}`, { cache: 'no-store' }, signal), tonlisteAus);
  },

  async notiz(id: string, signal?: AbortSignal): Promise<{ notiz: Tonnotiz; abschnitte: TonAbschnitt[] }> {
    return lesen(await rufen(weg(id), { cache: 'no-store' }, signal), (roh) => {
      const r = roh as Record<string, unknown>;
      return { notiz: tonnotizAus(r.notiz), abschnitte: abschnitteAus(r.abschnitte) };
    });
  },

  /** Quelle für den Spieler; eine Notiz, die nur Text ist, hat keine. */
  ton(notiz: Tonnotiz): SpielerQuelle | null {
    if (notiz.art === 'text') return null;
    return {
      adresse: anbindungen.tonnotizTon(notiz.id),
      dauer: notiz.dauer,
      welle: async () => lesen(await rufen(weg(notiz.id, '/wellenform')), (roh) => (Array.isArray(roh) ? roh.filter((w): w is number => typeof w === 'number') : [])),
    };
  },

  async aufnehmen(ton: Blob, name: string, ordner: string, wiederholt: boolean): Promise<{ notiz: Tonnotiz; hinweis: string }> {
    const p = new URLSearchParams({ name, ordner, wiederholt: String(wiederholt) });
    return lesen(await rufen(`aufnehmen?${p}`, { method: 'POST', body: ton, headers: { 'Content-Type': ton.type } }), (roh) => {
      const r = roh as Record<string, unknown>;
      return { notiz: tonnotizAus(r.notiz), hinweis: typeof r.hinweis === 'string' ? r.hinweis : '' };
    });
  },

  async anhaengen(id: string, ton: Blob, name: string): Promise<Tonnotiz> {
    const p = new URLSearchParams({ name });
    return lesen(await rufen(weg(id, `/weiter?${p}`), { method: 'POST', body: ton, headers: { 'Content-Type': ton.type } }), tonnotizAus);
  },

  async textHolen(id: string): Promise<Tonnotiz> {
    return lesen(await rufen(weg(id, '/transkribieren'), { method: 'POST' }), tonnotizAus);
  },

  async aendern(id: string, neu: { name?: string; ordner?: string }): Promise<Tonnotiz> {
    return lesen(await rufen(weg(id), json('PATCH', neu)), tonnotizAus);
  },

  async loeschen(id: string): Promise<void> {
    await rufen(weg(id), { method: 'DELETE' });
  },

  async verwendungSetzen(id: string, seiten: SeitenAngabe[]): Promise<void> {
    await rufen(weg(id, '/verwendung'), json('PUT', { seiten }));
  },

  async ordnerAnlegen(ordner: string): Promise<void> {
    await rufen('ordner', json('POST', { ordner }));
  },

  async ordnerLoeschen(ordner: string): Promise<void> {
    await rufen(`ordner?${new URLSearchParams({ ordner })}`, { method: 'DELETE' });
  },
};
