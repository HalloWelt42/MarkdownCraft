/**
 * Wohin "Zurück" auf der Schreibseite führt, und wie die offene Notiz in der Leiste heißt. Der Seitenkopf
 * der App entfällt dort, darum übernimmt die Leiste seinen Weg nach oben: zur nächsten übergeordneten Stelle, die sich
 * öffnen lässt (Stapel, Heft, Bereich Handschrift, Seite), sonst zur Startseite.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { istHeftKnoten, istStapelKnoten } from '../../kern/handschrift';
import { elternPfad, HANDSCHRIFT_ORDNER } from '../../kern/pfade';
import type { Knoten } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { hefte } from '../handschrift/hefte.svelte';
import { knotenAnzeige } from '../logik/baum';
import { einzelModus } from '../zustand/modus';

export interface Ruecksprung {
  /** Beschriftung der Taste ("Zurück zu Handschrift", "Zur Startseite"). */
  name: string;
  /** Führt zur Startseite (dann braucht das Menü keinen eigenen Eintrag dafür). */
  start: boolean;
  gehen(): Promise<void>;
}

/**
 * Lässt sich der Knoten als übergeordnete Stelle öffnen? Ein Heft hat seine Seitenübersicht nur direkt im Bereich
 * Handschrift; anderswo (im Baum verschoben) öffnete es nur seine erste Seite, "Zurück" geht dort weiter nach oben.
 */
function oeffenbar(k: Knoten): boolean {
  if (istHeftKnoten(k)) return !!k.ordner && elternPfad(k.ordner) === HANDSCHRIFT_ORDNER;
  return (k.ordner === HANDSCHRIFT_ORDNER && !k.datei) || istStapelKnoten(k) || k.art === 'seite';
}

/** Die nächste übergeordnete Stelle, die sich öffnen lässt (`eltern` von außen nach innen), sonst undefined. */
export function naechsteStelle(eltern: readonly Knoten[]): Knoten | undefined {
  return [...eltern].reverse().find(oeffenbar);
}

/** Ziel von "Zurück" für die offene Notiz. */
export function ruecksprung(pfad: RelPfad | undefined): Ruecksprung {
  const start: Ruecksprung = {
    name: T.leiste.zurStart,
    start: true,
    gehen: async () => {
      await aktion.bereichSchliessen();
    },
  };
  if (!pfad || einzelModus()) return start;
  const baum = arbeitsbereich.zustand.baum;
  const ziel = naechsteStelle(arbeitsbereich.eltern(pfad));
  if (!ziel) return start;
  const titel = ziel.ordner === HANDSCHRIFT_ORDNER && !ziel.datei ? T.handschrift.titel : (knotenAnzeige(baum, ziel.id) ?? ziel.titel);
  return { name: T.schreibseite.zurueckZu(titel), start: false, gehen: () => aktion.knotenOeffnen(ziel) };
}

/** Titel der offenen Notiz: im Heft die Stelle der Seite ("Seite 3"), sonst wie im Seitenbaum. */
export function notizTitel(pfad: RelPfad | undefined): string {
  const dok = dokumente.zustand.aktuell;
  if (!pfad) return dok?.titel || T.schreibseite.ohneTitel;
  const imHeft = hefte.umgebung(pfad);
  if (imHeft) return T.handschrift.seite(imHeft.index + 1);
  const k = arbeitsbereich.knoten(pfad);
  return (k ? knotenAnzeige(arbeitsbereich.zustand.baum, k.id) : undefined) ?? dok?.titel ?? T.schreibseite.ohneTitel;
}
