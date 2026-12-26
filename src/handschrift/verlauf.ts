/**
 * Befehle mit Umkehrung und der Rückgängig-Stapel eines Blatts (Recherche 10, Abschnitt 3.7). Nur Befehle ändern
 * das Blatt; die Ansicht zeichnet danach neu. Reine Logik ohne DOM.
 *
 * Jeder Befehl wirkt über die Kennungen der Striche und Formen, nie über ihre Stelle in der Liste. Kommt ein
 * anderer Stand von außen (Sync, Zusammenführung), bleibt der Verlauf darum gültig: Zurücknehmen entfernt nur eigene
 * Striche und Formen, holt nur selbst radierte zurück und lässt alles, was ein anderes Gerät geschrieben, radiert oder
 * geändert hat, stehen. Ein radierter Strich kommt hinter seinen alten Vorgänger zurück, auch wenn davor inzwischen
 * Striche dazukamen. Das Blatt schrumpft beim Zurücknehmen nie unter fremde Striche. Schritte, deren Wirkung im neuen
 * Stand fehlt (der Strich ist dort schon weg), entfallen (`Verlauf.anpassen`).
 *
 * "Nicht speichern" bringt keinen fremden Stand, sondern den eigenen gespeicherten: Der Verlauf merkt sich die
 * Stelle, an der das Blatt so in der Datei steht (Speichermarke), und kehrt beim Verwerfen genau dorthin zurück
 * (`Verlauf.zurSpeichermarke`). Aus dem Stand allein ließe sich das nicht ablesen: Steht die Wirkung eines
 * zurückgenommenen Schritts wieder im Blatt, kann sie vom Verwerfen kommen oder von einem anderen Gerät.
 */
import type { Kachel } from './buchseite';
import type { Form } from './formen/modell';
import type { Blatt, Papier, Strich } from './modell';
import { gleichesPapier } from './papier/papier';
import { hoeheMitSeiten, noetigeBreite, noetigeHoehe, seitenHoehe, seitenZahl } from './seiten';
import { gleicheDaten, gleicheGestalt, mitNeuemStand, type MitStand } from './stand';
import { VORGABEN } from './vorgaben';

/**
 * Was ein Befehl am Blatt bewirkt, ohne Reihenfolge: die Striche und Formen je Kennung, das Papier und die Höhe (sie
 * trägt die Seitenzahl,; die Breite zählt dafür nicht). Daran
 * prüft `Verlauf.anpassen` die Schritte: Nachschlagen unter der Kennung statt Suchen in den Listen des Blatts,
 * und keine Maße, die dafür nichts zählen. Unter jeder Kennung steht das Ding selbst, nicht nur, dass es da ist: Ein
 * Schritt erkennt seine Änderung an der Gestalt wieder, nicht allein an der Kennung (`gleicheGestalt`).
 */
export interface Bestand {
  striche: Map<string, Strich>;
  formen: Map<string, Form>;
  papier: Papier;
  hoehe: number;
  /** Kacheln einer Buchseite, sonst fehlen sie. */
  kacheln?: readonly Kachel[];
}

function bestandVon(b: Blatt): Bestand {
  return { striche: jeKennung(b.striche), formen: jeKennung(b.formen), papier: b.papier, hoehe: b.hoehe, kacheln: b.buch?.kacheln };
}

export interface Befehl {
  tun(b: Blatt): void;
  zurueck(b: Blatt): void;
  /**
   * Steht die Wirkung des Befehls im Bestand (nach `tun`)? Nach einem Stand von außen entfällt ein Schritt ohne Wirkung,
   * sonst nähme Rückgängig dort nichts zurück.
   */
  wirkt(s: Bestand): boolean;
  /**
   * `zurueck` am Bestand: dieselbe Wirkung auf Striche, Formen und Papier, ohne Reihenfolge und Maße (die Probe in
   * `Verlauf.anpassen`). Ändert nie den Befehl selbst, nur den Bestand.
   */
  zurueckIm(s: Bestand): void;
}

type Masse = { breite: number; hoehe: number };

const masseVon = (b: Blatt): Masse => ({ breite: b.breite, hoehe: b.hoehe });

/**
 * Das Blatt bekommt Platz für neue Striche und Formen (`seiten.ts`): Beim Schreiben ändert sich die Seitenzahl nicht,
 * nur was auf einer späteren Seite beginnt, lässt sie steigen.
 */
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
  b.hoehe = noetigeHoehe(b, b.striche, b.formen);
  b.breite = noetigeBreite(b, b.striche, b.formen);
}

// ---------- Striche und Formen über ihre Kennungen ----------

type MitKennung = { id: string };

/** Liste des Blatts, an der ein Befehl wirkt: die Striche oder die Formen. */
interface Liste<T extends MitKennung> {
  lesen(b: Blatt): readonly T[];
  setzen(b: Blatt, neu: T[]): void;
  /** Das Blatt wächst für diese neuen Dinge. */
  wachsen(b: Blatt, neu: readonly T[]): void;
  /** Die Dinge dieser Liste im Bestand, je Kennung. */
  imBestand(s: Bestand): Map<string, T>;
}

const STRICHE: Liste<Strich> = {
  lesen: (b) => b.striche,
  setzen: (b, neu) => (b.striche = neu),
  wachsen: (b, neu) => wachsen(b, neu, []),
  imBestand: (s) => s.striche,
};

const FORMEN: Liste<Form> = {
  lesen: (b) => b.formen,
  setzen: (b, neu) => (b.formen = neu),
  wachsen: (b, neu) => wachsen(b, [], neu),
  imBestand: (s) => s.formen,
};

function kennungen(dinge: readonly MitKennung[]): Set<string> {
  const menge = new Set<string>();
  for (const x of dinge) menge.add(x.id);
  return menge;
}

function jeKennung<T extends MitKennung>(dinge: readonly T[]): Map<string, T> {
  const je = new Map<string, T>();
  for (const x of dinge) je.set(x.id, x);
  return je;
}

/**
 * Steht unter der Kennung im Bestand ein Ding in der Gestalt, die ein Schritt erwartet? Die Kennung allein genügt
 * nicht: Ein geändertes Ding behält seine Kennung, ein anderes Gerät kann es inzwischen anders geändert haben.
 * Dasselbe Objekt oder dieselbe Gestalt ohne den Stand (`gleicheGestalt` in `stand.ts`): Ein Stand von außen ist neu
 * gelesen, das Objekt ein anderes, die Gestalt dieselbe.
 */
function stehtDa<T extends MitStand>(da: ReadonlyMap<string, T>, id: string, erwartet: T): boolean {
  const x = da.get(id);
  return x !== undefined && gleicheGestalt(x, erwartet);
}

/**
 * Hinten anfügen (über allem anderen), was noch fehlt; das Blatt wächst. Zurück nimmt genau diese Dinge heraus, solange
 * sie in der Gestalt dastehen, in der der Schritt sie anfügte: Ein geändertes Ding behält seine Kennung, und
 * was ein anderes Gerät inzwischen geändert hat, bleibt stehen.
 */
function hinzu<T extends MitKennung & MitStand>(liste: Liste<T>, dinge: readonly T[]): Befehl {
  const nachKennung = jeKennung(dinge);
  const angefuegt = (x: T): boolean => stehtDa(nachKennung, x.id, x);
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
    wirkt: (s) => {
      const da = liste.imBestand(s);
      for (const [id, d] of nachKennung) if (stehtDa(da, id, d)) return true;
      return false;
    },
    zurueckIm: (s) => {
      const da = liste.imBestand(s);
      for (const [id, d] of nachKennung) if (stehtDa(da, id, d)) da.delete(id);
    },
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
    wirkt: (s) => {
      const da = liste.imBestand(s);
      return gemerkt.some(({ ding }) => !da.has(ding.id));
    },
    zurueckIm: (s) => {
      const da = liste.imBestand(s);
      for (const { ding } of gemerkt) if (!da.has(ding.id)) da.set(ding.id, ding);
    },
  };
}

/**
 * Ersetzen an der Stelle des alten (Lasso, Griffe, Menü). Ein geändertes Ding behält seine Kennung; jedes
 * Einsetzen, auch beim Zurücknehmen und Wiederholen, gibt ihm einen neuen Stand (`stand.ts`), so gilt beim
 * Zusammenführen die jüngste Änderung. Gewechselt wird nur, was noch in der Gestalt dasteht, die der Schritt erwartet:
 * Was ein anderes Gerät inzwischen geändert oder entfernt hat, bleibt, wie es ist. Der Schritt wirkt, solange ein
 * geändertes Ding noch in der Gestalt dasteht, die er hinterließ.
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
    wirkt: (s) => {
      const da = liste.imBestand(s);
      for (const [id, { von }] of her) if (stehtDa(da, id, von)) return true;
      return false;
    },
    zurueckIm: (s) => {
      // Wie `tauschen` beim Zurücknehmen; der Stand zählt für die Gestalt nicht, darum genügt das alte Ding ohne neuen.
      const da = liste.imBestand(s);
      for (const [id, { von, zu }] of her) {
        if (!stehtDa(da, id, von)) continue;
        da.delete(id);
        da.set(zu.id, zu);
      }
    },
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
    wirkt: (s) => befehle.some((x) => x.wirkt(s)),
    zurueckIm: (s) => {
      for (const x of [...befehle].reverse()) x.zurueckIm(s);
    },
  };
}


/** Papier wählen; Zurück gilt nur, solange das Blatt noch dieses Papier trägt (ein anderes Gerät kann es geändert haben). */
export function befehlPapier(papier: Papier): Befehl {
  let alt: Papier | null = null;
  return {
    tun: (b) => {
      alt = b.papier;
      b.papier = { ...papier, werte: { ...papier.werte } };
    },
    zurueck: (b) => {
      if (alt && gleichesPapier(b.papier, papier)) b.papier = alt;
    },
    wirkt: (s) => gleichesPapier(s.papier, papier),
    zurueckIm: (s) => {
      if (alt && gleichesPapier(s.papier, papier)) s.papier = alt;
    },
  };
}

/** Kacheln und Zettel einer Buchseite ändern; zurück nur, solange sie noch so dastehen. */
export function befehlKacheln(kacheln: readonly Kachel[]): Befehl {
  let alt: readonly Kachel[] | undefined;
  const setzen = (b: Blatt, neu: readonly Kachel[]): void => {
    if (!b.buch) return;
    b.buch = { ...b.buch, kacheln: neu };
    b.hoehe = noetigeHoehe(b, b.striche, b.formen);
  };
  return {
    tun: (b) => {
      alt = b.buch?.kacheln;
      setzen(b, kacheln);
    },
    zurueck: (b) => {
      if (alt && gleicheDaten(b.buch?.kacheln, kacheln)) setzen(b, alt);
    },
    wirkt: (s) => gleicheDaten(s.kacheln, kacheln),
    zurueckIm: (s) => {
      if (alt && gleicheDaten(s.kacheln, kacheln)) s.kacheln = alt;
    },
  };
}

/**
 * "+" auf der letzten Seite: Das Blatt bekommt genau eine Seite dazu, seine Höhe wird die volle Seitenzahl
 * (ein älteres Blatt mit angebrochener letzter Seite rundet dabei auf). Zurück gilt nur, solange das Blatt noch diese
 * Höhe hat, und nie unter Inhalt, der die Seite inzwischen braucht (von einem anderen Gerät).
 */
export function befehlSeiteAnfuegen(): Befehl {
  return befehlHoehe((b) => hoeheMitSeiten(b, seitenZahl(b) + 1));
}

/**
 * Seiten bis hinunter zu `unten` (Blattpixel), etwa für Striche aus einem InkML-Import, die auf der letzten Seite
 * beginnen und darüber hinaus reichen: Sie sollen ganz zu sehen sein. Reicht die Höhe schon, ändert sich nichts.
 */
export function befehlSeitenBis(unten: number): Befehl {
  return befehlHoehe((b) => Math.max(b.hoehe, hoeheMitSeiten(b, Math.ceil(unten / seitenHoehe(b) - 1e-4))));
}

/** Höhe des Blatts ändern (Seiten anfügen); zurück wie bei "+" nur, solange sie noch gilt und nichts die Seite braucht. */
function befehlHoehe(neueHoehe: (b: Blatt) => number): Befehl {
  let alt = 0;
  let neu = 0;
  return {
    tun: (b) => {
      alt = b.hoehe;
      neu = neueHoehe(b);
      b.hoehe = neu;
    },
    zurueck: (b) => {
      if (b.hoehe === neu) masseZurueck(b, { breite: b.breite, hoehe: alt });
    },
    wirkt: (s) => s.hoehe === neu,
    zurueckIm: (s) => {
      if (s.hoehe === neu) s.hoehe = alt;
    },
  };
}

/** Eine Stelle im Verlauf: was sich dort zurücknehmen und was sich wiederholen lässt. */
export interface Stelle {
  readonly zurueck: readonly Befehl[];
  readonly vor: readonly Befehl[];
}

const ANFANG: Stelle = { zurueck: [], vor: [] };

export class Verlauf {
  private zurueckStapel: Befehl[] = [];
  private vorStapel: Befehl[] = [];
  /** Stelle, an der das Blatt so in der Datei steht; zu Beginn der leere Verlauf über dem geladenen Blatt. */
  private speichermarke: Stelle = ANFANG;

  constructor(private readonly hoechstens: number = VORGABEN.verlauf.hoechstens) {}

  get kannRueckgaengig(): boolean {
    return this.zurueckStapel.length > 0;
  }

  get kannWiederholen(): boolean {
    return this.vorStapel.length > 0;
  }

  /** Tiefe der Stapel, für die Reihenfolge mit Schritten neben dem Blatt (`nebenverlauf.ts`). */
  get tiefe(): number {
    return this.zurueckStapel.length;
  }

  get vorTiefe(): number {
    return this.vorStapel.length;
  }

  /** Wird nach jedem neuen Schritt gerufen (nicht beim Zurücknehmen oder Wiederholen). */
  nachNeuemSchritt: (() => void) | null = null;

  ausfuehren(b: Blatt, befehl: Befehl): void {
    befehl.tun(b);
    this.zurueckStapel.push(befehl);
    if (this.zurueckStapel.length > this.hoechstens) this.zurueckStapel.shift();
    this.vorStapel = [];
    this.nachNeuemSchritt?.();
  }

  rueckgaengig(b: Blatt): boolean {
    const befehl = this.zurueckStapel.pop();
    if (!befehl) return false;
    befehl.zurueck(b);
    this.vorStapel.push(befehl);
    return true;
  }

  /** Der oberste Schritt, um ihn später wiederzuerkennen (`verwerfen`). */
  get oberster(): Befehl | undefined {
    return this.zurueckStapel.at(-1);
  }

  /** Nimmt den obersten Schritt zurück, ohne dass Wiederholen ihn anbietet: Er war nie gemeint (Doppeltippen). */
  verwerfen(b: Blatt): void {
    this.zurueckStapel.pop()?.zurueck(b);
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
   * Wirkung entfällt (etwa ein eigener Strich, den ein anderes Gerät radiert hat). Wiederholen bleibt für Schritte,
   * deren Wirkung nicht schon im Stand steht: Hat ein anderes Gerät dasselbe bewirkt, gehört die Wirkung ihm, und
   * Rückgängig nimmt sie ihm nicht weg. Die Probe ist der Bestand des Blatts (Striche und Formen je Kennung, Papier): So
   * kostet ein Schritt nur so viel, wie er Striche und Formen hat, nicht so viel, wie das Blatt hat.
   */
  anpassen(b: Blatt): void {
    const probe = bestandVon(b);
    const bleibt: Befehl[] = [];
    for (let i = this.zurueckStapel.length - 1; i >= 0; i--) {
      const befehl = this.zurueckStapel[i];
      if (!befehl.wirkt(probe)) continue;
      befehl.zurueckIm(probe);
      bleibt.push(befehl);
    }
    this.zurueckStapel = bleibt.reverse();
    const stand = bestandVon(b);
    this.vorStapel = this.vorStapel.filter((befehl) => !befehl.wirkt(stand));
  }

  /** Die Stelle, an der der Verlauf jetzt steht (für die Speichermarke). */
  stelle(): Stelle {
    return { zurueck: [...this.zurueckStapel], vor: [...this.vorStapel] };
  }

  /**
   * Speichermarke: Das Blatt steht so in der Datei (gespeichert), wie es an dieser Stelle stand, ohne Angabe
   * jetzt. Der Verlauf merkt sich die Stelle, damit "Nicht speichern" genau dorthin zurückkehrt.
   */
  speichermarkeSetzen(stelle: Stelle = this.stelle()): void {
    this.speichermarke = stelle;
  }

  /**
   * "Nicht speichern": Der gespeicherte Stand gilt wieder, der Verlauf steht wieder an der Speichermarke. Was
   * seitdem dazukam, entfällt mit den verworfenen Änderungen; was seitdem zurückgenommen wurde, steht wieder im Blatt und
   * lässt sich wieder zurücknehmen. Hat ein anderes Gerät seit der Marke etwas geändert (zusammengeführt), gilt dafür
   * `anpassen`.
   */
  zurSpeichermarke(b: Blatt): void {
    this.zurueckStapel = [...this.speichermarke.zurueck];
    this.vorStapel = [...this.speichermarke.vor];
    this.anpassen(b);
  }

  leeren(): void {
    this.zurueckStapel = [];
    this.vorStapel = [];
    this.speichermarke = ANFANG;
  }
}
