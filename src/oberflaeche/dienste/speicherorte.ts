/**
 * Orte für Regeln je Speicher mit Namen für die Oberfläche: die lokalen Orte der Ablage dieses Geräts
 * (im Browser, Ordner auf dem Gerät, in der App), dann die zentralen Speicher des Sync-Dienstes. Es erscheint nur,
 * was es hier gibt.
 */
import { istLokalerOrt, speicherOrtVon, type LokalerOrt, type SpeicherOrt } from '../../ablage/speicherort';
import type { Arbeitsbereich, SpeicherEintrag } from '../../ablage/schnittstelle';
import { T } from '../../texte/huelle';
import { ablage, LOKAL } from './ablage';

export interface RegelOrt {
  ort: SpeicherOrt;
  name: string;
  text: string;
  symbol: string;
}

const LOKALE_SYMBOLE: Record<LokalerOrt, string> = {
  browser: 'fa-solid fa-globe',
  ordner: 'fa-regular fa-folder',
  app: 'fa-solid fa-laptop',
};

/** Die Orte dieses Geräts, danach je zentralem Speicher einer (`zentrale` aus dem Register). */
export function regelOrte(zentrale: SpeicherEintrag[]): RegelOrt[] {
  const lokal = ablage.orte.filter(istLokalerOrt).map((ort): RegelOrt => ({
    ort, name: T.speichern.orte[ort], text: T.speichern.ortTexte[ort], symbol: LOKALE_SYMBOLE[ort],
  }));
  const zentral = zentrale
    .filter((e) => e.id !== LOKAL)
    .flatMap((e) => e.ablage.orte.map((ort): RegelOrt => ({ ort, name: e.name, text: T.speichern.zentralText, symbol: e.symbol })));
  return [...lokal, ...zentral];
}

/** Name eines Orts für Texte ("Im Browser", "Cloud"); unbekannte zentrale Speicher heißen wie ihre Kennung. */
export function ortName(ort: SpeicherOrt, zentrale: SpeicherEintrag[] = []): string {
  if (istLokalerOrt(ort)) return T.speichern.orte[ort];
  return zentrale.find((e) => e.ablage.orte.includes(ort))?.name ?? ort;
}

/** Name des Orts eines Bereichs. */
export function bereichsOrtName(bereich: Arbeitsbereich, zentrale: SpeicherEintrag[] = []): string {
  return ortName(speicherOrtVon(bereich), zentrale);
}
