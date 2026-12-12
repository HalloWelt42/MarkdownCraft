/**
 * Editor-Kontext der Druckansicht: liest wie die offene Seite, schreibt und holt nie, zeichnet hell und sofort
 * (`druck`) und zählt jede offene Ladung (Bild, Zeichnung, Vorschau). So weiß die Druckansicht, wann alles da ist.
 */
import type { EditorKontext } from '../../editor/vertrag';
import type { VorschauAblage } from '../../kern/vorschau';

/** Zahl der Ladungen, die der Editor angestoßen und noch nicht zurückbekommen hat. */
export interface Ladezaehler {
  offen: number;
}

export function druckKontext(basis: EditorKontext, zaehler: Ladezaehler): EditorKontext {
  const zaehlen = <W>(arbeit: Promise<W>): Promise<W> => {
    zaehler.offen++;
    return arbeit.finally(() => {
      zaehler.offen--;
    });
  };
  const ablage = basis.vorschauen;
  const vorschauen: VorschauAblage | undefined = ablage && {
    lesen: (art, adresse) => zaehlen(ablage.lesen(art, adresse)),
    kannHolen: () => false,
    holen: (art, adresse) => zaehlen(ablage.lesen(art, adresse)).then((daten) => {
      if (!daten) throw new Error(adresse);
      return daten;
    }),
  };
  const seitenVorschau = basis.seitenVorschau;
  return {
    ...basis,
    druck: true,
    dunkel: () => false,
    // Meldungen gehören zur Seite, nicht zu ihrem Abzug; Fehlendes zeigt der Druck selbst an.
    melden: () => undefined,
    anzeigeUrl: (verweis) => zaehlen(basis.anzeigeUrl(verweis)),
    anhangLesen: (verweis) => zaehlen(basis.anhangLesen(verweis)),
    seitenVorschau: seitenVorschau && ((ziel) => zaehlen(seitenVorschau(ziel))),
    vorschauen,
    beiSchemaWechsel: undefined,
    begriffeErkennen: undefined,
    codeAusfuehren: undefined,
    formelStift: undefined,
    // Der Abzug fügt nichts ein.
    dienstkarten: undefined,
  };
}
