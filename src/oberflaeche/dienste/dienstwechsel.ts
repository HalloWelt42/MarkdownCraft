/**
 * Folgen, wenn Ungesendetes zu einer anderen Adresse des Sync-Dienstes gehört als der, die gilt. Beim Wechsel
 * in der App schließt ein offener Bereich des vorigen Dienstes ohne Rückfrage, nachdem Ungespeichertes in dessen
 * Ausgang gegangen ist; lässt sich etwas nicht speichern, bleibt er offen und eine Meldung sagt es. Was bei einer
 * anderen Adresse wartet, nennt dieselbe Meldung beim Wechsel und beim Start, in App und Browser.
 */
import { wartendBeiAnderenAdressen, type DienstWechsel } from '../../ablage/index';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';
import { bereichSichernUndSchliessen } from './aktionen';

/** Nach dem Wechsel zu einem anderen Dienst (`anbindungNeuLesen`); null heißt: derselbe Dienst, nichts zu tun. */
export async function dienstwechselFolgen(wechsel: DienstWechsel | null): Promise<void> {
  const vorher = wechsel?.vorher;
  if (!vorher) return;
  // Ein offener zentraler Bereich gehört zum vorigen Dienst: Den neuen hat noch niemand geöffnet.
  if (arbeitsbereich.zustand.bereich?.art === 'zentral' && !(await bereichSichernUndSchliessen())) {
    melden(T.dienstwechsel.bereichBleibtOffen, 'info');
  }
  // Erst jetzt zählen: Das eben Gespeicherte liegt im Ausgang der vorigen Adresse.
  wartendMelden(vorher.schluessel, vorher.wartend());
}

/** Einmal beim Start: Was bei anderen Adressen als der geltenden noch wartet. */
export async function wartendBeiAnderenMelden(): Promise<void> {
  const wartend = await wartendBeiAnderenAdressen().catch(() => []);
  for (const w of wartend) wartendMelden(w.schluessel, w.wartend);
}

function wartendMelden(schluessel: string, anzahl: number): void {
  if (anzahl > 0) melden(T.dienstwechsel.wartetBeiVoriger(anzahl, rechnerVon(schluessel)), 'info');
}

/** Rechner einer Adresse (`markdowncraft.example.org`) für Meldungen; die Adresse selbst, wenn sie keine vollständige ist. */
function rechnerVon(adresse: string): string {
  try {
    return new URL(adresse.trim()).host || adresse;
  } catch {
    return adresse;
  }
}
