/**
 * Blättern auf der Schreibseite: eine Regel für Leiste, Wischen und `Bild ab` / `Bild auf`, gleich für ein
 * loses Blatt, ein Blatt eines Stapels und eine Seite eines Hefts. Reine Logik ohne Oberfläche.
 *
 * Erst geht es durch die Seiten des offenen Blatts. Nach seiner letzten Seite kommt das nächste Blatt des Stapels (auf
 * seiner ersten Seite), vor seiner ersten Seite das vorige (auf seiner letzten Seite). In einem Heft ist jede Seite eine
 * eigene Datei mit genau einer Seite, dort geht es also gleich zur nächsten oder vorigen Heftseite. "+" steht auf der
 * letzten Seite des Blatts oder des Hefts, wie im Heft an der Stelle des Pfeils nach vorn, solange dahinter nichts kommt.
 */

/** Stelle des offenen Blatts in seinem Stapel oder Heft (0 vorn). */
export interface Reihe {
  art: 'stapel' | 'heft';
  index: number;
  anzahl: number;
}

/** Wo die Schreibseite steht: Seite im Blatt und, falls es in einem liegt, Stelle im Stapel oder Heft. */
export interface Lage {
  /** Offene Seite des Blatts (0 die erste) und Anzahl seiner Seiten. */
  seite: number;
  seiten: number;
  reihe: Reihe | null;
}

/** Ein Schritt: eine andere Seite desselben Blatts oder das nächste oder vorige Blatt (Heftseite), dort ankommend. */
export type Schritt =
  | { art: 'seite'; seite: number }
  | { art: 'reihe'; richtung: 1 | -1; ankunft: 'erste' | 'letzte' };

/** Nächster (1) oder voriger (-1) Schritt, null am Anfang oder am Ende. */
export function schritt(l: Lage, richtung: 1 | -1): Schritt | null {
  const seite = l.seite + richtung;
  if (seite >= 0 && seite < l.seiten) return { art: 'seite', seite };
  const r = l.reihe;
  if (!r) return null;
  const stelle = r.index + richtung;
  if (stelle < 0 || stelle >= r.anzahl) return null;
  return { art: 'reihe', richtung, ankunft: richtung === 1 ? 'erste' : 'letzte' };
}

/** Wohin ein Pfeil führt, für seinen Namen: eine Seite (im Blatt oder Heft) oder ein Blatt des Stapels. */
export type Ziel = 'seite' | 'blatt';

/** Was die Leiste zeigt. */
export interface LeistenBild {
  zurueck: Schritt | null;
  vor: Schritt | null;
  zurueckZiel: Ziel;
  vorZiel: Ziel;
  /** "+": dem Blatt eine Seite anfügen, dem Heft eine Seite anfügen, oder keins. */
  anfuegen: 'blatt' | 'heft' | null;
  /** "+" steht an der Stelle des Pfeils nach vorn (dahinter kommt nichts). */
  anfuegenStattVor: boolean;
  /** Stelle im Stapel oder Heft und Seite im Blatt, je 1-basiert mit Anzahl; Seite nur bei mehr als einer im Stapel. */
  stelle: { i: number; n: number } | null;
  /** Was die Stelle zählt (zum Vorlesen): Blätter im Stapel, sonst Seiten (im Blatt oder im Heft). */
  stelleArt: Ziel;
  seite: { i: number; n: number } | null;
  /** Gibt es etwas zu zeigen oder zu tun? Sonst bleibt die Leiste weg. */
  sichtbar: boolean;
  /** Wischen blättert (es gibt einen Schritt in mindestens einer Richtung). */
  wischen: boolean;
}

/** Darf "+" hier etwas anfügen: dem Blatt eine Seite (nicht bei einer Heftseite) oder dem Heft eine Seite. */
export interface Anfuegbar {
  blatt: boolean;
  heft: boolean;
}

function zielVon(s: Schritt | null, l: Lage): Ziel {
  if (s) return s.art === 'reihe' && l.reihe?.art === 'stapel' ? 'blatt' : 'seite';
  return l.reihe?.art === 'stapel' && l.seiten <= 1 ? 'blatt' : 'seite';
}

export function leistenBild(l: Lage, darf: Anfuegbar): LeistenBild {
  const zurueck = schritt(l, -1);
  const vor = schritt(l, 1);
  const r = l.reihe;
  const letzteSeite = l.seite >= l.seiten - 1;
  const anfuegen = r?.art === 'heft'
    ? (darf.heft && r.index >= r.anzahl - 1 ? 'heft' : null)
    : (darf.blatt && letzteSeite ? 'blatt' : null);
  const stelle = r ? { i: r.index + 1, n: r.anzahl } : { i: l.seite + 1, n: l.seiten };
  const seite = r && l.seiten > 1 ? { i: l.seite + 1, n: l.seiten } : null;
  return {
    zurueck,
    vor,
    zurueckZiel: zielVon(zurueck, l),
    vorZiel: zielVon(vor, l),
    anfuegen,
    anfuegenStattVor: !!anfuegen && !vor,
    stelle,
    stelleArt: r?.art === 'stapel' ? 'blatt' : 'seite',
    seite,
    sichtbar: !!r || l.seiten > 1 || !!anfuegen,
    wischen: !!zurueck || !!vor,
  };
}
