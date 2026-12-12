/**
 * Verzögertes Ablegen: Ein Stand, der sich oft kurz hintereinander ändert (Einstellungen, zuletzt verarbeitete
 * Fassung eines Bereichs), wird erst nach einer Pause ohne Änderung abgelegt. Wer die Seite in dieser Pause verlässt
 * (Neuladen, Schließen, Wechsel in eine andere App), verlöre sonst die letzte Änderung. Darum legen `pagehide` und
 * `visibilitychange` auf hidden den offenen Stand sofort ab, im selben Aufruf. Der Wechsel in den Hintergrund zählt mit,
 * weil Telefone eine Seite danach oft ohne `pagehide` beenden.
 *
 * Der jüngste offene Stand wird genau einmal abgelegt, überholte gar nicht: Was beim Verlassen schon abgelegt ist, legt
 * weder die Pause noch ein weiteres Ereignis (erst hidden, dann pagehide) noch einmal ab.
 *
 * `ablegen` beginnt im selben Aufruf und liefert ein Versprechen. Wird es abgelehnt (oder wirft `ablegen` gleich), bleibt
 * der Stand offen, sofern seither kein neuerer kam, und der nächste Anlass versucht es wieder: eine neue Änderung nach
 * ihrer Pause (dann mit dem neueren Stand), das nächste Verlassen, der Abbau. Eine eigene Uhr zum Wiederholen gibt es
 * nicht, so entsteht auch bei dauerhaftem Scheitern keine Schleife. Der Fehler steht in der Konsole, aus dem Listener
 * eines Ereignisses oder aus der Uhr fängt ihn sonst niemand. Wer ablegt, fängt seine Fehler darum nicht selbst ab:
 * Sonst gälte der Stand als abgelegt, und er ginge verloren.
 *
 * Beim Beenden der Desktop-App kommt kein `pagehide`: `alleJetztAblegen` legt dann jeden offenen Stand aller
 * Instanzen sofort ab und wartet, bis das Ablegen fertig oder gescheitert ist.
 */

/** Alle Instanzen bis zu ihrem Abbau. */
const alle = new Set<{ jetzt(): Promise<void> }>();

/** Legt den offenen Stand jeder Instanz sofort ab (Beenden der Desktop-App); erfüllt, wenn alle fertig sind. */
export async function alleJetztAblegen(): Promise<void> {
  await Promise.all([...alle].map((a) => a.jetzt()));
}

export class VerzoegertesAblegen<S> {
  private offen: { stand: S; nummer: number } | null = null;
  /** Nummer des jüngsten vorgemerkten Stands: Ein abgelehnter älterer kommt nicht zurück, wenn ein neuerer da ist. */
  private nummer = 0;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private readonly abmelden: (() => void)[] = [];

  /**
   * `ablegen` schreibt einen Stand (beginnt im selben Aufruf, soweit der Speicher es kann) und lehnt ab, wenn es nicht
   * geklappt hat; `pauseMs` ist die Ruhe nach der letzten Änderung. Ohne `fenster` (ohne Seite, etwa in Tests) gilt nur
   * die Pause.
   */
  constructor(
    private readonly ablegen: (stand: S) => Promise<void>,
    private readonly pauseMs: number,
    fenster?: Window,
  ) {
    alle.add(this);
    if (!fenster) return;
    const verlassen = () => void this.jetzt();
    const verborgen = () => {
      if (fenster.document?.visibilityState === 'hidden') void this.jetzt();
    };
    fenster.addEventListener('pagehide', verlassen);
    fenster.document?.addEventListener('visibilitychange', verborgen);
    this.abmelden.push(
      () => fenster.removeEventListener('pagehide', verlassen),
      () => fenster.document?.removeEventListener('visibilitychange', verborgen),
    );
  }

  /** Merkt `stand` vor; abgelegt wird er nach der Pause, wenn kein neuerer nachkommt, oder sofort beim Verlassen. */
  vormerken(stand: S): void {
    this.offen = { stand, nummer: ++this.nummer };
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => void this.jetzt(), this.pauseMs);
  }

  /**
   * Beginnt, den offenen Stand abzulegen; ist keiner offen, geschieht nichts. Erfüllt, sobald das Ablegen fertig oder
   * gescheitert ist; wird nie abgelehnt.
   */
  jetzt(): Promise<void> {
    clearTimeout(this.uhr);
    this.uhr = undefined;
    const offen = this.offen;
    if (!offen) return Promise.resolve();
    this.offen = null;
    return this.versuchen(offen.stand).catch((fehler: unknown) => {
      // Nicht abgelegt: Der Stand bleibt offen, es sei denn, seither kam ein neuerer (offen oder schon abgelegt).
      if (this.offen === null && this.nummer === offen.nummer) this.offen = offen;
      console.error(fehler);
    });
  }

  private versuchen(stand: S): Promise<void> {
    try {
      return Promise.resolve(this.ablegen(stand));
    } catch (fehler) {
      return Promise.reject(fehler);
    }
  }

  /** Abbau: Ein offener Stand wird noch abgelegt, danach hört nichts mehr auf das Fenster. */
  abbauen(): void {
    void this.jetzt();
    alle.delete(this);
    for (const f of this.abmelden.splice(0)) f();
  }
}
