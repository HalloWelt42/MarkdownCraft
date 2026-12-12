/**
 * Orte für "Speichern unter" eines Einzeldokuments als beobachtbarer Zustand. Die Desktop-App setzt ihre
 * eigenen über `einzeldateiZieleSetzen` (`oeffnen.ts`), womöglich erst nach dem ersten Anzeigen; Startseite und Kopf
 * zeigen dann gleich, was jetzt möglich ist. Ohne diesen Aufruf gelten die Orte der Browser-Ablage.
 */
import type { EinzeldateiZiele } from '../../ablage/gemeinsam';
import { browserEinzeldateiZiele } from '../../ablage/browser-ordner';
import { ablage } from '../dienste/ablage';

class SpeicherZiele {
  aktuell = $state.raw<EinzeldateiZiele>(browserEinzeldateiZiele(ablage));
}

export const speicherZiele = new SpeicherZiele();
