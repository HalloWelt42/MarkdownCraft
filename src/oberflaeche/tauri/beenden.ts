/**
 * Beenden der Desktop-App (Gegenstück `src-tauri/src/beenden.rs`): Fenster schließen, "Beenden" im Menü
 * (Cmd+Q) und Neustart halten auf der Rust-Seite an und fragen hier. Die Oberfläche nimmt sofort an, schließt offene
 * Eingaben ab und sichert wie vor dem Schließen des Bereichs (`beendenFreigeben`), dann antwortet sie: bereit (die App
 * endet) oder abgelehnt (sie bleibt offen, die Eingabe oder Rückfrage sagt warum). Die Frist kommt mit der Anfrage, es
 * gibt sie nur auf der Rust-Seite.
 *
 * Fragt die Rust-Seite erneut, während die Antwort noch läuft (noch einmal Cmd+Q), nimmt die Oberfläche wieder an, ohne
 * neu zu beginnen: So weiß die Rust-Seite, dass sie lebt, und eine offene Rückfrage bleibt stehen. Antwortet sie nicht
 * mehr, beendet die Rust-Seite nach der Frist.
 *
 * Den Menüpunkt "Beenden" (`BEENDEN_MENUEPUNKT`) behandelt die Rust-Seite selbst; das Menü baut ihn nur.
 */
import type { TauriAufrufe } from '../../ablage/tauri';

/** Ereignis der Rust-Seite: Die App soll enden (`EREIGNIS_BEENDEN` in `beenden.rs`). */
export const BEENDEN_EREIGNIS = 'kt://beenden';

/** Kennung des Menüpunkts "Beenden" (`MENUEPUNKT_BEENDEN` in `beenden.rs`). */
export const BEENDEN_MENUEPUNKT = 'app:beenden';

/** Was mit der Anfrage kommt: wie lange höchstens auf ein Sichern gewartet wird. */
export interface BeendenAnfrage {
  fristMs: number;
}

type Aufrufe = Pick<TauriAufrufe, 'aufrufen' | 'hoeren'>;

/** Freigeben und sichern vor dem Beenden; false, wenn die App offen bleibt. */
export type BeendenFreigabe = (fristMs: number) => Promise<boolean>;

/** Beantwortet jede Anfrage der Rust-Seite; eine weitere, solange eine läuft, nimmt nur wieder an. Liefert die Abmeldung. */
export function beendenAnbinden(tauri: Aufrufe, freigeben: BeendenFreigabe): Promise<() => void> {
  let laeuft = false;
  return tauri.hoeren<BeendenAnfrage>(BEENDEN_EREIGNIS, (anfrage) => {
    if (laeuft) {
      void annehmen(tauri);
      return;
    }
    laeuft = true;
    void beantworten(tauri, anfrage, freigeben, () => (laeuft = false));
  });
}

function annehmen(tauri: Aufrufe): Promise<void> {
  return tauri.aufrufen<void>('beenden_angenommen').catch((fehler: unknown) => console.error(fehler));
}

/**
 * Nimmt an, gibt frei und antwortet. `fertig` kommt vor der Antwort: Sobald die Rust-Seite sie hat, kann schon die
 * nächste Anfrage kommen, und die darf nicht als laufende gelten.
 */
async function beantworten(tauri: Aufrufe, anfrage: BeendenAnfrage, freigeben: BeendenFreigabe, fertig: () => void): Promise<void> {
  let frei = false;
  try {
    await annehmen(tauri);
    frei = await freigeben(anfrage.fristMs);
  } catch (fehler) {
    console.error(fehler);
  } finally {
    fertig();
  }
  await tauri.aufrufen<void>(frei ? 'beenden_bereit' : 'beenden_abgelehnt').catch((fehler: unknown) => console.error(fehler));
}
