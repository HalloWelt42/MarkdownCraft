/**
 * Maßstab für den Vergleichstest: `src/handschrift/verlauf.ts`, wie es auf klar-91 2e9c690 stand, also main
 * 6a79c84 (Ändern behält die Kennung und gibt einen Stand, Rückgängig nimmt nur zurück, was noch so
 * dasteht), vor der Speichermarke und dem Bestand je Kennung. Unverändert bis auf die Pfade der
 * Importe und die Maße des Blatts (seit aus `seiten.ts`); die App benutzt diese Fassung nicht.
 * `tests/handschrift-verlauf-vergleich.test.ts` prüft daran, dass `Verlauf.anpassen` mit dem Bestand dasselbe ergibt wie das alte Zurückrechnen am ganzen Blatt.
 */
/**
 * Befehle mit Umkehrung und der Rückgängig-Stapel eines Blatts (Recherche 10, Abschnitt 3.7). Nur Befehle ändern
 * das Blatt; die Ansicht zeichnet danach neu. Reine Logik ohne DOM.
 *
 * Jeder Befehl wirkt über die Kennungen der Striche und Formen, nie über ihre Stelle in der Liste. Kommt ein
 * anderer Stand von außen (Sync, Zusammenführung, "Nicht speichern"), bleibt der Verlauf darum gültig: Zurücknehmen
 * entfernt nur eigene Striche und Formen, holt nur selbst radierte zurück und lässt alles, was ein anderes Gerät
 * geschrieben, radiert oder geändert hat, stehen. Ein radierter Strich kommt hinter seinen alten Vorgänger zurück, auch
 * wenn davor inzwischen Striche dazukamen. Das Blatt schrumpft beim Zurücknehmen nie unter fremde Striche. Schritte,
 * deren Wirkung im neuen Stand fehlt (der Strich ist dort schon weg), entfallen (`Verlauf.anpassen`).
 */
import { formRahmen } from '../src/handschrift/formen/geometrie';
import type { Form } from '../src/handschrift/formen/modell';
import { rahmenVon, type Blatt, type Papier, type Rahmen, type Strich } from '../src/handschrift/modell';
import { gleicheGestalt, mitNeuemStand, type MitStand } from '../src/handschrift/stand';
import { noetigeBreite as seitenBreite, noetigeHoehe as seitenHoehe } from '../src/handschrift/seiten';
import { VORGABEN } from '../src/handschrift/vorgaben';

export interface Befehl {
  tun(b: Blatt): void;
  zurueck(b: Blatt): void;
  /**
   * Steht die Wirkung des Befehls im Blatt (nach `tun`)? Nach einem Stand von außen entfällt ein Schritt ohne Wirkung,
   * sonst nähme Rückgängig dort nichts zurück. `zurueck` ändert dabei nie den Befehl selbst, nur das Blatt.
   */
  wirkt(b: Blatt): boolean;
}

/** Rahmen von Strichen und Formen (was das Blatt wachsen lässt). */
function inhaltRahmen(striche: readonly Strich[], formen: readonly Form[]): Rahmen[] {
  return [...striche.map(rahmenVon), ...formen.map(formRahmen)];
}

/**
 * Maße wie in der App (Seiten, `src/handschrift/seiten.ts`): Der Vergleich gilt dem Verlauf, nicht der
 * Regel, wie das Blatt Platz bekommt; beide Fassungen nehmen darum dieselbe.
 */
export function noetigeHoehe(b: Blatt, striche: readonly Strich[], formen: readonly Form[] = []): number {
  return seitenHoehe(b, striche, formen);
}

export function noetigeBreite(b: Blatt, striche: readonly Strich[], formen: readonly Form[] = []): number {
  return seitenBreite(b, striche, formen);
}

type Masse = { breite: number; hoehe: number };

const masseVon = (b: Blatt): Masse => ({ breite: b.breite, hoehe: b.hoehe });

/** Das Blatt wächst für neue Striche und Formen. */
function wachsen(b: Blatt, striche: readonly Strich[], formen: readonly Form[]): void {
  b.hoehe = noetigeHoehe(b, striche, formen);
  b.breite = noetigeBreite(b, striche, formen);
}

/**
 * Zurück auf die Maße vor einem Befehl, aber nie kleiner, als der Inhalt jetzt braucht: Was ein anderes Gerät inzwischen
 * darunter oder daneben schrieb, bleibt auf dem Blatt. Ohne fremden Inhalt sind das genau die alten Maße.
 */
function masseZurueck(b: Blatt, alt: Masse): void {
  b.breite = alt.breite;
  b.hoehe = alt.hoehe;
  let rechts = 0;
  let unten = 0;
  for (const r of inhaltRahmen(b.striche, b.formen)) {
    rechts = Math.max(rechts, r.x1);
    unten = Math.max(unten, r.y1);
  }
  if (unten > b.hoehe) b.hoehe = noetigeHoehe(b, b.striche, b.formen);
  if (rechts > b.breite) b.breite = noetigeBreite(b, b.striche, b.formen);
}

// ---------- Striche und Formen über ihre Kennungen ----------

type MitKennung = { id: string };

/** Liste des Blatts, an der ein Befehl wirkt: die Striche oder die Formen. */
interface Liste<T extends MitKennung> {
  lesen(b: Blatt): readonly T[];
  setzen(b: Blatt, neu: T[]): void;
  /** Das Blatt wächst für diese neuen Dinge. */
  wachsen(b: Blatt, neu: readonly T[]): void;
}

const STRICHE: Liste<Strich> = {
  lesen: (b) => b.striche,
  setzen: (b, neu) => (b.striche = neu),
  wachsen: (b, neu) => wachsen(b, neu, []),
};

const FORMEN: Liste<Form> = {
  lesen: (b) => b.formen,
  setzen: (b, neu) => (b.formen = neu),
  wachsen: (b, neu) => wachsen(b, [], neu),
};

const kennungen = (dinge: readonly MitKennung[]): Set<string> => new Set(dinge.map((x) => x.id));

/**
 * Hinten anfügen (über allem anderen), was noch fehlt; das Blatt wächst. Zurück nimmt genau diese Dinge heraus, solange
 * sie in der Gestalt dastehen, in der der Schritt sie anfügte: Ein geändertes Ding behält seine Kennung, und
 * was ein anderes Gerät inzwischen geändert hat, bleibt stehen.
 */
function hinzu<T extends MitKennung & MitStand>(liste: Liste<T>, dinge: readonly T[]): Befehl {
  const nachKennung = new Map(dinge.map((x) => [x.id, x]));
  const angefuegt = (x: T): boolean => {
    const d = nachKennung.get(x.id);
    return !!d && gleicheGestalt(x, d);
  };
  let alt: Masse = { breite: 0, hoehe: 0 };
  return {
    tun: (b) => {
      alt = masseVon(b);
      const da = kennungen(liste.lesen(b));
      liste.setzen(b, [...liste.lesen(b), ...dinge.filter((x) => !da.has(x.id))]);
      liste.wachsen(b, dinge);
    },
    zurueck: (b) => {
      liste.setzen(b, liste.lesen(b).filter((x) => !angefuegt(x)));
      masseZurueck(b, alt);
    },
    wirkt: (b) => liste.lesen(b).some(angefuegt),
  };
}

/**
 * Entfernen; Zurück setzt jedes Ding hinter seinen Vorgänger von damals (nach einem Stand von außen kann er an anderer
 * Stelle stehen), ohne Vorgänger an den Anfang. Was es inzwischen schon wieder gibt, kommt nicht doppelt.
 */
function entfernen<T extends MitKennung>(liste: Liste<T>, ids: Iterable<string>): Befehl {
  const menge = new Set(ids);
  let gemerkt: { ding: T; vorgaenger: string | null }[] = [];
  return {
    tun: (b) => {
      gemerkt = [];
      let vorgaenger: string | null = null;
      for (const x of liste.lesen(b)) {
        if (menge.has(x.id)) gemerkt.push({ ding: x, vorgaenger });
        vorgaenger = x.id;
      }
      liste.setzen(b, liste.lesen(b).filter((x) => !menge.has(x.id)));
    },
    zurueck: (b) => {
      const neu = [...liste.lesen(b)];
      for (const { ding, vorgaenger } of gemerkt) {
        if (neu.some((x) => x.id === ding.id)) continue;
        const stelle = vorgaenger === null ? -1 : neu.findIndex((x) => x.id === vorgaenger);
        neu.splice(stelle + 1, 0, ding);
      }
      liste.setzen(b, neu);
    },
    wirkt: (b) => {
      const da = kennungen(liste.lesen(b));
      return gemerkt.some(({ ding }) => !da.has(ding.id));
    },
  };
}

/**
 * Ersetzen an der Stelle des alten (Lasso, Griffe, Menü). Ein geändertes Ding behält seine Kennung; jedes
 * Einsetzen, auch beim Zurücknehmen und Wiederholen, gibt ihm einen neuen Stand (`stand.ts`), so gilt beim
 * Zusammenführen die jüngste Änderung. Gewechselt wird nur, was noch in der Gestalt dasteht, die der Schritt erwartet:
 * Was ein anderes Gerät inzwischen geändert oder entfernt hat, bleibt, wie es ist.
 */
function ersetzen<T extends MitKennung & MitStand>(liste: Liste<T>, paare: ReadonlyArray<readonly [alt: T, neu: T]>): Befehl {
  const hin = new Map(paare.map(([a, n]) => [a.id, { von: a, zu: n }]));
  const her = new Map(paare.map(([a, n]) => [n.id, { von: n, zu: a }]));
  const tauschen = (b: Blatt, wechsel: Map<string, { von: T; zu: T }>): void => {
    liste.setzen(b, liste.lesen(b).map((x) => {
      const w = wechsel.get(x.id);
      return w && gleicheGestalt(x, w.von) ? mitNeuemStand(w.zu, x) : x;
    }));
  };
  let alt: Masse = { breite: 0, hoehe: 0 };
  return {
    tun: (b) => {
      alt = masseVon(b);
      tauschen(b, hin);
      liste.wachsen(b, paare.map(([, n]) => n));
    },
    zurueck: (b) => {
      tauschen(b, her);
      masseZurueck(b, alt);
    },
    wirkt: (b) => liste.lesen(b).some((x) => {
      const w = her.get(x.id);
      return !!w && gleicheGestalt(x, w.von);
    }),
  };
}

export function befehlHinzu(striche: readonly Strich[]): Befehl {
  return hinzu(STRICHE, striche);
}

export function befehlEntfernen(ids: Iterable<string>): Befehl {
  return entfernen(STRICHE, ids);
}

/** Striche durch geänderte ersetzen (Lasso: verschieben, Farbe, Stärke), je an der Stelle des alten. */
export function befehlErsetzen(paare: ReadonlyArray<readonly [alt: Strich, neu: Strich]>): Befehl {
  return ersetzen(STRICHE, paare);
}

// ---------- Formen ----------

/** Neue Formen hinten anfügen (über allen anderen Formen); das Blatt wächst wie bei Strichen. */
export function befehlFormenHinzu(formen: readonly Form[]): Befehl {
  return hinzu(FORMEN, formen);
}

export function befehlFormenEntfernen(ids: Iterable<string>): Befehl {
  return entfernen(FORMEN, ids);
}

/** Formen durch geänderte ersetzen (Griffe, Menü der Form, Lasso), je an der Stelle der alten. */
export function befehlFormenErsetzen(paare: ReadonlyArray<readonly [alt: Form, neu: Form]>): Befehl {
  return ersetzen(FORMEN, paare);
}

/** Mehrere Befehle als einer (ein Rückgängig für eine Geste, etwa Striche und Formen eines Radierzugs). */
export function befehlBuendel(befehle: readonly Befehl[]): Befehl {
  return {
    tun: (b) => {
      for (const x of befehle) x.tun(b);
    },
    zurueck: (b) => {
      for (const x of [...befehle].reverse()) x.zurueck(b);
    },
    wirkt: (b) => befehle.some((x) => x.wirkt(b)),
  };
}

const gleichesPapier = (a: Papier, b: Papier): boolean => a.art === b.art && a.zeilenhoehe === b.zeilenhoehe;

/** Papier wählen; Zurück gilt nur, solange das Blatt noch dieses Papier trägt (ein anderes Gerät kann es geändert haben). */
export function befehlPapier(papier: Papier): Befehl {
  let alt: Papier | null = null;
  return {
    tun: (b) => {
      alt = b.papier;
      b.papier = { ...papier };
    },
    zurueck: (b) => {
      if (alt && gleichesPapier(b.papier, papier)) b.papier = alt;
    },
    wirkt: (b) => gleichesPapier(b.papier, papier),
  };
}

export class Verlauf {
  private zurueckStapel: Befehl[] = [];
  private vorStapel: Befehl[] = [];

  constructor(private readonly hoechstens: number = VORGABEN.verlauf.hoechstens) {}

  get kannRueckgaengig(): boolean {
    return this.zurueckStapel.length > 0;
  }

  get kannWiederholen(): boolean {
    return this.vorStapel.length > 0;
  }

  ausfuehren(b: Blatt, befehl: Befehl): void {
    befehl.tun(b);
    this.zurueckStapel.push(befehl);
    if (this.zurueckStapel.length > this.hoechstens) this.zurueckStapel.shift();
    this.vorStapel = [];
  }

  rueckgaengig(b: Blatt): boolean {
    const befehl = this.zurueckStapel.pop();
    if (!befehl) return false;
    befehl.zurueck(b);
    this.vorStapel.push(befehl);
    return true;
  }

  wiederholen(b: Blatt): boolean {
    const befehl = this.vorStapel.pop();
    if (!befehl) return false;
    befehl.tun(b);
    this.zurueckStapel.push(befehl);
    return true;
  }

  /**
   * Ein anderer Stand kam von außen: Der Verlauf bleibt. Von oben nach unten zählt jeder Schritt, dessen
   * Wirkung im Stand steht, wie er vor den späteren Schritten war (an einer Probe zurückgerechnet); ein Schritt ohne
   * Wirkung entfällt (etwa ungespeicherte Striche nach "Nicht speichern", oder ein eigener Strich, den ein anderes Gerät
   * radiert hat). Wiederholen bleibt für Schritte, deren Wirkung nicht schon im Stand steht.
   */
  anpassen(b: Blatt): void {
    const probe: Blatt = { ...b };
    const bleibt: Befehl[] = [];
    for (let i = this.zurueckStapel.length - 1; i >= 0; i--) {
      const befehl = this.zurueckStapel[i];
      if (!befehl.wirkt(probe)) continue;
      befehl.zurueck(probe);
      bleibt.push(befehl);
    }
    this.zurueckStapel = bleibt.reverse();
    this.vorStapel = this.vorStapel.filter((befehl) => !befehl.wirkt(b));
  }

  leeren(): void {
    this.zurueckStapel = [];
    this.vorStapel = [];
  }
}
