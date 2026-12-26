/**
 * Speicher- und Netzzustand des offenen Dokuments, wie ihn Kopf und Seitenmenü zeigen.
 * Liest die Lage aus Dokument, Bereich und Netz; was daraus folgt, regelt `speicheranzeige.ts`.
 */
import { umbauVon } from '../../ablage/ausgang-anzeige';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { netz } from '../../kern/netz.svelte';
import { ohneOrtVon } from '../../kern/ohne-ort.svelte';
import { vorrat } from '../../vorrat/anschluss.svelte';
import { speicherRegister } from '../dienste/ablage';
import { speicherwahl } from '../dienste/speicherwahl.svelte';
import { bereichsOrtName } from '../dienste/speicherorte';
import { umbauStand } from '../dienste/umbauten.svelte';
import { speicherAnzeige, type NetzLageKopf, type SpeicherAnzeige } from './speicheranzeige';

/** Speicherzustand des offenen Dokuments; `jetzt` für "heute" bzw. das Datum hinter der Uhrzeit. */
export function aktuelleSpeicherAnzeige(jetzt: number = Date.now()): SpeicherAnzeige | null {
  const dok = dokumente.zustand.aktuell;
  if (!dok) return null;
  const bereich = arbeitsbereich.zustand.bereich;
  return speicherAnzeige(dok, {
    wartet: dokumente.zustand.wartet,
    anmeldung: netz.zustand === 'anmeldung',
    // Die Liste macht es reaktiv: Sie ändert sich mit jedem Zusammenstoß und jeder Wahl.
    wahl: umbauStand.zuKlaeren > 0 && dok.pfad !== undefined && !!umbauVon(bereich)?.wartetAufWahl(dok.pfad),
    automatisch: dokumente.automatisch(),
    ohneOrt: ohneOrtVon(bereich),
    ortName: bereich ? bereichsOrtName(bereich, [...speicherwahl.spalten.map((s) => s.eintrag), ...speicherRegister.liste()]) : '',
    jetzt,
  });
}

export function aktuelleNetzLage(): NetzLageKopf {
  return {
    ohneNetz: netz.zustand === 'ohne_netz',
    anmeldung: netz.zustand === 'anmeldung',
    neueVersion: vorrat.neueVersion,
    umbauten: umbauStand.liste.length,
    klaeren: umbauStand.zuKlaeren,
  };
}
