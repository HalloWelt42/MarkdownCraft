/**
 * Zeichnungs-Anwendung im iframe über ihr JSON-Protokoll (postMessage):
 * Anwendung meldet zuerst `configure`, wir antworten mit `ZEICHNUNG_KONFIGURATION` (`konfiguration.ts`),
 * dann meldet sie `init`, wir antworten `load` mit der vorhandenen Zeichnung, Änderungen kommen als
 * `autosave`, gespeichert wird über `export` im Format `xmlsvg` (SVG mit eingebettetem Diagramm).
 *
 * Die Quelle ist einstellbar; leer heißt: die mitgelieferte Anwendung unter `./zeichnung/` neben der App
 * (`ort.ts`, geholt mit `tools/zeichnung-holen.sh`). Sie arbeitet dann ohne Netz und lädt nichts von fremden Servern.
 */
import { ZEICHNUNG_KONFIGURATION } from './konfiguration';
import { ZEICHNUNG_ORDNER } from './ort';
import { sprache } from '../../sprachen/sprachen';

export const MITGELIEFERTE_QUELLE = `./${ZEICHNUNG_ORDNER}/`;

/** Frist in Millisekunden, in der die Anwendung sich melden (init) bzw. den Export liefern muss. */
export const ANTWORT_FRIST = 20000;

export interface ZeichnungsAngaben {
  /** Einstellung `zeichnungQuelle`; leer = mitgeliefert. */
  quelle: string;
  /**
   * Adresse der mitgelieferten Anwendung, wenn sie nicht neben der App liegt (eigenes Schema der Tauri-App);
   * leer oder null: `MITGELIEFERTE_QUELLE` (passt direkt zu `mitgelieferteZeichnung()`). Sie bekommt wie diese die
   * Schalter für den Betrieb ohne Netz.
   */
  mitgeliefert?: string | null;
  dunkel: boolean;
  /** Vorhandene Zeichnung als SVG-Text oder null für eine neue. */
  svg: string | null;
  /** Frist für Start und Export in Millisekunden; Vorgabe `ANTWORT_FRIST`. */
  frist?: number;
}

export interface ZeichnungsEreignisse {
  /** Anwendung ist geladen und hat die Zeichnung übernommen. */
  bereit(): void;
  /** Erste Änderung nach dem Laden. */
  geaendert?(): void;
  /** Anwendung hat selbst beendet (eigener Knopf). */
  beendet(): void;
  /** Speichern in der Anwendung ausgelöst (Tastenkürzel); der Aufrufer speichert wie mit seinem Knopf. */
  speichernGewuenscht?(): void;
  /** Anwendung hat sich innerhalb der Frist nicht gemeldet (falsche Quelle, nicht mitgeliefert). */
  keineAntwort?(): void;
}

export interface ZeichnungsSitzung {
  /** Exportiert die Zeichnung als SVG-Text mit eingebettetem Diagramm. */
  exportieren(): Promise<string>;
  istGeaendert(): boolean;
  beenden(): void;
}

/** Adresse der Anwendung mit den Parametern des Einbettungsmodus. */
export function zeichnungsAdresse(angaben: Pick<ZeichnungsAngaben, 'quelle' | 'dunkel' | 'mitgeliefert'>, basis: string = document.baseURI): URL {
  const mitgeliefert = angaben.quelle.trim() === '';
  const adresse = new URL(mitgeliefert ? (angaben.mitgeliefert || MITGELIEFERTE_QUELLE) : angaben.quelle.trim(), basis);
  const parameter: Record<string, string> = {
    embed: '1',
    proto: 'json',
    // Startet erst nach der Antwort auf `configure` (Anpassungen der Oberfläche, `konfiguration.ts`).
    configure: '1',
    spin: '1',
    libraries: '1',
    noSaveBtn: '1',
    noExitBtn: '1',
    saveAndExit: '0',
    lang: sprache(),
    ui: angaben.dunkel ? 'dark' : 'kennedy',
    // Ausdrücklich, sonst folgt die Anwendung dem System statt dem Farbschema von MarkdownCraft.
    dark: angaben.dunkel ? '1' : '0',
  };
  // Die mitgelieferte Anwendung arbeitet ohne Netz: keine fremden Speicherorte und Dienste (offline, local, stealth),
  // kein eigener Zwischenspeicher (pwa=0), der Server-Dateien wie die weggelassene service-worker.js erwartet.
  if (mitgeliefert) Object.assign(parameter, { offline: '1', local: '1', stealth: '1', pwa: '0' });
  for (const [name, wert] of Object.entries(parameter)) adresse.searchParams.set(name, wert);
  return adresse;
}

/** UTF-8-Text als Base64. */
export function base64AusText(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binaer = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binaer += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binaer);
}

export function textAusBase64(base64: string): string {
  const binaer = atob(base64);
  const bytes = new Uint8Array(binaer.length);
  for (let i = 0; i < binaer.length; i += 1) bytes[i] = binaer.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const SVG_DATEN = /^data:image\/svg\+xml(;base64)?,/;

/** SVG-Text aus der Antwort des Exports (Daten-Adresse, Base64 oder wörtlich). */
export function svgAusExport(daten: string): string {
  const kopf = SVG_DATEN.exec(daten);
  if (!kopf) return daten;
  const rest = daten.slice(kopf[0].length);
  return kopf[1] ? textAusBase64(rest) : decodeURIComponent(rest);
}

export function datenAdresseAusSvg(svg: string): string {
  return `data:image/svg+xml;base64,${base64AusText(svg)}`;
}

interface Nachricht {
  event?: string;
  data?: string;
  format?: string;
  modified?: boolean;
}

function nachrichtLesen(daten: unknown): Nachricht | null {
  if (typeof daten !== 'string') return null;
  try {
    const wert: unknown = JSON.parse(daten);
    return wert && typeof wert === 'object' ? (wert as Nachricht) : null;
  } catch {
    return null;
  }
}

/** Startet die Anwendung in `ziel`. */
export function zeichnungStarten(ziel: HTMLElement, angaben: ZeichnungsAngaben, ereignisse: ZeichnungsEreignisse): ZeichnungsSitzung {
  const adresse = zeichnungsAdresse(angaben);
  const ursprung = adresse.origin;
  const rahmen = document.createElement('iframe');
  rahmen.className = 'kt-zeichnung-rahmen';
  rahmen.src = adresse.toString();
  rahmen.setAttribute('allow', 'clipboard-read; clipboard-write');
  rahmen.referrerPolicy = 'no-referrer';
  ziel.append(rahmen);

  const frist = angaben.frist ?? ANTWORT_FRIST;
  let geaendert = false;
  let wartend: { erfuellen(svg: string): void; ablehnen(grund: Error): void; uhr: ReturnType<typeof setTimeout> } | null = null;
  const startUhr = setTimeout(() => ereignisse.keineAntwort?.(), frist);

  const exportBeenden = (): typeof wartend => {
    const offen = wartend;
    if (offen) clearTimeout(offen.uhr);
    wartend = null;
    return offen;
  };

  const senden = (inhalt: Record<string, unknown>) => {
    rahmen.contentWindow?.postMessage(JSON.stringify(inhalt), ursprung === 'null' ? '*' : ursprung);
  };

  const behandeln = (ereignis: MessageEvent) => {
    if (ereignis.source !== rahmen.contentWindow) return;
    const nachricht = nachrichtLesen(ereignis.data);
    if (!nachricht) return;
    switch (nachricht.event) {
      case 'configure':
        senden({ action: 'configure', config: ZEICHNUNG_KONFIGURATION });
        break;
      case 'init':
        clearTimeout(startUhr);
        senden({ action: 'load', autosave: 1, xml: angaben.svg ? datenAdresseAusSvg(angaben.svg) : '' });
        break;
      case 'load':
        ereignisse.bereit();
        break;
      case 'autosave':
        if (!geaendert) {
          geaendert = true;
          ereignisse.geaendert?.();
        }
        break;
      case 'export':
        if (wartend && typeof nachricht.data === 'string') exportBeenden()?.erfuellen(svgAusExport(nachricht.data));
        break;
      case 'save':
        ereignisse.speichernGewuenscht?.();
        break;
      case 'exit':
        ereignisse.beendet();
        break;
    }
  };
  window.addEventListener('message', behandeln);

  return {
    exportieren: () =>
      new Promise<string>((erfuellen, ablehnen) => {
        exportBeenden()?.ablehnen(new Error('Export ersetzt'));
        const uhr = setTimeout(() => exportBeenden()?.ablehnen(new Error('Export ohne Antwort')), frist);
        wartend = { erfuellen, ablehnen, uhr };
        senden({ action: 'export', format: 'xmlsvg', spinKey: 'saving' });
      }),
    istGeaendert: () => geaendert,
    beenden: () => {
      window.removeEventListener('message', behandeln);
      clearTimeout(startUhr);
      exportBeenden()?.ablehnen(new Error('Zeichnung beendet'));
      rahmen.remove();
    },
  };
}
