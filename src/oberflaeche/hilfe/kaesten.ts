/**
 * Ruhige Fläche hinter jedem Beispiel der Hilfe, von seiner Kopfmarke bis zur Fußmarke (`beispiele.ts`). Die Flächen liegen in einer eigenen Ebene hinter dem Text im Element des
 * Editors und werden neu gemessen, sobald sich seine Höhe ändert (Aufklappen, Bilder, Schriftgröße). Aussehen in
 * `hilfe.css`.
 */
import { KLASSE_FUSS, KLASSE_KOPF } from './beispiele';

export const KLASSE_MIT_KAESTEN = 'kt-hilfe-mit-kaesten';
export const KLASSE_KAESTEN = 'kt-hilfe-kaesten';
export const KLASSE_KASTEN = 'kt-hilfe-kasten';

export interface BeispielKaesten {
  /** Misst und setzt die Flächen neu (etwa nach dem Wechsel des Beispiel-Plugins). */
  messen(): void;
  loesen(): void;
}

/** Zeichnet die Flächen hinter die Beispiele im Editor-Element `ziel`. */
export function beispielKaesten(ziel: HTMLElement): BeispielKaesten {
  const ebene = document.createElement('div');
  ebene.className = KLASSE_KAESTEN;
  ebene.setAttribute('aria-hidden', 'true');
  ziel.classList.add(KLASSE_MIT_KAESTEN);
  ziel.prepend(ebene);

  const messen = (): void => {
    const basis = ziel.getBoundingClientRect().top;
    const koepfe = [...ziel.querySelectorAll<HTMLElement>(`.${KLASSE_KOPF}`)];
    const fuesse = [...ziel.querySelectorAll<HTMLElement>(`.${KLASSE_FUSS}`)];
    const lagen = koepfe.flatMap((kopf, i) => {
      const fuss = fuesse[i];
      if (!fuss) return [];
      const oben = kopf.getBoundingClientRect().top - basis;
      return [{ oben, hoehe: fuss.getBoundingClientRect().bottom - basis - oben }];
    });
    while (ebene.children.length > lagen.length) ebene.lastElementChild?.remove();
    while (ebene.children.length < lagen.length) {
      const kasten = document.createElement('div');
      kasten.className = KLASSE_KASTEN;
      ebene.append(kasten);
    }
    lagen.forEach((lage, i) => {
      const kasten = ebene.children[i] as HTMLElement;
      kasten.style.top = `${lage.oben}px`;
      kasten.style.height = `${lage.hoehe}px`;
    });
  };

  const beobachter = new ResizeObserver(messen);
  beobachter.observe(ziel);
  messen();
  return {
    messen,
    loesen: () => {
      beobachter.disconnect();
      ebene.remove();
      ziel.classList.remove(KLASSE_MIT_KAESTEN);
    },
  };
}
