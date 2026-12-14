/**
 * Karte als Schnappschuss: Eine Einbettung von openstreetmap.org zeigt statt des Rahmens das Bild, das der
 * Sync-Dienst aus Kacheln zusammengesetzt und im Bereich abgelegt hat, mit dem Pflichtvermerk der Kachelquelle.
 * Klick öffnet die Karte auf openstreetmap.org in einem neuen Tab. Ist noch kein Bild abgelegt, holt der Dienst es
 * beim ersten Zeigen; ohne Dienst steht dort ein Hinweis mit dem Link. Die Seite lädt nie etwas von außen.
 */
import { kartenSeite, type KartenVorschau } from '../../../../kern/vorschau';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, fehltHinweis, linkNachAussen } from '../bedienung/dom';
import type { MedienDienst } from '../dienst';

const T = TEXTE_MEDIEN.einbettung.karte;

export interface KartenbildAngaben {
  adresse: string;
  titel: string;
  /** Neu holen, auch wenn ein Bild abgelegt ist (Taste "Aktualisieren"). */
  neu: boolean;
}

function bildBauen(karte: KartenVorschau, titel: string, dienst: MedienDienst): HTMLElement {
  const ziel = kartenSeite(karte);
  const bild = element('img', {
    klasse: 'kt-kartenbild-bild',
    attribute: { src: karte.bild ?? '', alt: titel, width: String(karte.bildBreite), height: String(karte.bildHoehe), decoding: 'async' },
  });
  const flaeche = element('button', { klasse: 'kt-kartenbild-flaeche kt-medien-bedienung', titel: T.oeffnen, attribute: { type: 'button' } }, [bild]);
  // Nie breiter als das Bild selbst (medien.css): vergrößert würden die Kacheln unscharf.
  flaeche.style.aspectRatio = `${karte.bildBreite} / ${karte.bildHoehe}`;
  flaeche.style.width = `${karte.bildBreite}px`;
  flaeche.addEventListener('mousedown', (e) => e.preventDefault());
  flaeche.addEventListener('click', (e) => {
    e.preventDefault();
    dienst.linkOeffnen(ziel);
  });
  const vermerk = element('span', { klasse: 'kt-kartenbild-vermerk', text: karte.vermerk || T.vermerk });
  return element('div', { klasse: 'kt-kartenbild' }, [flaeche, vermerk]);
}

/** Inhalt der Fläche einer Karten-Einbettung; meldet Fehler beim Holen als Meldung und zeigt dann den Link. */
export async function kartenbildBauen(a: KartenbildAngaben, dienst: MedienDienst): Promise<HTMLElement> {
  const ablage = dienst.vorschauen();
  const hinweis = (text: string) => fehltHinweis('fa-solid fa-map', text, linkNachAussen(a.adresse, (ziel) => dienst.linkOeffnen(ziel)));
  if (!ablage) return hinweis(T.ohneDienst);
  const abgelegt = a.neu ? null : await ablage.lesen('karte', a.adresse).catch(() => null);
  if (abgelegt?.bild) return bildBauen(abgelegt, a.titel, dienst);
  if (ablage.holenGibtEs === false) return hinweis(T.nurLink);
  if (!ablage.kannHolen('karte')) return hinweis(abgelegt ? T.bildFehlt : T.nichtAbgelegt);
  try {
    const neu = await ablage.holen('karte', a.adresse);
    if (neu.bild) return bildBauen(neu, a.titel, dienst);
  } catch (fehler) {
    dienst.melden(fehler instanceof Error && fehler.message ? fehler.message : T.fehler, 'fehler');
    // Ein älteres Bild bleibt stehen, wenn das Aktualisieren scheitert.
    const alt = a.neu ? await ablage.lesen('karte', a.adresse).catch(() => null) : null;
    if (alt?.bild) return bildBauen(alt, a.titel, dienst);
  }
  return hinweis(T.nichtAbgelegt);
}

/** Platzhalter, solange das Bild gelesen oder geholt wird. */
export function kartenbildLaedt(): HTMLElement {
  return fehltHinweis('fa-solid fa-circle-notch fa-spin', T.wirdGeholt);
}
