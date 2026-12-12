/**
 * Bilder aus dem Netz in der App: Befehl `netzbild_holen` (`src-tauri/src/netzbild.rs`). Die Antwort ist ein
 * Rahmen aus Medientyp und Daten; ein Fehler kommt mit fester Art, die Sätze stehen in `src/texte/huelle.ts` und sagen
 * dasselbe wie der Sync-Dienst im Browser.
 */
import { istNetzMedientyp, NetzbildFehler, type NetzBild } from '../../kern/netzbild';
import { T } from '../../texte/huelle';

/** Fehler der Rust-Seite (`NetzbildFehler` in `netzbild.rs`). */
export type AppNetzbildFehler =
  | { art: 'adresse'; grund: string }
  | { art: 'nicht_erreichbar' }
  | { art: 'tls' }
  | { art: 'zeitgrenze'; sekunden: number }
  | { art: 'status'; status: number }
  | { art: 'umleitungen'; anzahl: number }
  | { art: 'zu_gross'; hoechstens: number }
  | { art: 'abgebrochen' }
  | { art: 'svg' }
  | { art: 'kein_bild' }
  | { art: 'unbekannt' };

/** Roher Aufruf des Befehls; die Antwort ist der Rahmen. */
export type AppHolen = (adresse: string) => Promise<ArrayBuffer | Uint8Array | number[]>;

const befehl: AppHolen = async (adresse) => (await import('@tauri-apps/api/core')).invoke('netzbild_holen', { adresse });

/** Gegenstück zu `Netzbild::rahmen`: ein Byte Länge des Medientyps, der Medientyp, dann die Daten. */
export function netzbildAusRahmen(antwort: ArrayBuffer | Uint8Array | number[]): NetzBild {
  const bytes = antwort instanceof Uint8Array ? antwort : antwort instanceof ArrayBuffer ? new Uint8Array(antwort) : Uint8Array.from(antwort);
  const laenge = bytes[0] ?? 0;
  const medientyp = new TextDecoder().decode(bytes.subarray(1, 1 + laenge));
  if (bytes.length < 1 + laenge || !istNetzMedientyp(medientyp)) throw new NetzbildFehler(T.netzbild.unbekannt);
  return { medientyp, daten: bytes.slice(1 + laenge) };
}

/** Megabyte, wie man sie schreibt ("25", "0,5"), gleich wie im Sync-Dienst. */
function megabyte(bytes: number): string {
  return String(Math.round((bytes / (1024 * 1024)) * 100) / 100).replace('.', ',');
}

/** Satz zu einem abgelehnten Aufruf; was keine bekannte Art hat (etwa ein Fehler von Tauri selbst), heißt unbekannt. */
export function netzbildFehlerText(ausnahme: unknown): string {
  const t = T.netzbild;
  const f = (ausnahme && typeof ausnahme === 'object' ? ausnahme : {}) as Partial<AppNetzbildFehler> & Record<string, unknown>;
  switch (f.art) {
    case 'adresse':
      return t.adresse(t.adressGrund[String(f.grund)] ?? t.adressGrund.ungueltig);
    case 'nicht_erreichbar':
      return t.nichtErreichbar;
    case 'tls':
      return t.tls;
    case 'zeitgrenze':
      return t.zeitgrenze(Number(f.sekunden));
    case 'status':
      return t.status(Number(f.status));
    case 'umleitungen':
      return t.umleitungen(Number(f.anzahl));
    case 'zu_gross':
      return t.zuGross(megabyte(Number(f.hoechstens)));
    case 'abgebrochen':
      return t.abgebrochen;
    case 'svg':
      return t.svg;
    case 'kein_bild':
      return t.keinBild;
    default:
      return t.unbekannt;
  }
}

/** Holt ein Bild über die App; wirft `NetzbildFehler` mit dem Satz zur Art des Fehlers. */
export function appNetzbild(holen: AppHolen = befehl): (adresse: string) => Promise<NetzBild> {
  return async (adresse) => {
    let antwort: ArrayBuffer | Uint8Array | number[];
    try {
      antwort = await holen(adresse);
    } catch (ausnahme) {
      throw new NetzbildFehler(netzbildFehlerText(ausnahme));
    }
    return netzbildAusRahmen(antwort);
  };
}
