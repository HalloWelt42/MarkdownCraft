/**
 * "Kopie ziehen" im Malbuch: legt das offene Kapitel, auf der ersten Seite das ganze Buch, als bearbeitbare
 * Seiten in den offenen Bereich. Schreibt über den Import, überschreibt also nie etwas und zählt Namen hoch.
 */
import { MALBUCH, MALBUCH_KAPITEL, malbuchInhalt } from '../../inhalte/malbuch/index';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { verbinden } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { importieren, importMoeglich, planen, type ImportAuswahl, type ImportDatei } from '../dienste/importieren.svelte';
import { kalenderBereich } from '../kalender/kalenderbereich.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { kopieBauen } from './kopie';
import { malbuchBildOrdner, malbuchVerzeichnis } from './malbuch';
import { hilfeSchliessen } from './zustand.svelte';

/** Ein eigener Bereich ist offen und nimmt Seiten auf. */
export const kopieMoeglich = (): boolean => importMoeglich() && !kalenderBereich.ist(arbeitsbereich.zustand.bereich);

async function bildHolen(kennung: string): Promise<Uint8Array> {
  const antwort = await fetch(`${malbuchBildOrdner()}/${kennung}.webp`);
  if (!antwort.ok) throw new Error(kennung);
  return new Uint8Array(await antwort.arrayBuffer());
}

/** Kopiert `datei` (Kapitel oder Landeseite) und öffnet die Kopie; false, wenn nichts entstand. */
export async function kopieZiehen(datei: string, fortschritt: (fertig: number, gesamt: number) => void): Promise<boolean> {
  const ganzes = datei === MALBUCH;
  const kapitel = ganzes ? MALBUCH_KAPITEL : MALBUCH_KAPITEL.filter((k) => `${MALBUCH}-${k.datei}` === datei);
  const inhalt = await malbuchInhalt().catch(() => null);
  if (!inhalt || !kapitel.length) {
    melden(T.hilfe.malbuchFehlt, 'fehler');
    return false;
  }
  const titel = T.malbuch.kopieName(ganzes ? T.malbuch.titel : kapitel[0].titel);
  const { seiten, bilder } = kopieBauen(kapitel, inhalt, {
    ordner: titel.replace(/[:/\\]/g, ' ').replace(/\s+/g, ' '), ...(ganzes ? { verzeichnis: { titel: T.malbuch.titel, text: malbuchVerzeichnis() } } : {}),
  });
  const schrift = new TextEncoder();
  const dateien: ImportDatei[] = [
    ...[...seiten].map(([pfad, text]) => ({ pfad, groesse: text.length, daten: async () => schrift.encode(text) })),
    ...[...bilder].map(([kennung, pfad]) => ({ pfad, groesse: 0, daten: () => bildHolen(kennung) })),
  ];
  const auswahl: ImportAuswahl = { name: titel, weg: 'ordner', dateien, draussen: [] };
  const plan = await planen(auswahl, null);
  const ziel = arbeitsbereich.zielOrdner(null);
  if (!(await importieren(auswahl, null, plan, fortschritt))) return false;
  const erste = plan[0].ziel;
  if (ziel.ok && erste && (await aktion.seiteOeffnen(verbinden(ziel.wert.ordner, erste)))) hilfeSchliessen();
  return true;
}
