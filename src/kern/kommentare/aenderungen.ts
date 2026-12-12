/**
 * Änderungen an den Kommentaren einer Seite als Daten. Eine Änderung gilt immer für den Stand, der gerade in
 * der Datei steht: Vor dem Schreiben liest MarkdownCraft die Datei frisch und wendet die Änderung darauf an. So führen zwei
 * Geräte über die Kennungen zusammen, statt einander zu überschreiben:
 *
 * - Neu: Kommt nur dazu, wenn es die Kennung noch nicht gibt (ein zweites Senden ändert nichts).
 * - Bearbeiten und Erledigen: Fehlt der Kommentar inzwischen (auf einem anderen Gerät gelöscht), kommt er mit der
 *   Änderung zurück. Wer gerade etwas daran ändert, verliert es nicht.
 * - Neue Stelle: Gilt nur, solange es den Kommentar gibt.
 * - Löschen: Nimmt genau die Kommentare, die die Rückfrage gezeigt hat (`KommentarStand.loeschFolgen`). Eine Antwort, die
 *   ein anderes Gerät inzwischen geschrieben hat, bleibt als Faden ohne ersten Kommentar stehen.
 */
import type { Erledigt, Kommentar, KommentarAnker } from './modell';

export type KommentarAenderung =
  | { art: 'neu'; kommentar: Kommentar }
  | { art: 'text'; id: string; text: string; geaendert: string; vorher: Kommentar }
  | { art: 'erledigt'; id: string; erledigt: Erledigt | null; vorher: Kommentar }
  | { art: 'anker'; id: string; anker: KommentarAnker }
  | { art: 'loeschen'; ids: readonly string[] };

/** Wendet die Änderung auf die Kommentare an; die Liste selbst bleibt unverändert. */
export function aenderungAnwenden(kommentare: readonly Kommentar[], a: KommentarAenderung): Kommentar[] {
  const liste = [...kommentare];
  const stelle = 'id' in a ? liste.findIndex((k) => k.id === a.id) : -1;
  switch (a.art) {
    case 'neu':
      if (!liste.some((k) => k.id === a.kommentar.id)) liste.push(a.kommentar);
      return liste;
    case 'text':
      return ersetzen(liste, stelle, a.vorher, (k) => ({ ...k, text: a.text, geaendert: a.geaendert }));
    case 'erledigt':
      return ersetzen(liste, stelle, a.vorher, (k) => {
        const neu = { ...k };
        if (a.erledigt) neu.erledigt = a.erledigt;
        else delete neu.erledigt;
        return neu;
      });
    case 'anker':
      if (stelle >= 0) liste[stelle] = { ...liste[stelle], anker: a.anker };
      return liste;
    case 'loeschen':
      return liste.filter((k) => !a.ids.includes(k.id));
  }
}

/** Ändert den Kommentar an `stelle`; fehlt er, kommt `vorher` geändert hinten dazu. */
function ersetzen(liste: Kommentar[], stelle: number, vorher: Kommentar, aendern: (k: Kommentar) => Kommentar): Kommentar[] {
  if (stelle >= 0) liste[stelle] = aendern(liste[stelle]);
  else liste.push(aendern(vorher));
  return liste;
}
