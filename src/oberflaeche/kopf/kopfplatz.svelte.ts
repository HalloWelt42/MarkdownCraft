/**
 * Misst den Platz im Kopf und hält seine Stufe fest; die Regel steht in `logik/kopfplatz.ts`. Jeder Kopf
 * (Seite, Datei, Sonderansicht) nimmt eine eigene `KopfPlatz` und hängt `beobachten` an sein `<header>`. Die Teile
 * tragen `data-kopf`:
 *
 * - `pfad`: der dehnbare Teil (Pfad, Dateiname, Titel); er zählt mit seinem Mindestplatz;
 * - `zusatz`: die Zusätze, die ab der Stufe eng ins Seitenmenü wandern;
 * - `haus`: das Haus ("Zur Startseite"), das ab der Stufe enger ins Seitenmenü wandert;
 * - `ort`: der Ort eines wandernden Teils (Klasse `kt-kopf-ort`); gewandert nimmt er ihn aus dem Fluss, unsichtbar und
 *   ohne Bedienung, aber weiter messbar, damit der Kopf wieder weit wird, sobald es passt;
 * - `ersatz`: was bei Enge an Stelle der Zusätze steht (zählt nicht).
 *
 * Alle anderen Kinder des Kopfs sind feste Teile.
 */
import { untrack } from 'svelte';
import { KOPFPLATZ, kopfStand, type KopfMasse, type KopfStand, type KopfStufe } from '../logik/kopfplatz';

function breite(el: Element): number {
  return el.getBoundingClientRect().width;
}

function imFluss(el: Element): boolean {
  const stil = getComputedStyle(el);
  return stil.display !== 'none' && stil.position !== 'absolute' && stil.position !== 'fixed';
}

/** Maße eines Kopfs nach den Kennzeichen `data-kopf`. */
export function kopfMessen(kopf: HTMLElement): KopfMasse {
  const stil = getComputedStyle(kopf);
  const zusatz = kopf.querySelector('[data-kopf="zusatz"]');
  const haus = kopf.querySelector('[data-kopf="haus"]');
  const ohneZaehlung = ['pfad', 'ort', 'ersatz'];
  const feste = [...kopf.children].filter((el) => !ohneZaehlung.includes((el as HTMLElement).dataset.kopf ?? '') && imFluss(el)).map(breite);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return {
    verfuegbar: kopf.clientWidth - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight),
    feste,
    haus: haus ? breite(haus) : 0,
    zusatz: zusatz ? breite(zusatz) : 0,
    abstand: parseFloat(stil.columnGap) || 0,
    pfadMin: KOPFPLATZ.pfadMinRem * rem,
  };
}

export class KopfPlatz {
  stufe = $state<KopfStufe>('weit');
  /** Die Zusätze passen nicht: sie stehen im Seitenmenü. */
  get eng(): boolean {
    return this.stufe !== 'weit';
  }
  /** Auch das Haus passt nicht: es steht im Seitenmenü. */
  get ohneHaus(): boolean {
    return this.stufe === 'enger' || this.stufe === 'engste';
  }
  /** Selbst ohne Haus fehlt dem Pfad sein Mindestplatz: nur noch der Titel. */
  get nurTitel(): boolean {
    return this.stufe === 'engste';
  }
  #stand: KopfStand | null = null;

  /** Anhang (`{@attach platz.beobachten}`) für das `<header>`: misst bei jeder Änderung von Größe oder Teilen neu. */
  readonly beobachten = (kopf: HTMLElement): (() => void) => {
    this.#stand = null;
    // Ohne Abhängigkeit: Der Anhang läuft in einem Effekt und soll nicht neu starten, wenn die Stufe wechselt.
    const messen = () =>
      untrack(() => {
        this.#stand = kopfStand(this.#stand, kopfMessen(kopf));
        if (this.stufe !== this.#stand.stufe) this.stufe = this.#stand.stufe;
      });
    const groesse = new ResizeObserver(messen);
    const anmelden = () => {
      groesse.disconnect();
      groesse.observe(kopf);
      for (const el of kopf.children) groesse.observe(el);
      for (const el of kopf.querySelectorAll('[data-kopf="zusatz"], [data-kopf="haus"]')) groesse.observe(el);
      messen();
    };
    // Teile kommen und gehen (Leiste eingeklappt, Dokument geöffnet): dann alle Teile neu beobachten.
    const teile = new MutationObserver(anmelden);
    teile.observe(kopf, { childList: true });
    anmelden();
    return () => {
      groesse.disconnect();
      teile.disconnect();
    };
  };
}
