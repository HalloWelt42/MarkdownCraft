/**
 * Weg einer Anfrage im Service Worker, als reine Funktion:
 *
 * | Anfrage | Weg |
 * |---|---|
 * | Dateien der Pakete (`assets/`, Hilfe-Bilder, Skizze, Zeichnung, Symbole), auch eingebettete Seiten der Zeichnung | `vorrat`: erst der Vorrat, sonst Netz mit Prüfsumme |
 * | übrige Seitenaufrufe (die App unter jeder Adresse) | `seite`: erst das Netz, sonst `index.html` aus dem Vorrat |
 * | `/markdowncraft-konfiguration.json` | `konfiguration`: erst das Netz, sonst der zuletzt geprüfte Stand |
 * | `GET <schnittstelle>/bereiche/<id>/datei` | `spiegel`: erst das Netz, sonst der Spiegel |
 * | alles andere (Schnittstelle, Ereignisströme, Anmeldung des Proxys, Entwürfe, Prüfstand, Fremdes, nicht GET) | `durch`: nicht anfassen |
 */
import { KONFIGURATION_ADRESSE } from '../../ablage/anbindung-adresse';
import { paketVon, vorratPfad, type PaketRegel } from '../regeln';

export type Weg =
  | { art: 'vorrat'; pfad: string; paket: string }
  | { art: 'seite' }
  | { art: 'konfiguration' }
  | { art: 'spiegel' }
  | { art: 'durch' };

export interface WegAnfrage {
  url: string;
  methode: string;
  /** `navigate` für Seitenaufrufe (auch eingebettete Rahmen). */
  modus: RequestMode;
  /** Ursprung der App (`self.location.origin`). */
  ursprung: string;
  /** Pfad der Wurzel der App mit Schrägstrich am Ende (Vorgabe `/`, auf GitHub Pages etwa `/MarkdownCraft/`). */
  wurzel?: string;
  /** Adresse der Schnittstelle aus der Konfiguration; ohne Angabe `<ursprung>/api/v1`. */
  schnittstelle?: string;
}

const DURCH: Weg = { art: 'durch' };

/** Bereiche, die nie aus dem Vorrat kommen: Anmeldung des Proxys, Entwürfe zur Abnahme, Prüfstand. */
const NIE = [/^_proxy(\/|$)/, /^entwurf(\/|$)/, /^pruefstand(\.html|\/|$)/];

/** Lesender Abruf einer Datei eines zentralen Bereichs (`docs/SYNC.md`). */
export function istDateiAbruf(url: URL, schnittstelle: string): boolean {
  const basis = new URL(schnittstelle);
  if (url.origin !== basis.origin) return false;
  const weg = basis.pathname.replace(/\/+$/, '');
  if (!url.pathname.startsWith(`${weg}/`)) return false;
  return /^\/bereiche\/[^/]+\/datei$/.test(url.pathname.slice(weg.length));
}

export function wegWaehlen(a: WegAnfrage, pakete?: readonly PaketRegel[]): Weg {
  if (a.methode !== 'GET') return DURCH;
  let url: URL;
  try {
    url = new URL(a.url);
  } catch {
    return DURCH;
  }
  const schnittstelle = a.schnittstelle ?? `${a.ursprung}/api/v1`;
  if (istDateiAbruf(url, schnittstelle)) return { art: 'spiegel' };
  if (url.origin !== a.ursprung) return DURCH;
  const wurzel = a.wurzel ?? '/';
  if (!url.pathname.startsWith(wurzel)) return DURCH;
  const pfad = vorratPfad(url.pathname.slice(wurzel.length));
  if (pfad === null || NIE.some((r) => r.test(pfad))) return DURCH;
  if (url.pathname.startsWith(new URL(schnittstelle).pathname)) return DURCH;
  if (`/${pfad}` === KONFIGURATION_ADRESSE) return { art: 'konfiguration' };
  const paket = paketVon(pfad, pakete);
  // Die App selbst kommt immer zuerst übers Netz (Anmeldung, neue Fassung); ihre Dateien und eingebettete Seiten
  // der Zeichnung zuerst aus dem Vorrat.
  if (paket && !(a.modus === 'navigate' && pfad === 'index.html')) return { art: 'vorrat', pfad, paket: paket.name };
  if (a.modus === 'navigate') return { art: 'seite' };
  return DURCH;
}
