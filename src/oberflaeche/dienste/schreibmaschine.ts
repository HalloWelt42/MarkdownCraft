/**
 * Schreibmaschine: Die Zeile mit der Schreibmarke bleibt beim Tippen in der Mitte des sichtbaren Teils der
 * Seite. Der Rollbereich der Seite rollt dafür sanft nach, bei jedem Anschlag ein kurzes Stück, nie mit einem Sprung.
 *
 * Wann nachgerollt wird: nach jeder Taste, die schreibt oder die Schreibmarke bewegt, nach jeder Eingabe ohne Taste
 * (Diktat, Bildschirmtastatur, Autokorrektur) und wenn sich der sichtbare Teil ändert (die Bildschirmtastatur am iPad
 * geht auf oder zu, Leisten kommen oder gehen, das Fenster wird größer oder kleiner). Wer klickt, tippt oder selbst rollt, will an diese Stelle: Bis zur nächsten Eingabe bleibt die
 * Seite dann stehen. "Alles auswählen" rollt nicht ans Ende.
 *
 * Mitschrift nutzt dasselbe Rollen mit der Lage "oben": Die Zeile steht dann knapp unter der Oberkante, an
 * der Schreibkante unter der Vorlage, eine halbe Zeile Luft darüber, damit die vorige Zeile noch zu ahnen ist.
 *
 * Ob die Schreibmaschine wirkt und wo die Schreibmarke steht, sagt der Aufrufer (`zustand/schreibansicht.ts`,
 * `schreibmarkeOrt`); hier stehen nur das Rechnen und das Rollen.
 */
import { sitzung } from '../zustand/sitzung.svelte';

/** Senkrechte Lage in Bildschirmpunkten (wie `getBoundingClientRect`). */
export interface Spanne {
  oben: number;
  unten: number;
}

export interface RollLage {
  /** Zeile mit der Schreibmarke. */
  zeile: Spanne;
  /** Sichtbarer Teil des Rollbereichs. */
  sicht: Spanne;
  rollstand: number;
  /** Größter möglicher Rollstand. */
  hoechstens: number;
}

/** Wo die Zeile mit der Schreibmarke stehen bleibt: in der Mitte (Schreibmaschine) oder oben (Mitschrift). */
export type ZeilenLage = 'mitte' | 'oben';

/** Luft über der Zeile in der Lage "oben", in Zeilenhöhen. */
const LUFT_OBEN = 0.5;

/** Rollstand, bei dem die Zeile in ihrer Lage im sichtbaren Teil steht, in den Grenzen des Bereichs. */
export function zielRollstand(l: RollLage, lage: ZeilenLage = 'mitte'): number {
  let ziel: number;
  if (lage === 'oben') {
    ziel = l.rollstand + l.zeile.oben - l.sicht.oben - (l.zeile.unten - l.zeile.oben) * LUFT_OBEN;
  } else {
    const zeileMitte = (l.zeile.oben + l.zeile.unten) / 2;
    const sichtMitte = (l.sicht.oben + l.sicht.unten) / 2;
    ziel = l.rollstand + zeileMitte - sichtMitte;
  }
  return Math.round(Math.min(Math.max(ziel, 0), Math.max(l.hoechstens, 0)));
}

/** Sichtbarer Teil eines Bereichs: sein Rechteck, unten begrenzt durch den sichtbaren Teil des Fensters. */
export function sichtbarerTeil(rechteck: Spanne, fenster: { oben: number; hoehe: number } | null): Spanne {
  if (!fenster) return { oben: rechteck.oben, unten: rechteck.unten };
  const oben = Math.max(rechteck.oben, fenster.oben);
  const unten = Math.min(rechteck.unten, fenster.oben + fenster.hoehe);
  return unten > oben ? { oben, unten } : { oben: rechteck.oben, unten: rechteck.unten };
}

/** Dauer der Bewegung: eine Zeile kurz, weite Strecken etwas länger, nie träge. */
export function rollDauer(strecke: number): number {
  return Math.round(Math.min(320, 110 + Math.abs(strecke) * 0.25));
}

const ausklingen = (t: number) => 1 - (1 - t) ** 3;

/** Zeile der Schreibmarke im Editor oder im Quelltext, wenn dort geschrieben wird; sonst nichts. */
export function schreibmarkeOrt(): Spanne | null {
  const quelltext = sitzung.quelltext;
  if (quelltext?.hasFocus) {
    const ort = quelltext.coordsAtPos(quelltext.state.selection.main.head);
    return ort ? { oben: ort.top, unten: ort.bottom } : null;
  }
  const view = sitzung.editor?.tiptap.view;
  if (view?.hasFocus()) {
    try {
      const ort = view.coordsAtPos(view.state.selection.head);
      return { oben: ort.top, unten: ort.bottom };
    } catch {
      return null;
    }
  }
  return null;
}

/** Tasten, die allein nichts schreiben und die Schreibmarke nicht bewegen. */
const NUR_ZUSATZ = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn', 'Escape', 'Tab', 'ContextMenu']);

export interface SchreibmaschineQuellen {
  wirkt: () => boolean;
  /** Lage der Zeile; ohne Angabe die Mitte. */
  lage?: () => ZeilenLage;
  schreibmarke: () => Spanne | null;
}

export interface Schreibmaschine {
  /** Rollt die Zeile jetzt in die Mitte (etwa nach dem Einschalten), wenn gerade geschrieben wird. */
  zentrieren: () => void;
  loesen: () => void;
}

/** Bindet die Schreibmaschine an den Rollbereich einer Seite. */
export function schreibmaschineBinden(bereich: HTMLElement, q: SchreibmaschineQuellen): Schreibmaschine {
  /** Nach Klick, Tippen oder eigenem Rollen bleibt die Seite stehen, bis wieder geschrieben wird. */
  let ruhe = false;
  let rahmen = 0;
  let bewegung = 0;
  let start = 0;
  let von = 0;
  let ziel = 0;
  let dauer = 0;

  const anhalten = () => {
    cancelAnimationFrame(bewegung);
    bewegung = 0;
  };

  const schritt = (jetzt: number) => {
    const t = dauer > 0 ? Math.min(1, (jetzt - start) / dauer) : 1;
    bereich.scrollTop = von + (ziel - von) * ausklingen(t);
    bewegung = t < 1 ? requestAnimationFrame(schritt) : 0;
  };

  const rollenNach = (neu: number) => {
    const jetzt = bereich.scrollTop;
    if (Math.abs(neu - jetzt) < 1) {
      anhalten();
      return;
    }
    // Läuft schon eine Bewegung, setzt die neue am aktuellen Stand an: kein Ruck zurück, nur ein neues Ziel.
    von = jetzt;
    ziel = neu;
    dauer = rollDauer(neu - jetzt);
    start = performance.now();
    if (!bewegung) bewegung = requestAnimationFrame(schritt);
  };

  const zentrierenJetzt = () => {
    rahmen = 0;
    if (ruhe || !q.wirkt()) return;
    const zeile = q.schreibmarke();
    if (!zeile) return;
    const r = bereich.getBoundingClientRect();
    const vv = window.visualViewport;
    const sicht = sichtbarerTeil({ oben: r.top, unten: r.bottom }, vv ? { oben: vv.offsetTop, hoehe: vv.height } : null);
    const rollstand = bewegung ? ziel : bereich.scrollTop;
    // Läuft eine Bewegung, steht die Zeile schon dort, wo der aktuelle Stand sie hinbringt; gerechnet wird vom Ziel aus.
    const versatz = bewegung ? ziel - bereich.scrollTop : 0;
    const zeileAmZiel = { oben: zeile.oben - versatz, unten: zeile.unten - versatz };
    rollenNach(zielRollstand({ zeile: zeileAmZiel, sicht, rollstand, hoechstens: bereich.scrollHeight - bereich.clientHeight }, q.lage?.() ?? 'mitte'));
  };

  const planen = () => {
    if (!rahmen) rahmen = requestAnimationFrame(zentrierenJetzt);
  };

  const taste = (e: KeyboardEvent) => {
    if (e.isComposing || NUR_ZUSATZ.has(e.key)) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      ruhe = true;
      return;
    }
    ruhe = false;
    planen();
  };
  const eingabe = () => {
    ruhe = false;
    planen();
  };
  const zeiger = () => {
    ruhe = true;
    anhalten();
  };
  const sichtGeaendert = () => planen();

  bereich.addEventListener('keydown', taste);
  bereich.addEventListener('input', eingabe);
  bereich.addEventListener('compositionend', eingabe);
  bereich.addEventListener('pointerdown', zeiger);
  bereich.addEventListener('wheel', zeiger, { passive: true });
  bereich.addEventListener('touchmove', zeiger, { passive: true });
  window.visualViewport?.addEventListener('resize', sichtGeaendert);
  // Der Bereich selbst wird kleiner oder größer (Tastatur, Leisten): erst danach steht die neue Mitte fest.
  const groesse = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sichtGeaendert);
  groesse?.observe(bereich);

  return {
    zentrieren: () => {
      ruhe = false;
      planen();
    },
    loesen: () => {
      cancelAnimationFrame(rahmen);
      anhalten();
      bereich.removeEventListener('keydown', taste);
      bereich.removeEventListener('input', eingabe);
      bereich.removeEventListener('compositionend', eingabe);
      bereich.removeEventListener('pointerdown', zeiger);
      bereich.removeEventListener('wheel', zeiger);
      bereich.removeEventListener('touchmove', zeiger);
      window.visualViewport?.removeEventListener('resize', sichtGeaendert);
      groesse?.disconnect();
    },
  };
}
