/**
 * "Erwähnungen ohne Link" unter jeder Seite: eine Erwähnung in einer anderen Seite verlinken.
 * Ist die andere Seite offen, ändert sich der Text im Editor (und wird gespeichert); sonst schreibt die Hülle
 * die Datei über die Ablage mit der gelesenen Fassung, damit nichts Fremdes überschrieben wird.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { seitenZielPfad } from '../../kern/begriffe/aufloesung';
import type { Fundstelle } from '../../kern/vertrag';
import type { ErkennungsEintrag } from '../../kern/begriffe/erkennen';
import { T } from '../../texte/huelle';
import { flach } from '../logik/baum';
import { erwaehnungenVerlinken } from '../logik/begriffe';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { begriffeDienst, zielAufloesen } from './begriffe.svelte';
import { aktuellerText, textErsetzen } from './text';

/** Linkziel einer Seite: ihr Titel, bei gleichen Titeln ihr Pfad (FORMAT.md, Regel in `seitenZielPfad`). */
export function wikiZielVon(pfad: RelPfad): string {
  const k = arbeitsbereich.knoten(pfad);
  const titel = k?.titel ?? pfad;
  const gleiche = flach(arbeitsbereich.zustand.baum).filter((x) => x.knoten.art === 'seite' && x.knoten.titel.toLowerCase() === titel.toLowerCase());
  return gleiche.length > 1 ? seitenZielPfad(pfad) : titel;
}

/**
 * Wörter, die auf die Seite zeigen, mit ihrem Linkziel (wie `erwaehnungenOhneLink` im Kern): der Titel und alle
 * Begriffe samt Varianten, die zu ihr auflösen.
 */
function woerterFuer(pfad: RelPfad): ErkennungsEintrag[] {
  const titel = arbeitsbereich.knoten(pfad)?.titel ?? '';
  const woerter: ErkennungsEintrag[] = [{ wort: titel, ziel: wikiZielVon(pfad) }];
  for (const b of begriffeDienst.liste()) {
    const z = zielAufloesen(b.name);
    if (z.art === 'seite' && z.pfad === pfad) for (const wort of [b.name, ...b.varianten]) woerter.push({ wort, ziel: b.name });
  }
  return woerter;
}

export async function erwaehnungVerlinken(fund: Fundstelle, zielPfad: RelPfad): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return false;
  const woerter = woerterFuer(zielPfad);
  if (dokumente.zustand.aktuell?.pfad === fund.pfad) {
    const neu = erwaehnungenVerlinken(aktuellerText(), woerter);
    if (neu.anzahl === 0) return keineMehr(fund);
    textErsetzen(neu.text);
    melden(T.seite.verlinkt(fund.titel), 'erfolg');
    return true;
  }
  const gelesen = await bereich.leseText(fund.pfad);
  if (!gelesen.ok) {
    melden(fehlerText(gelesen.fehler, 'lesen'), 'fehler');
    return false;
  }
  const neu = erwaehnungenVerlinken(gelesen.wert.text, woerter);
  if (neu.anzahl === 0) return keineMehr(fund);
  const erg = await bereich.schreibeText(fund.pfad, neu.text, { erwartet: gelesen.wert.fassung, basisText: gelesen.wert.text });
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'speichern'), 'fehler');
    return false;
  }
  const text = erg.wert.text ?? neu.text;
  // Suche, Rückverweise und Erwähnungen kennen den neuen Text, ein offenes Dokument prüft die Datei.
  await ereignisse.senden('gespeichert', { pfad: fund.pfad, text, fassung: { geaendert: erg.wert.geaendert, groesse: erg.wert.groesse } });
  await ereignisse.senden('dateienGeschrieben', { pfade: [fund.pfad] });
  melden(T.seite.verlinkt(fund.titel), 'erfolg');
  return true;
}

function keineMehr(fund: Fundstelle): false {
  melden(T.seite.nichtVerlinkt(fund.titel), 'info');
  return false;
}
