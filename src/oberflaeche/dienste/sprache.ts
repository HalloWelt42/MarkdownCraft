/**
 * Sprache wechseln: Die Wahl gilt ab dem nächsten Laden, weil Befehlsregister, Menüs und Texte sie beim Laden
 * lesen. Ändert sich die Sprache dadurch, legt die Hülle die Einstellungen sofort ab und lädt neu, wie beim Laden einer
 * neuen Version nur, wenn nichts Ungespeichertes offen ist. In der App für den Rechner lädt die Webansicht neu, das
 * native Menü entsteht dabei in der neuen Sprache.
 */
import { einstellungen, einstellungenSofortAblegen } from '../../kern/einstellungen.svelte';
import { ruhig } from '../../kern/ruhe';
import { sprache, spracheFuer, type SprachWahl } from '../../sprachen/sprachen';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';

/** Unter diesem Grund halten die Einstellungen ein Neuladen auf; die Wahl der Sprache steht selbst darin. */
export const RUHE_EINSTELLUNGEN = 'einstellungen';

export function spracheWaehlen(wahl: SprachWahl, neuLaden: () => void = () => location.reload()): void {
  if (wahl === einstellungen.sprache) return;
  const wechselt = spracheFuer(wahl) !== sprache();
  if (wechselt && !ruhig({ eingabeEgal: true, trotz: RUHE_EINSTELLUNGEN })) {
    melden(T.netz.erstSpeichern, 'info');
    return;
  }
  einstellungen.sprache = wahl;
  if (wechselt) void einstellungenSofortAblegen().finally(neuLaden);
}
