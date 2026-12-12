/**
 * Anbindung der Hülle an die Ablage: das Register der Speicher und die lokale Ablage dieser Plattform.
 * Ohne Anbindung an den Sync-Dienst kennt das Register nur den lokalen Speicher; die Oberfläche bleibt dieselbe.
 */
import type { Ablage, AblageArt, SpeicherEintrag } from '../../ablage/schnittstelle';
import { ablageWaehlen, speicherRegister } from '../../ablage/index';

export { speicherRegister };

/** Kennung des Speichers auf diesem Gerät (Ordner und Speicher im Browser). */
export const LOKAL = 'lokal';

/** Die lokale Ablage: Ordner öffnen, Datei öffnen, Speicher im Browser. */
export const ablage: Ablage = ablageWaehlen();

/** Ablage eines Speichers; der lokale Speicher ist immer da. */
export function ablageVon(speicher: string | undefined): Ablage | undefined {
  if (!speicher || speicher === LOKAL) return ablage;
  return speicherRegister.nach(speicher)?.ablage;
}

/** Wie `ablageVon`, liest das Register aber einmal neu, wenn der Speicher (noch) unbekannt ist (Start mit Deeplink). */
export async function ablageFinden(speicher: string): Promise<Ablage | undefined> {
  const bekannt = ablageVon(speicher);
  if (bekannt) return bekannt;
  try {
    await speicherRegister.aktualisieren();
  } catch {
    return undefined;
  }
  return ablageVon(speicher);
}

/** Wo eine Ablage ihre neuen Bereiche anlegt: im Speicher des Browsers oder als Ordner mit echten Dateien (App). */
const BEREICHE_IM_BROWSER: Record<AblageArt, boolean> = {
  'browser-ordner': true,
  'browser-speicher': true,
  zentral: false,
  tauri: false,
};

/**
 * Liegen neue Bereiche dieser Ablage im Speicher des Browsers? Danach richten sich Startseite und Wechsler ("Im Browser
 * beginnen" oder ein neuer Bereich der App); gefragt wird die Ablage, nicht die Plattform.
 */
export function bereicheImBrowser(quelle: Ablage = ablage): boolean {
  return BEREICHE_IM_BROWSER[quelle.art];
}

/** Zeigt der Speicher eine Zustandslampe? Nur zentrale Speicher können unerreichbar sein. */
export function mitLampe(eintrag: SpeicherEintrag): boolean {
  return eintrag.ablage.art === 'zentral';
}
