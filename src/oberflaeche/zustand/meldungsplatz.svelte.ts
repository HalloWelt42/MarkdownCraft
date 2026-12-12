/**
 * Meldungen und überlagernde Schichten teilen sich das Fenster: Jede offene Schicht meldet sich hier an
 * (Dialog, Schnellsuche, Menüs, überlagernde Seitenleiste, Gliederung und Kommentare über die Aktion
 * `meldungenAusweichen`, die Menüs des Editors und die Formel-Werkstatt über ihre Schwebe-Ebene), die Meldungen tragen
 * ein, wie viel Platz ihr Stapel unten braucht, und jede Schicht lässt ihn frei. Leisten am unteren Rand werden nicht
 * kürzer, die Meldungen stehen über ihnen (`leistenUntenVerfolgen`). Neben festen Leisten neben dem Inhalt
 * (Seitenleiste, Gliederung, Kommentare als Spalte) stehen sie über dem Inhaltsbereich (`spaltenVerfolgen`). Die Regeln
 * stehen in `logik/meldungsplatz.ts`.
 */
import { beiEbene, ebenenGrenzeUnten, offeneEbenen } from '../../editor/menues/ebene';
import { untenFreiSetzen } from '../../editor/menues/lage';
import { beiLeisteUnten, offeneLeistenUnten } from '../../editor/menues/randleisten';
import { MELDUNGSPLATZ, inhaltsBereich, meldungsAbstand, meldungsSpalte, type MeldungsSpalte } from '../logik/meldungsplatz';
import { anzeige } from './anzeige.svelte';

export const meldungsplatz = $state<{
  schichten: number;
  frei: number;
  grenze: number;
  /** Lage über dem Inhaltsbereich neben festen Leisten; `null` heißt über dem ganzen Fenster. */
  spalte: MeldungsSpalte | null;
  /** Feste Leisten stehen neben dem Inhalt, der für die Meldungen zu schmal ist: Sie weichen wie eine Schicht. */
  spaltenWeichen: boolean;
}>({ schichten: 0, frei: 0, grenze: Infinity, spalte: null, spaltenWeichen: false });

/** Meldet eine offene Schicht an; liefert das Abmelden (mehrfacher Aufruf schadet nicht). */
export function schichtAnmelden(): () => void {
  meldungsplatz.schichten++;
  let abgemeldet = false;
  return () => {
    if (abgemeldet) return;
    abgemeldet = true;
    meldungsplatz.schichten--;
  };
}

/** Für `Meldungen.svelte`: trägt den Platz ein, auch für die Lage der schwebenden Menüs des Editors. */
export function meldungsplatzSetzen(frei: number): void {
  meldungsplatz.frei = frei;
  untenFreiSetzen(frei);
}

const SOCKEL = '--kt-meldungen-sockel';

/**
 * Für `Meldungen.svelte`: Platz, den eine hohe Leiste am unteren Rand unter dem Seitenkopf frei lässt
 * (`logik/meldungsplatz.ts`, `meldungsSockel`), als `--kt-meldungen-sockel` an der Wurzel, samt Rand unter dem Stapel
 * (`--kt-abstand-4`, wie `bottom` in `Meldungen.svelte`); ohne Meldung weg.
 */
export function meldungsSockelSetzen(px: number): void {
  const wurzel = document.documentElement.style;
  if (px > 0) wurzel.setProperty(SOCKEL, `calc(${px}px + var(--kt-abstand-4))`);
  else wurzel.removeProperty(SOCKEL);
}

/** Einmal beim Start der Hülle: offene Menüs des Editors zählen als Schichten, mit ihrer Grenze; liefert das Abbauen. */
export function editorEbenenVerfolgen(): () => void {
  const angemeldet = new Map<HTMLElement, () => void>();
  const abgleichen = () => {
    const offen = new Set(offeneEbenen());
    for (const [element, abmelden] of angemeldet) {
      if (offen.has(element)) continue;
      abmelden();
      angemeldet.delete(element);
    }
    for (const element of offen) if (!angemeldet.has(element)) angemeldet.set(element, schichtAnmelden());
    meldungsplatz.grenze = ebenenGrenzeUnten();
  };
  const ab = beiEbene(abgleichen);
  abgleichen();
  return () => {
    ab();
    for (const abmelden of angemeldet.values()) abmelden();
    angemeldet.clear();
    meldungsplatz.grenze = Infinity;
  };
}

const ABSTAND = '--kt-meldungen-abstand';

/**
 * Einmal beim Start der Hülle: Die Meldungen stehen über der höchsten offenen Leiste am unteren Rand
 * (`--kt-meldungen-abstand` an der Wurzel), auch wenn eine Leiste wächst, die Tastatur aufgeht oder das Fenster sich
 * ändert; liefert das Abbauen.
 */
export function leistenUntenVerfolgen(): () => void {
  const wurzel = document.documentElement.style;
  const beobachtet = new Set<HTMLElement>();
  const groesse = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => anwenden());

  function anwenden(): void {
    const leisten = offeneLeistenUnten();
    for (const el of leisten) if (!beobachtet.has(el)) (beobachtet.add(el), groesse?.observe(el));
    for (const el of [...beobachtet]) if (!leisten.includes(el)) (beobachtet.delete(el), groesse?.unobserve(el));
    const oben = leisten.filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect().top);
    const abstand = meldungsAbstand({ fenster: innerHeight, tastatur: anzeige.tastatur, oben, luecke: MELDUNGSPLATZ.leistenLuecke });
    if (abstand > 0) wurzel.setProperty(ABSTAND, `${abstand}px`);
    else wurzel.removeProperty(ABSTAND);
  }

  const ab = beiLeisteUnten(anwenden);
  window.addEventListener('resize', anwenden);
  const tastaturEnde = $effect.root(() => {
    $effect(() => {
      void anzeige.tastatur;
      anwenden();
    });
  });
  return () => {
    ab();
    tastaturEnde();
    groesse?.disconnect();
    window.removeEventListener('resize', anwenden);
    wurzel.removeProperty(ABSTAND);
  };
}

/** Feste Leisten neben dem Inhalt, angemeldet über die Aktion `spalteNeben`. */
const spalten = new Set<HTMLElement>();
const spaltenHoerer = new Set<() => void>();

/** Meldet eine feste Leiste neben dem Inhalt an; liefert das Abmelden (mehrfacher Aufruf schadet nicht). */
export function spalteNebenAnmelden(spalte: HTMLElement): () => void {
  spalten.add(spalte);
  for (const f of spaltenHoerer) f();
  let abgemeldet = false;
  return () => {
    if (abgemeldet) return;
    abgemeldet = true;
    spalten.delete(spalte);
    for (const f of spaltenHoerer) f();
  };
}

const gleicheSpalte = (a: MeldungsSpalte | null, b: MeldungsSpalte | null) =>
  a === b || (!!a && !!b && Math.abs(a.mitte - b.mitte) < 0.5 && Math.abs(a.breite - b.breite) < 0.5);

/**
 * Einmal beim Start der Hülle: Stehen feste Leisten neben dem Inhalt, stehen die Meldungen über dem Inhaltsbereich
 * zentriert (`meldungsplatz.spalte`), auch wenn eine Leiste breiter wird, die Schrift oder das Fenster sich ändert;
 * reicht seine Breite nicht, weichen die Leisten (`meldungsplatz.spaltenWeichen`). Liefert das Abbauen.
 */
export function spaltenVerfolgen(): () => void {
  const beobachtet = new Set<HTMLElement>();
  const groesse = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => anwenden());

  function anwenden(): void {
    for (const el of spalten) if (!beobachtet.has(el)) (beobachtet.add(el), groesse?.observe(el));
    for (const el of [...beobachtet]) if (!spalten.has(el)) (beobachtet.delete(el), groesse?.unobserve(el));
    const sichtbar = [...spalten].filter((el) => el.isConnected && el.getClientRects().length > 0);
    let spalte: MeldungsSpalte | null = null;
    let weichen = false;
    if (sichtbar.length > 0) {
      const fenster = document.documentElement.clientWidth || innerWidth;
      const bereich = inhaltsBereich({ fenster, spalten: sichtbar.map((el) => {
        const r = el.getBoundingClientRect();
        return { links: r.left, rechts: r.right };
      }) });
      spalte = meldungsSpalte(bereich, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      weichen = spalte === null;
    }
    if (!gleicheSpalte(meldungsplatz.spalte, spalte)) meldungsplatz.spalte = spalte;
    if (meldungsplatz.spaltenWeichen !== weichen) meldungsplatz.spaltenWeichen = weichen;
  }

  spaltenHoerer.add(anwenden);
  window.addEventListener('resize', anwenden);
  anwenden();
  return () => {
    spaltenHoerer.delete(anwenden);
    groesse?.disconnect();
    window.removeEventListener('resize', anwenden);
    meldungsplatz.spalte = null;
    meldungsplatz.spaltenWeichen = false;
  };
}
