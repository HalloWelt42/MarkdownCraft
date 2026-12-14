/**
 * Endgültig gescheitertes Speichern sofort melden: Der Kopf zeigt "Nicht gespeichert" klein; wer nicht
 * hinschaut, merkt sonst nicht, dass nichts gespeichert wird. Gemeldet wird einmal je Dokument und Ursache: Jeder neue
 * Versuch (etwa nach jedem Tastendruck) mit derselben Ursache bleibt still, bis das Speichern wieder klappt. Vorübergehende
 * Lagen (ohne Netz, Wiederholung läuft) sind kein Fehler und bleiben ruhig im Kopf. Die Meldung bleibt stehen, bis wieder
 * gespeichert ist oder ein anderes Dokument offen ist (dann `schliessen`), oder bis man sie selbst schließt. Ohne
 * Oberfläche; die Hülle zeigt den Text als Meldung mit "Erneut versuchen".
 */
import type { SpeicherAnzeige } from './speicheranzeige';

/** Was die Hülle tun soll: die Meldung zeigen oder die gezeigte schließen. */
export type StoerungsSchritt = { art: 'zeigen'; text: string } | { art: 'schliessen' };

export class SpeicherStoerung {
  private gemeldet: string | null = null;

  /** Neuer Stand des offenen Dokuments; liefert, was jetzt zu tun ist, sonst null. */
  weiter(pfad: string | undefined, anzeige: SpeicherAnzeige | null): StoerungsSchritt | null {
    if (anzeige?.art === 'fehler') {
      const schluessel = `${pfad ?? ''}\n${anzeige.ursache}`;
      if (schluessel === this.gemeldet) return null;
      this.gemeldet = schluessel;
      return { art: 'zeigen', text: anzeige.ursache };
    }
    // Gespeichert, oder ein anderes Dokument ist offen: Die Störung ist vorbei, dieselbe später wieder ist neu.
    const anderes = this.gemeldet !== null && !this.gemeldet.startsWith(`${pfad ?? ''}\n`);
    if (this.gemeldet !== null && (!anzeige || anzeige.art === 'gespeichert' || anderes)) {
      this.gemeldet = null;
      return { art: 'schliessen' };
    }
    return null;
  }
}
